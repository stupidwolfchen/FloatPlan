use crate::ai_service::{
    compute_daily_summary, find_subsequence, logical_today_for_hour, percent_decode,
    remove_discovery_file, write_discovery_file, ApiDiscoveryFile,
};
use crate::db::{CreateTaskInput, Database, Settings, TaskFilter, UpdateTaskInput};
use crate::ai_squad::{AiSquadEventInput, AiSquadStore};
use crate::source_window::SourceWindowMeta;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

pub type OnTasksMutated = Arc<dyn Fn() + Send + Sync>;
pub type OnFocusAttention = Arc<dyn Fn(Value) + Send + Sync>;

struct RunningServer {
    preferred_port: u16,
    bound_port: u16,
    token: String,
    shutdown: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

pub struct ApiServerState {
    app_data_dir: PathBuf,
    db: Arc<Mutex<Database>>,
    ai_squad: Arc<Mutex<AiSquadStore>>,
    on_tasks_mutated: OnTasksMutated,
    on_focus_attention: Arc<Mutex<Option<OnFocusAttention>>>,
    on_ai_activity: Arc<Mutex<Option<OnFocusAttention>>>,
    on_ai_squad_updated: Arc<Mutex<Option<OnFocusAttention>>>,
    inner: Mutex<Option<RunningServer>>,
}

impl ApiServerState {
    pub fn new(
        app_data_dir: PathBuf,
        db: Arc<Mutex<Database>>,
        on_tasks_mutated: OnTasksMutated,
    ) -> Self {
        Self {
            app_data_dir,
            db,
            ai_squad: Arc::new(Mutex::new(AiSquadStore::new())),
            on_tasks_mutated,
            on_focus_attention: Arc::new(Mutex::new(None)),
            on_ai_activity: Arc::new(Mutex::new(None)),
            on_ai_squad_updated: Arc::new(Mutex::new(None)),
            inner: Mutex::new(None),
        }
    }

    pub fn ai_squad(&self) -> Arc<Mutex<AiSquadStore>> {
        Arc::clone(&self.ai_squad)
    }

    pub fn set_attention_handler(&self, handler: OnFocusAttention) {
        if let Ok(mut guard) = self.on_focus_attention.lock() {
            *guard = Some(handler);
        }
    }

    pub fn set_activity_handler(&self, handler: OnFocusAttention) {
        if let Ok(mut guard) = self.on_ai_activity.lock() {
            *guard = Some(handler);
        }
    }

    pub fn set_ai_squad_handler(&self, handler: OnFocusAttention) {
        if let Ok(mut guard) = self.on_ai_squad_updated.lock() {
            *guard = Some(handler);
        }
    }

    pub fn start(&self, preferred_port: u16, token: String) -> Result<u16, String> {
        if token.trim().is_empty() {
            return Err("AI API token cannot be empty".to_string());
        }
        self.stop();

        let (listener, bound_port) = bind_listener(preferred_port)?;
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("set nonblocking listener: {e}"))?;

        let discovery = ApiDiscoveryFile {
            host: "127.0.0.1".to_string(),
            port: bound_port,
            token: token.clone(),
            pid: std::process::id(),
            version: env!("CARGO_PKG_VERSION").to_string(),
        };
        write_discovery_file(&self.app_data_dir, &discovery)?;

        let shutdown = Arc::new(AtomicBool::new(false));
        let shutdown_flag = Arc::clone(&shutdown);
        let db = Arc::clone(&self.db);
        let ai_squad = Arc::clone(&self.ai_squad);
        let on_mutated = Arc::clone(&self.on_tasks_mutated);
        let on_attention = Arc::clone(&self.on_focus_attention);
        let on_activity = Arc::clone(&self.on_ai_activity);
        let on_squad_updated = Arc::clone(&self.on_ai_squad_updated);
        let expected_token = token.clone();

