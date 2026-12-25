use crate::ai_service::{percent_encode, AiClientError, AiHttpClient};
use crate::source_window::detect_current_source_metadata;
use serde_json::{json, Map, Value};
use std::fs;
use std::io::Read;
use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq)]
pub struct CliError {
    pub code: String,
    pub message: String,
    pub json_mode: bool,
}

impl CliError {
    fn new(code: impl Into<String>, message: impl Into<String>, json_mode: bool) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            json_mode,
        }
    }

    fn from_client(err: AiClientError, json_mode: bool) -> Self {
        Self {
            code: err.code,
            message: err.message,
            json_mode,
        }
    }

    pub fn format_output(&self) -> String {
        if self.json_mode {
            json!({
                "ok": false,
                "error": {
                    "code": self.code,
                    "message": self.message,
                }
            })
            .to_string()
        } else {
            format!("[{}] {}", self.code, self.message)
        }
    }
}

fn resolve_offline_db_path() -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("FLOATPLAN_DB_PATH") {
        let p = PathBuf::from(explicit);
        if p.exists() {
            return Some(p);
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let p = PathBuf::from(home)
                .join("Library/Application Support/com.floatingtodo.desktop/floating-todo.db");
            if p.exists() {
                return Some(p);
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let p = PathBuf::from(appdata)
                .join("com.floatingtodo.desktop")
                .join("floating-todo.db");
            if p.exists() {
                return Some(p);
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let p = PathBuf::from(home)
                .join(".local/share/com.floatingtodo.desktop/floating-todo.db");
            if p.exists() {
                return Some(p);
            }
        }
    }
    None
}

pub fn run_cli(args: &[String]) -> i32 {
    let json_mode = args.iter().any(|a| a == "--json");
    let is_summary_cmd = args.iter().any(|a| a == "summary");
    let client = match AiHttpClient::from_env() {
        Ok(c) => c,
        Err(e) => {
            // Route B T2.4: Transparent offline SQLite WAL fallback when desktop app is not running
            if is_summary_cmd {
                if let Some(db_path) = resolve_offline_db_path() {
                    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
                    if let Ok(summary) =
                        floatplan_core::ipc::execute_offline_wal_summary(&db_path, &today)
                    {
                        if json_mode {
                            println!("{}", json!({ "ok": true, "data": summary }));
                        } else {
                            println!(
                                "[offline-wal] {} | total: {}, todo: {}, focusing: {}, done: {}",
                                today,
                                summary["total"],
                                summary["todo"],
                                summary["focusing"],
                                summary["done"]
                            );
                        }
                        return 0;
                    }
                }
            }
            let err = CliError::from_client(e, json_mode);
            if json_mode {
                println!("{}", err.format_output());
            } else {
                eprintln!("{}", err.format_output());
            }
            return 1;
        }
    };

    match execute_cli(args, &client) {
        Ok((output, _)) => {
            println!("{output}");
            0
        }
        Err(err) => {
            if err.json_mode {
                println!("{}", err.format_output());
            } else {
                eprintln!("{}", err.format_output());
            }
            1
        }
    }
}

pub fn execute_cli(args: &[String], client: &AiHttpClient) -> Result<(String, bool), CliError> {
    execute_cli_with_stdin(args, client, None)
}

pub(crate) fn execute_cli_with_stdin(
    args: &[String],
    client: &AiHttpClient,
    stdin_override: Option<&str>,
) -> Result<(String, bool), CliError> {
    let mut json_mode = false;
    let mut filtered: Vec<String> = Vec::with_capacity(args.len());
    for arg in args {
        if arg == "--json" {
            json_mode = true;
        } else {
            filtered.push(arg.clone());
        }
    }

    if filtered.is_empty()
        || matches!(
            filtered[0].as_str(),
            "help" | "--help" | "-h"
        )
    {
        let help = cli_help_text();
        if json_mode {
            return Ok((json!({ "ok": true, "data": { "help": help } }).to_string(), true));
        }
        return Ok((help, false));
    }

    let cmd = filtered[0].as_str();
    let rest = &filtered[1..];

    let data: Value = match cmd {
        "status" => {
            if !rest.is_empty() {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    "status takes no extra arguments",
                    json_mode,
                ));
            }
            client
                .request("GET", "/api/v1/health", None)
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "summary" => {
            let date = parse_single_optional_flag(rest, "--date", json_mode)?;
            let path = match date {
                Some(d) => format!("/api/v1/summary?date={}", percent_encode(&d)),
                None => "/api/v1/summary".to_string(),
            };
            client
                .request("GET", &path, None)
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "list" => {
            let path = build_list_path(rest, json_mode)?;
            client
                .request("GET", &path, None)
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "add" => {
            let body = parse_add_args(rest, json_mode)?;
            client
                .request("POST", "/api/v1/tasks", Some(&body))
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "batch-add" => {
            let raw_json = read_batch_input(rest, stdin_override, json_mode)?;
            let parsed: Value = serde_json::from_str(&raw_json).map_err(|e| {
                CliError::new("INVALID_ARGS", format!("Invalid JSON input: {e}"), json_mode)
            })?;
            client
                .request("POST", "/api/v1/tasks/batch", Some(&parsed))
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "update" => {
            let (id, body) = parse_update_args(rest, json_mode)?;
            let path = format!("/api/v1/tasks/{}", percent_encode(&id));
            client
                .request("PATCH", &path, Some(&body))
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "done" => {
            let (id, undo) = parse_done_args(rest, json_mode)?;
            let path = format!("/api/v1/tasks/{}/complete", percent_encode(&id));
            client
                .request("POST", &path, Some(&json!({ "completed": !undo })))
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "delete" => {
            let id = require_single_positional(rest, "delete <id>", json_mode)?;
            let path = format!("/api/v1/tasks/{}/delete", percent_encode(&id));
            client
                .request("POST", &path, None)
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "restore" => {
            let id = require_single_positional(rest, "restore <id>", json_mode)?;
            let path = format!("/api/v1/tasks/{}/restore", percent_encode(&id));
            client
                .request("POST", &path, None)
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "defer" => {
            if rest.len() != 2 {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    "Usage: defer <id> <today|tomorrow|plus_1h|+1h>",
                    json_mode,
                ));
            }
            let path = format!("/api/v1/tasks/{}/defer", percent_encode(&rest[0]));
            client
                .request("POST", &path, Some(&json!({ "mode": rest[1] })))
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        "subtask" => handle_subtask_cmd(rest, client, json_mode)?,
        "notify" => {
            let (path, body) = parse_notify_args(rest, json_mode)?;
            client
                .request("POST", &path, Some(&body))
                .map_err(|e| CliError::from_client(e, json_mode))?
        }
        other => {
            return Err(CliError::new(
                "UNKNOWN_COMMAND",
                format!("Unknown subcommand: {other}. Run `floatplan cli help` for usage."),
                json_mode,
            ));
        }
    };

    if json_mode {
        Ok((json!({ "ok": true, "data": data }).to_string(), true))
    } else {
        Ok((format_human_output(cmd, &data), false))
    }
}

fn next_flag_value<'a>(
    args: &'a [String],
    idx: &mut usize,
    flag: &str,
    json_mode: bool,
) -> Result<String, CliError> {
    if *idx + 1 >= args.len() {
        return Err(CliError::new(
            "INVALID_ARGS",
            format!("Flag {flag} requires a value"),
            json_mode,
        ));
    }
    *idx += 1;
    Ok(args[*idx].clone())
}

fn parse_single_optional_flag(
    args: &[String],
    flag_name: &str,
    json_mode: bool,
) -> Result<Option<String>, CliError> {
    let mut val = None;
    let mut i = 0;
    while i < args.len() {
        if args[i] == flag_name {
            val = Some(next_flag_value(args, &mut i, flag_name, json_mode)?);
        } else if let Some(v) = args[i].strip_prefix(&format!("{flag_name}=")) {
            val = Some(v.to_string());
        } else {
            return Err(CliError::new(
                "INVALID_ARGS",
                format!("Unexpected argument: {}", args[i]),
                json_mode,
            ));
        }
        i += 1;
    }
    Ok(val)
}

fn build_list_path(args: &[String], json_mode: bool) -> Result<String, CliError> {
    let mut params = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        match arg {
            "--date" => {
                let v = next_flag_value(args, &mut i, "--date", json_mode)?;
                params.push(format!("date={}", percent_encode(&v)));
            }
            "--status" => {
                let v = next_flag_value(args, &mut i, "--status", json_mode)?;
                params.push(format!("status={}", percent_encode(&v)));
            }
            "--priority" => {
                let v = next_flag_value(args, &mut i, "--priority", json_mode)?;
                params.push(format!("priority={}", percent_encode(&v)));
            }
            "-q" | "--query" => {
                let v = next_flag_value(args, &mut i, arg, json_mode)?;
                params.push(format!("q={}", percent_encode(&v)));
            }
            "--include-deleted" => {
                params.push("include_deleted=true".to_string());
            }
            _ => {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    format!("Unknown list flag: {arg}"),
                    json_mode,
                ));
            }
        }
        i += 1;
    }

    if params.is_empty() {
        Ok("/api/v1/tasks".to_string())
    } else {
        Ok(format!("/api/v1/tasks?{}", params.join("&")))
    }
}

fn parse_add_args(args: &[String], json_mode: bool) -> Result<Value, CliError> {
    let mut title: Option<String> = None;
    let mut priority: Option<String> = None;
    let mut estimated_min: Option<i64> = None;
    let mut scheduled_date: Option<String> = None;
    let mut start_at: Option<String> = None;
    let mut due_at: Option<String> = None;
    let mut notes: Option<String> = None;
    let mut subtasks: Vec<String> = Vec::new();

    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        match arg {
            "--priority" => priority = Some(next_flag_value(args, &mut i, "--priority", json_mode)?),
            "--est" => {
                let raw = next_flag_value(args, &mut i, "--est", json_mode)?;
                let mins = raw.parse::<i64>().map_err(|_| {
                    CliError::new("INVALID_ARGS", format!("Invalid --est integer: {raw}"), json_mode)
                })?;
                estimated_min = Some(mins);
            }
            "--date" => scheduled_date = Some(next_flag_value(args, &mut i, "--date", json_mode)?),
            "--start" => start_at = Some(next_flag_value(args, &mut i, "--start", json_mode)?),
            "--due" => due_at = Some(next_flag_value(args, &mut i, "--due", json_mode)?),
            "--notes" => notes = Some(next_flag_value(args, &mut i, "--notes", json_mode)?),
            "--subtask" => subtasks.push(next_flag_value(args, &mut i, "--subtask", json_mode)?),
            other if other.starts_with('-') => {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    format!("Unknown add flag: {other}"),
                    json_mode,
                ));
            }
            pos => {
                if title.is_none() {
                    title = Some(pos.to_string());
                } else {
                    return Err(CliError::new(
                        "INVALID_ARGS",
                        format!("Unexpected extra positional argument: {pos}"),
                        json_mode,
                    ));
                }
            }
        }
        i += 1;
    }

    let title = title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| CliError::new("INVALID_ARGS", "Usage: add <title> [flags]", json_mode))?;

    let mut map = Map::new();
    map.insert("title".to_string(), Value::String(title));
    if let Some(p) = priority {
        map.insert("priority".to_string(), Value::String(p));
    }
    if let Some(m) = estimated_min {
        map.insert("estimatedMin".to_string(), json!(m));
    }
    if let Some(d) = scheduled_date {
        map.insert("scheduledDate".to_string(), Value::String(d));
    }
    if let Some(s) = start_at {
        map.insert("startAt".to_string(), Value::String(s));
    }
    if let Some(d) = due_at {
        map.insert("dueAt".to_string(), Value::String(d));
    }
    if let Some(n) = notes {
        map.insert("notes".to_string(), Value::String(n));
    }
    if !subtasks.is_empty() {
        map.insert("subtasks".to_string(), json!(subtasks));
    }
    Ok(Value::Object(map))
}

