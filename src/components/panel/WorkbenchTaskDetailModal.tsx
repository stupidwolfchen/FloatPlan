import React, { useEffect, useState } from 'react';
import { Check, Clock, Plus, Trash2, X } from 'lucide-react';
import type { Priority, Task } from '../../types';
import { api } from '../../lib/api';
import type { ResolvedLocale } from '../../lib/i18n';
import { PRIORITY_BADGE } from './TaskCard';

interface WorkbenchTaskDetailModalProps {
  task: Task;
  logicalToday: string;
  locale: ResolvedLocale;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSaved?: (msg: string) => void;
}

function isoToHHMM(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dateAndHHMMToIso(ymd: string, hhmm: string): string | null {
  const trimmed = hhmm.trim();
  if (!trimmed || !/^\d{2}:\d{2}$/.test(trimmed)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = trimmed.split(':').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];
const PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];

export const WorkbenchTaskDetailModal: React.FC<WorkbenchTaskDetailModalProps> = ({
  task,
  logicalToday,
  locale,
  onClose,
  onRefresh,
  onSaved,
}) => {
  const isZh = locale === 'zh-CN';
  const [title, setTitle] = useState(task.title);
  const [scheduledDate, setScheduledDate] = useState(task.scheduledDate);
  const [startTime, setStartTime] = useState(() => isoToHHMM(task.startAt));
  const [dueTime, setDueTime] = useState(() => isoToHHMM(task.dueAt));
  const [estimatedMin, setEstimatedMin] = useState<string>(
    task.estimatedMin && task.estimatedMin > 0 ? String(task.estimatedMin) : '',
  );
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [subtasks, setSubtasks] = useState(task.subtasks);
  const [newSubTitle, setNewSubTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);

  useEffect(() => {
    setSubtasks(task.subtasks);
  }, [task.subtasks]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    if (scheduledDate < logicalToday && scheduledDate !== task.scheduledDate) {
      setDateError(isZh ? '不能将排期改到过去的日期' : 'Cannot reschedule to a past date');
      return;
    }
    setDateError(null);
    setSaving(true);
    try {
      const parsedMin = estimatedMin.trim() ? Math.max(5, Math.min(720, Number(estimatedMin))) : null;
      const nextStartAt = dateAndHHMMToIso(scheduledDate, startTime);
      const nextDueAt = dateAndHHMMToIso(scheduledDate, dueTime);
      await api.updateTask({
        id: task.id,
        title: cleanTitle,
        scheduledDate,
        priority,
        estimatedMin: Number.isFinite(parsedMin as number) ? parsedMin : null,
        startAt: nextStartAt,
        dueAt: nextDueAt,
      });
      await onRefresh();
      onSaved?.(isZh ? `已更新「${cleanTitle}」` : `Updated "${cleanTitle}"`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubtask = async () => {
    const clean = newSubTitle.trim();
    if (!clean) return;
    try {
      const created = await api.addSubtask(task.id, clean);
      setSubtasks((prev) => [...prev, created]);
      setNewSubTitle('');
      await onRefresh();
    } catch {
      // ignore
    }
  };

  const handleToggleSub = async (subId: string) => {
    try {
      await api.toggleSubtask(subId);
      setSubtasks((prev) =>
        prev.map((s) => (s.id === subId ? { ...s, completed: !s.completed } : s)),
      );
      await onRefresh();
    } catch {
      // ignore
    }
  };

  const handleDeleteSub = async (subId: string) => {
    try {
      await api.deleteSubtask(subId);
      setSubtasks((prev) => prev.filter((s) => s.id !== subId));
      await onRefresh();
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isZh ? '编辑任务详情' : 'Edit Task Details'}
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.42)', backdropFilter: 'blur(4px)' }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        style={{
          backgroundColor: 'var(--fp-panel-solid)',
          borderColor: 'var(--fp-border-strong)',
        }}
      >
        <div
          className="flex items-center justify-between gap-2 px-4 py-3 border-b"
          style={{ borderColor: 'var(--fp-border)' }}
        >
          <span className="text-[13px] font-semibold text-[var(--fp-text)]">
            {isZh ? '任务详情与排期' : 'Task Details & Schedule'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--fp-card-hover)] transition-colors"
            style={{ color: 'var(--fp-text-2)' }}
            aria-label={isZh ? '关闭' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto fp-scroll p-4 space-y-3.5">
          {/* Title */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--fp-text-2)]">
              {isZh ? '任务标题' : 'Title'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-[var(--fp-accent)]"
              style={{
                backgroundColor: 'var(--fp-card)',
                borderColor: 'var(--fp-border-strong)',
                color: 'var(--fp-text)',
              }}
              required
            />
          </div>

          {/* Priority */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--fp-text-2)]">
              {isZh ? '优先级' : 'Priority'}
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {PRIORITIES.map((p) => {
                const active = priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`rounded-lg py-1.5 text-[11px] font-mono font-semibold border transition-all ${
                      active ? PRIORITY_BADGE[p] : ''
                    }`}
                    style={
                      active
                        ? { boxShadow: '0 0 0 1px var(--fp-accent)' }
                        : {
                            backgroundColor: 'var(--fp-card-subtle)',
                            borderColor: 'var(--fp-border)',
                            color: 'var(--fp-text-2)',
                          }
                    }
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--fp-text-2)]">
                {isZh ? '排期日期' : 'Date'}
              </label>
              <input
                type="date"
                value={scheduledDate}
                min={task.scheduledDate < logicalToday ? task.scheduledDate : logicalToday}
                onChange={(e) => {
                  setScheduledDate(e.target.value);
                  setDateError(null);
                }}
                className="w-full rounded-xl border px-2 py-1.5 text-[11.5px] font-mono"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  borderColor: 'var(--fp-border)',
                  color: 'var(--fp-text)',
                }}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--fp-text-2)]">
                {isZh ? '开始时间' : 'Start'}
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border px-2 py-1.5 text-[11.5px] font-mono"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  borderColor: 'var(--fp-border)',
                  color: 'var(--fp-text)',
                }}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--fp-text-2)]">
                {isZh ? '截止时间' : 'Due'}
              </label>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full rounded-xl border px-2 py-1.5 text-[11.5px] font-mono"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  borderColor: 'var(--fp-border)',
                  color: 'var(--fp-text)',
                }}
              />
            </div>
          </div>
          {dateError && (
            <div className="text-[11px]" style={{ color: 'var(--fp-rose)' }}>
              {dateError}
            </div>
          )}
          {(startTime || dueTime) && (
            <button
              type="button"
              onClick={() => {
                setStartTime('');
                setDueTime('');
              }}
              className="text-[10.5px] underline text-[var(--fp-text-2)] hover:text-[var(--fp-accent)]"
            >
              {isZh ? '清除具体时间（转为「随时 · 待安排」）' : 'Clear times (move to Anytime)'}
            </button>
          )}

          {/* Duration */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-[var(--fp-text-2)] inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {isZh ? '预计时长（分钟）' : 'Estimated Duration (min)'}
              </label>
              <input
                type="number"
                min={5}
                max={720}
                step={5}
                placeholder={isZh ? '未估时' : 'None'}
                value={estimatedMin}
                onChange={(e) => setEstimatedMin(e.target.value)}
                className="w-20 rounded-lg border px-2 py-0.5 text-[11px] font-mono text-right"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  borderColor: 'var(--fp-border)',
                  color: 'var(--fp-text)',
                }}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {DURATION_PRESETS.map((m) => {
                const active = estimatedMin === String(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEstimatedMin(active ? '' : String(m))}
                    className="rounded-lg px-2 py-0.5 text-[10.5px] font-mono border transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--fp-accent-soft)',
                            borderColor: 'var(--fp-accent-border)',
                            color: 'var(--fp-accent)',
                          }
                        : {
                            backgroundColor: 'var(--fp-card-subtle)',
                            borderColor: 'var(--fp-border)',
                            color: 'var(--fp-text-2)',
                          }
                    }
                  >
                    {m >= 60 ? `${m / 60}h` : `${m}m`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subtasks */}
          <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: 'var(--fp-border)' }}>
            <div className="text-[11px] font-medium text-[var(--fp-text-2)]">
              {isZh ? `子步骤 (${subtasks.filter((s) => s.completed).length}/${subtasks.length})` : `Subtasks (${subtasks.filter((s) => s.completed).length}/${subtasks.length})`}
            </div>
            <div className="space-y-1">
              {subtasks.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11.5px]"
                  style={{ backgroundColor: 'var(--fp-card-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleSub(s.id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border shrink-0 flex items-center justify-center"
                      style={
                        s.completed
                          ? { backgroundColor: 'var(--fp-emerald)', borderColor: 'var(--fp-emerald)', color: '#fff' }
                          : { borderColor: 'var(--fp-border-strong)' }
                      }
                    >
                      {s.completed && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span
                      className={`truncate ${s.completed ? 'line-through opacity-60' : ''}`}
                      style={{ color: 'var(--fp-text)' }}
                    >
                      {s.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSub(s.id)}
                    className="p-0.5 rounded hover:bg-[var(--fp-rose-soft)]"
                    style={{ color: 'var(--fp-text-3)' }}
                    aria-label={isZh ? '删除子步骤' : 'Delete subtask'}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newSubTitle}
                onChange={(e) => setNewSubTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddSubtask();
                  }
                }}
                placeholder={isZh ? '添加子步骤，回车确认…' : 'Add subtask, press Enter…'}
                className="flex-1 rounded-lg border px-2.5 py-1 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-[var(--fp-accent)]"
                style={{
                  backgroundColor: 'var(--fp-card)',
                  borderColor: 'var(--fp-border)',
                  color: 'var(--fp-text)',
                }}
              />
              <button
                type="button"
                onClick={() => void handleAddSubtask()}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium border hover:bg-[var(--fp-card-hover)]"
                style={{ borderColor: 'var(--fp-border)', color: 'var(--fp-text-2)' }}
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--fp-border)' }}>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3 py-1.5 text-[11.5px] font-medium border hover:bg-[var(--fp-card-hover)]"
              style={{ borderColor: 'var(--fp-border)', color: 'var(--fp-text-2)' }}
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="rounded-xl px-3.5 py-1.5 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: 'var(--fp-accent)' }}
            >
              {saving ? (isZh ? '保存中…' : 'Saving…') : isZh ? '保存更改' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