        let handle = thread::spawn(move || {
            while !shutdown_flag.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let db = Arc::clone(&db);
                        let ai_squad = Arc::clone(&ai_squad);
                        let on_mutated = Arc::clone(&on_mutated);
                        let on_attention = Arc::clone(&on_attention);
                        let on_activity = Arc::clone(&on_activity);
                        let on_squad_updated = Arc::clone(&on_squad_updated);
                        let expected_token = expected_token.clone();
                        thread::spawn(move || {
                            handle_connection(
                                stream,
                                &db,
                                &ai_squad,
                                &on_mutated,
                                &on_attention,
                                &on_activity,
                                &on_squad_updated,
                                &expected_token,
                                bound_port,
                            );
                        });
                    }
                    Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(25));
                    }
                    Err(_) => {
                        thread::sleep(Duration::from_millis(25));
                    }
                }
            }
        });

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "api server lock poisoned".to_string())?;
        *guard = Some(RunningServer {
            preferred_port,
            bound_port,
            token,
            shutdown,
            handle: Some(handle),
        });

        Ok(bound_port)
    }

    pub fn stop(&self) {
        let existing = {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            guard.take()
        };

        if let Some(mut srv) = existing {
            srv.shutdown.store(true, Ordering::SeqCst);
            if let Some(handle) = srv.handle.take() {
                let _ = handle.join();
            }
        }
        remove_discovery_file(&self.app_data_dir);
    }

    pub fn sync(&self, settings: &Settings) -> Result<(), String> {
        if !settings.ai_api_enabled {
            self.stop();
            return Ok(());
        }

        let already_matches = {
            let guard = self
                .inner
                .lock()
                .map_err(|_| "api server lock poisoned".to_string())?;
            match guard.as_ref() {
                Some(srv) => {
                    srv.preferred_port == settings.ai_api_port
                        && srv.token == settings.ai_api_token
                }
                None => false,
            }
        };

        if already_matches {
            return Ok(());
        }

        self.start(settings.ai_api_port, settings.ai_api_token.clone())?;
        Ok(())
    }

    pub fn status(&self) -> (bool, Option<u16>) {
        match self.inner.lock() {
            Ok(guard) => match guard.as_ref() {
                Some(srv) => (true, Some(srv.bound_port)),
                None => (false, None),
            },
            Err(_) => (false, None),
        }
    }
}

impl Drop for ApiServerState {
    fn drop(&mut self) {
        self.stop();
    }
}

fn bind_listener(preferred_port: u16) -> Result<(TcpListener, u16), String> {
    if preferred_port == 0 {
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .map_err(|e| format!("bind ephemeral port: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("local_addr: {e}"))?
            .port();
        return Ok((listener, port));
    }

    let end_port = preferred_port.saturating_add(20);
    for port in preferred_port..=end_port {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
            let actual = listener
                .local_addr()
                .map(|a| a.port())
                .unwrap_or(port);
            return Ok((listener, actual));
        }
    }

    Err(format!(
        "无法绑定本地 AI API 端口 ({preferred_port}..={end_port})"
    ))
}

struct HttpRequest {
    method: String,
    target: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_http_request(stream: &mut TcpStream) -> Result<HttpRequest, (u16, String)> {
    const MAX_HEADER_BYTES: usize = 64 * 1024;
    const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

    let mut raw = Vec::with_capacity(2048);
    let mut buf = [0u8; 4096];
    let header_end;

    loop {
        let n = stream
            .read(&mut buf)
            .map_err(|e| (400, format!("read request: {e}")))?;
        if n == 0 {
            return Err((400, "empty HTTP request".to_string()));
        }
        raw.extend_from_slice(&buf[..n]);
        if let Some(pos) = find_subsequence(&raw, b"\r\n\r\n") {
            header_end = pos;
            break;
        }
        if raw.len() > MAX_HEADER_BYTES {
            return Err((431, "HTTP headers too large".to_string()));
        }
    }

    let header_str = std::str::from_utf8(&raw[..header_end])
        .map_err(|_| (400, "non-UTF8 HTTP headers".to_string()))?;
    let mut lines = header_str.split("\r\n");
    let request_line = lines
        .next()
        .ok_or_else(|| (400, "missing request line".to_string()))?;
    let mut parts = request_line.split_whitespace();
    let method = parts
        .next()
        .ok_or_else(|| (400, "missing HTTP method".to_string()))?
        .to_ascii_uppercase();
    let target = parts
        .next()
        .ok_or_else(|| (400, "missing HTTP target".to_string()))?
        .to_string();

    let mut headers = HashMap::new();
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
        }
    }

    let content_length = headers
        .get("content-length")
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(0);
    if content_length > MAX_BODY_BYTES {
        return Err((413, "request body too large".to_string()));
    }

    let mut body = raw[header_end + 4..].to_vec();
    while body.len() < content_length {
        let n = stream
            .read(&mut buf)
            .map_err(|e| (400, format!("read request body: {e}")))?;
        if n == 0 {
            return Err((400, "unexpected EOF while reading body".to_string()));
        }
        body.extend_from_slice(&buf[..n]);
    }
    body.truncate(content_length);

    Ok(HttpRequest {
        method,
        target,
        headers,
        body,
    })
}

