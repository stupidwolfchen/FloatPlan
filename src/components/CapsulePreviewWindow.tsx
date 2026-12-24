import React, { useEffect, useRef, useState } from 'react';
import { api, isTauriEnv } from '../lib/api';
import { applyAppearanceToDom, loadAppearancePrefs, type CapsuleShaderStyle } from '../lib/appearance';
import { LiquidCapsuleCanvas } from './LiquidCanvas';
import type { CapsulePreviewPayload, CapsuleSize } from '../types';

const SIZE_SPECS: Record<
  CapsuleSize,
  { width: number; height: number; pillHeightClass: string; pxClass: string; titleClass: string; labelZh: string; labelEn: string }
> = {
  compact: {
    width: 268,
    height: 34,
    pillHeightClass: 'h-[34px]',
    pxClass: 'px-3',
    titleClass: 'text-[11.5px]',
    labelZh: '小巧 · 268×34',
    labelEn: 'Compact · 268×34',
  },
  standard: {
    width: 332,
    height: 40,
    pillHeightClass: 'h-[40px]',
    pxClass: 'px-3.5',
    titleClass: 'text-[12.5px]',
    labelZh: '标准 · 332×40',
    labelEn: 'Standard · 332×40',
  },
  large: {
    width: 392,
    height: 46,
    pillHeightClass: 'h-[46px]',
    pxClass: 'px-4',
    titleClass: 'text-[13.5px]',
    labelZh: '舒适 · 392×46',
    labelEn: 'Large · 392×46',
  },
};