fn read_batch_input(
    args: &[String],
    stdin_override: Option<&str>,
    json_mode: bool,
) -> Result<String, CliError> {
    let mut use_stdin = false;
    let mut file_path: Option<PathBuf> = None;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--stdin" => use_stdin = true,
            "--file" => {
                let p = next_flag_value(args, &mut i, "--file", json_mode)?;
                file_path = Some(PathBuf::from(p));
            }
            other => {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    format!("Unknown batch-add argument: {other}"),
                    json_mode,
                ));
            }
        }
        i += 1;
    }

    if let Some(path) = file_path {
        return fs::read_to_string(&path).map_err(|e| {
            CliError::new(
                "INVALID_ARGS",
                format!("Failed to read {}: {e}", path.display()),
                json_mode,
            )
        });
    }

    if use_stdin {
        if let Some(mock) = stdin_override {
            return Ok(mock.to_string());
        }
        let mut buf = String::new();
        std::io::stdin()
            .read_to_string(&mut buf)
            .map_err(|e| CliError::new("IO_ERROR", format!("Failed to read stdin: {e}"), json_mode))?;
        return Ok(buf);
    }

    Err(CliError::new(
        "INVALID_ARGS",
        "Usage: batch-add --stdin | --file <path>",
        json_mode,
    ))
}