fn handle_connection(
    mut stream: TcpStream,
    db: &Arc<Mutex<Database>>,
    ai_squad: &Arc<Mutex<AiSquadStore>>,
    on_mutated: &OnTasksMutated,
    on_attention: &Arc<Mutex<Option<OnFocusAttention>>>,
    on_activity: &Arc<Mutex<Option<OnFocusAttention>>>,
    on_squad_updated: &Arc<Mutex<Option<OnFocusAttention>>>,
    expected_token: &str,
    bound_port: u16,
) {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let req = match read_http_request(&mut stream) {
        Ok(r) => r,
        Err((status, msg)) => {
            write_error(&mut stream, status, "BAD_REQUEST", &msg);
            return;
        }
    };

    if !is_authorized(&req.headers, expected_token) {
        write_error(
            &mut stream,
            401,
            "UNAUTHORIZED",
            "Missing or invalid Bearer token",
        );
        return;
    }

    let (raw_path, raw_query) = match req.target.split_once('?') {
        Some((p, q)) => (p, Some(q)),
        None => (req.target.as_str(), None),
    };

    let (status, payload, mutated) =
        dispatch_route(&req.method, raw_path, raw_query, &req.body, db, ai_squad, bound_port);

    if status < 300
        && req.method == "POST"
        && (raw_path == "/api/v1/agents/event" || raw_path == "/api/v1/agents/event/")
    {
        if let Ok(guard) = on_squad_updated.lock() {
            if let Some(cb) = guard.as_ref() {
                cb(payload["data"].clone());
            }
        }
    }

    if mutated {
        on_mutated();
        if status < 300 {
            if let Ok(guard) = on_activity.lock() {
                if let Some(cb) = guard.as_ref() {
                    if req.method == "POST"
                        && (raw_path == "/api/v1/tasks/batch" || raw_path == "/api/v1/tasks/batch/")
                    {
                        if let Some(items) = payload["data"].as_array() {
                            for item in items {
                                if let Some(title) = item["title"].as_str() {
                                    cb(json!({
                                        "kind": "created",
                                        "taskId": item["id"],
                                        "title": title,
                                        "sourceApp": item["sourceApp"],
                                        "detail": Value::Null,
                                    }));
                                }
                            }
                        }
                    } else if raw_path.starts_with("/api/v1/subtasks/") {
                        if let Some(title) = payload["data"]["title"].as_str() {
                            cb(json!({
                                "kind": "updated",
                                "taskId": payload["data"]["taskId"],
                                "title": title,
                                "sourceApp": Value::Null,
                                "detail": Value::Null,
                            }));
                        }
                    } else if req.method == "POST"
                        && raw_path.starts_with("/api/v1/tasks/")
                        && (raw_path.ends_with("/subtasks") || raw_path.ends_with("/subtasks/"))
                    {
                        if let Some(title) = payload["data"]["title"].as_str() {
                            cb(json!({
                                "kind": "subtask_added",
                                "taskId": payload["data"]["taskId"],
                                "title": title,
                                "sourceApp": Value::Null,
                                "detail": Value::Null,
                            }));
                        }
                    } else {
                        let focus_state = payload["data"]["focusState"].as_str();
                        let task_status = payload["data"]["status"].as_str();
                        let kind = if focus_state == Some("needs_attention") {
                            "needs_attention"
                        } else if focus_state == Some("waiting") {
                            "waiting"
                        } else if raw_path.ends_with("/complete")
                            || raw_path.ends_with("/complete/")
                            || task_status == Some("completed")
                        {
                            "completed"
                        } else if req.method == "POST"
                            && (raw_path == "/api/v1/tasks" || raw_path == "/api/v1/tasks/")
                        {
                            "created"
                        } else {
                            "updated"
                        };
                        if let Some(title) = payload["data"]["title"].as_str() {
                            cb(json!({
                                "kind": kind,
                                "taskId": payload["data"]["id"],
                                "title": title,
                                "sourceApp": payload["data"]["sourceApp"],
                                "detail": Value::Null,
                            }));
                        }
                    }
                }
            }
        }
        if status < 300
            && (raw_path.ends_with("/notify") || raw_path.ends_with("/notify/"))
            && payload["data"]["focusState"].as_str() == Some("needs_attention")
        {
            if let Ok(guard) = on_attention.lock() {
                if let Some(cb) = guard.as_ref() {
                    cb(json!({
                        "taskId": payload["data"]["id"],
                        "title": payload["data"]["title"],
                        "focusState": payload["data"]["focusState"],
                        "message": payload["data"]["attentionMessage"],
                        "sourceApp": payload["data"]["sourceApp"],
                    }));
                }
            }
        }
    }

    write_json_response(&mut stream, status, &payload);
}

fn is_authorized(headers: &HashMap<String, String>, expected_token: &str) -> bool {
    let Some(auth) = headers.get("authorization") else {
        return false;
    };
    let Some((scheme, token)) = auth.split_once(' ') else {
        return false;
    };
    scheme.eq_ignore_ascii_case("bearer") && token.trim() == expected_token
}