export const CapsulePreviewWindow: React.FC = () => {
  const [payload, setPayload] = useState<CapsulePreviewPayload | null>(null);
  const [phase, setPhase] = useState<'docked' | 'peeking' | 'retracting'>('peeking');
  const [exiting, setExiting] = useState(false);
  const [capsuleStyle, setCapsuleStyle] = useState<CapsuleShaderStyle>(() => loadAppearancePrefs().capsuleStyle ?? 'jade');
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    applyAppearanceToDom(loadAppearancePrefs());
    const onStorage = () => {
      const p = loadAppearancePrefs();
      applyAppearanceToDom(p);
      setCapsuleStyle(p.capsuleStyle ?? 'jade');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    const startSequence = (next: CapsulePreviewPayload) => {
      clearTimers();
      setExiting(false);
      setPayload(next);

      if (next.kind === 'edge_peek') {
        setPhase('docked');
        const t1 = window.setTimeout(() => {
          setPhase('peeking');
        }, 500);
        const t2 = window.setTimeout(() => {
          setPhase('retracting');
        }, 5500);
        const t3 = window.setTimeout(() => {
          setExiting(true);
        }, 6050);
        const t4 = window.setTimeout(() => {
          void api.hideCapsulePreview();
        }, 6250);
        timersRef.current = [t1, t2, t3, t4];
      } else {
        setPhase('peeking');
        const t1 = window.setTimeout(() => {
          setExiting(true);
        }, 3200);
        const t2 = window.setTimeout(() => {
          void api.hideCapsulePreview();
        }, 3400);
        timersRef.current = [t1, t2];
      }
    };

    void api.getCapsulePreviewData().then((initial) => {
      if (active && initial) {
        startSequence(initial);
      }
    });

    if (isTauriEnv()) {
      void import('@tauri-apps/api/event').then(({ listen }) => {
        if (!active) return;
        void listen<CapsulePreviewPayload>('capsule-preview-data', (ev) => {
          if (!active || !ev.payload) return;
          applyAppearanceToDom(loadAppearancePrefs());
          startSequence(ev.payload);
        }).then((u) => unlisteners.push(u));
      });
    }

    return () => {
      active = false;
      clearTimers();
      unlisteners.forEach((u) => u());
    };
  }, []);

  if (!payload) {
    return <div className="h-screen w-screen bg-transparent" />;
  }

  const sizeKey: CapsuleSize =
    payload.capsuleSize === 'compact' || payload.capsuleSize === 'large'
      ? payload.capsuleSize
      : 'standard';
  const spec = SIZE_SPECS[sizeKey];
  const isZh = (payload.locale ?? 'zh-CN').toLowerCase().startsWith('zh');
  const opacity = Math.max(0.55, Math.min(1, payload.opacity || 0.92));

  const dismissNow = () => {
    clearTimers();
    void api.hideCapsulePreview();
  };

  if (payload.kind === 'edge_peek' && phase !== 'peeking') {
    const isTop = payload.dockEdge === 'top';
    const isRight = payload.dockEdge === 'right';
    const alignClass = isRight
      ? 'items-center justify-end'
      : isTop
        ? 'items-start justify-center'
        : 'items-center justify-start';

    return (
      <div
        onClick={dismissNow}
        className={`h-screen w-screen bg-transparent flex ${alignClass} select-none pointer-events-none ${
          exiting ? 'fp-preview-exit' : ''
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox={isTop ? '0 0 104 20' : '0 0 22 88'}
          className={isTop ? 'h-[14px] w-[96px]' : 'w-[14px] h-[84px]'}
          preserveAspectRatio="none"
        >
          <path
            d={
              isTop
                ? 'M 4 0 L 100 0 Q 92 14 52 15 Q 12 14 4 0 Z'
                : isRight
                  ? 'M 22 4 L 22 84 Q 8 76 7 44 Q 8 12 22 4 Z'
                  : 'M 0 4 L 0 84 Q 14 76 15 44 Q 14 12 0 4 Z'
            }
            fill="var(--fp-capsule-bg, rgba(16, 32, 30, 0.88))"
            stroke="var(--fp-accent)"
            strokeOpacity="0.65"
            strokeWidth="1.2"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      onClick={dismissNow}
      className={`h-screen w-screen bg-transparent p-[1px] flex flex-col justify-start select-none pointer-events-none ${
        exiting ? 'fp-preview-exit' : ''
      }`}
    >
      <div
        key={`${payload.kind}-${payload.capsuleSize}-${payload.runId}`}
        data-dock-edge={payload.dockEdge}
        className={`relative overflow-hidden w-full ${spec.pillHeightClass} ${spec.pxClass} ${
          payload.kind !== 'edge_peek' ? 'pb-[7px]' : ''
        } rounded-[13px] glass-capsule fp-capsule-liquid fp-capsule-aurora ${
          payload.kind === 'edge_peek' ? 'fp-capsule-aurora-amber fp-undock-spring fp-peek-care-glow' : 'fp-capsule-aurora-accent fp-surface-enter'
        } flex items-center justify-between gap-2 shrink-0`}
        style={{
          backgroundColor: `rgba(var(--fp-capsule-rgb), ${opacity})`,
          borderColor: payload.kind === 'edge_peek' ? 'rgba(245, 158, 11, 0.45)' : undefined,
        }}
      >
        <LiquidCapsuleCanvas
          priority={payload.kind === 'edge_peek' ? 'P1' : 'P2'}
          progress={0.65}
          bloom={1.15}
          styleId={capsuleStyle}
          hovered={false}
          surfaceOpacity={Math.max(0.28, Math.min(0.96, opacity + 0.04))}
        />
        {payload.kind !== 'edge_peek' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[2px] h-[10px] px-3 flex items-center gap-1.5 z-20">
            <span className="shrink-0 text-[8.5px] font-mono tabular-nums leading-none opacity-80" style={{ color: 'var(--fp-text-2)' }}>
              08:00
            </span>
            <div className="relative flex-1 h-[2.5px] rounded-full overflow-visible" style={{ backgroundColor: 'var(--fp-capsule-tl-track)' }}>
              <div
                className="absolute left-0 top-0 bottom-0 rounded-full"
                style={{
                  width: '65%',
                  backgroundImage: 'var(--fp-capsule-tl-fill)',
                  opacity: 0.95,
                  boxShadow: 'var(--fp-capsule-tl-glow)',
                }}
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[7px] h-[7px] rounded-full border-[1.5px]"
                style={{
                  left: '65%',
                  backgroundColor: '#ffffff',
                  borderColor: 'var(--fp-accent)',
                  boxShadow: 'var(--fp-capsule-orb-shadow)',
                }}
              />
            </div>
            <span className="shrink-0 text-[8.5px] font-mono tabular-nums leading-none opacity-80" style={{ color: 'var(--fp-text-2)' }}>
              23:00
            </span>
          </div>
        )}
        <div className="relative z-[2] flex items-center gap-2 min-w-0 flex-1">
          <span
            className={`${spec.titleClass} font-medium truncate`}
            style={{ color: 'var(--fp-text)' }}
          >
            {payload.kind === 'edge_peek'
              ? isZh
                ? '正在专注当前任务'
                : 'Focusing current task'
              : isZh
                ? `微澜待办时间胶囊 · ${spec.labelZh}`
                : `Floating Todo Capsule · ${spec.labelEn}`}
          </span>
        </div>

        <span
          className="relative z-[2] shrink-0 rounded-full px-2 py-[3px] text-[9.5px] font-mono tabular-nums leading-none fp-capsule-timer-chip-active"
          style={{
            backgroundColor: 'var(--fp-accent-soft)',
            color: 'var(--fp-accent)',
          }}
        >
          {isZh ? '示例预览' : 'Sample'}
        </span>
      </div>

      {payload.kind === 'edge_peek' && (
        <div
          className="mt-1 relative overflow-hidden rounded-2xl glass-capsule px-2.5 py-1.5 flex items-center gap-1.5 text-[10.5px] fp-spring-enter"
          style={{
            backgroundColor: `rgba(var(--fp-capsule-rgb), ${opacity})`,
            borderColor: 'rgba(245, 158, 11, 0.36)',
            backgroundImage: 'linear-gradient(96deg, rgba(245, 158, 11, 0.10) 0%, transparent 72%)',
          }}
        >
          <span
            className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
            style={{
              backgroundColor: 'rgba(245, 158, 11, 0.16)',
              color: 'var(--fp-amber, #b45309)',
            }}
          >
            {isZh ? '探个头' : 'Peek'}
          </span>
          <span className="truncate font-medium" style={{ color: 'var(--fp-text)' }}>
            {isZh ? '探个头看看你，喝口水歇歇眼～' : 'Just peeking in — hydrate & rest your eyes'}
          </span>
          <span
            className="pointer-events-none absolute bottom-0 left-3 right-3 h-[2px] rounded-full fp-edge-peek-bar"
            style={{ backgroundColor: 'var(--fp-amber, #f59e0b)' }}
          />
        </div>
      )}
    </div>
  );
};