fn parse_update_args(args: &[String], json_mode: bool) -> Result<(String, Value), CliError> {
    let mut id: Option<String> = None;
    let mut body = Map::new();

    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        match arg {
            "--title" => {
                let v = next_flag_value(args, &mut i, "--title", json_mode)?;
                body.insert("title".to_string(), Value::String(v));
            }
            "--priority" => {
                let v = next_flag_value(args, &mut i, "--priority", json_mode)?;
                body.insert("priority".to_string(), Value::String(v));
            }
            "--est" => {
                let raw = next_flag_value(args, &mut i, "--est", json_mode)?;
                if raw == "null" {
                    body.insert("estimatedMin".to_string(), Value::Null);
                } else {
                    let mins = raw.parse::<i64>().map_err(|_| {
                        CliError::new("INVALID_ARGS", format!("Invalid --est value: {raw}"), json_mode)
                    })?;
                    body.insert("estimatedMin".to_string(), json!(mins));
                }
            }
            "--date" => {
                let v = next_flag_value(args, &mut i, "--date", json_mode)?;
                body.insert("scheduledDate".to_string(), Value::String(v));
            }
            "--start" => {
                let raw = next_flag_value(args, &mut i, "--start", json_mode)?;
                if raw == "null" {
                    body.insert("startAt".to_string(), Value::Null);
                } else {
                    body.insert("startAt".to_string(), Value::String(raw));
                }
            }
            "--due" => {
                let raw = next_flag_value(args, &mut i, "--due", json_mode)?;
                if raw == "null" {
                    body.insert("dueAt".to_string(), Value::Null);
                } else {
                    body.insert("dueAt".to_string(), Value::String(raw));
                }
            }
            "--notes" => {
                let raw = next_flag_value(args, &mut i, "--notes", json_mode)?;
                if raw == "null" {
                    body.insert("notes".to_string(), Value::Null);
                } else {
                    body.insert("notes".to_string(), Value::String(raw));
                }
            }
            other if other.starts_with('-') => {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    format!("Unknown update flag: {other}"),
                    json_mode,
                ));
            }
            pos => {
                if id.is_none() {
                    id = Some(pos.to_string());
                } else {
                    return Err(CliError::new(
                        "INVALID_ARGS",
                        format!("Unexpected extra positional argument: {pos}"),
                        json_mode,
                    ));
                }
            }
        }
        i += 1;
    }

    let id = id.ok_or_else(|| {
        CliError::new("INVALID_ARGS", "Usage: update <id> [flags]", json_mode)
    })?;
    Ok((id, Value::Object(body)))
}