fn parse_query_params(raw_query: Option<&str>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Some(query) = raw_query else {
        return map;
    };
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (k, v) = match pair.split_once('=') {
            Some((k, v)) => (percent_decode(k, true), percent_decode(v, true)),
            None => (percent_decode(pair, true), String::new()),
        };
        map.insert(k, v);
    }
    map
}

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Ok(Some(Option::<T>::deserialize(deserializer)?))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApiCreateTaskRequest {
    title: String,
    priority: Option<String>,
    estimated_min: Option<i64>,
    start_at: Option<String>,
    due_at: Option<String>,
    notes: Option<String>,
    scheduled_date: Option<String>,
    recurrence: Option<String>,
    source_app: Option<String>,
    #[serde(default)]
    subtasks: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum BatchCreateRequest {
    Wrapped { tasks: Vec<ApiCreateTaskRequest> },
    Array(Vec<ApiCreateTaskRequest>),
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApiUpdateTaskBody {
    title: Option<String>,
    priority: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    estimated_min: Option<Option<i64>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    start_at: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    due_at: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    notes: Option<Option<String>>,
    scheduled_date: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    recurrence: Option<Option<String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CompleteBody {
    completed: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeferBody {
    mode: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddSubtaskBody {
    title: String,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct NotifyBody {
    task_id: Option<String>,
    title: Option<String>,
    state: Option<String>,
    message: Option<String>,
    auto_focus: Option<bool>,
    source_app: Option<String>,
    source_bundle_id: Option<String>,
    source_window_title: Option<String>,
    source_pid: Option<i64>,
    source_cwd: Option<String>,
}

fn handle_notify_request(
    db: &Arc<Mutex<Database>>,
    path_task_id: Option<String>,
    body: &[u8],
) -> (u16, Value, bool) {
    let req: NotifyBody = if body.iter().all(|b| b.is_ascii_whitespace()) {
        NotifyBody::default()
    } else {
        match parse_json_body(body) {
            Ok(b) => b,
            Err(resp) => return resp,
        }
    };

    let db = match db.lock() {
        Ok(g) => g,
        Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
    };

    let target_id = match db.resolve_notify_target(
        path_task_id.as_deref().or(req.task_id.as_deref()),
        req.title.as_deref(),
    ) {
        Ok(id) => id,
        Err(e) => return map_db_error(&e),
    };

    let source = SourceWindowMeta {
        source_app: req.source_app,
        source_bundle_id: req.source_bundle_id,
        source_window_title: req.source_window_title,
        source_pid: req.source_pid,
        source_cwd: req.source_cwd,
    };
    let source_opt = if source.has_target() || source.source_cwd.is_some() {
        Some(&source)
    } else {
        None
    };

    let state = req.state.as_deref().unwrap_or("needs_attention");
    let auto_focus = req.auto_focus.unwrap_or(true);

    match db.set_focus_state(&target_id, state, req.message.as_deref(), source_opt, auto_focus) {
        Ok(task) => ok_response(200, json!(task), true),
        Err(e) => map_db_error(&e),
    }
}

fn dispatch_route(
    method: &str,
    raw_path: &str,
    raw_query: Option<&str>,
    body: &[u8],
    db: &Arc<Mutex<Database>>,
    ai_squad: &Arc<Mutex<AiSquadStore>>,
    bound_port: u16,
) -> (u16, Value, bool) {
    let path = raw_path.trim_end_matches('/');
    let query = parse_query_params(raw_query);

    if method == "GET" && path == "/api/v1/health" {
        return ok_response(
            200,
            json!({
                "status": "ok",
                "port": bound_port,
                "version": env!("CARGO_PKG_VERSION"),
            }),
            false,
        );
    }

    if method == "GET" && path == "/api/v1/agents" {
        let quiet = query
            .get("quiet")
            .map(|v| v != "false" && v != "0")
            .unwrap_or(true);
        let mut store = match ai_squad.lock() {
            Ok(g) => g,
            Err(_) => return err_response(500, "INTERNAL_ERROR", "ai_squad lock poisoned"),
        };
        return ok_response(200, json!(store.snapshot(quiet)), false);
    }

    if method == "POST" && path == "/api/v1/agents/event" {
        let input: AiSquadEventInput = match parse_json_body(body) {
            Ok(v) => v,
            Err(resp) => return resp,
        };
        let mut store = match ai_squad.lock() {
            Ok(g) => g,
            Err(_) => return err_response(500, "INTERNAL_ERROR", "ai_squad lock poisoned"),
        };
        let session = store.upsert_event(input);
        return ok_response(200, json!(session), false);
    }

    if method == "GET" && path == "/api/v1/summary" {
        let date_opt = query
            .get("date")
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let db = match db.lock() {
            Ok(g) => g,
            Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
        };
        return match compute_daily_summary(&db, date_opt.as_deref()) {
            Ok(summary) => ok_response(200, json!(summary), false),
            Err(e) => map_db_error(&e),
        };
    }

    if method == "GET" && path == "/api/v1/tasks" {
        let include_deleted = query
            .get("include_deleted")
            .or_else(|| query.get("includeDeleted"))
            .map(|v| v.eq_ignore_ascii_case("true") || v == "1")
            .unwrap_or(false);
        let filter = TaskFilter {
            date: query.get("date").cloned(),
            status: query.get("status").cloned(),
            priority: query.get("priority").cloned(),
            query: query.get("q").or_else(|| query.get("query")).cloned(),
            include_deleted,
        };
        let db = match db.lock() {
            Ok(g) => g,
            Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
        };
        return match db.list_tasks_filtered(&filter) {
            Ok(tasks) => ok_response(200, json!(tasks), false),
            Err(e) => map_db_error(&e),
        };
    }

    if method == "POST" && path == "/api/v1/tasks" {
        let req: ApiCreateTaskRequest = match parse_json_body(body) {
            Ok(r) => r,
            Err(resp) => return resp,
        };
        let mut db = match db.lock() {
            Ok(g) => g,
            Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
        };
        let default_date = match db.get_settings() {
            Ok(s) => logical_today_for_hour(s.rollover_hour),
            Err(e) => return map_db_error(&e),
        };
        let scheduled_date = req
            .scheduled_date
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or(default_date);

        let input = CreateTaskInput {
            title: req.title,
            priority: req.priority,
            estimated_min: req.estimated_min,
            start_at: req.start_at,
            due_at: req.due_at,
            notes: req.notes,
            scheduled_date,
            recurrence: req.recurrence,
            source_app: req.source_app,
        };
        return match db.create_task_with_subtasks(input, &req.subtasks) {
            Ok(task) => ok_response(201, json!(task), true),
            Err(e) => map_db_error(&e),
        };
    }

    if method == "POST" && path == "/api/v1/tasks/batch" {
        let batch_req: BatchCreateRequest = match parse_json_body(body) {
            Ok(r) => r,
            Err(resp) => return resp,
        };
        let items = match batch_req {
            BatchCreateRequest::Wrapped { tasks } => tasks,
            BatchCreateRequest::Array(tasks) => tasks,
        };
        if items.is_empty() {
            return err_response(400, "BAD_REQUEST", "tasks list cannot be empty");
        }
        for (idx, item) in items.iter().enumerate() {
            if item.title.trim().is_empty() {
                return err_response(
                    400,
                    "BAD_REQUEST",
                    &format!("task at index {idx} has empty title"),
                );
            }
        }

        let mut db = match db.lock() {
            Ok(g) => g,
            Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
        };
        let default_date = match db.get_settings() {
            Ok(s) => logical_today_for_hour(s.rollover_hour),
            Err(e) => return map_db_error(&e),
        };

        let mut created = Vec::with_capacity(items.len());
        for item in items {
            let scheduled_date = item
                .scheduled_date
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| default_date.clone());
            let input = CreateTaskInput {
                title: item.title,
                priority: item.priority,
                estimated_min: item.estimated_min,
                start_at: item.start_at,
                due_at: item.due_at,
                notes: item.notes,
                scheduled_date,
                recurrence: item.recurrence,
                source_app: item.source_app,
            };
            match db.create_task_with_subtasks(input, &item.subtasks) {
                Ok(t) => created.push(t),
                Err(e) => return map_db_error(&e),
            }
        }
        return ok_response(201, json!(created), true);
    }

    if method == "POST" && path == "/api/v1/focus/notify" {
        return handle_notify_request(db, None, body);
    }

    if let Some(rest) = path.strip_prefix("/api/v1/tasks/") {
        let segments: Vec<&str> = rest.split('/').collect();
        match (method, segments.as_slice()) {
            ("PATCH", [raw_id]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let patch: ApiUpdateTaskBody = match parse_json_body(body) {
                    Ok(p) => p,
                    Err(resp) => return resp,
                };
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                let input = UpdateTaskInput {
                    id,
                    title: patch.title,
                    priority: patch.priority,
                    estimated_min: patch.estimated_min,
                    start_at: patch.start_at,
                    due_at: patch.due_at,
                    notes: patch.notes,
                    scheduled_date: patch.scheduled_date,
                    recurrence: patch.recurrence,
                };
                return match db.update_task(input) {
                    Ok(task) => ok_response(200, json!(task), true),
                    Err(e) => map_db_error(&e),
                };
            }
            ("POST", [raw_id, "complete"]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let completed = if body.iter().all(|b| b.is_ascii_whitespace()) {
                    true
                } else {
                    let parsed: CompleteBody = match parse_json_body(body) {
                        Ok(b) => b,
                        Err(resp) => return resp,
                    };
                    parsed.completed.unwrap_or(true)
                };
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                return match db.set_task_completed(&id, completed) {
                    Ok(task) => ok_response(200, json!(task), true),
                    Err(e) => map_db_error(&e),
                };
            }
            ("POST", [raw_id, "delete"]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                return match db.soft_delete_task(&id) {
                    Ok(()) => ok_response(200, json!({ "deleted": true, "id": id }), true),
                    Err(e) => map_db_error(&e),
                };
            }
            ("POST", [raw_id, "restore"]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                return match db.restore_task(&id) {
                    Ok(task) => ok_response(200, json!(task), true),
                    Err(e) => map_db_error(&e),
                };
            }
            ("POST", [raw_id, "defer"]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let defer_body: DeferBody = match parse_json_body(body) {
                    Ok(b) => b,
                    Err(resp) => return resp,
                };
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                let logical_today = match db.get_settings() {
                    Ok(s) => logical_today_for_hour(s.rollover_hour),
                    Err(e) => return map_db_error(&e),
                };
                return match db.defer_task(&id, defer_body.mode.trim(), &logical_today) {
                    Ok(task) => ok_response(200, json!(task), true),
                    Err(e) => map_db_error(&e),
                };
            }
            ("POST", [raw_id, "subtasks"]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let sub_body: AddSubtaskBody = match parse_json_body(body) {
                    Ok(b) => b,
                    Err(resp) => return resp,
                };
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                return match db.add_subtask(&id, &sub_body.title) {
                    Ok(sub) => ok_response(201, json!(sub), true),
                    Err(e) => map_db_error(&e),
                };
            }
            ("POST", [raw_id, "notify"]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                return handle_notify_request(db, Some(id), body);
            }
            _ => {}
        }
    }

    if let Some(rest) = path.strip_prefix("/api/v1/subtasks/") {
        let segments: Vec<&str> = rest.split('/').collect();
        match (method, segments.as_slice()) {
            ("POST", [raw_id, "toggle"]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                return match db.toggle_subtask(&id) {
                    Ok(sub) => ok_response(200, json!(sub), true),
                    Err(e) => map_db_error(&e),
                };
            }
            ("DELETE", [raw_id]) if !raw_id.is_empty() => {
                let id = percent_decode(raw_id, false);
                let db = match db.lock() {
                    Ok(g) => g,
                    Err(_) => return err_response(500, "INTERNAL_ERROR", "db lock poisoned"),
                };
                return match db.delete_subtask(&id) {
                    Ok(()) => ok_response(200, json!({ "deleted": true, "id": id }), true),
                    Err(e) => map_db_error(&e),
                };
            }
            _ => {}
        }
    }

    err_response(404, "NOT_FOUND", &format!("Route not found: {method} {path}"))
}

fn parse_json_body<T: for<'de> Deserialize<'de>>(body: &[u8]) -> Result<T, (u16, Value, bool)> {
    serde_json::from_slice::<T>(body)
        .map_err(|e| err_response(400, "BAD_REQUEST", &format!("Invalid JSON body: {e}")))
}

fn ok_response(status: u16, data: Value, mutated: bool) -> (u16, Value, bool) {
    (status, json!({ "ok": true, "data": data }), mutated)
}

fn err_response(status: u16, code: &str, message: &str) -> (u16, Value, bool) {
    (
        status,
        json!({
            "ok": false,
            "error": {
                "code": code,
                "message": message,
            }
        }),
        false,
    )
}

fn map_db_error(err: &str) -> (u16, Value, bool) {
    if err.contains("not found") {
        err_response(404, "NOT_FOUND", err)
    } else if err.contains("不能为空")
        || err.contains("unknown defer mode")
        || err.contains("invalid logical_today")
    {
        err_response(400, "BAD_REQUEST", err)
    } else {
        err_response(500, "INTERNAL_ERROR", err)
    }
}

fn status_reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        201 => "Created",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        _ => "Internal Server Error",
    }
}

fn write_error(stream: &mut TcpStream, status: u16, code: &str, message: &str) {
    let (_, payload, _) = err_response(status, code, message);
    write_json_response(stream, status, &payload);
}

fn write_json_response(stream: &mut TcpStream, status: u16, payload: &Value) {
    let body = serde_json::to_vec(payload).unwrap_or_else(|_| b"{}".to_vec());
    let header = format!(
        "HTTP/1.1 {status} {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        status_reason(status),
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(&body);
    let _ = stream.flush();
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai_service::{percent_encode, AiHttpClient, APP_NOT_RUNNING_CODE};
    use std::fs;
    use std::sync::atomic::AtomicUsize;
    use uuid::Uuid;

    struct TestHarness {
        temp_dir: PathBuf,
        server: ApiServerState,
        mutations: Arc<AtomicUsize>,
        client: AiHttpClient,
    }

    impl TestHarness {
        fn new() -> Self {
            let temp_dir =
                std::env::temp_dir().join(format!("floatplan_api_test_{}", Uuid::new_v4()));
            fs::create_dir_all(&temp_dir).unwrap();
            let db = Database::open_in_memory(None).unwrap();
            let settings = db.ensure_ai_api_token().unwrap();
            let db_arc = Arc::new(Mutex::new(db));
            let mutations = Arc::new(AtomicUsize::new(0));
            let mutations_cb = Arc::clone(&mutations);
            let on_mutated: OnTasksMutated = Arc::new(move || {
                mutations_cb.fetch_add(1, Ordering::SeqCst);
            });
            let server = ApiServerState::new(temp_dir.clone(), db_arc, on_mutated);
            let _port = server.start(0, settings.ai_api_token).unwrap();
            let client = AiHttpClient::new(temp_dir.clone());
            Self {
                temp_dir,
                server,
                mutations,
                client,
            }
        }
    }

    impl Drop for TestHarness {
        fn drop(&mut self) {
            self.server.stop();
            let _ = fs::remove_dir_all(&self.temp_dir);
        }
    }

    #[test]
    fn enforces_bearer_auth_and_offline_error() {
        let harness = TestHarness::new();
        let (_, port_opt) = harness.server.status();
        let port = port_opt.unwrap();

        let bad_client = AiHttpClient::with_discovery("127.0.0.1", port, "wrong-token");
        let err = bad_client.request("GET", "/api/v1/health", None).unwrap_err();
        assert_eq!(err.code, "HTTP_ERROR");
        assert!(err.message.contains("Bearer token"));

        harness.server.stop();
        let offline_err = harness
            .client
            .request("GET", "/api/v1/health", None)
            .unwrap_err();
        assert_eq!(offline_err.code, APP_NOT_RUNNING_CODE);
    }

    #[test]
    fn round_trips_all_13_endpoints() {
        let harness = TestHarness::new();
        let c = &harness.client;

        // 1. GET /api/v1/health
        let health = c.request("GET", "/api/v1/health", None).unwrap();
        assert_eq!(health["status"], "ok");

        // 4. POST /api/v1/tasks (with subtasks, default scheduledDate = logical today)
        let created = c
            .request(
                "POST",
                "/api/v1/tasks",
                Some(&json!({
                    "title": "发布 AI 接口文档",
                    "priority": "P1",
                    "estimatedMin": 40,
                    "subtasks": ["编写示例", "核对字段"]
                })),
            )
            .unwrap();
        let task_id = created["id"].as_str().unwrap().to_string();
        let today = created["scheduledDate"].as_str().unwrap().to_string();
        assert_eq!(created["subtasks"].as_array().unwrap().len(), 2);
        assert_eq!(harness.mutations.load(Ordering::SeqCst), 1);

        // 5. POST /api/v1/tasks/batch
        let batch = c
            .request(
                "POST",
                "/api/v1/tasks/batch",
                Some(&json!({
                    "tasks": [
                        { "title": "批量任务 A", "priority": "P0", "scheduledDate": today },
                        { "title": "批量任务 B", "priority": "P2", "scheduledDate": today }
                    ]
                })),
            )
            .unwrap();
        assert_eq!(batch.as_array().unwrap().len(), 2);

        // 3. GET /api/v1/tasks with URL-encoded Chinese query
        let q = percent_encode("接口文档");
        let list_path = format!("/api/v1/tasks?date={today}&priority=p1&q={q}");
        let listed = c.request("GET", &list_path, None).unwrap();
        let arr = listed.as_array().unwrap();
        assert_eq!(arr.len(), 1);
        assert_eq!(arr[0]["id"], task_id);

        // 2. GET /api/v1/summary
        let summary = c
            .request("GET", &format!("/api/v1/summary?date={today}"), None)
            .unwrap();
        assert_eq!(summary["totalTasks"], 3);
        assert_eq!(summary["pendingTasks"], 3);

        // 6. PATCH /api/v1/tasks/:id (including clearing estimatedMin with null)
        let patched = c
            .request(
                "PATCH",
                &format!("/api/v1/tasks/{task_id}"),
                Some(&json!({ "priority": "P0", "estimatedMin": null })),
            )
            .unwrap();
        assert_eq!(patched["priority"], "P0");
        assert!(patched["estimatedMin"].is_null());

        // 7. POST /api/v1/tasks/:id/complete (idempotent)
        let done = c
            .request(
                "POST",
                &format!("/api/v1/tasks/{task_id}/complete"),
                Some(&json!({ "completed": true })),
            )
            .unwrap();
        assert_eq!(done["status"], "completed");
        let reopened = c
            .request(
                "POST",
                &format!("/api/v1/tasks/{task_id}/complete"),
                Some(&json!({ "completed": false })),
            )
            .unwrap();
        assert_eq!(reopened["status"], "pending");

        // 10. POST /api/v1/tasks/:id/defer
        let deferred = c
            .request(
                "POST",
                &format!("/api/v1/tasks/{task_id}/defer"),
                Some(&json!({ "mode": "plus_1h" })),
            )
            .unwrap();
        assert!(deferred["dueAt"].is_string());

        // 11. POST /api/v1/tasks/:id/subtasks
        let sub = c
            .request(
                "POST",
                &format!("/api/v1/tasks/{task_id}/subtasks"),
                Some(&json!({ "title": "补充测试" })),
            )
            .unwrap();
        let sub_id = sub["id"].as_str().unwrap().to_string();

        // 12. POST /api/v1/subtasks/:id/toggle
        let sub_toggled = c
            .request("POST", &format!("/api/v1/subtasks/{sub_id}/toggle"), None)
            .unwrap();
        assert_eq!(sub_toggled["completed"], true);

        // 13. DELETE /api/v1/subtasks/:id
        let sub_del = c
            .request("DELETE", &format!("/api/v1/subtasks/{sub_id}"), None)
            .unwrap();
        assert_eq!(sub_del["deleted"], true);

        // 8. POST /api/v1/tasks/:id/delete
        let del = c
            .request("POST", &format!("/api/v1/tasks/{task_id}/delete"), None)
            .unwrap();
        assert_eq!(del["deleted"], true);

        let after_del = c
            .request("GET", &format!("/api/v1/tasks?date={today}"), None)
            .unwrap();
        assert_eq!(after_del.as_array().unwrap().len(), 2);

        // 9. POST /api/v1/tasks/:id/restore
        let restored = c
            .request("POST", &format!("/api/v1/tasks/{task_id}/restore"), None)
            .unwrap();
        assert!(restored["deletedAt"].is_null());

        let after_restore = c
            .request("GET", &format!("/api/v1/tasks?date={today}"), None)
            .unwrap();
        assert_eq!(after_restore.as_array().unwrap().len(), 3);
    }

    #[test]
    fn notify_endpoints_trigger_attention_and_persist_source_meta() {
        let harness = TestHarness::new();
        let pulses = Arc::new(Mutex::new(Vec::<Value>::new()));
        let pulses_cb = Arc::clone(&pulses);
        harness.server.set_attention_handler(Arc::new(move |ev| {
            pulses_cb.lock().unwrap().push(ev);
        }));
        let activities = Arc::new(Mutex::new(Vec::<Value>::new()));
        let activities_cb = Arc::clone(&activities);
        harness.server.set_activity_handler(Arc::new(move |ev| {
            activities_cb.lock().unwrap().push(ev);
        }));

        let c = &harness.client;
        let created = c
            .request(
                "POST",
                "/api/v1/tasks",
                Some(&json!({
                    "title": "Run Agent Test Suite",
                    "notes": "https://github.com/stupidwolfchen/FloatPlan"
                })),
            )
            .unwrap();
        let task_id = created["id"].as_str().unwrap().to_string();
        assert_eq!(
            created["notes"].as_str(),
            Some("https://github.com/stupidwolfchen/FloatPlan")
        );

        let waiting = c
            .request(
                "POST",
                &format!("/api/v1/tasks/{task_id}/notify"),
                Some(&json!({
                    "state": "waiting",
                    "message": "Build started",
                    "sourceApp": "Cursor",
                    "sourceBundleId": "com.todesktop.230313mzl4w4u92"
                })),
            )
            .unwrap();
        assert_eq!(waiting["focusState"], "waiting");
        assert_eq!(waiting["isFocused"], true);
        assert!(pulses.lock().unwrap().is_empty());

        let attention = c
            .request(
                "POST",
                "/api/v1/focus/notify",
                Some(&json!({
                    "state": "needs_attention",
                    "message": "Approval required"
                })),
            )
            .unwrap();
        assert_eq!(attention["focusState"], "needs_attention");
        assert_eq!(attention["attentionMessage"], "Approval required");
        assert_eq!(attention["sourceApp"], "Cursor");

        // Give the connection thread a brief moment to invoke attention callback after writing HTTP response
        for _ in 0..20 {
            if !pulses.lock().unwrap().is_empty() {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        let recorded = pulses.lock().unwrap();
        assert_eq!(recorded.len(), 1);
        assert_eq!(recorded[0]["taskId"], task_id);
        assert_eq!(recorded[0]["message"], "Approval required");

        let recorded_act = activities.lock().unwrap();
        assert!(!recorded_act.is_empty());
        assert_eq!(recorded_act[0]["kind"], "created");
        assert_eq!(recorded_act[0]["taskId"], task_id);
    }
}
