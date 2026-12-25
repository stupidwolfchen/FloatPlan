//! T1.3: Event-driven Focus Session & Next-Event Scheduler (Zero 1Hz polling).
//!
//! - Focus durations are computed analytically from `(started_at_ms, now_ms)`
//!   with zero 1Hz SQLite writes. SQLite is written only on state transitions
//!   (start / pause / resume / finish / midnight rollover / graceful shutdown).
//! - `NextEventScheduler` uses a min-heap (`BinaryHeap<Reverse<ScheduledEvent>>`)
//!   to compute the exact sleep duration until the next due event (quiet range
//!   boundary, periodic reminder, edge-peek timeout, daily rollover, or WebView
//!   idle TTL expiration).

use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};

/// Focus session tracked strictly by timestamps — zero periodic DB writes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FocusSession {
    pub task_id: String,
    pub accumulated_secs: u64,
    /// Present when currently running; `None` when paused.
    pub running_since_ms: Option<i64>,
}

impl FocusSession {
    pub fn start(task_id: impl Into<String>, now_ms: i64, prior_secs: u64) -> Self {
        Self {
            task_id: task_id.into(),
            accumulated_secs: prior_secs,
            running_since_ms: Some(now_ms),
        }
    }

    /// Compute live elapsed seconds analytically at `now_ms`.
    pub fn elapsed_secs_at(&self, now_ms: i64) -> u64 {
        let delta = match self.running_since_ms {
            Some(start) if now_ms > start => ((now_ms - start) / 1000) as u64,
            _ => 0,
        };
        self.accumulated_secs.saturating_add(delta)
    }

    /// Pause the session at `now_ms`, returning the incremental seconds to flush to SQLite.
    pub fn pause(&mut self, now_ms: i64) -> u64 {
        let delta = match self.running_since_ms.take() {
            Some(start) if now_ms > start => ((now_ms - start) / 1000) as u64,
            _ => 0,
        };
        self.accumulated_secs = self.accumulated_secs.saturating_add(delta);
        delta
    }

    /// Resume a paused session at `now_ms`.
    pub fn resume(&mut self, now_ms: i64) {
        if self.running_since_ms.is_none() {
            self.running_since_ms = Some(now_ms);
        }
    }

    /// Handle a logical-day midnight rollover at `boundary_ms` cleanly:
    /// flushes pre-boundary seconds and restarts the running clock from `boundary_ms`.
    pub fn rollover_at(&mut self, boundary_ms: i64) -> u64 {
        let delta = match self.running_since_ms {
            Some(start) if boundary_ms > start => ((boundary_ms - start) / 1000) as u64,
            _ => 0,
        };
        if self.running_since_ms.is_some() {
            self.running_since_ms = Some(boundary_ms);
        }
        self.accumulated_secs = self.accumulated_secs.saturating_add(delta);
        delta
    }

    pub fn is_running(&self) -> bool {
        self.running_since_ms.is_some()
    }
}

/// Manages parallel focusing tasks (FloatPlan supports multiple concurrent focus tasks).
#[derive(Debug, Default)]
pub struct FocusEngine {
    sessions: HashMap<String, FocusSession>,
}

impl FocusEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn start_task(&mut self, task_id: impl Into<String>, now_ms: i64, prior_secs: u64) {
        let id = task_id.into();
        self.sessions
            .insert(id.clone(), FocusSession::start(id, now_ms, prior_secs));
    }

    pub fn pause_task(&mut self, task_id: &str, now_ms: i64) -> u64 {
        self.sessions
            .get_mut(task_id)
            .map(|s| s.pause(now_ms))
            .unwrap_or(0)
    }

    pub fn finish_task(&mut self, task_id: &str, now_ms: i64) -> u64 {
        self.sessions
            .remove(task_id)
            .map(|mut s| s.pause(now_ms))
            .unwrap_or(0)
    }

    pub fn elapsed_secs(&self, task_id: &str, now_ms: i64) -> Option<u64> {
        self.sessions.get(task_id).map(|s| s.elapsed_secs_at(now_ms))
    }

    pub fn active_count(&self) -> usize {
        self.sessions.values().filter(|s| s.is_running()).count()
    }

    /// Flush all active sessions at a midnight rollover or graceful shutdown.
    pub fn flush_all_at(&mut self, now_ms: i64, keep_running: bool) -> Vec<(String, u64)> {
        let mut flushed = Vec::new();
        for (id, session) in self.sessions.iter_mut() {
            let delta = if keep_running {
                session.rollover_at(now_ms)
            } else {
                session.pause(now_ms)
            };
            if delta > 0 {
                flushed.push((id.clone(), delta));
            }
        }
        flushed
    }
}

/// Event kinds handled by the zero-polling `NextEventScheduler`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum SchedulerEventKind {
    QuietRangeEnter,
    QuietRangeExit,
    PeriodicReminder,
    EdgePeekTimeout,
    DailyRollover,
    WebViewIdleReap,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct ScheduledEvent {
    pub due_ms: i64,
    pub seq: u64,
    pub kind: SchedulerEventKind,
}

/// Min-heap next-event scheduler eliminating fixed-interval background timers.
#[derive(Debug, Default)]
pub struct NextEventScheduler {
    heap: BinaryHeap<Reverse<ScheduledEvent>>,
    next_seq: u64,
}

impl NextEventScheduler {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn schedule(&mut self, due_ms: i64, kind: SchedulerEventKind) -> u64 {
        let seq = self.next_seq;
        self.next_seq += 1;
        self.heap.push(Reverse(ScheduledEvent { due_ms, seq, kind }));
        seq
    }