fn parse_notify_args(args: &[String], json_mode: bool) -> Result<(String, Value), CliError> {
    let mut task_id: Option<String> = None;
    let mut title: Option<String> = None;
    let mut state: Option<String> = None;
    let mut message: Option<String> = None;
    let mut app_override: Option<String> = None;
    let mut bundle_override: Option<String> = None;
    let mut window_override: Option<String> = None;
    let mut pid_override: Option<i64> = None;
    let mut cwd_override: Option<String> = None;
    let mut no_detect = false;
    let mut auto_focus = true;

    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        match arg {
            "--title" => title = Some(next_flag_value(args, &mut i, "--title", json_mode)?),
            "--state" => state = Some(next_flag_value(args, &mut i, "--state", json_mode)?),
            "--message" | "-m" => message = Some(next_flag_value(args, &mut i, arg, json_mode)?),
            "--app" => app_override = Some(next_flag_value(args, &mut i, "--app", json_mode)?),
            "--bundle-id" => {
                bundle_override = Some(next_flag_value(args, &mut i, "--bundle-id", json_mode)?)
            }
            "--window" => {
                window_override = Some(next_flag_value(args, &mut i, "--window", json_mode)?)
            }
            "--pid" => {
                let raw = next_flag_value(args, &mut i, "--pid", json_mode)?;
                let pid = raw.parse::<i64>().map_err(|_| {
                    CliError::new("INVALID_ARGS", format!("Invalid --pid integer: {raw}"), json_mode)
                })?;
                pid_override = Some(pid);
            }
            "--cwd" => cwd_override = Some(next_flag_value(args, &mut i, "--cwd", json_mode)?),
            "--no-detect" => no_detect = true,
            "--no-auto-focus" => auto_focus = false,
            other if other.starts_with('-') => {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    format!("Unknown notify flag: {other}"),
                    json_mode,
                ));
            }
            pos => {
                if task_id.is_none() {
                    task_id = Some(pos.to_string());
                } else {
                    return Err(CliError::new(
                        "INVALID_ARGS",
                        format!("Unexpected extra positional argument: {pos}"),
                        json_mode,
                    ));
                }
            }
        }
        i += 1;
    }

    let detected = if no_detect {
        Default::default()
    } else {
        detect_current_source_metadata()
    };

    let mut body = Map::new();
    body.insert(
        "state".to_string(),
        Value::String(state.unwrap_or_else(|| "needs_attention".to_string())),
    );
    body.insert("autoFocus".to_string(), Value::Bool(auto_focus));
    if let Some(t) = title {
        body.insert("title".to_string(), Value::String(t));
    }
    if let Some(msg) = message {
        body.insert("message".to_string(), Value::String(msg));
    }
    if let Some(app) = app_override.or(detected.source_app) {
        body.insert("sourceApp".to_string(), Value::String(app));
    }
    if let Some(bundle) = bundle_override.or(detected.source_bundle_id) {
        body.insert("sourceBundleId".to_string(), Value::String(bundle));
    }
    if let Some(win) = window_override.or(detected.source_window_title) {
        body.insert("sourceWindowTitle".to_string(), Value::String(win));
    }
    if let Some(pid) = pid_override.or(detected.source_pid) {
        body.insert("sourcePid".to_string(), json!(pid));
    }
    if let Some(cwd) = cwd_override.or(detected.source_cwd) {
        body.insert("sourceCwd".to_string(), Value::String(cwd));
    }

    let path = match task_id {
        Some(id) => format!("/api/v1/tasks/{}/notify", percent_encode(&id)),
        None => "/api/v1/focus/notify".to_string(),
    };
    Ok((path, Value::Object(body)))
}

