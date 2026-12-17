use crate::source_window::SourceWindowMeta;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Default quiet-mode activation delay: short Q&As finishing within 8s stay silent.
pub const DEFAULT_QUIET_ACTIVATION_SECS: u64 = 8;
/// Heartbeat TTL: sessions without updates for 120s are evicted to prevent zombie badges.
pub const DEFAULT_STALE_TTL_SECS: u64 = 120;
/// Completed sessions remain visible briefly before auto-archiving.
pub const DEFAULT_COMPLETED_RETENTION_SECS: u64 = 12;

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiAgentStatus {
    NeedsApproval,
    Failed,
    Completed,
    Running,
    Idle,
}

impl AiAgentStatus {
    pub fn from_str_lossy(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "needs_approval" | "needs_attention" | "approval" | "waiting" => Self::NeedsApproval,
            "failed" | "error" | "errored" => Self::Failed,
            "completed" | "done" | "finished" | "stopped" => Self::Completed,
            "idle" => Self::Idle,
            _ => Self::Running,
        }
    }

    pub fn priority_rank(self) -> u8 {
        match self {
            Self::NeedsApproval => 0,
            Self::Failed => 1,
            Self::Completed => 2,
            Self::Running => 3,
            Self::Idle => 4,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSquadEventInput {
    pub session_id: String,
    pub tool: String,
    #[serde(default)]
    pub repo: Option<String>,
    #[serde(default)]
    pub stage: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub prompt: Option<String>,
    #[serde(default)]
    pub error_msg: Option<String>,
    #[serde(default)]
    pub bound_task_id: Option<String>,
    #[serde(default)]
    pub tool_calls: Option<u32>,
    #[serde(default)]
    pub source_app: Option<String>,
    #[serde(default)]
    pub source_bundle_id: Option<String>,
    #[serde(default)]
    pub source_window_title: Option<String>,
    #[serde(default)]
    pub source_pid: Option<i64>,
    #[serde(default)]
    pub source_cwd: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSquadSession {
    pub session_id: String,
    pub tool: String,
    pub repo: String,
    pub stage: String,
    pub status: AiAgentStatus,
    pub prompt: Option<String>,
    pub error_msg: Option<String>,
    pub bound_task_id: Option<String>,
    pub started_at: u64,
    pub updated_at: u64,
    pub elapsed_secs: u64,
    pub promoted: bool,
    pub tool_calls: u32,
    pub source: SourceWindowMeta,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSquadSnapshot {
    pub sessions: Vec<AiSquadSession>,
    pub filtered_short_chat_count: u64,
    pub total_tracked: usize,
    #[serde(default)]
    pub discovered_tools: Vec<String>,
}

#[derive(Debug, Default)]
pub struct AiSquadStore {
    sessions: HashMap<String, AiSquadSession>,
    filtered_short_chat_count: u64,
    observed_tools: HashSet<String>,
}

impl AiSquadStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn upsert_event(&mut self, input: AiSquadEventInput) -> AiSquadSession {
        self.upsert_event_at(input, now_secs())
    }

    pub fn upsert_event_at(&mut self, input: AiSquadEventInput, now: u64) -> AiSquadSession {
        let session_id = if input.session_id.trim().is_empty() {
            format!("{}-{}", input.tool.trim(), now)
        } else {
            input.session_id.trim().to_string()
        };

        let status = input
            .status
            .as_deref()
            .map(AiAgentStatus::from_str_lossy)
            .unwrap_or(AiAgentStatus::Running);

        let inferred_repo = input
            .repo
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or_else(|| {
                input
                    .source_cwd
                    .as_deref()
                    .and_then(|p| Path::new(p).file_name())
                    .and_then(|n| n.to_str())
                    .map(ToString::to_string)
            })
            .unwrap_or_else(|| "Workspace".to_string());

        let source = SourceWindowMeta {
            source_app: input.source_app,
            source_bundle_id: input.source_bundle_id,
            source_window_title: input.source_window_title,
            source_pid: input.source_pid,
            source_cwd: input.source_cwd,
        };

        let entry = self
            .sessions
            .entry(session_id.clone())
            .or_insert_with(|| AiSquadSession {
                session_id: session_id.clone(),
                tool: input.tool.trim().to_ascii_lowercase(),
                repo: inferred_repo.clone(),
                stage: input
                    .stage
                    .clone()
                    .unwrap_or_else(|| "执行中".to_string()),
                status,
                prompt: input.prompt.clone(),
                error_msg: input.error_msg.clone(),
                bound_task_id: input.bound_task_id.clone(),
                started_at: now,
                updated_at: now,
                elapsed_secs: 0,
                promoted: false,
                tool_calls: input.tool_calls.unwrap_or(0),
                source: source.clone(),
            });

        if !input.tool.trim().is_empty() {
            let normalized_tool = input.tool.trim().to_ascii_lowercase();
            entry.tool = normalized_tool.clone();
            self.observed_tools.insert(normalized_tool);
        }
        if !inferred_repo.is_empty() && inferred_repo != "Workspace" {
            entry.repo = inferred_repo;
        }
        if let Some(stage) = input.stage.filter(|s| !s.trim().is_empty()) {
            entry.stage = stage;
        }
        entry.status = status;
        if input.prompt.is_some() {
            entry.prompt = input.prompt;
        }
        if input.error_msg.is_some() {
            entry.error_msg = input.error_msg;
        }
        if input.bound_task_id.is_some() {
            entry.bound_task_id = input.bound_task_id;
        }
        if let Some(calls) = input.tool_calls {
            entry.tool_calls = entry.tool_calls.max(calls);
        } else if status == AiAgentStatus::Running {
            entry.tool_calls = entry.tool_calls.saturating_add(1);
        }
        if source.has_target() || source.source_cwd.is_some() {
            entry.source = source;
        }

        entry.updated_at = now;
        entry.elapsed_secs = now.saturating_sub(entry.started_at);

        // Immediate promotion for blocking states (P0/P1) or sustained work (>= 8s or >= 3 tool calls).
        if matches!(status, AiAgentStatus::NeedsApproval | AiAgentStatus::Failed)
            || entry.elapsed_secs >= DEFAULT_QUIET_ACTIVATION_SECS
            || entry.tool_calls >= 3
        {
            entry.promoted = true;
        }

        let snapshot_item = entry.clone();

        // Short Q&A that finishes before promotion is silently dropped & counted.
        if status == AiAgentStatus::Completed && !snapshot_item.promoted {
            self.sessions.remove(&session_id);
            self.filtered_short_chat_count = self.filtered_short_chat_count.saturating_add(1);
        }

        snapshot_item
    }

    pub fn dismiss(&mut self, session_id: &str) -> bool {
        self.sessions.remove(session_id).is_some()
    }

    pub fn snapshot(&mut self, quiet_filter: bool) -> AiSquadSnapshot {
        self.snapshot_at(quiet_filter, now_secs())
    }

    pub fn snapshot_at(&mut self, quiet_filter: bool, now: u64) -> AiSquadSnapshot {
        // Evict stale or expired completed sessions.
        self.sessions.retain(|_, s| {
            let idle_for = now.saturating_sub(s.updated_at);
            if s.status == AiAgentStatus::Completed {
                idle_for <= DEFAULT_COMPLETED_RETENTION_SECS
            } else {
                idle_for <= DEFAULT_STALE_TTL_SECS
            }
        });

        let mut list: Vec<AiSquadSession> = self
            .sessions
            .values_mut()
            .map(|s| {
                if matches!(s.status, AiAgentStatus::Running | AiAgentStatus::NeedsApproval) {
                    s.elapsed_secs = now.saturating_sub(s.started_at);
                    if s.elapsed_secs >= DEFAULT_QUIET_ACTIVATION_SECS {
                        s.promoted = true;
                    }
                }
                s.clone()
            })
            .filter(|s| !quiet_filter || s.promoted)
            .collect();

        list.sort_by(|a, b| {
            a.status
                .priority_rank()
                .cmp(&b.status.priority_rank())
                .then_with(|| b.elapsed_secs.cmp(&a.elapsed_secs))
        });

        let mut discovered_tools: Vec<String> = self.observed_tools.iter().cloned().collect();
        discovered_tools.sort();

        AiSquadSnapshot {
            total_tracked: self.sessions.len(),
            sessions: list,
            filtered_short_chat_count: self.filtered_short_chat_count,
            discovered_tools,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedAiTool {
    pub id: String,
    pub tool: String,
    pub name: String,
    pub config_path: String,
    pub integration_mode: String,
    pub installed: bool,
    pub connected: bool,
}

fn find_in_path(bin: &str) -> bool {
    let Some(path_var) = env::var_os("PATH") else {
        return false;
    };
    #[cfg(target_os = "windows")]
    let candidates = [format!("{bin}.exe"), format!("{bin}.cmd"), bin.to_string()];
    #[cfg(not(target_os = "windows"))]
    let candidates = [bin.to_string()];

    for dir in env::split_paths(&path_var) {
        for cand in &candidates {
            if dir.join(cand).is_file() {
                return true;
            }
        }
    }
    false
}

/// Checks if a config file mentions `floatplan` (never parses or exposes secrets/API keys).
fn config_mentions_floatplan(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    // Guard against unexpectedly large files (> 512 KB).
    if meta.len() > 512 * 1024 {
        return false;
    }
    fs::read_to_string(path)
        .map(|content| {
            let lower = content.to_ascii_lowercase();
            lower.contains("weilan-floating-todo") || lower.contains("floating-todo") || lower.contains("floating todo") || lower.contains("floatplan")
        })
        .unwrap_or(false)
}

fn user_home_dir() -> Option<PathBuf> {
    env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

pub fn detect_local_ai_tools() -> Vec<DetectedAiTool> {
    let Some(home) = user_home_dir() else {
        return Vec::new();
    };
    detect_local_ai_tools_in_home(&home, find_in_path)
}

pub fn detect_local_ai_tools_in_home<F>(home: &Path, has_bin: F) -> Vec<DetectedAiTool>
where
    F: Fn(&str) -> bool,
{
    #[cfg(target_os = "macos")]
    let claude_desktop_cfg =
        home.join("Library/Application Support/Claude/claude_desktop_config.json");
    #[cfg(target_os = "windows")]
    let claude_desktop_cfg = env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join("AppData/Roaming"))
        .join("Claude/claude_desktop_config.json");
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let claude_desktop_cfg = home.join(".config/Claude/claude_desktop_config.json");

    let specs: [(&str, &str, &str, Option<&str>, PathBuf, &str); 11] = [
        (
            "claude-code",
            "claude",
            "Claude Code",
            Some("claude"),
            home.join(".claude.json"),
            "Hooks + MCP",
        ),
        (
            "cursor",
            "cursor",
            "Cursor IDE",
            Some("cursor"),
            home.join(".cursor/mcp.json"),
            "MCP Server",
        ),
        (
            "codex",
            "codex",
            "Codex CLI",
            Some("codex"),
            home.join(".codex/config.toml"),
            "MCP + CLI",
        ),
        (
            "antigravity",
            "antigravity",
            "Antigravity",
            Some("antigravity"),
            home.join(".gemini/antigravity/mcp_config.json"),
            "MCP Server",
        ),
        (
            "workbuddy",
            "workbuddy",
            "WorkBuddy",
            Some("workbuddy"),
            home.join(".workbuddy/mcp.json"),
            "MCP + CLI",
        ),
        (
            "qcode",
            "qcode",
            "QCode",
            Some("qcode"),
            home.join(".qcode/mcp.json"),
            "MCP + CLI",
        ),
        (
            "trae",
            "trae",
            "Trae",
            Some("trae"),
            home.join(".trae/mcp.json"),
            "MCP Server",
        ),
        (
            "windsurf",
            "windsurf",
            "Windsurf",
            Some("windsurf"),
            home.join(".codeium/windsurf/mcp_config.json"),
            "MCP Server",
        ),
        (
            "opencode",
            "opencode",
            "OpenCode",
            Some("opencode"),
            home.join(".config/opencode/config.json"),
            "MCP + Hooks",
        ),
        (
            "claude-desktop",
            "desktop",
            "Claude Desktop",
            None,
            claude_desktop_cfg,
            "MCP Server",
        ),
        (
            "gemini-cli",
            "gemini",
            "Gemini CLI",
            Some("gemini"),
            home.join(".gemini/settings.json"),
            "MCP + Hooks",
        ),
    ];

    specs
        .into_iter()
        .map(|(id, tool, name, bin, cfg_path, mode)| {
            let cfg_exists = cfg_path.exists()
                || cfg_path
                    .parent()
                    .map(|p| p.exists() && bin.is_none())
                    .unwrap_or(false);
            let installed = bin.map(&has_bin).unwrap_or(false) || cfg_exists;
            let legacy_claude_hooks = id == "claude-code" && home.join(".claude/settings.json").is_file()
                && config_mentions_floatplan(&home.join(".claude/settings.json"));
            let connected = (cfg_path.is_file() && config_mentions_floatplan(&cfg_path)) || legacy_claude_hooks;
            DetectedAiTool {
                id: id.to_string(),
                tool: tool.to_string(),
                name: name.to_string(),
                config_path: cfg_path.to_string_lossy().to_string(),
                integration_mode: mode.to_string(),
                installed,
                connected,
            }
        })
        .collect()
}


#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigureMcpResult {
    pub ok: bool,
    pub connected: bool,
    pub config_path: String,
    pub message: String,
}

fn expand_tilde_path(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("配置文件路径不能为空".to_string());
    }
    if let Some(rest) = trimmed.strip_prefix("~/").or_else(|| trimmed.strip_prefix("~\\")) {
        let home = user_home_dir().ok_or_else(|| "无法解析用户主目录".to_string())?;
        return Ok(home.join(rest));
    }
    if trimmed == "~" {
        return user_home_dir().ok_or_else(|| "无法解析用户主目录".to_string());
    }
    Ok(PathBuf::from(trimmed))
}

fn strip_toml_mcp_section(content: &str, section_name: &str) -> String {
    let header = format!("[mcp_servers.{}]", section_name);
    let mut out_lines: Vec<&str> = Vec::new();
    let mut skipping = false;
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed == header {
            skipping = true;
            continue;
        }
        if skipping && trimmed.starts_with('[') && trimmed.ends_with(']') {
            skipping = false;
        }
        if !skipping {
            out_lines.push(line);
        }
    }
    let joined = out_lines.join("\n");
    joined.trim_end().to_string()
}

pub fn configure_mcp_at_path(
    cfg_path: &Path,
    tool: &str,
    connect: bool,
    api_port: u16,
) -> Result<ConfigureMcpResult, String> {
    let safe_tool = if tool.trim().is_empty() { "mcp" } else { tool.trim() };
    let port = if api_port == 0 { 21740 } else { api_port };
    let is_toml = cfg_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("toml"))
        .unwrap_or(false);

    if connect {
        if let Some(parent) = cfg_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("创建配置目录失败: {}", e))?;
        }
    } else if !cfg_path.exists() {
        return Ok(ConfigureMcpResult {
            ok: true,
            connected: false,
            config_path: cfg_path.to_string_lossy().to_string(),
            message: "已断开连接".to_string(),
        });
    }

    if is_toml {
        let raw = if cfg_path.exists() {
            fs::read_to_string(cfg_path).map_err(|e| format!("读取 TOML 配置失败: {}", e))?
        } else {
            String::new()
        };
        let mut cleaned = strip_toml_mcp_section(&raw, "weilan-floating-todo");
        cleaned = strip_toml_mcp_section(&cleaned, "floatplan");
        let binary_path = std::env::current_exe()
            .ok()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| "floatplan".to_string());
        let quoted_cmd = serde_json::to_string(&binary_path).unwrap_or_else(|_| "\"floatplan\"".to_string());
        let quoted_tool = serde_json::to_string(safe_tool).unwrap_or_else(|_| "\"mcp\"".to_string());
        let final_content = if connect {
            let block = format!(
                "[mcp_servers.weilan-floating-todo]\ncommand = {}\nargs = [\"mcp\"]\nenv = {{ FLOATPLAN_API_URL = \"http://127.0.0.1:{}\", FLOATPLAN_TOOL = {} }}\n",
                quoted_cmd, port, quoted_tool
            );
            if cleaned.is_empty() {
                block
            } else {
                format!("{}\n\n{}", cleaned, block)
            }
        } else if cleaned.is_empty() {
            String::new()
        } else {
            format!("{}\n", cleaned)
        };
        fs::write(cfg_path, final_content)
            .map_err(|e| format!("写入 TOML 配置失败: {}", e))?;
    } else {
        let mut root: serde_json::Value = if cfg_path.exists() {
            let raw = fs::read_to_string(cfg_path)
                .map_err(|e| format!("读取 JSON 配置失败: {}", e))?;
            if raw.trim().is_empty() {
                serde_json::json!({})
            } else {
                serde_json::from_str(&raw)
                    .map_err(|e| format!("解析 JSON 配置失败（请检查语法）: {}", e))?
            }
        } else {
            serde_json::json!({})
        };

        let root_obj = root
            .as_object_mut()
            .ok_or_else(|| "目标 JSON 配置文件根节点必须是对象".to_string())?;

        if connect {
            let servers = root_obj
                .entry("mcpServers")
                .or_insert_with(|| serde_json::json!({}))
                .as_object_mut()
                .ok_or_else(|| "mcpServers 字段格式异常（需为 JSON 对象）".to_string())?;
            servers.remove("floatplan");
            let binary_path = std::env::current_exe()
                .ok()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| "floatplan".to_string());
            servers.insert(
                "weilan-floating-todo".to_string(),
                serde_json::json!({
                    "command": binary_path,
                    "args": ["mcp"],
                    "env": {
                        "FLOATPLAN_API_URL": format!("http://127.0.0.1:{}", port),
                        "FLOATPLAN_TOOL": safe_tool
                    }
                }),
            );
        } else if let Some(servers) = root_obj
            .get_mut("mcpServers")
            .and_then(|v| v.as_object_mut())
        {
            servers.remove("weilan-floating-todo");
            servers.remove("floatplan");
        }

        let pretty = serde_json::to_string_pretty(&root)
            .map_err(|e| format!("序列化 JSON 失败: {}", e))?;
        fs::write(cfg_path, format!("{}\n", pretty))
            .map_err(|e| format!("写入 JSON 配置失败: {}", e))?;
    }

    Ok(ConfigureMcpResult {
        ok: true,
        connected: connect,
        config_path: cfg_path.to_string_lossy().to_string(),
        message: if connect {
            "已写入 MCP 配置，重启对应工具即可生效".to_string()
        } else {
            "已移除微澜 MCP 配置".to_string()
        },
    })
}

