export type AmbientSoundKind = 'off' | 'rain' | 'stream' | 'forest';

export interface AmbientSoundState {
  kind: AmbientSoundKind;
  volume: number; // 0..1
  mutedByDnd: boolean;
}

const STORAGE_KEY = 'floatplan_ambient_sound_v1';

interface StoredSoundPrefs {
  kind: AmbientSoundKind;
  volume: number;
}

function loadPrefs(): StoredSoundPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { kind: 'off', volume: 0.45 };
    const parsed = JSON.parse(raw) as Partial<StoredSoundPrefs>;
    const kind: AmbientSoundKind =
      parsed.kind === 'rain' || parsed.kind === 'stream' || parsed.kind === 'forest'
        ? parsed.kind
        : 'off';
    const volume =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.min(1, Math.max(0.05, parsed.volume))
        : 0.45;
    return { kind, volume };
  } catch {
    return { kind: 'off', volume: 0.45 };
  }
}

function savePrefs(prefs: StoredSoundPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuf = new Uint8Array(32);
  private visualSignalOut: { kindCode: 0 | 1 | 2 | 3; energy: number } = { kindCode: 0, energy: 0 };
  private activeNodes: AudioNode[] = [];
  private activeSources: AudioScheduledSourceNode[] = [];
  private state: AmbientSoundState;
  private listeners = new Set<(state: AmbientSoundState) => void>();

  constructor() {
    const saved = loadPrefs();
    // Always start quiet on cold launch so we never surprise the user with audio;
    // keep saved volume ready for when they tap play.
    this.state = {
      kind: 'off',
      volume: saved.volume,
      mutedByDnd: false,
    };
  }

  getState(): AmbientSoundState {
    return { ...this.state };
  }

  subscribe(listener: (state: AmbientSoundState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private stopCurrentNodes(): void {
    const ctx = this.ctx;
    const oldGain = this.masterGain;
    const oldSources = this.activeSources;
    const oldNodes = this.activeNodes;
    this.masterGain = null;
    this.analyser = null;
    this.activeSources = [];
    this.activeNodes = [];

    if (ctx && oldGain) {
      const now = ctx.currentTime;
      try {
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
        oldGain.gain.linearRampToValueAtTime(0.0001, now + 0.24);
      } catch {
        // ignore ramp error
      }
      window.setTimeout(() => {
        oldSources.forEach((s) => {
          try {
            s.stop();
          } catch {
            // ignore already stopped
          }
        });
        oldNodes.forEach((n) => {
          try {
            n.disconnect();
          } catch {
            // ignore
          }
        });
      }, 280);
    } else {
      oldSources.forEach((s) => {
        try {
          s.stop();
        } catch {
          // ignore
        }
      });
    }
  }

  private createNoiseBuffer(ctx: AudioContext, flavor: 'pink' | 'brown', seconds = 6): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const output = buffer.getChannelData(ch);
      if (flavor === 'pink') {
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < length; i += 1) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
          b6 = white * 0.115926;
        }
      } else {
        // Warm brown noise
        let lastOut = 0;
        for (let i = 0; i < length; i += 1) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          output[i] = lastOut * 2.2;
        }
      }
      // Crossfade loop ends (last 2048 samples) for seamless looping
      const fadeSamples = Math.min(2048, Math.floor(length / 8));
      for (let i = 0; i < fadeSamples; i += 1) {
        const t = i / fadeSamples;
        output[length - fadeSamples + i] =
          output[length - fadeSamples + i] * (1 - t) + output[i] * t;
      }
    }
    return buffer;
  }

  private startSound(kind: Exclude<AmbientSoundKind, 'off'>): void {
    this.stopCurrentNodes();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const master = ctx.createGain();
    const effectiveVol = this.state.mutedByDnd ? 0.0001 : Math.max(0.0001, this.state.volume * 0.38);
    const now = ctx.currentTime;
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(effectiveVol, now + 0.35);
    master.connect(ctx.destination);

    let analyser: AnalyserNode | null = null;
    try {
      analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.86;
      master.connect(analyser);
    } catch {
      analyser = null;
    }

    const nodes: AudioNode[] = analyser ? [master, analyser] : [master];
    const sources: AudioScheduledSourceNode[] = [];

    if (kind === 'rain') {
      // Soft window rain: pink noise shaped with warm lowpass + gentle high-mid shimmer
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'pink', 7);
      src.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(1650, now);
      lowpass.Q.setValueAtTime(0.6, now);

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(180, now);

      src.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(master);
      src.start(now);

      nodes.push(src, highpass, lowpass);
      sources.push(src);
    } else if (kind === 'stream') {
      // Ripple stream: layered brown noise + slow LFO-modulated bandpass ripple
      const baseSrc = ctx.createBufferSource();
      baseSrc.buffer = this.createNoiseBuffer(ctx, 'brown', 8);
      baseSrc.loop = true;

      const baseFilter = ctx.createBiquadFilter();
      baseFilter.type = 'lowpass';
      baseFilter.frequency.setValueAtTime(620, now);

      const rippleSrc = ctx.createBufferSource();
      rippleSrc.buffer = this.createNoiseBuffer(ctx, 'pink', 6);
      rippleSrc.loop = true;

      const rippleFilter = ctx.createBiquadFilter();
      rippleFilter.type = 'bandpass';
      rippleFilter.frequency.setValueAtTime(920, now);
      rippleFilter.Q.setValueAtTime(1.4, now);

      const rippleGain = ctx.createGain();
      rippleGain.gain.setValueAtTime(0.45, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.14, now);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(240, now);
      lfo.connect(lfoDepth);
      lfoDepth.connect(rippleFilter.frequency);

      baseSrc.connect(baseFilter);
      baseFilter.connect(master);
      rippleSrc.connect(rippleFilter);
      rippleFilter.connect(rippleGain);
      rippleGain.connect(master);

      baseSrc.start(now);
      rippleSrc.start(now);
      lfo.start(now);

      nodes.push(baseSrc, baseFilter, rippleSrc, rippleFilter, rippleGain, lfo, lfoDepth);
      sources.push(baseSrc, rippleSrc, lfo);
    } else {
      // Forest breeze: warm brown noise with slow breathing filter sweep
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'brown', 9);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(380, now);
      filter.Q.setValueAtTime(0.9, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.08, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(140, now);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      src.connect(filter);
      filter.connect(master);

      src.start(now);
      lfo.start(now);

      nodes.push(src, filter, lfo, lfoGain);
      sources.push(src, lfo);
    }

    this.masterGain = master;
    this.analyser = analyser;
    this.activeNodes = nodes;
    this.activeSources = sources;
  }

  setKind(kind: AmbientSoundKind): void {
    if (this.state.kind === kind) return;
    this.state = { ...this.state, kind };
    savePrefs({ kind, volume: this.state.volume });
    if (kind === 'off') {
      this.stopCurrentNodes();
    } else {
      this.startSound(kind);
    }
    this.emit();
  }

  setVolume(volume: number): void {
    const clamped = Math.min(1, Math.max(0.05, volume));
    this.state = { ...this.state, volume: clamped };
    savePrefs({ kind: this.state.kind, volume: clamped });
    if (this.ctx && this.masterGain && !this.state.mutedByDnd) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.linearRampToValueAtTime(Math.max(0.0001, clamped * 0.38), now + 0.1);
    }
    this.emit();
  }

  setDndSuppressed(suppressed: boolean): void {
    if (this.state.mutedByDnd === suppressed) return;
    this.state = { ...this.state, mutedByDnd: suppressed };
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      const target = suppressed ? 0.0001 : Math.max(0.0001, this.state.volume * 0.38);
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.linearRampToValueAtTime(target, now + 0.2);
    }
    this.emit();
  }

  /**
   * Zero-allocation bypass FFT visual signal sampler for WebGL shader reactivity.
   */
  sampleVisualSignal(): { kindCode: 0 | 1 | 2 | 3; energy: number } {
    const out = this.visualSignalOut;
    if (this.state.kind === 'off' || this.state.mutedByDnd || !this.analyser) {
      out.kindCode = 0;
      out.energy = 0;
      return out;
    }
    this.analyser.getByteFrequencyData(this.freqBuf);
    let sum = 0;
    const bins = Math.min(16, this.freqBuf.length);
    for (let i = 0; i < bins; i += 1) {
      sum += this.freqBuf[i];
    }
    const raw = bins > 0 ? sum / (bins * 255) : 0;
    out.kindCode =
      this.state.kind === 'rain' ? 1 : this.state.kind === 'stream' ? 2 : 3;
    out.energy = Math.min(1, Math.max(0, raw * 2.2 * (0.45 + 0.55 * this.state.volume)));
    return out;
  }
}

export const ambientSound = new AmbientSoundEngine();
