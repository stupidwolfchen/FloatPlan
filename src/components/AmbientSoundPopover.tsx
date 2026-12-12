import React, { useEffect, useRef } from 'react';
import { CloudRain, Trees, Volume2, VolumeX, Waves } from 'lucide-react';
import type { AmbientSoundKind, AmbientSoundState } from '../lib/ambientSound';
import type { ResolvedLocale } from '../lib/i18n';

interface AmbientSoundPopoverProps {
  open: boolean;
  locale: ResolvedLocale;
  state: AmbientSoundState;
  onSelectKind: (kind: AmbientSoundKind) => void;
  onChangeVolume: (vol: number) => void;
  onClose: () => void;
}

export const AmbientSoundPopover: React.FC<AmbientSoundPopoverProps> = ({
  open,
  locale,
  state,
  onSelectKind,
  onChangeVolume,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const isEn = locale === 'en';

  useEffect(() => {
    if (!open) return;
    const handleDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const options: Array<{
    kind: AmbientSoundKind;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { kind: 'off', label: isEn ? 'Off' : '关闭', icon: VolumeX },
    { kind: 'rain', label: isEn ? 'Rain' : '微雨', icon: CloudRain },
    { kind: 'stream', label: isEn ? 'Stream' : '溪流', icon: Waves },
    { kind: 'forest', label: isEn ? 'Forest' : '林风', icon: Trees },
  ];

  return (
    <div
      ref={ref}
      className="absolute right-0 top-9 z-40 w-[228px] rounded-2xl border border-[var(--fp-border-strong)] bg-[var(--fp-bg-elevated)] p-2.5 shadow-xl"
      style={{ backdropFilter: 'blur(18px)' }}
    >
      <div className="flex items-center justify-between mb-2 px-0.5">
        <span className="text-[11.5px] font-semibold text-[var(--fp-text-1)]">
          {isEn ? 'Ripple Ambient Sound' : '微澜环境音'}
        </span>
        <span className="text-[10px] text-[var(--fp-text-3)]">
          {state.mutedByDnd
            ? isEn
              ? 'Paused by DND'
              : '免打扰静音中'
            : state.kind === 'off'
              ? isEn
                ? 'Offline Web Audio'
                : '离线柔声合成'
              : `${Math.round(state.volume * 100)}%`}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 mb-2.5">
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = state.kind === opt.kind;
          return (
            <button
              key={opt.kind}
              type="button"
              onClick={() => onSelectKind(opt.kind)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11.5px] font-medium border transition-all ${
                active
                  ? 'border-[var(--fp-accent)] bg-[var(--fp-accent-soft)] text-[var(--fp-accent)]'
                  : 'border-[var(--fp-border)] bg-[var(--fp-surface)] text-[var(--fp-text-2)] hover:bg-[var(--fp-surface-hover)] hover:text-[var(--fp-text-1)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 px-0.5">
        <Volume2 className="w-3.5 h-3.5 text-[var(--fp-text-3)] shrink-0" />
        <input
          type="range"
          min={5}
          max={100}
          value={Math.round(state.volume * 100)}
          onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
          disabled={state.kind === 'off'}
          className="w-full h-1.5 accent-[var(--fp-accent)] cursor-pointer disabled:opacity-40"
          aria-label={isEn ? 'Ambient sound volume' : '环境音量'}
        />
      </div>
    </div>
  );
};
