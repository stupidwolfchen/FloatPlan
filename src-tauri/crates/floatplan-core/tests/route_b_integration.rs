//! Route B Integration, Concurrency, Boundary & Fault-Injection Test Suite.

use floatplan_core::capsule::{
    ActiveOperationGuards, CapsuleDirtyGuard, CapsuleEngineMode, CapsuleViewModel,
    WebViewLifecycleManager, WebViewLifecycleState,
};
use floatplan_core::hot_store::{BootstrapResponse, HotStore};
use floatplan_core::ipc::{read_frame, write_frame, IpcRequest, MAX_IPC_FRAME_BYTES};
use floatplan_core::scheduler::{FocusEngine, NextEventScheduler, SchedulerEventKind};
use floatplan_core::storage::{
    apply_route_b_pragmas, ensure_route_b_indexes, load_subtasks_for_task_ids, StoragePool,
};
use rusqlite::Connection;
use std::io::Cursor;
use std::path::PathBuf;
use std::sync::{Arc, Barrier};
use std::thread;

fn create_temp_db(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!("floatplan-it-{name}-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(format!("{}-wal", path.display()));
    let _ = std::fs::remove_file(format!("{}-shm", path.display()));

    let conn = Connection::open(&path).expect("open temp db");
    apply_route_b_pragmas(&conn).expect("apply pragmas");
    conn.execute_batch(
        "
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            priority TEXT NOT NULL DEFAULT 'P2',
            estimated_min INTEGER,
            start_at TEXT,
            due_at TEXT,
            notes TEXT,
            scheduled_date TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            is_focused INTEGER NOT NULL DEFAULT 0,
            focus_started_at TEXT,
            focus_state TEXT NOT NULL DEFAULT 'focusing',
            attention_message TEXT,
            source_app TEXT,
            source_bundle_id TEXT,
            source_window_title TEXT,
            source_pid INTEGER,
            source_cwd TEXT,
            actual_sec INTEGER NOT NULL DEFAULT 0,
            manual_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            completed_at TEXT,
            deleted_at TEXT,
            recurrence TEXT
        );
        CREATE TABLE subtasks (
            id TEXT PRIMARY KEY,
            task_id TEXT NOT NULL,
            title TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE daily_focus_logs (
            logical_date TEXT PRIMARY KEY,
            focused_sec INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        );
        ",
    )
    .expect("create schema");
    ensure_route_b_indexes(&conn).expect("ensure indexes");
    path
}

fn cleanup_temp_db(path: &PathBuf) {
    let _ = std::fs::remove_file(path);
    let _ = std::fs::remove_file(format!("{}-wal", path.display()));
    let _ = std::fs::remove_file(format!("{}-shm", path.display()));
}

#[test]
fn wal_concurrent_8_readers_1_writer_zero_busy_errors() {
    let db_path = create_temp_db("concurrent_rw");
    let pool = Arc::new(StoragePool::open(&db_path, 4).expect("open pool"));

    // Seed initial 100 tasks
    pool.with_writer(|conn| {
        let tx = conn.transaction()?;
        for i in 0..100 {
            tx.execute(
                "INSERT INTO tasks (id, title, scheduled_date, status, manual_order, created_at, updated_at)
                 VALUES (?1, ?2, '2026-12-25', 'pending', ?3, '2026-12-25T00:00:00Z', '2026-12-25T00:00:00Z')",
                rusqlite::params![format!("t-{i}"), format!("Task {i}"), i],
            )?;
        }
        tx.commit()
    })
    .expect("seed initial tasks");

    let barrier = Arc::new(Barrier::new(9));
    let mut handles = Vec::new();

    // 1 writer thread doing 60 rapid mutations
    {
        let pool = Arc::clone(&pool);
        let barrier = Arc::clone(&barrier);
        handles.push(thread::spawn(move || {
            barrier.wait();
            for i in 100..160 {
                pool.with_writer(|conn| {
                    conn.execute(
                        "INSERT INTO tasks (id, title, scheduled_date, status, manual_order, created_at, updated_at)
                         VALUES (?1, ?2, '2026-12-25', 'pending', ?3, '2026-12-25T00:00:00Z', '2026-12-25T00:00:00Z')",
                        rusqlite::params![format!("t-{i}"), format!("Concurrent Task {i}"), i],
                    )?;
                    Ok(())
                })
                .expect("concurrent writer insert must succeed without SQLITE_BUSY");
            }
        }));
    }

    // 8 reader threads hammering snapshots & calendar queries simultaneously
    for _ in 0..8 {
        let pool = Arc::clone(&pool);
        let barrier = Arc::clone(&barrier);
        handles.push(thread::spawn(move || {
            barrier.wait();
            for _ in 0..40 {
                let snap = pool
                    .load_today_snapshot("2026-12-25")
                    .expect("concurrent snapshot read must succeed");
                assert!(snap.tasks.len() >= 100);
                let cal = pool
                    .load_calendar_range("2026-12-20", "2026-12-30")
                    .expect("concurrent calendar read must succeed");
                assert!(cal.len() >= 100);
            }
        }));
    }

    for h in handles {
        h.join().expect("thread panicked");
    }

    let final_snap = pool.load_today_snapshot("2026-12-25").expect("final snap");
    assert_eq!(final_snap.tasks.len(), 160);
    cleanup_temp_db(&db_path);
}

#[test]
fn chunked_subtask_loader_handles_over_1250_task_ids_across_3_batches() {
    let db_path = create_temp_db("chunked_1250");
    let conn = Connection::open(&db_path).expect("open");

    let tx = conn.unchecked_transaction().expect("tx");
    let mut ids = Vec::with_capacity(1250);
    for i in 0..1250 {
        let tid = format!("task-{i:04}");
        tx.execute(
            "INSERT INTO tasks (id, title, scheduled_date, status, manual_order, created_at, updated_at)
             VALUES (?1, 'T', '2026-12-25', 'pending', ?2, '2026-12-25T00:00:00Z', '2026-12-25T00:00:00Z')",
            rusqlite::params![tid, i],
        )
        .expect("insert task");
        for s in 0..2 {
            tx.execute(
                "INSERT INTO subtasks (id, task_id, title, completed, sort_order, created_at)
                 VALUES (?1, ?2, ?3, 0, ?4, '2026-12-25T00:00:00Z')",
                rusqlite::params![format!("sub-{i:04}-{s}"), tid, format!("Sub {s}"), s],
            )
            .expect("insert subtask");
        }
        ids.push(tid);
    }
    tx.commit().expect("commit");

    let id_refs: Vec<&str> = ids.iter().map(|s| s.as_str()).collect();
    let map = load_subtasks_for_task_ids(&conn, &id_refs).expect("load 1250 tasks subtasks");
    assert_eq!(map.len(), 1250);
    for tid in &ids {
        let subs = map.get(tid).expect("missing task subtasks");
        assert_eq!(subs.len(), 2);
        assert_eq!(subs[0].sort_order, 0);
        assert_eq!(subs[1].sort_order, 1);
    }
    cleanup_temp_db(&db_path);
}

#[test]
fn hot_store_automatically_invalidates_on_midnight_logical_day_rollover() {
    let db_path = create_temp_db("hotstore_rollover");
    let pool = StoragePool::open(&db_path, 2).expect("open pool");
    pool.with_writer(|conn| {
        conn.execute(
            "INSERT INTO tasks (id, title, scheduled_date, status, manual_order, created_at, updated_at)
             VALUES ('d1', 'Day 1', '2026-12-25', 'completed', 0, '2026-12-25T00:00:00Z', '2026-12-25T00:00:00Z')",
            [],
        )?;
        conn.execute(
            "INSERT INTO tasks (id, title, scheduled_date, status, manual_order, created_at, updated_at)
             VALUES ('d2', 'Day 2', '2026-12-26', 'pending', 0, '2026-12-26T00:00:00Z', '2026-12-26T00:00:00Z')",
            [],
        )?;
        Ok(())
    })
    .expect("seed");

    let store = HotStore::new();
    let r1 = store.get_panel_bootstrap(&pool, "2026-12-25", None).expect("day1");
    let rev1 = match r1 {
        BootstrapResponse::Full { state_rev, snapshot } => {
            assert_eq!(snapshot.tasks.len(), 1);
            assert_eq!(snapshot.tasks[0].id, "d1");
            state_rev
        }
        _ => panic!("expected full"),
    };

    // Same day + same rev -> Unchanged
    assert_eq!(
        store.get_panel_bootstrap(&pool, "2026-12-25", Some(rev1)).unwrap(),
        BootstrapResponse::Unchanged { state_rev: rev1 }
    );

    // Next logical day even with old rev -> must return Full with Day 2 tasks and bumped rev
    let r2 = store.get_panel_bootstrap(&pool, "2026-12-26", Some(rev1)).expect("day2");
    match r2 {
        BootstrapResponse::Full { state_rev, snapshot } => {
            assert!(state_rev > rev1);
            assert_eq!(snapshot.logical_today, "2026-12-26");
            assert_eq!(snapshot.tasks.len(), 1);
            assert_eq!(snapshot.tasks[0].id, "d2");
        }
        _ => panic!("expected Full on logical day rollover"),
    }

    cleanup_temp_db(&db_path);
}

#[test]
fn ipc_frame_rejects_zero_oversized_and_truncated_payloads_safely() {
    // 1. Zero-length frame
    let mut zero_buf = Cursor::new(0u32.to_be_bytes().to_vec());
    assert!(read_frame::<_, IpcRequest>(&mut zero_buf).is_err());

    // 2. Oversized frame (> 4 MiB)
    let oversized_len = ((MAX_IPC_FRAME_BYTES + 1) as u32).to_be_bytes().to_vec();
    let mut over_buf = Cursor::new(oversized_len);
    assert!(read_frame::<_, IpcRequest>(&mut over_buf).is_err());

    // 3. Truncated body
    let mut trunc = Vec::new();
    trunc.extend_from_slice(&100u32.to_be_bytes());
    trunc.extend_from_slice(b"{\"id\":\"partial\"");
    let mut trunc_buf = Cursor::new(trunc);
    assert!(read_frame::<_, IpcRequest>(&mut trunc_buf).is_err());

    // 4. Valid roundtrip
    let req = IpcRequest {
        id: "ok-1".to_string(),
        method: "summary".to_string(),
        params: serde_json::json!({"today": "2026-12-25"}),
    };
    let mut wire = Vec::new();
    write_frame(&mut wire, &req).expect("write");
    let mut reader = Cursor::new(wire);
    let decoded: IpcRequest = read_frame(&mut reader).expect("read");
    assert_eq!(decoded, req);
}

#[test]
fn parallel_focus_engine_5_tasks_rollover_and_shutdown_flush() {
    let mut engine = FocusEngine::new();
    let t0 = 1_700_000_000_000i64;
    for i in 0..5 {
        engine.start_task(format!("p-{i}"), t0 + i * 10_000, (i as u64) * 60);
    }
    assert_eq!(engine.active_count(), 5);

    // Rollover 5 minutes after t0 while keeping all 5 running
    let t_rollover = t0 + 300_000;
    let flushed = engine.flush_all_at(t_rollover, true);
    assert_eq!(flushed.len(), 5);
    assert_eq!(engine.active_count(), 5);

    // Shutdown 60s later pauses all 5
    let t_shutdown = t_rollover + 60_000;
    let shutdown_flushed = engine.flush_all_at(t_shutdown, false);
    assert_eq!(shutdown_flushed.len(), 5);
    assert_eq!(engine.active_count(), 0);
    // Task p-0 started at t0 with prior 0 -> total 360s
    assert_eq!(engine.elapsed_secs("p-0", t_shutdown + 999_000), Some(360));
}

#[test]
fn capsule_lifecycle_and_scheduler_end_to_end_reap_flow() {
    let mut mgr = WebViewLifecycleManager::new(180);
    let mut sched = NextEventScheduler::new();
    let mut guard = CapsuleDirtyGuard::new();

    assert!(mgr.request_show());
    mgr.mark_spawned_visible();
    assert_eq!(mgr.state(), WebViewLifecycleState::Visible);

    // Hide panel at t=10_000 -> schedules reap at t=190_000
    let reap_due = mgr.mark_hidden(10_000);
    sched.schedule(reap_due, SchedulerEventKind::WebViewIdleReap);
    assert_eq!(sched.sleep_duration_ms(10_000), Some(180_000));

    // While hidden, capsule renders only on actual state delta
    let vm = CapsuleViewModel {
        title: "Parallel Focus".to_string(),
        status: "pending".to_string(),
        priority: "P1".to_string(),
        elapsed_secs: 42,
        estimated_secs: Some(1500),
        progress_ratio: 0.028,
        active_focus_count: 1,
        pending_count: 3,
        theme_preset: "mist".to_string(),
        theme_mode: "dark".to_string(),
        size_tier: "compact".to_string(),
        edge_peek_active: false,
        quiet_mode_active: false,
    };
    assert!(guard.should_render(&vm));
    assert!(!guard.should_render(&vm));

    // At t=190_000, scheduler fires WebViewIdleReap -> WebView destroyed
    let due = sched.pop_due(190_000);
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].kind, SchedulerEventKind::WebViewIdleReap);
    mgr.set_guards(ActiveOperationGuards::default());
    assert!(mgr.try_reap_idle(190_000));
    assert_eq!(mgr.state(), WebViewLifecycleState::Destroyed);

    // Circuit breaker check
    let (mode, _) = CapsuleEngineMode::with_circuit_breaker(CapsuleEngineMode::WebView, false);
    assert_eq!(mode, CapsuleEngineMode::WebView);
}
