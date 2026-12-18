import React, { useEffect, useRef, useState } from 'react';
import { api, isTauriEnv } from '../lib/api';
import { applyAppearanceToDom, loadAppearancePrefs } from '../lib/appearance';
import type { CapsulePreviewPayload, CapsuleSize } from '../types';

const SIZE_SPECS: Record<
  CapsuleSize,
  { pillHeightClass: string; pxClass: string; titleClass: string; labelZh: string; labelEn: string }
> = {
  compact: {
    pillHeightClass: 'h-[30px]',
    pxClass: 'px-2.5',
    titleClass: 'text-[11px]',
    labelZh: '小巧 · 240×30',
    labelEn: 'Compact · 240×30',
  },
  standard: {
    pillHeightClass: 'h-[34px]',
    pxClass: 'px-3',
    titleClass: 'text-[12px]',
    labelZh: '标准 · 280×34',
    labelEn: 'Standard · 280×34',
  },
  large: {
    pillHeightClass: 'h-[40px]',
    pxClass: 'px-3.5',
    titleClass: 'text-[13px]',
    labelZh: '舒适 · 340×40',
    labelEn: 'Large · 340×40',
  },
};

export const CapsulePreviewWindow: React.FC = () => {
  const [payload, setPayload] = useState<CapsulePreviewPayload | null>(null);
  const [phase, setPhase] = useState<'docked' | 'peeking' | 'retracting'>('peeking');
  const [exiting, setExiting] = useState(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    applyAppearanceToDom(loadAppearancePrefs());
    const onStorage = () => applyAppearanceToDom(loadAppearancePrefs());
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
        <div
          className={
            isTop
              ? 'h-[6px] w-[42px] rounded-b-full transition-[width,height,background-color,opacity] duration-300'
              : isRight
                ? 'w-[6px] h-[30px] rounded-l-full transition-[width,height,background-color,opacity] duration-300'
                : 'w-[6px] h-[30px] rounded-r-full transition-[width,height,background-color,opacity] duration-300'
          }
          style={{
            backgroundColor: 'var(--fp-accent)',
            boxShadow: '0 0 10px var(--fp-accent-soft)',
          }}
        />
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
        className={`relative overflow-hidden w-full ${spec.pillHeightClass} ${spec.pxClass} rounded-full glass-capsule flex items-center justify-between gap-2 shrink-0 ${
          payload.kind === 'edge_peek' ? 'fp-undock-spring fp-peek-care-glow' : 'fp-surface-enter'
        }`}
        style={{
          backgroundColor: `rgba(var(--fp-capsule-rgb), ${opacity})`,
          borderColor: payload.kind === 'edge_peek' ? 'rgba(245, 158, 11, 0.45)' : 'var(--fp-accent-border)',
          backgroundImage:
            payload.kind === 'edge_peek'
              ? 'linear-gradient(96deg, rgba(245, 158, 11, 0.14) 0%, transparent 62%)'
              : 'linear-gradient(96deg, var(--fp-accent-soft) 0%, transparent 60%)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="inline-flex items-end gap-[2px] h-3 shrink-0">
            <span className="fp-eq-bar fp-eq-1" />
            <span className="fp-eq-bar fp-eq-2" />
            <span className="fp-eq-bar fp-eq-3" />
          </span>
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
          className="shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-mono"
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
