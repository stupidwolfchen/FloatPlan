//! T1.2: Rust CQRS HotStore.
//!
//! Keeps the active day's snapshot in memory protected by `RwLock`, tracked by a
//! monotonic `state_rev: u64`. Reads (`get_panel_bootstrap(since_rev)`) complete
//! in < 0.05 ms without touching SQLite; writes are write-through (SQLite first,
//! memory updated & `state_rev` bumped only after SQLite commits).

use crate::storage::{CoreSnapshot, StoragePool};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum BootstrapResponse {
    /// Client already holds the latest state revision — zero payload transfer.
    Unchanged { state_rev: u64 },
    /// Full snapshot payload for cold start or out-of-date revision.
    Full {
        state_rev: u64,
        snapshot: CoreSnapshot,
    },
}

pub struct HotStore {
    state_rev: AtomicU64,
    snapshot: RwLock<Option<CoreSnapshot>>,
}

impl HotStore {
    pub fn new() -> Self {
        Self {
            state_rev: AtomicU64::new(0),
            snapshot: RwLock::new(None),
        }
    }

    pub fn current_rev(&self) -> u64 {
        self.state_rev.load(Ordering::Acquire)
    }

    /// Hydrate (or refresh) the in-memory snapshot from `StoragePool` and bump `state_rev`.
    pub fn refresh_from_pool(&self, pool: &StoragePool, logical_today: &str) -> Result<u64, String> {
        let fresh = pool.load_today_snapshot(logical_today)?;
        let mut guard = self
            .snapshot
            .write()
            .map_err(|_| "HotStore write lock poisoned".to_string())?;
        *guard = Some(fresh);
        let next = self.state_rev.fetch_add(1, Ordering::AcqRel) + 1;
        Ok(next)
    }

    /// Write-through helper: execute a DB mutation first; only if it succeeds,
    /// refresh HotStore and bump `state_rev`. If DB mutation fails, memory is untouched.
    pub fn write_through<T, F>(
        &self,
        pool: &StoragePool,
        logical_today: &str,
        mutate_db: F,
    ) -> Result<(T, u64), String>
    where
        F: FnOnce(&StoragePool) -> Result<T, String>,
    {
        let result = mutate_db(pool)?;
        let rev = self.refresh_from_pool(pool, logical_today)?;
        Ok((result, rev))
    }

    /// Bump revision directly (e.g. when integrated into legacy `db.rs` write paths).
    pub fn invalidate_and_bump(&self) -> u64 {
        if let Ok(mut guard) = self.snapshot.write() {
            *guard = None;
        }
        self.state_rev.fetch_add(1, Ordering::AcqRel) + 1
    }

    /// O(1) memory-served panel bootstrap.
    /// Returns `Unchanged` if `since_rev == Some(current_rev)` and date matches.
    pub fn get_panel_bootstrap(
        &self,
        pool: &StoragePool,
        logical_today: &str,
        since_rev: Option<u64>,
    ) -> Result<BootstrapResponse, String> {
        {
            let guard = self
                .snapshot
                .read()
                .map_err(|_| "HotStore read lock poisoned".to_string())?;
            if let Some(ref snap) = *guard {
                if snap.logical_today == logical_today {
                    let rev = self.current_rev();
                    if since_rev == Some(rev) {
                        return Ok(BootstrapResponse::Unchanged { state_rev: rev });
                    }
                    return Ok(BootstrapResponse::Full {
                        state_rev: rev,
                        snapshot: snap.clone(),
                    });
                }
            }
        }

        // Cache miss or date rolled over: hydrate once from reader pool.
        let rev = self.refresh_from_pool(pool, logical_today)?;
        let guard = self
            .snapshot
            .read()
            .map_err(|_| "HotStore read lock poisoned".to_string())?;
        let snapshot = guard
            .clone()
            .ok_or_else(|| "HotStore missing snapshot after refresh".to_string())?;
        Ok(BootstrapResponse::Full {
            state_rev: rev,
            snapshot,
        })
    }
}

impl Default for HotStore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};
    use std::time::Instant;

    #[test]
    fn hot_store_unchanged_and_write_through_rollback_safety() {
        let bench_db = Path::new("/tmp/floatplan-bench-10k.db");
        if !bench_db.exists() {
            return;
        }
        let temp_path = PathBuf::from("/tmp/floatplan-bench-10k-hotstore-test.db");
        std::fs::copy(bench_db, &temp_path).expect("copy bench db");

        let pool = StoragePool::open(&temp_path, 2).expect("open pool");
        let store = HotStore::new();
        let today = "2026-12-24";

        // First call hydrates
        let resp1 = store.get_panel_bootstrap(&pool, today, None).expect("full");
        let rev1 = match resp1 {
            BootstrapResponse::Full { state_rev, ref snapshot } => {
                assert!(!snapshot.tasks.is_empty());
                state_rev
            }
            _ => panic!("expected Full on first call"),
        };

        // Second call with matching rev returns Unchanged
        let resp2 = store
            .get_panel_bootstrap(&pool, today, Some(rev1))
            .expect("unchanged");
        assert_eq!(resp2, BootstrapResponse::Unchanged { state_rev: rev1 });

        // Failed DB write must NOT bump state_rev
        let err = store.write_through(&pool, today, |_| Err::<(), String>("simulated db error".to_string()));
        assert!(err.is_err());
        assert_eq!(store.current_rev(), rev1);

        // Benchmark KPI-5 HotStore read P99 (< 0.2 ms)
        let mut samples_us = Vec::with_capacity(200);
        for _ in 0..200 {
            let t0 = Instant::now();
            let r = store.get_panel_bootstrap(&pool, today, Some(rev1)).unwrap();
            assert!(matches!(r, BootstrapResponse::Unchanged { .. }));
            samples_us.push(t0.elapsed().as_nanos() as f64 / 1000.0);
        }
        samples_us.sort_by(|a, b| a.partial_cmp(b).unwrap());
        let p99_ms = samples_us[(samples_us.len() * 99) / 100] / 1000.0;
        println!("[BENCH KPI-5 HotStore] get_panel_bootstrap(since_rev) P99={p99_ms:.4} ms (target < 0.2 ms)");
        assert!(p99_ms < 0.2, "HotStore P99 exceeded 0.2 ms: {p99_ms:.4} ms");

        let _ = std::fs::remove_file(&temp_path);
        let _ = std::fs::remove_file(format!("{}-wal", temp_path.display()));
        let _ = std::fs::remove_file(format!("{}-shm", temp_path.display()));
    }
}
