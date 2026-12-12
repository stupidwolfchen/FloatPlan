import React, { useEffect, useRef } from 'react';
import { BookOpen, CloudRain, MonitorOff, Trees, Volume2, VolumeX, Waves } from 'lucide-react';
import type { AmbientSoundKind, AmbientSoundState } from '../lib/ambientSound';
import type { ResolvedLocale } from '../lib/i18n';

interface AmbientSoundPopoverProps {
  open: boolean;
  locale: ResolvedLocale;
  state: AmbientSoundState;
  presentationDnd?: boolean;
  onSelectKind: (kind: AmbientSoundKind) => void;
  onChangeVolume: (vol: number) => void;
  onTogglePresentationDnd?: () => void;
  onOpenQuickGuide?: () => void;
  onClose: () => void;
}

export const AmbientSoundPopover: React.FC<AmbientSoundPopoverProps> = ({
  open,
  locale,
  state,
  presentationDnd = false,
  onSelectKind,
  onChangeVolume,
  onTogglePresentationDnd,
  onOpenQuickGuide,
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
      data-no-drag="true"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute right-3 top-12 z-50 w-[244px] rounded-2xl p-3 shadow-2xl select-none"
      style={{
        backgroundColor: 'rgba(var(--fp-surface-rgb), 0.98)',
        border: '1px solid var(--fp-border-strong)',
        color: 'var(--fp-text)',
        boxShadow: '0 18px 40px -12px rgba(0, 0, 0, 0.32)',
      }}
    >
      <div className="flex items-center justify-between mb-2 px-0.5">
        <span className="text-[12px] font-semibold" style={{ color: 'var(--fp-text)' }}>
          {isEn ? 'Ripple Ambient Sound' : '微澜环境音'}
        </span>
        <span className="text-[10.5px] font-mono tabular-nums" style={{ color: 'var(--fp-text-3)' }}>
          {state.mutedByDnd
            ? isEn
              ? 'Paused by DND'
              : '免打扰静音中'
            : state.kind === 'off'
              ? isEn
                ? 'Offline Audio'
                : '离线柔声'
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
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11.5px] font-medium border transition-colors"
              style={
                active
                  ? {
                      borderColor: 'var(--fp-accent-border)',
                      backgroundColor: 'var(--fp-accent-soft)',
                      color: 'var(--fp-accent)',
                    }
                  : {
                      borderColor: 'var(--fp-border)',
                      backgroundColor: 'rgba(var(--fp-card-rgb), 0.96)',
                      color: 'var(--fp-text-2)',
                    }
              }
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>

      <div
        className="flex items-center gap-2 px-1 py-1 rounded-xl mb-2.5"
        style={{ backgroundColor: 'var(--fp-card-subtle)' }}
        data-no-drag="true"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Volume2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-text-2)' }} />
        <input
          type="range"
          min={5}
          max={100}
          value={Math.round(state.volume * 100)}
          onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          disabled={state.kind === 'off'}
          className="w-full h-1.5 accent-[var(--fp-accent)] cursor-pointer disabled:opacity-40"
          aria-label={isEn ? 'Ambient sound volume' : '环境音量'}
        />
      </div>

      <div className="pt-2 space-y-1.5" style={{ borderTop: '1px solid var(--fp-border)' }}>
        {onTogglePresentationDnd && (
          <button
            type="button"
            onClick={() => {
              onTogglePresentationDnd();
              onClose();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11.5px] font-medium border transition-colors"
            style={
              presentationDnd
                ? {
                    borderColor: 'var(--fp-amber-border)',
                    backgroundColor: 'var(--fp-amber-soft)',
                    color: 'var(--fp-amber)',
                  }
                : {
                    borderColor: 'var(--fp-border)',
                    backgroundColor: 'rgba(var(--fp-card-rgb), 0.96)',
                    color: 'var(--fp-text)',
                  }
            }
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <MonitorOff className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? 'Presentation DND' : '投屏免打扰'}</span>
            </span>
            <span className="text-[10px] shrink-0" style={{ color: presentationDnd ? 'var(--fp-amber)' : 'var(--fp-text-3)' }}>
              {presentationDnd ? (isEn ? 'On' : '已开启') : isEn ? 'Off' : '隐藏胶囊'}
            </span>
          </button>
        )}

        {onOpenQuickGuide && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenQuickGuide();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11.5px] transition-colors"
            style={{
              backgroundColor: 'var(--fp-card-subtle)',
              color: 'var(--fp-text-2)',
            }}
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--fp-accent)' }} />
              <span>{isEn ? '30-Second Quick Guide' : '30 秒上手速查卡'}</span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
