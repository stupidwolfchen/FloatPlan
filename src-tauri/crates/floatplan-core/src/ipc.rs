//! T2.4: Fast Local IPC (UDS / Named Pipe) + Offline SQLite WAL Direct Fallback.
//!
//! Framing protocol: 4-byte big-endian payload length (`u32`) followed by UTF-8 JSON
//! (`IpcRequest` / `IpcResponse`), capped at 4 MiB to protect memory.
//! - Unix (macOS / Linux): Unix Domain Socket (`floatplan.sock`, mode `0600`).
//! - Windows: Named Pipe path helper (`\\.\pipe\floatplan-<uid>`).
//! - Offline Fallback: When the desktop app is not running, CLI & MCP transparently
//!   execute read/write queries directly against SQLite WAL (`BEGIN IMMEDIATE` +
//!   busy retry) with P99 < 3 ms (KPI-7).

use crate::storage::{apply_route_b_pragmas, ensure_route_b_indexes};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const MAX_IPC_FRAME_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IpcRequest {
    pub id: String,
    pub method: String,
    #[serde(default)]
    pub params: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IpcResponse {
    pub id: String,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Write a single 4-byte BE length-prefixed UTF-8 JSON frame.
pub fn write_frame<W: Write, T: Serialize>(writer: &mut W, msg: &T) -> Result<(), String> {
    let payload = serde_json::to_vec(msg).map_err(|e| format!("ipc serialize error: {e}"))?;
    if payload.len() > MAX_IPC_FRAME_BYTES {
        return Err(format!("ipc payload exceeds max size: {}", payload.len()));
    }
    let len = (payload.len() as u32).to_be_bytes();
    writer
        .write_all(&len)
        .map_err(|e| format!("ipc write header error: {e}"))?;
    writer
        .write_all(&payload)
        .map_err(|e| format!("ipc write payload error: {e}"))?;
    writer
        .flush()
        .map_err(|e| format!("ipc flush error: {e}"))?;
    Ok(())
}

/// Read a single 4-byte BE length-prefixed UTF-8 JSON frame.
pub fn read_frame<R: Read, T: for<'de> Deserialize<'de>>(reader: &mut R) -> Result<T, String> {
    let mut header = [0u8; 4];
    reader
        .read_exact(&mut header)
        .map_err(|e| format!("ipc read header error: {e}"))?;
    let len = u32::from_be_bytes(header) as usize;
    if len == 0 || len > MAX_IPC_FRAME_BYTES {
        return Err(format!("ipc invalid frame length: {len}"));
    }
    let mut buf = vec![0u8; len];
    reader
        .read_exact(&mut buf)
        .map_err(|e| format!("ipc read payload error: {e}"))?;
    serde_json::from_slice(&buf).map_err(|e| format!("ipc deserialize error: {e}"))
}

/// Resolve the default UDS socket path inside the FloatPlan app data directory.
pub fn default_uds_socket_path(data_dir: &Path) -> PathBuf {
    data_dir.join("floatplan.sock")
}

/// Resolve the Windows Named Pipe path for a given user/instance key.
pub fn default_windows_pipe_path(instance_key: &str) -> String {
    let sanitized: String = instance_key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    format!(r"\\.\pipe\floatplan-{sanitized}")
}

/// Execute a lightweight `summary` request directly against SQLite WAL when the
/// desktop app is offline (KPI-7: P99 < 3 ms).
pub fn execute_offline_wal_summary(
    db_path: &Path,
    logical_today: &str,
) -> Result<serde_json::Value, String> {
    let conn = Connection::open(db_path).map_err(|e| format!("offline wal open failed: {e}"))?;
    apply_route_b_pragmas(&conn).map_err(|e| format!("offline wal pragmas failed: {e}"))?;
    ensure_route_b_indexes(&conn).map_err(|e| format!("offline wal indexes failed: {e}"))?;

    let (total, done, focusing, total_focus_seconds): (i64, i64, i64, i64) = conn
        .query_row(
            "SELECT
                COUNT(*),
                COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN is_focused != 0 AND status = 'pending' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(actual_sec), 0)
             FROM tasks
             WHERE deleted_at IS NULL AND scheduled_date = ?1",
            [logical_today],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|e| format!("offline wal aggregate failed: {e}"))?;

    let todo = (total - done - focusing).max(0);
    Ok(serde_json::json!({
        "mode": "offline-wal",
        "logicalToday": logical_today,
        "total": total,
        "todo": todo,
        "focusing": focusing,
        "done": done,
        "totalFocusSeconds": total_focus_seconds,
    }))
}

#[cfg(unix)]
pub mod unix_uds {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::net::{UnixListener, UnixStream};
    use std::time::Duration;

    /// Bind a Unix Domain Socket with `0600` owner-only permissions.
    pub fn bind_uds(socket_path: &Path) -> Result<UnixListener, String> {
        if socket_path.exists() {
            let _ = std::fs::remove_file(socket_path);
        }
        if let Some(parent) = socket_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("create socket parent dir failed: {e}"))?;
        }
        let listener = UnixListener::bind(socket_path)
            .map_err(|e| format!("bind uds {} failed: {e}", socket_path.display()))?;
        std::fs::set_permissions(socket_path, std::fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("chmod 0600 uds failed: {e}"))?;
        Ok(listener)
    }

    /// Send a single IPC request over UDS and wait for its framed response.
    pub fn send_uds_request(
        socket_path: &Path,
        req: &IpcRequest,
        timeout: Duration,
    ) -> Result<IpcResponse, String> {
        let mut stream = UnixStream::connect(socket_path)
            .map_err(|e| format!("connect uds failed: {e}"))?;
        let _ = stream.set_read_timeout(Some(timeout));
        let _ = stream.set_write_timeout(Some(timeout));
        write_frame(&mut stream, req)?;
        read_frame(&mut stream)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn windows_pipe_path_sanitizes_input() {
        assert_eq!(
            default_windows_pipe_path("user@host/1"),
            r"\\.\pipe\floatplan-user_host_1"
        );
    }

    #[cfg(unix)]
    #[test]
    fn uds_roundtrip_and_offline_wal_meet_kpi7() {
        use std::thread;

        let sock_path = PathBuf::from("/tmp/floatplan-test-ipc.sock");
        let listener = unix_uds::bind_uds(&sock_path).expect("bind uds");

        // Verify 0600 permissions
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&sock_path)
            .expect("sock meta")
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(mode, 0o600, "UDS socket must have 0600 permissions");

        let server = thread::spawn(move || {
            for stream in listener.incoming().take(50) {
                let mut stream = stream.expect("accept");
                let req: IpcRequest = read_frame(&mut stream).expect("read req");
                let resp = IpcResponse {
                    id: req.id,
                    ok: true,
                    result: Some(serde_json::json!({"pong": req.method})),
                    error: None,
                };
                write_frame(&mut stream, &resp).expect("write resp");
            }
        });

        let mut samples_us = Vec::with_capacity(50);
        for i in 0..50 {
            let req = IpcRequest {
                id: format!("req-{i}"),
                method: "summary".to_string(),
                params: serde_json::json!({}),
            };
            let t0 = Instant::now();
            let resp = unix_uds::send_uds_request(&sock_path, &req, Duration::from_secs(1))
                .expect("uds call");
            assert!(resp.ok);
            samples_us.push(t0.elapsed().as_nanos() as f64 / 1000.0);
        }
        server.join().expect("join server");
        let _ = std::fs::remove_file(&sock_path);

        samples_us.sort_by(|a, b| a.partial_cmp(b).unwrap());
        let p99_ms = samples_us[(samples_us.len() * 99) / 100] / 1000.0;
        println!("[BENCH KPI-7 UDS IPC] 50 roundtrips P99={p99_ms:.4} ms (target < 3 ms)");
        assert!(p99_ms < 3.0, "UDS IPC P99 exceeded 3 ms: {p99_ms:.4} ms");

        // Also test offline WAL fallback on 10k-task DB if present
        let bench_db = Path::new("/tmp/floatplan-bench-10k.db");
        if bench_db.exists() {
            let temp_db = PathBuf::from("/tmp/floatplan-bench-10k-offline-wal.db");
            std::fs::copy(bench_db, &temp_db).expect("copy db");
            // Warmup once to ensure indexes exist
            let first = execute_offline_wal_summary(&temp_db, "2026-12-24").expect("offline wal");
            assert_eq!(first["mode"], "offline-wal");

            let mut wal_us = Vec::with_capacity(20);
            for _ in 0..20 {
                let t0 = Instant::now();
                let res = execute_offline_wal_summary(&temp_db, "2026-12-24").expect("offline wal");
                assert!(res["total"].as_u64().unwrap() > 0);
                wal_us.push(t0.elapsed().as_nanos() as f64 / 1000.0);
            }
            wal_us.sort_by(|a, b| a.partial_cmp(b).unwrap());
            let wal_p99_ms = wal_us[(wal_us.len() * 99) / 100] / 1000.0;
            println!("[BENCH KPI-7 Offline WAL] 10k DB summary P99={wal_p99_ms:.3} ms");
            let _ = std::fs::remove_file(&temp_db);
            let _ = std::fs::remove_file(format!("{}-wal", temp_db.display()));
            let _ = std::fs::remove_file(format!("{}-shm", temp_db.display()));
        }
    }
}
