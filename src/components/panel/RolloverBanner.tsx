import React, { useState } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, History, Inbox, Sun, Trash2 } from 'lucide-react';
import type { Task } from '../../types';
import type { ResolvedLocale } from '../../lib/i18n';

interface RolloverBannerProps {
  rolloverTasks: Task[];
  logicalToday: string;
  locale: ResolvedLocale;
  onMoveAll: () => void;
  onMoveAllToInbox?: () => void;
  onAbandonAll: () => void;
  onMoveOneToToday?: (taskId: string) => void;
  onMoveOneToInbox?: (taskId: string) => void;
  onRescheduleOne?: (taskId: string, date: string) => void;
  onAbandonOne?: (taskId: string) => void;
}

function addDaysYmd(ymd: string, delta: number): string {
  const dt = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return ymd;
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export const RolloverBanner: React.FC<RolloverBannerProps> = ({
  rolloverTasks,
  logicalToday,
  locale,
  onMoveAll,
  onMoveAllToInbox,
  onAbandonAll,
  onMoveOneToToday,
  onMoveOneToInbox,
  onRescheduleOne,
  onAbandonOne,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [datePickerTaskId, setDatePickerTaskId] = useState<string | null>(null);
  if (rolloverTasks.length === 0) return null;

  const isZh = locale === 'zh-CN';
  const tomorrowYmd = addDaysYmd(logicalToday, 1);

  return (
    <div
      data-testid="morning-triage-banner"
      className="shrink-0 overflow-hidden fp-bento-card rounded-2xl"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors hover:bg-[var(--fp-card-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand-primary)]"
      >
        <div className="flex min-w-0 items-center gap-2">
          <History className="h-3.5 w-3.5 shrink-0 text-[var(--fp-accent)]" aria-hidden="true" />
          <span className="truncate text-[12px] font-semibold text-[var(--fp-text)]">
            {isZh ? (
              <>
                昨天还有 <span className="font-mono tabular-nums text-[var(--fp-accent)]">{rolloverTasks.length}</span> 项未收尾
              </>
            ) : (
              <>
                <span className="font-mono tabular-nums text-[var(--fp-accent)]">{rolloverTasks.length}</span> from yesterday
              </>
            )}
          </span>
          <span className="hidden sm:inline text-[10.5px] font-normal text-[var(--fp-text-3)] shrink-0">
            {isZh ? '· 整理一下' : '· Triage'}
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--fp-text-3)]" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--fp-text-3)]" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-[var(--fp-border)] px-2.5 pb-2.5 pt-2">
          <ul className="max-h-52 space-y-1.5 overflow-y-auto fp-scroll pr-0.5">
            {rolloverTasks.map((task) => {
              const showDatePicker = datePickerTaskId === task.id;
              return (
                <li
                  key={task.id}
                  className="rounded-xl bg-[var(--fp-card-subtle)] hover:bg-[var(--fp-card-hover)] px-2.5 py-2 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-[var(--fp-text)]">{task.title}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[var(--fp-text-3)]">
                        {task.scheduledDate}
                      </p>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {onMoveOneToToday && (
                      <button
                        type="button"
                        onClick={() => onMoveOneToToday(task.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--fp-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fp-accent)] transition-opacity hover:opacity-85"
                      >
                        <Sun className="h-3 w-3" aria-hidden="true" />
                        <span>{isZh ? '今日' : 'Today'}</span>
                      </button>
                    )}
                    {onMoveOneToInbox && (
                      <button
                        type="button"
                        onClick={() => onMoveOneToInbox(task.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--fp-card)] px-2 py-0.5 text-[10.5px] text-[var(--fp-text-2)] transition-colors hover:text-[var(--fp-accent)]"
                      >
                        <Inbox className="h-3 w-3" aria-hidden="true" />
                        <span>{isZh ? '收集箱' : 'Inbox'}</span>
                      </button>
                    )}
                    {onRescheduleOne && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (showDatePicker) {
                              setDatePickerTaskId(null);
                            } else {
                              onRescheduleOne(task.id, tomorrowYmd);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--fp-card)] px-2 py-0.5 text-[10.5px] text-[var(--fp-text-2)] transition-colors hover:text-[var(--fp-accent)]"
                        >
                          <CalendarDays className="h-3 w-3" aria-hidden="true" />
                          <span>{isZh ? '明天' : 'Tomorrow'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDatePickerTaskId(showDatePicker ? null : task.id)}
                          className="rounded-lg bg-[var(--fp-card)] px-1.5 py-0.5 text-[10.5px] text-[var(--fp-text-3)] transition-colors hover:text-[var(--fp-text-2)]"
                        >
                          {isZh ? '选日' : 'Pick'}
                        </button>
                      </>
                    )}
                    {onAbandonOne && (
                      <button
                        type="button"
                        onClick={() => onAbandonOne(task.id)}
                        className="ml-auto inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10.5px] text-[var(--fp-text-3)] transition-colors hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>{isZh ? '放弃' : 'Drop'}</span>
                      </button>
                    )}
                  </div>
                  {showDatePicker && onRescheduleOne && (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        type="date"
                        defaultValue={tomorrowYmd}
                        min={logicalToday}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          onRescheduleOne(task.id, e.target.value);
                          setDatePickerTaskId(null);
                        }}
                        className="h-6 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-card)] px-2 font-mono text-[10.5px] text-[var(--fp-text)] focus:border-[var(--brand-primary)] focus:outline-none"
                        aria-label={isZh ? '选择目标日期' : 'Choose target date'}
                      />
                      <button
                        type="button"
                        onClick={() => setDatePickerTaskId(null)}
                        className="text-[10.5px] text-[var(--fp-text-3)] hover:text-[var(--fp-text)]"
                      >
                        {isZh ? '取消' : 'Cancel'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--fp-border)] pt-2">
            <button
              type="button"
              onClick={onMoveAll}
              className="rounded-lg bg-[var(--fp-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--fp-accent)] transition-opacity hover:opacity-85"
            >
              {isZh ? '全部移入今日' : 'All to Today'}
            </button>
            {onMoveAllToInbox && (
              <button
                type="button"
                onClick={onMoveAllToInbox}
                className="rounded-lg bg-[var(--fp-card-subtle)] px-2.5 py-1 text-[11px] text-[var(--fp-text-2)] transition-colors hover:bg-[var(--fp-card-hover)]"
              >
                {isZh ? '全部放回收集箱' : 'All to Inbox'}
              </button>
            )}
            <button
              type="button"
              onClick={onAbandonAll}
              className="rounded-lg bg-[var(--fp-card-subtle)] px-2.5 py-1 text-[11px] text-[var(--fp-text-3)] transition-colors hover:bg-[var(--fp-rose-soft)] hover:text-[var(--fp-rose)]"
            >
              {isZh ? '全部放弃' : 'Drop all'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
