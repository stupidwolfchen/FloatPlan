//! T1.1: SQLite WAL storage engine optimizations.
//!
//! - Unified PRAGMA factory: WAL, synchronous=NORMAL, foreign_keys=ON,
//!   temp_store=MEMORY, mmap_size=64MB, cache_size=-16MB, busy_timeout=5000ms.
//! - Separated 1-writer + read-only connection pool so concurrent reads never
//!   stall behind writes.
//! - Idempotent composite covering indexes eliminating `SCAN subtasks` and
//!   `USE TEMP B-TREE FOR ORDER BY`.
//! - Targeted `load_subtasks_for_task_ids` using `prepare_cached` instead of
//!   loading all subtasks across the entire database on every snapshot.
//! - `PRAGMA data_version` backup gate skipping redundant daily backups when
//!   the database has not changed.

use rusqlite::{params_from_iter, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

/// Exact PRAGMA statement block applied to every FloatPlan SQLite connection.
pub const ROUTE_B_PRAGMAS: &str = "
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA temp_store = MEMORY;
    PRAGMA mmap_size = 67108864;
    PRAGMA cache_size = -16384;
    PRAGMA busy_timeout = 5000;
";

/// Idempotent composite covering indexes matching `src-tauri/src/db.rs` exact schema.
pub const ROUTE_B_INDEXES_SQL: &str = "
    CREATE INDEX IF NOT EXISTS idx_tasks_active_sched
        ON tasks(deleted_at, scheduled_date, status, manual_order, created_at);
    CREATE INDEX IF NOT EXISTS idx_tasks_status_sched
        ON tasks(status, scheduled_date, completed_at);
    DROP INDEX IF EXISTS idx_subtasks_task_id;
    CREATE INDEX IF NOT EXISTS idx_subtasks_task_order
        ON subtasks(task_id, sort_order, created_at);
    CREATE INDEX IF NOT EXISTS idx_daily_focus_date_sec
        ON daily_focus_logs(logical_date, focused_sec);
";

/// Apply the full Route B PRAGMA suite to an open SQLite connection.
pub fn apply_route_b_pragmas(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(ROUTE_B_PRAGMAS)
}

/// Apply idempotent Route B covering indexes to an existing schema.
pub fn ensure_route_b_indexes(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(ROUTE_B_INDEXES_SQL)
}

/// Query current `PRAGMA data_version` for change-gated backup decisions.
pub fn query_data_version(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row("PRAGMA data_version", [], |row| row.get(0))
}

/// Returns true only when `data_version` changed since `last_backed_up_version`.
pub fn should_run_backup(last_backed_up_version: Option<i64>, current_version: i64) -> bool {
    match last_backed_up_version {
        None => true,
        Some(prev) => prev != current_version,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CoreSubtask {
    pub id: String,
    pub task_id: String,
    pub title: String,
    pub completed: bool,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CoreTaskSummary {
    pub id: String,
    pub title: String,
    pub status: String,
    pub priority: String,
    pub scheduled_date: String,
    pub is_focused: bool,
    pub actual_sec: i64,
    pub estimated_min: Option<i64>,
    pub manual_order: i64,
    pub created_at: String,
    pub subtasks: Vec<CoreSubtask>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CoreSnapshot {
    pub logical_today: String,
    pub tasks: Vec<CoreTaskSummary>,
    pub active_focus_task_ids: Vec<String>,
}

/// Separated 1-writer + N-reader SQLite WAL storage pool.
pub struct StoragePool {
    db_path: PathBuf,
    writer: Mutex<Connection>,
    readers: Vec<Mutex<Connection>>,
    rr_cursor: AtomicUsize,
}

impl StoragePool {
    /// Open an existing FloatPlan SQLite database with 1 writer and `reader_count` read-only connections.
    pub fn open(db_path: impl AsRef<Path>, reader_count: usize) -> Result<Self, String> {
        let db_path = db_path.as_ref().to_path_buf();
        let writer = Connection::open(&db_path).map_err(|e| format!("open writer failed: {e}"))?;
        apply_route_b_pragmas(&writer).map_err(|e| format!("apply writer pragmas failed: {e}"))?;
        ensure_route_b_indexes(&writer).map_err(|e| format!("ensure indexes failed: {e}"))?;

        let count = reader_count.clamp(1, 4);
        let mut readers = Vec::with_capacity(count);
        for _ in 0..count {
            let reader = Connection::open_with_flags(
                &db_path,
                OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
            )
            .map_err(|e| format!("open reader failed: {e}"))?;
            reader
                .execute_batch(
                    "PRAGMA query_only = ON;
                     PRAGMA temp_store = MEMORY;
                     PRAGMA mmap_size = 67108864;
                     PRAGMA cache_size = -16384;
                     PRAGMA busy_timeout = 5000;",
                )
                .map_err(|e| format!("apply reader pragmas failed: {e}"))?;
            readers.push(Mutex::new(reader));
        }

        Ok(Self {
            db_path,
            writer: Mutex::new(writer),
            readers,
            rr_cursor: AtomicUsize::new(0),
        })
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub fn with_reader<T, F>(&self, f: F) -> Result<T, String>
    where
        F: FnOnce(&Connection) -> rusqlite::Result<T>,
    {
        let idx = self.rr_cursor.fetch_add(1, Ordering::Relaxed) % self.readers.len();
        let guard = self.readers[idx]
            .lock()
            .map_err(|_| "reader mutex poisoned".to_string())?;
        f(&guard).map_err(|e| e.to_string())
    }

    pub fn with_writer<T, F>(&self, f: F) -> Result<T, String>
    where
        F: FnOnce(&mut Connection) -> rusqlite::Result<T>,
    {
        let mut guard = self
            .writer
            .lock()
            .map_err(|_| "writer mutex poisoned".to_string())?;
        f(&mut guard).map_err(|e| e.to_string())
    }

    /// Targeted snapshot query using covering indexes and batched subtask loading.
    /// Never scans the entire `subtasks` table.
    pub fn load_today_snapshot(&self, logical_today: &str) -> Result<CoreSnapshot, String> {
        self.with_reader(|conn| load_today_snapshot_on_conn(conn, logical_today))
    }

    /// 30-day focus aggregation using `idx_daily_focus_date_sec`.
    pub fn load_trajectory_30d(
        &self,
        start_date: &str,
        end_date: &str,
    ) -> Result<Vec<(String, i64)>, String> {
        self.with_reader(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT logical_date, focused_sec
                 FROM daily_focus_logs
                 WHERE logical_date >= ?1 AND logical_date <= ?2
                 ORDER BY logical_date ASC",
            )?;
            let rows = stmt
                .query_map([start_date, end_date], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            Ok(rows)
        })
    }

    /// Calendar range query using `idx_tasks_active_sched`.
    pub fn load_calendar_range(
        &self,
        start_date: &str,
        end_date: &str,
    ) -> Result<Vec<CoreTaskSummary>, String> {
        self.with_reader(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT id, title, status, priority, scheduled_date, is_focused,
                        actual_sec, estimated_min, manual_order, created_at
                 FROM tasks
                 WHERE deleted_at IS NULL
                   AND scheduled_date >= ?1
                   AND scheduled_date <= ?2
                 ORDER BY scheduled_date ASC, manual_order ASC, created_at ASC",
            )?;
            let mut tasks: Vec<CoreTaskSummary> = stmt
                .query_map([start_date, end_date], |row| {
                    Ok(CoreTaskSummary {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        status: row.get(2)?,
                        priority: row.get(3)?,
                        scheduled_date: row.get(4)?,
                        is_focused: row.get::<_, i64>(5)? != 0,
                        actual_sec: row.get(6)?,
                        estimated_min: row.get(7)?,
                        manual_order: row.get(8)?,
                        created_at: row.get(9)?,
                        subtasks: Vec::new(),
                    })
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let ids: Vec<&str> = tasks.iter().map(|t| t.id.as_str()).collect();
            let mut subtask_map = load_subtasks_for_task_ids(conn, &ids)?;
            for task in &mut tasks {
                if let Some(subs) = subtask_map.remove(&task.id) {
                    task.subtasks = subs;
                }
            }
            Ok(tasks)
        })
    }
}

/// Load subtasks ONLY for the specified `task_ids` (chunked at 500 to stay well under SQLite variable limits).
/// Uses `idx_subtasks_task_order(task_id, sort_order, created_at)` — zero full-table scan.
pub fn load_subtasks_for_task_ids(
    conn: &Connection,
    task_ids: &[&str],
) -> rusqlite::Result<HashMap<String, Vec<CoreSubtask>>> {
    let mut map: HashMap<String, Vec<CoreSubtask>> = HashMap::new();
    if task_ids.is_empty() {
        return Ok(map);
    }

    for chunk in task_ids.chunks(500) {
        let placeholders = vec!["?"; chunk.len()].join(",");
        let sql = format!(
            "SELECT id, task_id, title, completed, sort_order, created_at
             FROM subtasks
             WHERE task_id IN ({placeholders})
             ORDER BY task_id ASC, sort_order ASC, created_at ASC"
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(chunk.iter()), |row| {
            Ok(CoreSubtask {
                id: row.get(0)?,
                task_id: row.get(1)?,
                title: row.get(2)?,
                completed: row.get::<_, i64>(3)? != 0,
                sort_order: row.get(4)?,
                created_at: row.get(5)?,
            })
        })?;
        for row in rows {
            let sub = row?;
            map.entry(sub.task_id.clone()).or_default().push(sub);
        }
    }

    Ok(map)
}

/// Execute the optimized today + overdue snapshot query on any connection.
pub fn load_today_snapshot_on_conn(
    conn: &Connection,
    logical_today: &str,
) -> rusqlite::Result<CoreSnapshot> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, title, status, priority, scheduled_date, is_focused,
                actual_sec, estimated_min, manual_order, created_at
         FROM tasks
         WHERE deleted_at IS NULL
           AND (
             scheduled_date = ?1
             OR (scheduled_date < ?1 AND status = 'pending')
           )
         ORDER BY scheduled_date ASC, manual_order ASC, created_at ASC",
    )?;

    let mut tasks: Vec<CoreTaskSummary> = stmt
        .query_map([logical_today], |row| {
            Ok(CoreTaskSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                status: row.get(2)?,
                priority: row.get(3)?,
                scheduled_date: row.get(4)?,
                is_focused: row.get::<_, i64>(5)? != 0,
                actual_sec: row.get(6)?,
                estimated_min: row.get(7)?,
                manual_order: row.get(8)?,
                created_at: row.get(9)?,
                subtasks: Vec::new(),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let ids: Vec<&str> = tasks.iter().map(|t| t.id.as_str()).collect();
    let mut subtask_map = load_subtasks_for_task_ids(conn, &ids)?;
    let mut active_focus_task_ids = Vec::new();
    for task in &mut tasks {
        if task.is_focused && task.status == "pending" {
            active_focus_task_ids.push(task.id.clone());
        }
        if let Some(subs) = subtask_map.remove(&task.id) {
            task.subtasks = subs;
        }
    }

    Ok(CoreSnapshot {
        logical_today: logical_today.to_string(),
        tasks,
        active_focus_task_ids,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn data_version_backup_gate_works() {
        assert!(should_run_backup(None, 1));
        assert!(!should_run_backup(Some(5), 5));
        assert!(should_run_backup(Some(5), 6));
    }

    #[test]
    fn bench_10k_db_route_b_storage_meets_kpi5() {
        let bench_db = Path::new("/tmp/floatplan-bench-10k.db");
        if !bench_db.exists() {
            return;
        }
        let temp_path = PathBuf::from("/tmp/floatplan-bench-10k-route-b-test.db");
        std::fs::copy(bench_db, &temp_path).expect("copy bench db");

        let pool = StoragePool::open(&temp_path, 2).expect("open StoragePool");
        let today = "2026-12-24";

        // Warmup
        let snap = pool.load_today_snapshot(today).expect("warmup snapshot");
        assert!(!snap.tasks.is_empty(), "snapshot should return active tasks");

        // Verify EXPLAIN QUERY PLAN uses covering index for subtasks
        let plan: String = pool
            .with_reader(|conn| {
                let mut stmt = conn.prepare(
                    "EXPLAIN QUERY PLAN
                     SELECT id, task_id, title, completed, sort_order, created_at
                     FROM subtasks
                     WHERE task_id IN ('t1', 't2')
                     ORDER BY task_id ASC, sort_order ASC, created_at ASC",
                )?;
                let lines: Vec<String> = stmt
                    .query_map([], |r| r.get::<_, String>(3))?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                Ok(lines.join(" | "))
            })
            .expect("explain query plan");
        assert!(
            plan.contains("idx_subtasks_task_order"),
            "expected idx_subtasks_task_order in plan, got: {plan}"
        );
        assert!(
            !plan.contains("SCAN subtasks"),
            "must not full-scan subtasks, got: {plan}"
        );

        let mut samples_us = Vec::with_capacity(50);
        for _ in 0..50 {
            let t0 = Instant::now();
            let s = pool.load_today_snapshot(today).expect("snapshot");
            assert_eq!(s.tasks.len(), snap.tasks.len());
            samples_us.push(t0.elapsed().as_micros() as f64);
        }
        samples_us.sort_by(|a, b| a.partial_cmp(b).unwrap());
        let p50_ms = samples_us[samples_us.len() / 2] / 1000.0;
        let p99_ms = samples_us[(samples_us.len() * 99) / 100] / 1000.0;
        println!(
            "[BENCH KPI-5 SQLite] 10k tasks / 30k subtasks -> today_snapshot ({} tasks): P50={:.3} ms, P99={:.3} ms (Baseline P99 was 48.225 ms)",
            snap.tasks.len(),
            p50_ms,
            p99_ms
        );
        assert!(
            p99_ms < 10.0,
            "SQLite optimized snapshot P99 too slow: {p99_ms:.3} ms"
        );

        let _ = std::fs::remove_file(&temp_path);
        let _ = std::fs::remove_file(format!("{}-wal", temp_path.display()));
        let _ = std::fs::remove_file(format!("{}-shm", temp_path.display()));
    }
}
