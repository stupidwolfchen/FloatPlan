use crate::ai_service::{percent_encode, AiClientError, AiHttpClient};
use serde_json::{json, Map, Value};
use std::io::{self, BufRead, Write};
use std::path::PathBuf;

pub fn run_mcp_stdio() -> i32 {
    let client = AiHttpClient::from_env().unwrap_or_else(|e| {
        eprintln!("[weilan-floating-todo] warning resolving data dir: {e}");
        AiHttpClient::new(PathBuf::new())
    });

    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut reader = io::BufReader::new(stdin.lock());
    let mut writer = io::BufWriter::new(stdout.lock());
    let mut line = String::new();

    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => break,
            Ok(_) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                if let Some(resp) = handle_jsonrpc_line(trimmed, &client) {
                    if let Err(e) = writeln!(writer, "{resp}") {
                        eprintln!("[weilan-floating-todo] stdout write error: {e}");
                        return 1;
                    }
                    if let Err(e) = writer.flush() {
                        eprintln!("[weilan-floating-todo] stdout flush error: {e}");
                        return 1;
                    }
                }
            }
            Err(e) => {
                eprintln!("[weilan-floating-todo] stdin read error: {e}");
                return 1;
            }
        }
    }

    0
}

pub fn handle_jsonrpc_line(line: &str, client: &AiHttpClient) -> Option<String> {
    let req: Value = match serde_json::from_str(line) {
        Ok(v) => v,
        Err(e) => {
            return Some(jsonrpc_error(
                Value::Null,
                -32700,
                &format!("Parse error: {e}"),
            ));
        }
    };

    let id = req.get("id").cloned();
    let method = match req.get("method").and_then(Value::as_str) {
        Some(m) => m,
        None => {
            return id.map(|req_id| jsonrpc_error(req_id, -32600, "Invalid Request: missing method"));
        }
    };

    // Notifications (no id, or notifications/*) do not expect a response.
    if method.starts_with("notifications/") || id.is_none() {
        return None;
    }
    let req_id = id.unwrap_or(Value::Null);
    let params = req.get("params").cloned().unwrap_or_else(|| json!({}));

    let resp = match method {
        "initialize" => {
            let protocol_version = params
                .get("protocolVersion")
                .and_then(Value::as_str)
                .unwrap_or("2024-11-05");
            json!({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "protocolVersion": protocol_version,
                    "capabilities": {
                        "tools": {
                            "listChanged": false
                        }
                    },
                    "serverInfo": {
                        "name": "weilan-floating-todo",
                        "version": env!("CARGO_PKG_VERSION")
                    }
                }
            })
        }
        "ping" => json!({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {}
        }),
        "tools/list" => json!({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "tools": mcp_tool_definitions()
            }
        }),
        "tools/call" => {
            let name = match params.get("name").and_then(Value::as_str) {
                Some(n) => n,
                None => {
                    return Some(jsonrpc_error(
                        req_id,
                        -32602,
                        "Invalid params: missing tool name",
                    ));
                }
            };
            let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
            let tool_result = dispatch_tool_call(name, &args, client);
            json!({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": tool_result
            })
        }
        _ => {
            return Some(jsonrpc_error(
                req_id,
                -32601,
                &format!("Method not found: {method}"),
            ));
        }
    };

    Some(serde_json::to_string(&resp).unwrap_or_default())
}

fn jsonrpc_error(id: Value, code: i64, message: &str) -> String {
    serde_json::to_string(&json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": {
            "code": code,
            "message": message,
        }
    }))
    .unwrap_or_default()
}

fn tool_success(data: Value) -> Value {
    let text = serde_json::to_string_pretty(&data).unwrap_or_else(|_| data.to_string());
    json!({
        "content": [{ "type": "text", "text": text }],
        "isError": false
    })
}

fn tool_error(code: &str, message: &str) -> Value {
    json!({
        "content": [{ "type": "text", "text": format!("[{code}] {message}") }],
        "isError": true
    })
}

