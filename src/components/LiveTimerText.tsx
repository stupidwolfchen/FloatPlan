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
    const intervalMs = mode === 'progress-pct' ? 5000 : 1000;
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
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
}

export const LiveProgressBar: React.FC<LiveProgressBarProps> = ({ task, isUrgent }) => {
  const isRunning = task.isFocused && task.focusStartedAt !== null;
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());
    if (!isRunning || task.subtasks.length > 0 || !task.estimatedMin) return;
    const id = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(id);
  }, [isRunning, task.subtasks.length, task.estimatedMin, task.focusStartedAt, task.actualSec]);

  let ratio = 0;
  if (task.subtasks.length > 0) {
    const done = task.subtasks.filter((s) => s.completed).length;
    ratio = Math.min(1, done / task.subtasks.length);
  } else if (task.estimatedMin !== null && task.estimatedMin > 0) {
    const elapsedSec = getTaskElapsedSec(task, now);
    ratio = Math.min(1, elapsedSec / (task.estimatedMin * 60));
  } else {
    return null;
  }

  return (
    <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10">
      <div
        className={`h-full transition-all duration-300 ${
          isUrgent ? 'bg-red-400' : 'bg-sky-300'
        }`}
        style={{ width: `${Math.round(ratio * 100)}%` }}
      />
    </div>
  );
};