fn parse_done_args(args: &[String], json_mode: bool) -> Result<(String, bool), CliError> {
    let mut id: Option<String> = None;
    let mut undo = false;

    for arg in args {
        if arg == "--undo" {
            undo = true;
        } else if arg.starts_with('-') {
            return Err(CliError::new(
                "INVALID_ARGS",
                format!("Unknown done flag: {arg}"),
                json_mode,
            ));
        } else if id.is_none() {
            id = Some(arg.clone());
        } else {
            return Err(CliError::new(
                "INVALID_ARGS",
                format!("Unexpected argument: {arg}"),
                json_mode,
            ));
        }
    }

    let id = id.ok_or_else(|| {
        CliError::new("INVALID_ARGS", "Usage: done <id> [--undo]", json_mode)
    })?;
    Ok((id, undo))
}

fn require_single_positional(
    args: &[String],
    usage: &str,
    json_mode: bool,
) -> Result<String, CliError> {
    if args.len() != 1 || args[0].starts_with('-') {
        return Err(CliError::new(
            "INVALID_ARGS",
            format!("Usage: {usage}"),
            json_mode,
        ));
    }
    Ok(args[0].clone())
}

fn handle_subtask_cmd(
    args: &[String],
    client: &AiHttpClient,
    json_mode: bool,
) -> Result<Value, CliError> {
    let Some(subcmd) = args.first().map(String::as_str) else {
        return Err(CliError::new(
            "INVALID_ARGS",
            "Usage: subtask <add|toggle|delete> ...",
            json_mode,
        ));
    };
    match subcmd {
        "add" => {
            if args.len() != 3 {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    "Usage: subtask add <task_id> <title>",
                    json_mode,
                ));
            }
            let path = format!("/api/v1/tasks/{}/subtasks", percent_encode(&args[1]));
            client
                .request("POST", &path, Some(&json!({ "title": args[2] })))
                .map_err(|e| CliError::from_client(e, json_mode))
        }
        "toggle" => {
            if args.len() != 2 {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    "Usage: subtask toggle <subtask_id>",
                    json_mode,
                ));
            }
            let path = format!("/api/v1/subtasks/{}/toggle", percent_encode(&args[1]));
            client
                .request("POST", &path, None)
                .map_err(|e| CliError::from_client(e, json_mode))
        }
        "delete" => {
            if args.len() != 2 {
                return Err(CliError::new(
                    "INVALID_ARGS",
                    "Usage: subtask delete <subtask_id>",
                    json_mode,
                ));
            }
            let path = format!("/api/v1/subtasks/{}", percent_encode(&args[1]));
            client
                .request("DELETE", &path, None)
                .map_err(|e| CliError::from_client(e, json_mode))
        }
        other => Err(CliError::new(
            "INVALID_ARGS",
            format!("Unknown subtask subcommand: {other}"),
            json_mode,
        )),
    }
}