fn map_client_result(res: Result<Value, AiClientError>) -> Value {
    match res {
        Ok(val) => tool_success(val),
        Err(err) => tool_error(&err.code, &err.message),
    }
}

fn require_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, Value> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| tool_error("INVALID_PARAMS", &format!("Missing required string parameter: {key}")))
}

fn dispatch_tool_call(name: &str, args: &Value, client: &AiHttpClient) -> Value {
    match name {
        "list_tasks" => {
            let mut params = Vec::new();
            if let Some(date) = args.get("date").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
                params.push(format!("date={}", percent_encode(date.trim())));
            }
            if let Some(status) = args.get("status").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
                params.push(format!("status={}", percent_encode(status.trim())));
            }
            if let Some(priority) = args.get("priority").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
                params.push(format!("priority={}", percent_encode(priority.trim())));
            }
            if let Some(query) = args.get("query").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
                params.push(format!("q={}", percent_encode(query.trim())));
            }
            if args.get("includeDeleted").and_then(Value::as_bool) == Some(true) {
                params.push("include_deleted=true".to_string());
            }
            let path = if params.is_empty() {
                "/api/v1/tasks".to_string()
            } else {
                format!("/api/v1/tasks?{}", params.join("&"))
            };
            map_client_result(client.request("GET", &path, None))
        }
        "get_daily_summary" => {
            let path = match args.get("date").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
                Some(d) => format!("/api/v1/summary?date={}", percent_encode(d.trim())),
                None => "/api/v1/summary".to_string(),
            };
            map_client_result(client.request("GET", &path, None))
        }
        "create_task" => {
            if let Err(err_val) = require_str(args, "title") {
                return err_val;
            }
            map_client_result(client.request("POST", "/api/v1/tasks", Some(args)))
        }
        "batch_create_tasks" => {
            let Some(tasks) = args.get("tasks").and_then(Value::as_array) else {
                return tool_error("INVALID_PARAMS", "Missing required array parameter: tasks");
            };
            if tasks.is_empty() {
                return tool_error("INVALID_PARAMS", "tasks array cannot be empty");
            }
            for (idx, item) in tasks.iter().enumerate() {
                let valid = item
                    .get("title")
                    .and_then(Value::as_str)
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false);
                if !valid {
                    return tool_error(
                        "INVALID_PARAMS",
                        &format!("tasks[{idx}].title must be a non-empty string"),
                    );
                }
            }
            map_client_result(client.request("POST", "/api/v1/tasks/batch", Some(args)))
        }
        "update_task" => {
            let id = match require_str(args, "id") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let mut body = Map::new();
            for key in [
                "title",
                "priority",
                "estimatedMin",
                "startAt",
                "dueAt",
                "notes",
                "scheduledDate",
            ] {
                if let Some(val) = args.get(key) {
                    body.insert(key.to_string(), val.clone());
                }
            }
            let path = format!("/api/v1/tasks/{}", percent_encode(id));
            map_client_result(client.request("PATCH", &path, Some(&Value::Object(body))))
        }
        "complete_task" => {
            let id = match require_str(args, "id") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let completed = match args.get("completed") {
                None => true,
                Some(Value::Bool(b)) => *b,
                Some(_) => {
                    return tool_error(
                        "INVALID_PARAMS",
                        "Parameter 'completed' must be a boolean",
                    );
                }
            };
            let path = format!("/api/v1/tasks/{}/complete", percent_encode(id));
            map_client_result(client.request("POST", &path, Some(&json!({ "completed": completed }))))
        }
        "soft_delete_task" => {
            let id = match require_str(args, "id") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let path = format!("/api/v1/tasks/{}/delete", percent_encode(id));
            map_client_result(client.request("POST", &path, None))
        }
        "restore_task" => {
            let id = match require_str(args, "id") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let path = format!("/api/v1/tasks/{}/restore", percent_encode(id));
            map_client_result(client.request("POST", &path, None))
        }
        "defer_task" => {
            let id = match require_str(args, "id") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let mode = match require_str(args, "mode") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let path = format!("/api/v1/tasks/{}/defer", percent_encode(id));
            map_client_result(client.request("POST", &path, Some(&json!({ "mode": mode }))))
        }
        "add_subtask" => {
            let task_id = match require_str(args, "taskId") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let title = match require_str(args, "title") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let path = format!("/api/v1/tasks/{}/subtasks", percent_encode(task_id));
            map_client_result(client.request("POST", &path, Some(&json!({ "title": title }))))
        }
        "toggle_subtask" => {
            let subtask_id = match require_str(args, "subtaskId") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let path = format!("/api/v1/subtasks/{}/toggle", percent_encode(subtask_id));
            map_client_result(client.request("POST", &path, None))
        }
        "delete_subtask" => {
            let subtask_id = match require_str(args, "subtaskId") {
                Ok(v) => v,
                Err(err_val) => return err_val,
            };
            let path = format!("/api/v1/subtasks/{}", percent_encode(subtask_id));
            map_client_result(client.request("DELETE", &path, None))
        }
        "notify_task" => {
            let path = match args.get("taskId").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()) {
                Some(id) => format!("/api/v1/tasks/{}/notify", percent_encode(id)),
                None => "/api/v1/focus/notify".to_string(),
            };
            map_client_result(client.request("POST", &path, Some(args)))
        }
        _ => tool_error("UNKNOWN_TOOL", &format!("Unknown tool: {name}")),
    }
}