    /// Exact milliseconds to sleep until the next due event, or `None` if idle.
    pub fn sleep_duration_ms(&self, now_ms: i64) -> Option<u64> {
        self.heap.peek().map(|Reverse(ev)| {
            if ev.due_ms <= now_ms {
                0
            } else {
                (ev.due_ms - now_ms) as u64
            }
        })
    }

    /// Drain all events with `due_ms <= now_ms` in chronological order.
    pub fn pop_due(&mut self, now_ms: i64) -> Vec<ScheduledEvent> {
        let mut due = Vec::new();
        while let Some(Reverse(top)) = self.heap.peek() {
            if top.due_ms <= now_ms {
                due.push(self.heap.pop().unwrap().0);
            } else {
                break;
            }
        }
        due
    }

    pub fn len(&self) -> usize {
        self.heap.len()
    }

    pub fn is_empty(&self) -> bool {
        self.heap.is_empty()
    }
}

/// Quiet-hours range in minutes since midnight `[start_min, end_min)` (supports overnight wrap).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct QuietRange {
    pub start_min: u16,
    pub end_min: u16,
}

impl QuietRange {
    pub fn contains_minute(&self, minute_of_day: u16) -> bool {
        if self.start_min == self.end_min {
            return false;
        }
        if self.start_min < self.end_min {
            minute_of_day >= self.start_min && minute_of_day < self.end_min
        } else {
            // Overnight range e.g. 22:00..07:00
            minute_of_day >= self.start_min || minute_of_day < self.end_min
        }
    }
}

pub fn is_in_any_quiet_range(minute_of_day: u16, ranges: &[QuietRange]) -> bool {
    ranges.iter().any(|r| r.contains_minute(minute_of_day))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Simple deterministic xorshift64 PRNG so we need zero extra dev-dependencies.
    struct Rng(u64);
    impl Rng {
        fn next_u64(&mut self) -> u64 {
            let mut x = self.0;
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            self.0 = x;
            x
        }
        fn range(&mut self, max: u64) -> u64 {
            self.next_u64() % max
        }
    }

    /// 10,000-case randomized property test verifying that event-driven FocusSession
    /// interval math matches a 1-second tick-by-tick reference simulator with 0 drift.
    #[test]
    fn property_test_10000_focus_sessions_match_reference_ticks() {
        let mut rng = Rng(0xF10A_7B1A_2026_1224);

        for case in 0..10_000u64 {
            let prior = rng.range(3600);
            let mut now_ms: i64 = 1_700_000_000_000 + (rng.range(86_400) as i64) * 1000;
            let mut session = FocusSession::start(format!("task-{case}"), now_ms, prior);
            let mut ref_total_secs = prior;
            let mut ref_running = true;

            let steps = 3 + rng.range(12);
            for _ in 0..steps {
                let advance_secs = rng.range(600);
                now_ms += (advance_secs as i64) * 1000;
                if ref_running {
                    ref_total_secs += advance_secs;
                }

                // Check analytical live read matches reference
                assert_eq!(
                    session.elapsed_secs_at(now_ms),
                    ref_total_secs,
                    "live elapsed mismatch on case {case}"
                );

                match rng.range(3) {
                    0 => {
                        session.pause(now_ms);
                        ref_running = false;
                    }
                    1 => {
                        session.resume(now_ms);
                        ref_running = true;
                    }
                    _ => {
                        let flushed = session.rollover_at(now_ms);
                        if !ref_running {
                            assert_eq!(flushed, 0);
                        }
                    }
                }
            }

            session.pause(now_ms);
            assert_eq!(
                session.accumulated_secs, ref_total_secs,
                "final accumulated mismatch on case {case}"
            );
        }
    }

    #[test]
    fn next_event_scheduler_fires_in_exact_chronological_order() {
        let mut sched = NextEventScheduler::new();
        sched.schedule(5000, SchedulerEventKind::WebViewIdleReap);
        sched.schedule(1000, SchedulerEventKind::EdgePeekTimeout);
        sched.schedule(3000, SchedulerEventKind::PeriodicReminder);

        assert_eq!(sched.sleep_duration_ms(200), Some(800));
        assert!(sched.pop_due(999).is_empty());

        let due1 = sched.pop_due(1000);
        assert_eq!(due1.len(), 1);
        assert_eq!(due1[0].kind, SchedulerEventKind::EdgePeekTimeout);

        assert_eq!(sched.sleep_duration_ms(1000), Some(2000));
        let due2 = sched.pop_due(6000);
        assert_eq!(due2.len(), 2);
        assert_eq!(due2[0].kind, SchedulerEventKind::PeriodicReminder);
        assert_eq!(due2[1].kind, SchedulerEventKind::WebViewIdleReap);
        assert_eq!(sched.sleep_duration_ms(6000), None);
    }

    #[test]
    fn quiet_range_handles_daytime_and_overnight_wrap() {
        let daytime = QuietRange { start_min: 12 * 60, end_min: 14 * 60 };
        assert!(daytime.contains_minute(12 * 60));
        assert!(daytime.contains_minute(13 * 60 + 59));
        assert!(!daytime.contains_minute(14 * 60));

        let overnight = QuietRange { start_min: 22 * 60, end_min: 7 * 60 };
        assert!(overnight.contains_minute(23 * 60));
        assert!(overnight.contains_minute(0));
        assert!(overnight.contains_minute(6 * 60 + 59));
        assert!(!overnight.contains_minute(7 * 60));
        assert!(!overnight.contains_minute(12 * 60));
    }
}
