#!/usr/bin/env python3
"""
Deterministic synthetic benchmark database generator for FloatPlan (T0.2).
Matches the exact SQLite schema in src-tauri/src/db.rs:
  - 10,000 tasks (50 recurring, mix of pending/completed/abandoned across 365 days + today + next 7 days)
  - 30,000 subtasks (3 per task)
  - 365 days of daily_focus_logs
  - Default settings row

Usage:
  python3 scripts/bench/seed_db.py --out /tmp/floatplan-bench-10k.db
"""

import argparse
import datetime
import json
import os
import random
import sqlite3
import uuid


SCHEMA_SQL = """
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tasks (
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

CREATE INDEX IF NOT EXISTS idx_tasks_scheduled_date ON tasks(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    title TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON subtasks(task_id);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_focus_logs (
    logical_date TEXT PRIMARY KEY,
    focused_sec INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);
"""


def seed_database(out_path: str, task_count: int = 10000, subtasks_per_task: int = 3, days: int = 365, seed: int = 20261225):
    if os.path.exists(out_path):
        os.remove(out_path)
    for suffix in ("-wal", "-shm"):
        if os.path.exists(out_path + suffix):
            os.remove(out_path + suffix)

    rng = random.Random(seed)
    conn = sqlite3.connect(out_path)
    conn.executescript(SCHEMA_SQL)

    today = datetime.date(2026, 12, 25)
    now_iso = "2026-12-25T08:00:00Z"
    priorities = ["P0", "P1", "P2", "P3"]
    recurrence_rules = [
        json.dumps({"freq": "daily", "time": "09:30"}),
        json.dumps({"freq": "weekdays", "time": "10:00"}),
        json.dumps({"freq": "weekly", "weekdays": [1, 3, 5], "time": "14:00"}),
    ]

    tasks_batch = []
    subtasks_batch = []

    for i in range(task_count):
        tid = str(uuid.UUID(int=rng.getrandbits(128), version=4))
        if i < 25:
            # Today's active tasks
            day_offset = 0
            status = "pending" if i < 18 else "completed"
        elif i < 65:
            # Upcoming 7 days
            day_offset = rng.randint(1, 7)
            status = "pending"
        elif i < 120:
            # Rollover pending tasks in past 14 days
            day_offset = -rng.randint(1, 14)
            status = "pending"
        else:
            day_offset = -rng.randint(1, days)
            r = rng.random()
            if r < 0.82:
                status = "completed"
            elif r < 0.94:
                status = "abandoned"
            else:
                status = "pending"

        sched_date = (today + datetime.timedelta(days=day_offset)).isoformat()
        priority = priorities[i % len(priorities)]
        estimated_min = rng.choice([15, 25, 30, 45, 60, 90])
        actual_sec = rng.randint(300, 5400) if status == "completed" else rng.randint(0, 1200)
        is_focused = 1 if i == 0 else 0
        focus_started_at = now_iso if is_focused else None
        completed_at = f"{sched_date}T17:30:00Z" if status == "completed" else None
        deleted_at = None if rng.random() > 0.02 else f"{sched_date}T18:00:00Z"
        recurrence = recurrence_rules[i % len(recurrence_rules)] if i < 50 else None

        tasks_batch.append((
            tid,
            f"Benchmark Task #{i + 1:05d} - 专注事项推进",
            priority,
            estimated_min,
            None,
            None,
            None,
            sched_date,
            status,
            is_focused,
            focus_started_at,
            "focusing",
            None,
            None,
            None,
            None,
            None,
            None,
            actual_sec,
            i % 100,
            f"{sched_date}T09:00:00Z",
            now_iso,
            completed_at,
            deleted_at,
            recurrence,
        ))

        for s in range(subtasks_per_task):
            sid = str(uuid.UUID(int=rng.getrandbits(128), version=4))
            subtasks_batch.append((
                sid,
                tid,
                f"Subtask {s + 1} for #{i + 1:05d}",
                1 if (status == "completed" or s == 0) else 0,
                s,
                f"{sched_date}T09:05:00Z",
            ))

    logs_batch = []
    for d in range(days):
        ld = (today - datetime.timedelta(days=d)).isoformat()
        focused_sec = rng.randint(1800, 21600)
        logs_batch.append((ld, focused_sec, now_iso))

    with conn:
        conn.executemany(
            """INSERT INTO tasks (
                id, title, priority, estimated_min, start_at, due_at, notes,
                scheduled_date, status, is_focused, focus_started_at, focus_state,
                attention_message, source_app, source_bundle_id, source_window_title,
                source_pid, source_cwd, actual_sec, manual_order, created_at, updated_at,
                completed_at, deleted_at, recurrence
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            tasks_batch,
        )
        conn.executemany(
            """INSERT INTO subtasks (id, task_id, title, completed, sort_order, created_at)
               VALUES (?,?,?,?,?,?)""",
            subtasks_batch,
        )
        conn.executemany(
            """INSERT INTO daily_focus_logs (logical_date, focused_sec, updated_at)
               VALUES (?,?,?)""",
            logs_batch,
        )
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_settings', ?)",
            (json.dumps({"language": "zh-CN", "windowMode": "capsule", "rolloverHour": 4}),),
        )

    conn.execute("ANALYZE;")
    conn.close()
    print(f"Seeded {out_path}: {task_count} tasks, {task_count * subtasks_per_task} subtasks, {days} daily_focus_logs")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="/tmp/floatplan-bench-10k.db")
    parser.add_argument("--tasks", type=int, default=10000)
    parser.add_argument("--subtasks-per-task", type=int, default=3)
    parser.add_argument("--days", type=int, default=365)
    parser.add_argument("--seed", type=int, default=20261225)
    args = parser.parse_args()
    seed_database(args.out, args.tasks, args.subtasks_per_task, args.days, args.seed)