pub fn mcp_tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "list_tasks",
            "description": "List FloatPlan tasks filtered by optional scheduled date, status, priority, search query, or soft-deleted flag.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "date": { "type": "string", "description": "Scheduled date YYYY-MM-DD" },
                    "status": { "type": "string", "enum": ["pending", "completed", "abandoned"] },
                    "priority": { "type": "string", "enum": ["P0", "P1", "P2", "P3"] },
                    "query": { "type": "string", "description": "Case-insensitive substring match against task title" },
                    "includeDeleted": { "type": "boolean", "description": "Include soft-deleted tasks" }
                }
            }
        }),
        json!({
            "name": "get_daily_summary",
            "description": "Get FloatPlan daily task counts, capacity utilization, rollover count, and overdue count.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "date": { "type": "string", "description": "Logical date YYYY-MM-DD (defaults to today)" }
                }
            }
        }),
        json!({
            "name": "create_task",
            "description": "Create a new FloatPlan task with optional priority, estimate, schedule, time window, and subtasks.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "title": { "type": "string" },
                    "priority": { "type": "string", "enum": ["P0", "P1", "P2", "P3"] },
                    "estimatedMin": { "type": "integer" },
                    "startAt": { "type": "string", "description": "ISO-8601 RFC3339 timestamp" },
                    "dueAt": { "type": "string", "description": "ISO-8601 RFC3339 timestamp" },
                    "notes": { "type": "string", "description": "Optional URL, error snippet, or task notes" },
                    "scheduledDate": { "type": "string", "description": "YYYY-MM-DD (defaults to logical today)" },
                    "subtasks": {
                        "type": "array",
                        "items": { "type": "string" }
                    }
                },
                "required": ["title"]
            }
        }),
        json!({
            "name": "batch_create_tasks",
            "description": "Batch create multiple FloatPlan tasks (each optionally with subtasks) in one call.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "tasks": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "title": { "type": "string" },
                                "priority": { "type": "string", "enum": ["P0", "P1", "P2", "P3"] },
                                "estimatedMin": { "type": "integer" },
                                "startAt": { "type": "string" },
                                "dueAt": { "type": "string" },
                                "notes": { "type": "string" },
                                "scheduledDate": { "type": "string" },
                                "subtasks": {
                                    "type": "array",
                                    "items": { "type": "string" }
                                }
                            },
                            "required": ["title"]
                        }
                    }
                },
                "required": ["tasks"]
            }
        }),
        json!({
            "name": "update_task",
            "description": "Update task fields. Pass null for estimatedMin, startAt, dueAt, or notes to clear them.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string" },
                    "title": { "type": "string" },
                    "priority": { "type": "string", "enum": ["P0", "P1", "P2", "P3"] },
                    "estimatedMin": { "type": ["integer", "null"] },
                    "startAt": { "type": ["string", "null"] },
                    "dueAt": { "type": ["string", "null"] },
                    "notes": { "type": ["string", "null"] },
                    "scheduledDate": { "type": "string" }
                },
                "required": ["id"]
            }
        }),
        json!({
            "name": "complete_task",
            "description": "Idempotently mark a task completed (default) or reopen it to pending.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string" },
                    "completed": { "type": "boolean", "default": true }
                },
                "required": ["id"]
            }
        }),
        json!({
            "name": "soft_delete_task",
            "description": "Soft-delete a task (can be restored later).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string" }
                },
                "required": ["id"]
            }
        }),
        json!({
            "name": "restore_task",
            "description": "Restore a soft-deleted task.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string" }
                },
                "required": ["id"]
            }
        }),
        json!({
            "name": "defer_task",
            "description": "Defer a task to today, tomorrow, or +1h / plus_1h.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string" },
                    "mode": { "type": "string", "enum": ["today", "tomorrow", "plus_1h", "+1h"] }
                },
                "required": ["id", "mode"]
            }
        }),
        json!({
            "name": "add_subtask",
            "description": "Add a subtask to an existing task.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "taskId": { "type": "string" },
                    "title": { "type": "string" }
                },
                "required": ["taskId", "title"]
            }
        }),
        json!({
            "name": "toggle_subtask",
            "description": "Toggle a subtask's completion state.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "subtaskId": { "type": "string" }
                },
                "required": ["subtaskId"]
            }
        }),
        json!({
            "name": "delete_subtask",
            "description": "Delete a subtask permanently.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "subtaskId": { "type": "string" }
                },
                "required": ["subtaskId"]
            }
        }),
        json!({
            "name": "notify_task",
            "description": "Update a parallel focus slot state (focusing, waiting, needs_attention), optionally trigger a capsule pulse, and attach source app/window metadata for one-click jump back.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "taskId": { "type": "string", "description": "Optional target task ID (defaults to active focused task or title match)" },
                    "title": { "type": "string", "description": "Optional partial title match when taskId is omitted" },
                    "state": { "type": "string", "enum": ["focusing", "waiting", "needs_attention"], "default": "needs_attention" },
                    "message": { "type": "string", "description": "Short status or attention prompt shown on the Focus Capsule" },
                    "autoFocus": { "type": "boolean", "default": true },
                    "sourceApp": { "type": "string" },
                    "sourceBundleId": { "type": "string" },
                    "sourceWindowTitle": { "type": "string" },
                    "sourcePid": { "type": "integer" },
                    "sourceCwd": { "type": "string" }
                }
            }
        }),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai_service::{APP_NOT_RUNNING_CODE, APP_NOT_RUNNING_MESSAGE};
    use crate::api_server::{ApiServerState, OnTasksMutated};
    use crate::db::Database;
    use std::fs;
    use std::sync::{Arc, Mutex};
    use uuid::Uuid;

    #[test]
    fn initialize_and_tools_list_expose_13_tools() {
        let client = AiHttpClient::new(PathBuf::from("/nonexistent"));

        let init_line = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}"#;
        let init_resp: Value =
            serde_json::from_str(&handle_jsonrpc_line(init_line, &client).unwrap()).unwrap();
        assert_eq!(init_resp["id"], 1);
        assert_eq!(init_resp["result"]["serverInfo"]["name"], "weilan-floating-todo");
        assert_eq!(init_resp["result"]["protocolVersion"], "2024-11-05");

        let notif = r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#;
        assert!(handle_jsonrpc_line(notif, &client).is_none());

        let list_line = r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#;
        let list_resp: Value =
            serde_json::from_str(&handle_jsonrpc_line(list_line, &client).unwrap()).unwrap();
        let tools = list_resp["result"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 13);

        let names: Vec<&str> = tools
            .iter()
            .map(|t| t["name"].as_str().unwrap())
            .collect();
        for expected in [
            "list_tasks",
            "get_daily_summary",
            "create_task",
            "batch_create_tasks",
            "update_task",
            "complete_task",
            "soft_delete_task",
            "restore_task",
            "defer_task",
            "add_subtask",
            "toggle_subtask",
            "delete_subtask",
            "notify_task",
        ] {
            assert!(names.contains(&expected), "missing tool {expected}");
        }
    }

    #[test]
    fn tools_call_handles_live_server_and_offline_error() {
        let temp_dir =
            std::env::temp_dir().join(format!("floatplan_mcp_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();
        let db = Database::open_in_memory(None).unwrap();
        let settings = db.ensure_ai_api_token().unwrap();
        let db_arc = Arc::new(Mutex::new(db));
        let on_mutated: OnTasksMutated = Arc::new(|| {});
        let server = ApiServerState::new(temp_dir.clone(), db_arc, on_mutated);
        server.start(0, settings.ai_api_token).unwrap();

        let client = AiHttpClient::new(temp_dir.clone());

        let create_req = json!({
            "jsonrpc": "2.0",
            "id": 10,
            "method": "tools/call",
            "params": {
                "name": "create_task",
                "arguments": {
                    "title": "MCP 测试任务",
                    "priority": "P1",
                    "estimatedMin": 25,
                    "scheduledDate": "2026-12-08",
                    "subtasks": ["子步骤 1"]
                }
            }
        });
        let resp: Value = serde_json::from_str(
            &handle_jsonrpc_line(&create_req.to_string(), &client).unwrap(),
        )
        .unwrap();
        assert_eq!(resp["result"]["isError"], false);
        let text = resp["result"]["content"][0]["text"].as_str().unwrap();
        let created: Value = serde_json::from_str(text).unwrap();
        assert_eq!(created["title"], "MCP 测试任务");
        assert_eq!(created["subtasks"].as_array().unwrap().len(), 1);

        let summary_req = json!({
            "jsonrpc": "2.0",
            "id": 11,
            "method": "tools/call",
            "params": {
                "name": "get_daily_summary",
                "arguments": { "date": "2026-12-08" }
            }
        });
        let summary_resp: Value = serde_json::from_str(
            &handle_jsonrpc_line(&summary_req.to_string(), &client).unwrap(),
        )
        .unwrap();
        assert_eq!(summary_resp["result"]["isError"], false);
        let summary_data: Value = serde_json::from_str(
            summary_resp["result"]["content"][0]["text"].as_str().unwrap(),
        )
        .unwrap();
        assert_eq!(summary_data["totalTasks"], 1);

        // Passing non-boolean "false" to complete_task must fail with INVALID_PARAMS rather than defaulting to true
        let bad_complete_req = json!({
            "jsonrpc": "2.0",
            "id": 12,
            "method": "tools/call",
            "params": {
                "name": "complete_task",
                "arguments": {
                    "id": created["id"],
                    "completed": "false"
                }
            }
        });
        let bad_complete_resp: Value = serde_json::from_str(
            &handle_jsonrpc_line(&bad_complete_req.to_string(), &client).unwrap(),
        )
        .unwrap();
        assert_eq!(bad_complete_resp["result"]["isError"], true);
        let bad_err = bad_complete_resp["result"]["content"][0]["text"].as_str().unwrap();
        assert!(bad_err.contains("INVALID_PARAMS"));

        // Stop server and verify APP_NOT_RUNNING tool error
        server.stop();
        let offline_resp: Value = serde_json::from_str(
            &handle_jsonrpc_line(&summary_req.to_string(), &client).unwrap(),
        )
        .unwrap();
        assert_eq!(offline_resp["result"]["isError"], true);
        let err_text = offline_resp["result"]["content"][0]["text"].as_str().unwrap();
        assert!(err_text.contains(APP_NOT_RUNNING_CODE));
        assert!(err_text.contains(APP_NOT_RUNNING_MESSAGE));

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
