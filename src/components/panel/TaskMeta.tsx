import React from 'react';
import { formatMinutesCompact } from '../../lib/sorting';

export interface TaskDurationTextProps {
  minutes: number;
  withSeparator?: boolean;
  className?: string;
  title?: string;
}

/**
 * Unified muted tabular-nums estimated duration text across Tasks, Upcoming, and Calendar.
 * Avoids heavy gray chip boxes so task rows stay quiet and scannable.
 */
export const TaskDurationText: React.FC<TaskDurationTextProps> = ({
  minutes,
  withSeparator = true,
  className = '',
  title,
}) => {
  if (!minutes || minutes <= 0) return null;
  const formatted = formatMinutesCompact(minutes);
  return (
    <span
      className={`whitespace-nowrap font-mono tabular-nums ${className}`}
      style={{ color: 'var(--fp-text-3)' }}
      title={title}
    >
      {withSeparator ? `· ${formatted}` : formatted}
    </span>
  );
};

export interface TaskMetaItem {
  key: string;
  node: React.ReactNode;
  showSeparator?: boolean;
}

export interface TaskMetaProps {
  items?: TaskMetaItem[];
  className?: string;
  children?: React.ReactNode;
}

/**
 * Unified metadata row shell for Tasks, Calendar, and Trajectory views.
 * Uses calm muted mono tabular-nums text with light dot separators.
 */
export const TaskMeta: React.FC<TaskMetaProps> = ({
  items,
  className = '',
  children,
}) => {
  if (items && items.length > 0) {
    return (
      <div
        className={`flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono tabular-nums leading-tight ${className}`}
        style={{ color: 'var(--fp-text-3)' }}
      >
        {items.map((item, idx) => (
          <React.Fragment key={item.key}>
            {idx > 0 && item.showSeparator !== false && (
              <span aria-hidden="true" className="opacity-55 select-none">
                ·
              </span>
            )}
            {item.node}
          </React.Fragment>
        ))}
        {children}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono tabular-nums leading-tight ${className}`}
      style={{ color: 'var(--fp-text-3)' }}
    >
      {children}
    </div>
  );
};
