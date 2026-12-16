import React, { useEffect, useState } from 'react';
import type { Task } from '../types';
import { formatClockMMSS, getTaskElapsedSec } from '../lib/sorting';

interface LiveTimerTextProps {
  task: Task;
  mode?: 'clock' | 'elapsed' | 'progress-pct';
  className?: string;
  title?: string;
  onWheel?: (e: React.WheelEvent<HTMLSpanElement>) => void;
}

export const LiveTimerText: React.FC<LiveTimerTextProps> = ({
  task,
  mode = 'clock',
  className = '',
  title,
  onWheel,
}) => {
  const isRunning = task.isFocused && task.focusStartedAt !== null;
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());
    if (!isRunning) return;
    // Calm 1-minute refresh for progress percentage; 1s only if explicit clock is requested
    const intervalMs = mode === 'progress-pct' ? 60_000 : 1000;
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning, mode, task.focusStartedAt, task.actualSec, task.estimatedMin]);

  const elapsedSec = getTaskElapsedSec(task, now);
  const hasEst = task.estimatedMin !== null && task.estimatedMin > 0;

  let text: string;
  if (mode === 'progress-pct') {
    const ratio = hasEst ? Math.min(1, elapsedSec / (task.estimatedMin! * 60)) : 0;
    text = `${Math.round(ratio * 100)}%`;
  } else if (mode === 'elapsed') {
    text = formatClockMMSS(elapsedSec);
  } else {
    const displaySec = hasEst
      ? Math.max(0, task.estimatedMin! * 60 - elapsedSec)
      : elapsedSec;
    text = formatClockMMSS(displaySec);
  }

  return (
    <span onWheel={onWheel} className={`font-mono tabular-nums ${className}`} title={title}>
      {text}
    </span>
  );
};

interface LiveProgressBarProps {
  task: Task;
  isUrgent: boolean;
  accentColor?: string;
  suppressAmbientShimmer?: boolean;
}

export const LiveProgressBar: React.FC<LiveProgressBarProps> = ({
  task,
  isUrgent,
  accentColor,
  suppressAmbientShimmer = false,
}) => {
  const isRunning = task.isFocused && task.focusStartedAt !== null;
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());
    if (!isRunning || task.subtasks.length > 0 || !task.estimatedMin) return;
    // Calm 1-minute progress bar update (no anxiety-inducing per-second ticks)
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning, task.subtasks.length, task.estimatedMin, task.focusStartedAt, task.actualSec]);

  const barColor = isUrgent ? 'var(--fp-rose)' : (accentColor ?? 'var(--fp-accent)');

  let ratio: number | null = null;
  let isAmbientShimmer = false;
  if (task.subtasks.length > 0) {
    const done = task.subtasks.filter((s) => s.completed).length;
    ratio = Math.min(1, done / task.subtasks.length);
  } else if (task.estimatedMin !== null && task.estimatedMin > 0) {
    const elapsedSec = getTaskElapsedSec(task, now);
    ratio = Math.min(1, elapsedSec / (task.estimatedMin * 60));
  } else if (isRunning) {
    if (suppressAmbientShimmer) {
      return null;
    }
    // Breathing ambient shimmer when focusing without explicit estimate or subtasks
    isAmbientShimmer = true;
  } else {
    return null;
  }

  return (
    <div
      className="absolute bottom-0 left-0 right-0 h-[2.5px] overflow-hidden"
      style={{ backgroundColor: 'var(--fp-border)' }}
    >
      {isAmbientShimmer ? (
        <div
          className="fp-ambient-shimmer"
          style={{ '--fp-shimmer-color': barColor } as React.CSSProperties}
        />
      ) : (
        <div
          className="h-full transition-[width,background-color] duration-700"
          style={{
            width: `${Math.round((ratio ?? 0) * 100)}%`,
            backgroundColor: barColor,
          }}
        />
      )}
    </div>
  );
};