pub fn configure_local_ai_tool_mcp(
    tool: &str,
    config_path: &str,
    connect: bool,
    api_port: u16,
) -> Result<ConfigureMcpResult, String> {
    let expanded = expand_tilde_path(config_path)?;
    configure_mcp_at_path(&expanded, tool, connect, api_port)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_event(id: &str, tool: &str, status: &str) -> AiSquadEventInput {
        AiSquadEventInput {
            session_id: id.to_string(),
            tool: tool.to_string(),
            repo: Some("FloatPlan".to_string()),
            stage: Some("运行测试".to_string()),
            status: Some(status.to_string()),
            prompt: None,
            error_msg: None,
            bound_task_id: None,
            tool_calls: Some(1),
            source_app: None,
            source_bundle_id: None,
            source_window_title: None,
            source_pid: None,
            source_cwd: None,
        }
    }

    #[test]
    fn quiet_filter_drops_short_qa_and_promotes_p0_immediately() {
        let mut store = AiSquadStore::new();
        store.upsert_event_at(sample_event("short-1", "claude", "running"), 100);
        // After 3s in quiet mode, still hidden (pending).
        let snap1 = store.snapshot_at(true, 103);
        assert!(snap1.sessions.is_empty());
        assert_eq!(snap1.total_tracked, 1);

        // Finishes at 4s -> silently discarded and counted.
        store.upsert_event_at(sample_event("short-1", "claude", "completed"), 104);
        let snap2 = store.snapshot_at(true, 104);
        assert!(snap2.sessions.is_empty());
        assert_eq!(snap2.filtered_short_chat_count, 1);

        // P0 approval promotes immediately even at 0s.
        store.upsert_event_at(sample_event("p0-1", "cursor", "needs_approval"), 105);
        let snap3 = store.snapshot_at(true, 105);
        assert_eq!(snap3.sessions.len(), 1);
        assert_eq!(snap3.sessions[0].status, AiAgentStatus::NeedsApproval);
    }

    #[test]
    fn sorts_by_priority_and_evicts_stale_sessions() {
        let mut store = AiSquadStore::new();
        store.upsert_event_at(sample_event("run-1", "codex", "running"), 100);
        store.upsert_event_at(sample_event("err-1", "claude", "failed"), 110);
        store.upsert_event_at(sample_event("p0-1", "cursor", "needs_approval"), 112);

        let snap = store.snapshot_at(false, 115);
        assert_eq!(snap.sessions.len(), 3);
        assert_eq!(snap.sessions[0].session_id, "p0-1");
        assert_eq!(snap.sessions[1].session_id, "err-1");
        assert_eq!(snap.sessions[2].session_id, "run-1");

        // After TTL (120s), all are evicted.
        let snap_late = store.snapshot_at(false, 300);
        assert!(snap_late.sessions.is_empty());
    }

    #[test]
    fn detects_local_tools_and_connection_without_reading_secrets() {
        let dir = env::temp_dir().join(format!("fp_ai_detect_{}", now_secs()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join(".claude")).unwrap();
        fs::write(
            dir.join(".claude/settings.json"),
            r#"{"hooks":{"Stop":[{"command":"floatplan agent report"}]}}"#,
        )
        .unwrap();
        fs::create_dir_all(dir.join(".cursor")).unwrap();
        fs::write(dir.join(".cursor/mcp.json"), r#"{"mcpServers":{}}"#).unwrap();

        let tools = detect_local_ai_tools_in_home(&dir, |bin| bin == "claude" || bin == "codex");
        let claude = tools.iter().find(|t| t.id == "claude-code").unwrap();
        assert!(claude.installed);
        assert!(claude.connected);

        let cursor = tools.iter().find(|t| t.id == "cursor").unwrap();
        assert!(cursor.installed);
        assert!(!cursor.connected);

        let codex = tools.iter().find(|t| t.id == "codex").unwrap();
        assert!(codex.installed);
        assert!(!codex.connected);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn configure_mcp_json_preserves_existing_keys_and_toggles_cleanly() {
        let dir = env::temp_dir().join(format!("fp-mcp-json-{}", now_secs()));
        let cfg = dir.join(".cursor/mcp.json");
        fs::create_dir_all(cfg.parent().unwrap()).unwrap();
        fs::write(
            &cfg,
            r#"{"mcpServers":{"other":{"command":"echo"}},"customFlag":true}"#,
        )
        .unwrap();

        let res = configure_mcp_at_path(&cfg, "cursor", true, 21740).unwrap();
        assert!(res.connected);
        let parsed: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&cfg).unwrap()).unwrap();
        assert_eq!(parsed["customFlag"], true);
        assert!(parsed["mcpServers"]["other"].is_object());
        assert_eq!(
            parsed["mcpServers"]["weilan-floating-todo"]["args"],
            serde_json::json!(["mcp"])
        );
        assert_ne!(
            parsed["mcpServers"]["weilan-floating-todo"]["command"],
            "npx"
        );
        assert_eq!(
            parsed["mcpServers"]["weilan-floating-todo"]["env"]["FLOATPLAN_TOOL"],
            "cursor"
        );
        assert!(config_mentions_floatplan(&cfg));

        let dis = configure_mcp_at_path(&cfg, "cursor", false, 21740).unwrap();
        assert!(!dis.connected);
        let after: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&cfg).unwrap()).unwrap();
        assert_eq!(after["customFlag"], true);
        assert!(after["mcpServers"]["other"].is_object());
        assert!(after["mcpServers"]["weilan-floating-todo"].is_null());
        assert!(!config_mentions_floatplan(&cfg));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn configure_mcp_toml_connect_and_disconnect() {
        let dir = env::temp_dir().join(format!("fp-mcp-toml-{}", now_secs()));
        let cfg = dir.join(".codex/config.toml");
        fs::create_dir_all(cfg.parent().unwrap()).unwrap();
        fs::write(&cfg, "model = \"o3\"\n").unwrap();

        let res = configure_mcp_at_path(&cfg, "codex", true, 21740).unwrap();
        assert!(res.connected);
        let text = fs::read_to_string(&cfg).unwrap();
        assert!(text.contains("model = \"o3\""));
        assert!(text.contains("[mcp_servers.weilan-floating-todo]"));
        assert!(text.contains("args = [\"mcp\"]"));
        assert!(!text.contains("weilan-floating-todo-mcp"));
        assert!(config_mentions_floatplan(&cfg));

        let dis = configure_mcp_at_path(&cfg, "codex", false, 21740).unwrap();
        assert!(!dis.connected);
        let after = fs::read_to_string(&cfg).unwrap();
        assert!(after.contains("model = \"o3\""));
        assert!(!after.contains("weilan-floating-todo"));

        let _ = fs::remove_dir_all(&dir);
    }
}
