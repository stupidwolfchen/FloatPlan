use crate::db::{Database, Settings};
use chrono::{DateTime, Duration, Local, Timelike, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fmt;
use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::time::Duration as StdDuration;

pub const APP_IDENTIFIER: &str = "com.floatingtodo.desktop";
pub const MCP_SERVER_NAME: &str = "weilan-floating-todo";
pub const APP_NOT_RUNNING_CODE: &str = "APP_NOT_RUNNING";
pub const APP_NOT_RUNNING_MESSAGE: &str = "Floating Todo 桌面端未运行或未开启 AI 接口，请先打开微澜待办";

pub fn resolve_app_data_dir() -> Result<PathBuf, String> {
    if let Some(custom) = std::env::var_os("FLOATPLAN_DATA_DIR") {
        if !custom.is_empty() {
            return Ok(PathBuf::from(custom));
        }
    }

    #[cfg(target_os = "macos")]
    {
        let home = std::env::var_os("HOME")
            .filter(|v| !v.is_empty())
            .ok_or_else(|| "无法解析用户目录 HOME".to_string())?;
        Ok(PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join(APP_IDENTIFIER))
    }

    #[cfg(target_os = "windows")]
    {
        let appdata = std::env::var_os("APPDATA")
            .filter(|v| !v.is_empty())
            .ok_or_else(|| "无法解析 APPDATA 目录".to_string())?;
        Ok(PathBuf::from(appdata).join(APP_IDENTIFIER))
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        if let Some(xdg) = std::env::var_os("XDG_DATA_HOME").filter(|v| !v.is_empty()) {
            return Ok(PathBuf::from(xdg).join(APP_IDENTIFIER));
        }
        let home = std::env::var_os("HOME")
            .filter(|v| !v.is_empty())
            .ok_or_else(|| "无法解析用户目录 HOME".to_string())?;
        Ok(PathBuf::from(home)
            .join(".local")
            .join("share")
            .join(APP_IDENTIFIER))
    }
}

pub fn logical_today_for_hour(rollover_hour: i64) -> String {
    let now = Local::now();
    let clamped = rollover_hour.clamp(0, 23) as u32;
    let date = if now.hour() < clamped {
        now.date_naive() - Duration::days(1)
    } else {
        now.date_naive()
    };
    date.format("%Y-%m-%d").to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DailySummary {
    pub logical_today: String,
    pub daily_capacity_min: i64,
    pub total_tasks: usize,
    pub pending_tasks: usize,
    pub completed_tasks: usize,
    pub rollover_tasks: usize,
    pub estimated_total_min: i64,
    pub remaining_capacity_min: i64,
    pub capacity_ratio: f64,
    pub overdue_count: usize,
}

pub fn compute_daily_summary(
    db: &Database,
    logical_today_override: Option<&str>,
) -> Result<DailySummary, String> {
    let settings = db.get_settings()?;
    let logical_today = match logical_today_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(date) => date.to_string(),
        None => logical_today_for_hour(settings.rollover_hour),
    };

    let snapshot = db.get_snapshot(&logical_today)?;
    let total_tasks = snapshot.today_tasks.len();
    let pending_tasks = snapshot
        .today_tasks
        .iter()
        .filter(|t| t.status == "pending")
        .count();
    let completed_tasks = snapshot
        .today_tasks
        .iter()
        .filter(|t| t.status == "completed")
        .count();
    let rollover_tasks = snapshot.rollover_tasks.len();

    let estimated_total_min: i64 = snapshot
        .today_tasks
        .iter()
        .filter(|t| t.status == "pending" || t.status == "completed")
        .map(|t| t.estimated_min.unwrap_or(0).max(0))
        .sum();

    let daily_capacity_min = settings.daily_capacity_min;
    let remaining_capacity_min = (daily_capacity_min - estimated_total_min).max(0);
    let capacity_ratio = if daily_capacity_min > 0 {
        ((estimated_total_min as f64 / daily_capacity_min as f64) * 1000.0).round() / 1000.0
    } else {
        0.0
    };

    let now_utc = Utc::now();
    let overdue_count = snapshot
        .today_tasks
        .iter()
        .filter(|t| t.status == "pending")
        .filter(|t| {
            t.due_at
                .as_deref()
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.with_timezone(&Utc) < now_utc)
                .unwrap_or(false)
        })
        .count();

    Ok(DailySummary {
        logical_today,
        daily_capacity_min,
        total_tasks,
        pending_tasks,
        completed_tasks,
        rollover_tasks,
        estimated_total_min,
        remaining_capacity_min,
        capacity_ratio,
        overdue_count,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApiDiscoveryFile {
    pub host: String,
    pub port: u16,
    pub token: String,
    pub pid: u32,
    pub version: String,
}

pub fn discovery_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("api.json")
}

pub fn write_discovery_file(app_data_dir: &Path, info: &ApiDiscoveryFile) -> Result<(), String> {
    fs::create_dir_all(app_data_dir).map_err(|e| format!("create app data dir: {e}"))?;
    let path = discovery_path(app_data_dir);
    let json = serde_json::to_string_pretty(info).map_err(|e| format!("serialize api.json: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("write api.json: {e}"))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = fs::Permissions::from_mode(0o600);
        let _ = fs::set_permissions(&path, perms);
    }

    Ok(())
}

pub fn remove_discovery_file(app_data_dir: &Path) {
    let path = discovery_path(app_data_dir);
    let _ = fs::remove_file(path);
}

pub fn read_discovery_file(app_data_dir: &Path) -> Result<ApiDiscoveryFile, AiClientError> {
    let path = discovery_path(app_data_dir);
    let raw = fs::read_to_string(&path).map_err(|_| AiClientError::app_not_running())?;
    serde_json::from_str::<ApiDiscoveryFile>(&raw).map_err(|_| AiClientError::app_not_running())
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiClientError {
    pub code: String,
    pub message: String,
}

impl AiClientError {
    pub fn app_not_running() -> Self {
        Self {
            code: APP_NOT_RUNNING_CODE.to_string(),
            message: APP_NOT_RUNNING_MESSAGE.to_string(),
        }
    }

    pub fn http_error(status: u16, message: impl Into<String>) -> Self {
        let msg = message.into();
        let trimmed = msg.trim();
        Self {
            code: "HTTP_ERROR".to_string(),
            message: if trimmed.is_empty() {
                format!("HTTP {status}")
            } else {
                trimmed.to_string()
            },
        }
    }

    pub fn protocol_error(message: impl Into<String>) -> Self {
        Self {
            code: "PROTOCOL_ERROR".to_string(),
            message: message.into(),
        }
    }
}

impl fmt::Display for AiClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for AiClientError {}

#[derive(Debug, Clone)]
pub struct AiHttpClient {
    app_data_dir: PathBuf,
    override_discovery: Option<ApiDiscoveryFile>,
}

impl AiHttpClient {
    pub fn new(app_data_dir: PathBuf) -> Self {
        Self {
            app_data_dir,
            override_discovery: None,
        }
    }

    pub fn from_env() -> Result<Self, AiClientError> {
        let dir = resolve_app_data_dir().map_err(AiClientError::protocol_error)?;
        Ok(Self::new(dir))
    }

    #[allow(dead_code)]
    pub fn with_discovery(
        host: impl Into<String>,
        port: u16,
        token: impl Into<String>,
    ) -> Self {
        Self {
            app_data_dir: PathBuf::new(),
            override_discovery: Some(ApiDiscoveryFile {
                host: host.into(),
                port,
                token: token.into(),
                pid: 0,
                version: env!("CARGO_PKG_VERSION").to_string(),
            }),
        }
    }

    fn resolve_discovery(&self) -> Result<ApiDiscoveryFile, AiClientError> {
        if let Some(ref info) = self.override_discovery {
            return Ok(info.clone());
        }
        read_discovery_file(&self.app_data_dir)
    }

    pub fn request(
        &self,
        method: &str,
        path_and_query: &str,
        body: Option<&Value>,
    ) -> Result<Value, AiClientError> {
        let info = self.resolve_discovery()?;
        let addr_str = format!("{}:{}", info.host, info.port);
        let addr: SocketAddr = addr_str
            .parse::<SocketAddr>()
            .ok()
            .or_else(|| addr_str.to_socket_addrs().ok().and_then(|mut it| it.next()))
            .ok_or_else(AiClientError::app_not_running)?;

        let mut stream = TcpStream::connect_timeout(&addr, StdDuration::from_millis(250))
            .map_err(|_| AiClientError::app_not_running())?;
        let _ = stream.set_read_timeout(Some(StdDuration::from_secs(3)));
        let _ = stream.set_write_timeout(Some(StdDuration::from_secs(3)));

        let body_bytes = match body {
            Some(val) => Some(
                serde_json::to_vec(val)
                    .map_err(|e| AiClientError::protocol_error(format!("serialize body: {e}")))?,
            ),
            None => None,
        };

        let mut req = format!(
            "{method} {path_and_query} HTTP/1.1\r\nHost: {host}:{port}\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n",
            host = info.host,
            port = info.port,
            token = info.token,
        );
        if let Some(ref bytes) = body_bytes {
            req.push_str("Content-Type: application/json\r\n");
            req.push_str(&format!("Content-Length: {}\r\n", bytes.len()));
        }
        req.push_str("\r\n");

        stream
            .write_all(req.as_bytes())
            .map_err(|e| AiClientError::protocol_error(format!("write request: {e}")))?;
        if let Some(ref bytes) = body_bytes {
            stream
                .write_all(bytes)
                .map_err(|e| AiClientError::protocol_error(format!("write body: {e}")))?;
        }
        stream
            .flush()
            .map_err(|e| AiClientError::protocol_error(format!("flush request: {e}")))?;

        let (status, resp_body) = read_http_response(&mut stream)?;
        let parsed: Value = serde_json::from_slice(&resp_body).map_err(|e| {
            let preview = String::from_utf8_lossy(&resp_body);
            AiClientError::protocol_error(format!("invalid JSON response ({status}): {e} ({preview})"))
        })?;

        if (200..300).contains(&status) {
            if parsed.get("ok") == Some(&Value::Bool(true)) {
                if let Some(data) = parsed.get("data") {
                    return Ok(data.clone());
                }
            }
            Ok(parsed)
        } else {
            let err_msg = parsed
                .get("error")
                .and_then(|e| e.get("message"))
                .and_then(Value::as_str)
                .or_else(|| parsed.get("message").and_then(Value::as_str))
                .map(str::to_string)
                .unwrap_or_else(|| format!("HTTP {status}"));
            Err(AiClientError::http_error(status, err_msg))
        }
    }
}

fn read_http_response(stream: &mut TcpStream) -> Result<(u16, Vec<u8>), AiClientError> {
    let mut raw = Vec::with_capacity(4096);
    let mut buf = [0u8; 4096];
    let header_end;

    loop {
        let n = stream
            .read(&mut buf)
            .map_err(|e| AiClientError::protocol_error(format!("read response: {e}")))?;
        if n == 0 {
            return Err(AiClientError::protocol_error("unexpected EOF before HTTP headers"));
        }
        raw.extend_from_slice(&buf[..n]);
        if let Some(pos) = find_subsequence(&raw, b"\r\n\r\n") {
            header_end = pos;
            break;
        }
        if raw.len() > 64 * 1024 {
            return Err(AiClientError::protocol_error("HTTP response headers too large"));
        }
    }

    let header_str = String::from_utf8_lossy(&raw[..header_end]);
    let mut lines = header_str.split("\r\n");
    let status_line = lines
        .next()
        .ok_or_else(|| AiClientError::protocol_error("missing HTTP status line"))?;
    let status: u16 = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| AiClientError::protocol_error(format!("invalid status line: {status_line}")))?;

    let mut content_length: Option<usize> = None;
    for line in lines {
        if let Some((name, val)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                if let Ok(len) = val.trim().parse::<usize>() {
                    content_length = Some(len);
                }
            }
        }
    }

    let mut body = raw[header_end + 4..].to_vec();
    match content_length {
        Some(len) => {
            while body.len() < len {
                let n = stream
                    .read(&mut buf)
                    .map_err(|e| AiClientError::protocol_error(format!("read body: {e}")))?;
                if n == 0 {
                    break;
                }
                body.extend_from_slice(&buf[..n]);
            }
            body.truncate(len);
        }
        None => {
            stream
                .read_to_end(&mut body)
                .map_err(|e| AiClientError::protocol_error(format!("read body to EOF: {e}")))?;
        }
    }

    Ok((status, body))
}

pub(crate) fn find_subsequence(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack
        .windows(needle.len())
        .position(|window| window == needle)
}

pub fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.as_bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*byte as char);
            }
            _ => {
                out.push('%');
                out.push(hex_char(byte >> 4));
                out.push(hex_char(byte & 0x0F));
            }
        }
    }
    out
}