fn format_human_output(cmd: &str, data: &Value) -> String {
    match cmd {
        "status" => format!(
            "FloatPlan API running (port: {}, version: {})",
            data["port"].as_u64().unwrap_or(0),
            data["version"].as_str().unwrap_or("-")
        ),
        "summary" => format!(
            "Date: {} | Total: {} (Pending: {}, Completed: {}) | Rollover: {} | Est: {}m / {}m (Rem: {}m) | Overdue: {}",
            data["logicalToday"].as_str().unwrap_or("-"),
            data["totalTasks"].as_u64().unwrap_or(0),
            data["pendingTasks"].as_u64().unwrap_or(0),
            data["completedTasks"].as_u64().unwrap_or(0),
            data["rolloverTasks"].as_u64().unwrap_or(0),
            data["estimatedTotalMin"].as_i64().unwrap_or(0),
            data["dailyCapacityMin"].as_i64().unwrap_or(0),
            data["remainingCapacityMin"].as_i64().unwrap_or(0),
            data["overdueCount"].as_u64().unwrap_or(0),
        ),
        "list" => {
            let Some(arr) = data.as_array() else {
                return serde_json::to_string_pretty(data).unwrap_or_default();
            };
            if arr.is_empty() {
                return "No tasks found.".to_string();
            }
            let mut lines = Vec::with_capacity(arr.len());
            for task in arr {
                let mark = if task["status"].as_str() == Some("completed") {
                    "x"
                } else if task["status"].as_str() == Some("abandoned") {
                    "-"
                } else {
                    " "
                };
                let est = task["estimatedMin"]
                    .as_i64()
                    .map(|m| format!(" ({m}m)"))
                    .unwrap_or_default();
                lines.push(format!(
                    "[{mark}] [{}] {} — {} [{}]{}",
                    task["priority"].as_str().unwrap_or("P2"),
                    task["title"].as_str().unwrap_or(""),
                    task["scheduledDate"].as_str().unwrap_or(""),
                    task["id"].as_str().unwrap_or(""),
                    est
                ));
            }
            lines.join("\n")
        }
        _ => serde_json::to_string_pretty(data).unwrap_or_else(|_| data.to_string()),
    }
}

