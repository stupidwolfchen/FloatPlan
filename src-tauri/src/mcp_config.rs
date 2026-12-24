use serde::{Deserialize, Serialize};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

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
            lower.contains("weilan-floating-todo")
                || lower.contains("floating-todo")
                || lower.contains("floating todo")
                || lower.contains("floatplan")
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
            "MCP Server",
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
            "MCP Server",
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
            "MCP Server",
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
            let connected = cfg_path.is_file() && config_mentions_floatplan(&cfg_path);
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
    if let Some(rest) = trimmed
        .strip_prefix("~/")
        .or_else(|| trimmed.strip_prefix("~\\"))
    {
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
    let safe_tool = if tool.trim().is_empty() {
        "mcp"
    } else {
        tool.trim()
    };
    let port = if api_port == 0 { 21740 } else { api_port };
    let is_toml = cfg_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("toml"))
        .unwrap_or(false);

    if connect {
        if let Some(parent) = cfg_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建配置目录失败: {}", e))?;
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
        let quoted_cmd =
            serde_json::to_string(&binary_path).unwrap_or_else(|_| "\"floatplan\"".to_string());
        let quoted_tool =
            serde_json::to_string(safe_tool).unwrap_or_else(|_| "\"mcp\"".to_string());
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
    use std::time::{SystemTime, UNIX_EPOCH};

    fn now_secs() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0)
    }

    #[test]
    fn detects_local_tools_and_connection_without_reading_secrets() {
        let dir = env::temp_dir().join(format!("fp_mcp_detect_{}", now_secs()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join(".claude.json"),
            r#"{"mcpServers":{"weilan-floating-todo":{"command":"floatplan","args":["mcp"]}}}"#,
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