fn hex_char(nibble: u8) -> char {
    match nibble {
        0..=9 => (b'0' + nibble) as char,
        10..=15 => (b'A' + (nibble - 10)) as char,
        _ => '0',
    }
}

pub fn percent_decode(input: &str, plus_as_space: bool) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' if plus_as_space => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                    out.push((hi << 4) | lo);
                    i += 3;
                    continue;
                }
                out.push(b'%');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiIntegrationInfo {
    pub enabled: bool,
    pub running: bool,
    pub host: String,
    pub port: u16,
    pub base_url: String,
    pub token: String,
    pub binary_path: String,
    pub mcp_config_json: String,
    pub cli_example: String,
    pub curl_example: String,
}

pub fn build_ai_integration_info(
    settings: &Settings,
    running: bool,
    bound_port: Option<u16>,
) -> AiIntegrationInfo {
    let host = "127.0.0.1".to_string();
    let port = bound_port.unwrap_or(settings.ai_api_port);
    let base_url = format!("http://{host}:{port}");
    let binary_path = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| "floatplan".to_string());

    let mcp_config = json!({
        "mcpServers": {
            MCP_SERVER_NAME: {
                "command": binary_path,
                "args": ["mcp"]
            }
        }
    });
    let mcp_config_json = serde_json::to_string_pretty(&mcp_config).unwrap_or_default();

    let cli_example = format!(
        "\"{binary_path}\" cli summary\n\"{binary_path}\" cli add \"完成周报\" --priority P1 --est 30"
    );
    let curl_example = format!(
        "curl -H \"Authorization: Bearer {}\" {base_url}/api/v1/summary",
        settings.ai_api_token
    );

    AiIntegrationInfo {
        enabled: settings.ai_api_enabled,
        running,
        host,
        port,
        base_url,
        token: settings.ai_api_token.clone(),
        binary_path,
        mcp_config_json,
        cli_example,
        curl_example,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::CreateTaskInput;
    use uuid::Uuid;

    #[test]
    fn computes_daily_summary_accurately() {
        let db = Database::open_in_memory(None).unwrap();
        let today = "2026-12-08";

        // Rollover task from yesterday
        db.create_task(CreateTaskInput {
            title: "昨日任务".to_string(),
            priority: Some("P2".to_string()),
            estimated_min: Some(30),
            start_at: None,
            due_at: None,
            notes: None,
            tags: Vec::new(),
            scheduled_date: "2026-12-07".to_string(),
            recurrence: None,
            source_app: None,
        })
        .unwrap();

        // Today pending + overdue
        let t1 = db
            .create_task(CreateTaskInput {
                title: "逾期任务".to_string(),
                priority: Some("P0".to_string()),
                estimated_min: Some(60),
                start_at: None,
                due_at: Some("2020-01-01T00:00:00Z".to_string()),
                notes: None,
                tags: Vec::new(),
                scheduled_date: today.to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();

        // Today completed
        let t2 = db
            .create_task(CreateTaskInput {
                title: "已完成".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: Some(120),
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: today.to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();
        db.set_task_completed(&t2.id, true).unwrap();
        let _ = t1;

        let summary = compute_daily_summary(&db, Some(today)).unwrap();
        assert_eq!(summary.logical_today, today);
        assert_eq!(summary.daily_capacity_min, 480);
        assert_eq!(summary.total_tasks, 2);
        assert_eq!(summary.pending_tasks, 1);
        assert_eq!(summary.completed_tasks, 1);
        assert_eq!(summary.rollover_tasks, 1);
        assert_eq!(summary.estimated_total_min, 180);
        assert_eq!(summary.remaining_capacity_min, 300);
        assert!((summary.capacity_ratio - 0.375).abs() < 1e-6);
        assert_eq!(summary.overdue_count, 1);
    }

    #[test]
    fn missing_discovery_file_returns_app_not_running() {
        let tmp = std::env::temp_dir().join(format!("floatplan_ai_missing_{}", Uuid::new_v4()));
        let client = AiHttpClient::new(tmp);
        let err = client.request("GET", "/api/v1/health", None).unwrap_err();
        assert_eq!(err.code, APP_NOT_RUNNING_CODE);
        assert_eq!(err.message, APP_NOT_RUNNING_MESSAGE);
    }

    #[test]
    fn integration_info_formats_urls_and_mcp_json() {
        let mut settings = Settings::default();
        settings.ai_api_token = "tok123".to_string();
        let info = build_ai_integration_info(&settings, true, Some(21741));
        assert!(info.enabled);
        assert!(info.running);
        assert_eq!(info.port, 21741);
        assert_eq!(info.base_url, "http://127.0.0.1:21741");
        assert!(info.mcp_config_json.contains("\"weilan-floating-todo\""));
        assert!(info.mcp_config_json.contains("\"mcp\""));
        assert!(info.curl_example.contains("Bearer tok123"));
    }
}