fn cli_help_text() -> String {
    [
        "FloatPlan CLI (talks to running FloatPlan desktop app via local HTTP API)",
        "",
        "Global flags:",
        "  --json                 Output machine-readable JSON envelope",
        "",
        "Commands:",
        "  status",
        "  summary [--date YYYY-MM-DD]",
        "  list [--date YYYY-MM-DD] [--status pending|completed|abandoned] [--priority P0|P1|P2|P3] [-q|--query TEXT] [--include-deleted]",
        "  add <title> [--priority P0..P3] [--est MIN] [--date YYYY-MM-DD] [--start ISO] [--due ISO] [--notes TEXT] [--subtask TEXT]...",
        "  batch-add --stdin | --file <path>",
        "  update <id> [--title ...] [--priority ...] [--est MIN|null] [--date ...] [--start ISO|null] [--due ISO|null] [--notes TEXT|null]",
        "  done <id> [--undo]",
        "  delete <id>",
        "  restore <id>",
        "  defer <id> <today|tomorrow|plus_1h|+1h>",
        "  notify [<task_id>] [--title TEXT] [--state needs_attention|waiting|focusing] [--message TEXT] [--app NAME] [--bundle-id ID] [--window TITLE] [--pid N] [--cwd PATH] [--no-detect] [--no-auto-focus]",
        "  subtask add <task_id> <title>",
        "  subtask toggle <subtask_id>",
        "  subtask delete <subtask_id>",
        "  help",
    ]
    .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai_service::{APP_NOT_RUNNING_CODE, APP_NOT_RUNNING_MESSAGE};
    use crate::api_server::{ApiServerState, OnTasksMutated};
    use crate::db::Database;
    use std::sync::{Arc, Mutex};
    use uuid::Uuid;

    fn vec_args(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn cli_end_to_end_and_offline_json_error() {
        let temp_dir =
            std::env::temp_dir().join(format!("floatplan_cli_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();
        let db = Database::open_in_memory(None).unwrap();
        let settings = db.ensure_ai_api_token().unwrap();
        let db_arc = Arc::new(Mutex::new(db));
        let on_mutated: OnTasksMutated = Arc::new(|| {});
        let server = ApiServerState::new(temp_dir.clone(), db_arc, on_mutated);
        server.start(0, settings.ai_api_token).unwrap();

        let client = AiHttpClient::new(temp_dir.clone());

        // status --json
        let (status_out, is_json) = execute_cli(&vec_args(&["--json", "status"]), &client).unwrap();
        assert!(is_json);
        let status_val: Value = serde_json::from_str(&status_out).unwrap();
        assert_eq!(status_val["ok"], true);
        assert_eq!(status_val["data"]["status"], "ok");

        // add with multiple --subtask and --json after subcommand
        let (add_out, _) = execute_cli(
            &vec_args(&[
                "add",
                "CLI 任务",
                "--priority",
                "P1",
                "--est",
                "30",
                "--date",
                "2026-12-08",
                "--subtask",
                "步骤1",
                "--subtask",
                "步骤2",
                "--json",
            ]),
            &client,
        )
        .unwrap();
        let add_val: Value = serde_json::from_str(&add_out).unwrap();
        let task_id = add_val["data"]["id"].as_str().unwrap().to_string();
        assert_eq!(add_val["data"]["subtasks"].as_array().unwrap().len(), 2);

        // batch-add --stdin
        let batch_json = r#"[{"title":"Batch 1","scheduledDate":"2026-12-08"}]"#;
        let (batch_out, _) = execute_cli_with_stdin(
            &vec_args(&["batch-add", "--stdin", "--json"]),
            &client,
            Some(batch_json),
        )
        .unwrap();
        let batch_val: Value = serde_json::from_str(&batch_out).unwrap();
        assert_eq!(batch_val["data"].as_array().unwrap().len(), 1);

        // update --est null
        let (upd_out, _) = execute_cli(
            &vec_args(&["update", &task_id, "--est", "null", "--priority", "P0", "--json"]),
            &client,
        )
        .unwrap();
        let upd_val: Value = serde_json::from_str(&upd_out).unwrap();
        assert_eq!(upd_val["data"]["priority"], "P0");
        assert!(upd_val["data"]["estimatedMin"].is_null());

        // done & done --undo
        let (done_out, _) =
            execute_cli(&vec_args(&["done", &task_id, "--json"]), &client).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&done_out).unwrap()["data"]["status"],
            "completed"
        );
        let (undo_out, _) =
            execute_cli(&vec_args(&["done", &task_id, "--undo", "--json"]), &client).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&undo_out).unwrap()["data"]["status"],
            "pending"
        );

        // list human readable & query
        let (list_out, is_json_list) =
            execute_cli(&vec_args(&["list", "-q", "CLI"]), &client).unwrap();
        assert!(!is_json_list);
        assert!(list_out.contains("CLI 任务"));

        // subtask add/toggle/delete
        let (sub_add, _) = execute_cli(
            &vec_args(&["subtask", "add", &task_id, "步骤3", "--json"]),
            &client,
        )
        .unwrap();
        let sub_id = serde_json::from_str::<Value>(&sub_add).unwrap()["data"]["id"]
            .as_str()
            .unwrap()
            .to_string();
        let (sub_tog, _) =
            execute_cli(&vec_args(&["subtask", "toggle", &sub_id, "--json"]), &client).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&sub_tog).unwrap()["data"]["completed"],
            true
        );
        execute_cli(&vec_args(&["subtask", "delete", &sub_id, "--json"]), &client).unwrap();

        // defer, delete, restore, summary
        execute_cli(
            &vec_args(&["defer", &task_id, "tomorrow", "--json"]),
            &client,
        )
        .unwrap();
        execute_cli(&vec_args(&["delete", &task_id, "--json"]), &client).unwrap();
        execute_cli(&vec_args(&["restore", &task_id, "--json"]), &client).unwrap();
        let (sum_out, _) =
            execute_cli(&vec_args(&["summary", "--date", "2026-12-08"]), &client).unwrap();
        assert!(sum_out.contains("2026-12-08"));

        // notify with explicit app metadata
        let (notify_out, _) = execute_cli(
            &vec_args(&[
                "notify",
                &task_id,
                "--state",
                "needs_attention",
                "--message",
                "Needs input",
                "--app",
                "Cursor",
                "--no-detect",
                "--json",
            ]),
            &client,
        )
        .unwrap();
        let notify_val: Value = serde_json::from_str(&notify_out).unwrap();
        assert_eq!(notify_val["data"]["focusState"], "needs_attention");
        assert_eq!(notify_val["data"]["attentionMessage"], "Needs input");
        assert_eq!(notify_val["data"]["sourceApp"], "Cursor");

        // Stop server and check offline --json error
        server.stop();
        let err = execute_cli(&vec_args(&["summary", "--json"]), &client).unwrap_err();
        assert!(err.json_mode);
        let formatted: Value = serde_json::from_str(&err.format_output()).unwrap();
        assert_eq!(formatted["ok"], false);
        assert_eq!(formatted["error"]["code"], APP_NOT_RUNNING_CODE);
        assert_eq!(formatted["error"]["message"], APP_NOT_RUNNING_MESSAGE);

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
