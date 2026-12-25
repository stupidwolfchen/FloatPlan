//! `floatplan-core`: Pure-Rust Route B Dual-Plane Core Engine.
//!
//! Zero GUI / WebView dependencies. Compiles and tests natively on Linux, macOS, and Windows.
//! Modules:
//! - [`storage`]: SQLite WAL PRAGMA factory, separated writer/reader pool, covering indexes, targeted subtask loading, and `PRAGMA data_version` backup gating.
//! - [`hot_store`]: In-memory CQRS HotStore with monotonic `state_rev` and sub-millisecond `get_panel_bootstrap(since_rev)`.
//! - [`scheduler`]: Event-driven focus session interval math and `NextEventScheduler` min-heap (zero 1Hz polling).
//! - [`ipc`]: Length-prefixed Unix Domain Socket / Named Pipe IPC framing with offline SQLite WAL fallback.
//! - [`capsule`]: Compile-time shared theme tokens, `CapsuleViewModel` dirty-flag gating, `CapsuleEngineMode` feature flag + circuit breaker, and `WebViewLifecycleManager` idle TTL state machine.

pub mod capsule;
pub mod hot_store;
pub mod ipc;
pub mod scheduler;
pub mod storage;
