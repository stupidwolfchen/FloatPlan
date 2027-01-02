mod ai_service;
mod capsule_host;
mod api_server;
mod cli;
mod commands;
mod db;
mod mcp_config;
mod mcp_server;
mod platform;
mod screen_state;
mod source_window;
#[cfg(feature = "verify-harness")]
mod verify_harness;
mod window;

pub use cli::run_cli;
pub use mcp_server::run_mcp_stdio;

use ai_service::{build_ai_integration_info, AiIntegrationInfo};
use api_server::{ApiServerState, OnTasksMutated};
use mcp_config::{
    configure_local_ai_tool_mcp as apply_local_ai_tool_mcp,
    detect_local_ai_tools as probe_local_ai_tools, ConfigureMcpResult, DetectedAiTool,
};
use db::{AppSnapshot, CreateTaskInput, Database, Settings, Subtask, Task, UpdateTaskInput};
use std::fs;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{IconMenuItem, Menu, PredefinedMenuItem};
#[cfg(not(target_os = "macos"))]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use window::{
    apply_hud_mode_window, apply_macos_fullscreen_overlay_mode,
    apply_window_mode, bring_main_panel_to_front, finish_capsule_drag_window,
    get_capsule_preview_data, get_reminder_popup_data, hide_capsule_preview_window,
    hide_quick_capture_window, hide_reminder_popup_window, is_main_window_frontmost,
    reposition_reminder_popup_if_visible, reset_panel_size_window, resolve_primary_recall_action,
    save_current_window_geometry, save_reminder_popup_position_window,
    set_capsule_collapsed_window, set_capsule_layout_window, set_drawer_dock_edge_window,
    set_drawer_pinned_window, apply_ear_surface_layout_for_settings, set_ear_y_ratio_window,
    set_panel_headroom_window,
    set_quick_capture_expanded_window, set_quick_capture_height_window, should_ignore_drawer_blur,
    show_capsule_preview_window, show_reminder_popup_window, toggle_quick_capture_window,
    CapsuleCollapsedState, CapsuleLayoutState, CapsulePreviewPayload, CapsulePreviewState,
    NativeDialogGuard, PanelHeadroomState, PassiveEdgePeekState, PrimaryRecallAction,
    ReminderPopupActionEvent, ReminderPopupPayload, ReminderPopupState,
};

pub struct DbState(pub Arc<Mutex<Database>>);
pub struct PresentationDndState(pub Mutex<bool>);
pub struct ScreenMonitorStopState(pub Arc<AtomicBool>);
pub struct HotStateRev {
    pub rev: std::sync::atomic::AtomicU64,
    pub last_logical_today: Mutex<String>,
}

impl HotStateRev {
    pub fn new(initial: u64) -> Self {
        Self {
            rev: std::sync::atomic::AtomicU64::new(initial),
            last_logical_today: Mutex::new(String::new()),
        }
    }

    pub fn bump(&self) {
        self.rev.fetch_add(1, Ordering::AcqRel);
    }
}
pub struct WebViewLifecycleStateStore(pub Mutex<floatplan_core::capsule::WebViewLifecycleManager>);
pub struct CapsuleHostState(pub Mutex<Box<dyn capsule_host::CapsuleHost>>);
pub struct CapsuleEngineStatusState(pub capsule_host::CapsuleEngineStatus);

#[derive(serde::Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum PanelBootstrapPayload {
    Unchanged {
        #[serde(rename = "stateRev")]
        state_rev: u64,
    },
    Full {
        #[serde(rename = "stateRev")]
        state_rev: u64,
        snapshot: AppSnapshot,
    },
}

pub struct TrayMenuHandles {
    pub primary_item: IconMenuItem<tauri::Wry>,
    pub capture_item: IconMenuItem<tauri::Wry>,
    pub dnd_item: IconMenuItem<tauri::Wry>,
    pub quit_item: IconMenuItem<tauri::Wry>,
}

pub struct TrayMenuState(pub Mutex<Option<TrayMenuHandles>>);

#[derive(Debug, Clone, Default)]
pub struct ActiveShortcuts {
    pub quick_capture: Option<Shortcut>,
    pub toggle_mode: Option<Shortcut>,
}

pub struct ShortcutStateStore(pub Mutex<ActiveShortcuts>);

fn emit_tasks_updated(app: &AppHandle) {
    if let Some(rev) = app.try_state::<HotStateRev>() {
        rev.bump();
    }
    let _ = app.emit("tasks-updated", ());
}

fn bump_hot_state_rev(app: &AppHandle) {
    if let Some(rev) = app.try_state::<HotStateRev>() {
        rev.bump();
    }
}

#[tauri::command]
fn hud_set_mode(
    app: AppHandle,
    mode: String,
    width: f64,
    height: f64,
    non_activating: bool,
) -> Result<(), String> {
    apply_hud_mode_window(&app, &mode, width, height, non_activating)
}

#[tauri::command]
fn get_snapshot(state: State<DbState>, logical_today: String) -> Result<AppSnapshot, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.get_snapshot(&logical_today)
}

#[tauri::command]
fn search_tasks(
    state: State<DbState>,
    query: String,
    tag: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<Task>, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.search_tasks(&query, tag.as_deref(), limit.unwrap_or(50))
}

#[tauri::command]
fn get_panel_bootstrap(
    state: State<DbState>,
    rev_state: State<HotStateRev>,
    logical_today: String,
    since_rev: Option<u64>,
) -> Result<PanelBootstrapPayload, String> {
    let current_rev = rev_state.rev.load(Ordering::Acquire);
    let same_logical_day = rev_state
        .last_logical_today
        .lock()
        .map(|day| *day == logical_today)
        .unwrap_or(false);
    if since_rev == Some(current_rev) && same_logical_day {
        return Ok(PanelBootstrapPayload::Unchanged {
            state_rev: current_rev,
        });
    }
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let snapshot = db.get_snapshot(&logical_today)?;
    if let Ok(mut day) = rev_state.last_logical_today.lock() {
        *day = logical_today;
    }
    Ok(PanelBootstrapPayload::Full {
        state_rev: current_rev,
        snapshot,
    })
}

#[tauri::command]
fn webview_lifecycle_set_guards(
    state: State<WebViewLifecycleStateStore>,
    guards: floatplan_core::capsule::ActiveOperationGuards,
) -> Result<(), String> {
    let mut mgr = state.0.lock().map_err(|_| "lifecycle lock poisoned".to_string())?;
    mgr.set_guards(guards);
    Ok(())
}

#[tauri::command]
fn get_capsule_engine_status(
    state: State<CapsuleEngineStatusState>,
) -> capsule_host::CapsuleEngineStatus {
    state.0.clone()
}

#[tauri::command]
fn list_recent_tasks(state: State<DbState>, days: Option<i64>) -> Result<Vec<Task>, String> {
    let _ = days;
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.list_tasks_filtered(&db::TaskFilter {
        date: None,
        status: None,
        priority: None,
        query: None,
        include_deleted: false,
    })
}

#[tauri::command]
fn create_task(
    app: AppHandle,
    state: State<DbState>,
    input: CreateTaskInput,
) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.create_task(input)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn update_task(
    app: AppHandle,
    state: State<DbState>,
    input: UpdateTaskInput,
) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.update_task(input)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn toggle_complete(app: AppHandle, state: State<DbState>, id: String) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.toggle_complete(&id)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn set_task_completed(
    app: AppHandle,
    state: State<DbState>,
    id: String,
    completed: bool,
) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.set_task_completed(&id, completed)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn toggle_focus(app: AppHandle, state: State<DbState>, id: String) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.toggle_focus(&id)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn stop_focus(app: AppHandle, state: State<DbState>, id: String) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.stop_focus(&id)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn set_focus_state(
    app: AppHandle,
    state: State<DbState>,
    id: String,
    focus_state: String,
    attention_message: Option<String>,
) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.set_focus_state(
        &id,
        &focus_state,
        attention_message.as_deref(),
        None,
        false,
    )?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
async fn jump_to_source_window(
    app: AppHandle,
    state: State<'_, DbState>,
    id: String,
) -> Result<String, String> {
    let (meta, was_attention) = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        let task = db.get_task_by_id(&id)?;
        let external_source_app = task
            .source_app
            .filter(|s| !s.trim().eq_ignore_ascii_case("onboarding"));
        if external_source_app.is_none()
            && task.source_bundle_id.is_none()
            && task.source_window_title.is_none()
            && task.source_pid.is_none()
            && task.source_cwd.is_none()
        {
            return Err("该任务未关联外部来源应用窗口".to_string());
        }
        (
            source_window::SourceWindowMeta {
                source_app: external_source_app,
                source_bundle_id: task.source_bundle_id,
                source_window_title: task.source_window_title,
                source_pid: task.source_pid,
                source_cwd: task.source_cwd,
            },
            task.focus_state == "needs_attention",
        )
    };

    let target_name = tauri::async_runtime::spawn_blocking(move || {
        source_window::activate_source_window(&meta)
    })
    .await
    .map_err(|e| format!("activate source window task failed: {e}"))??;

    if was_attention {
        if let Ok(db) = state.0.lock() {
            let _ = db.set_focus_state(&id, "focusing", None, None, false);
            emit_tasks_updated(&app);
        }
    }
    Ok(target_name)
}

#[tauri::command]
fn soft_delete_task(app: AppHandle, state: State<DbState>, id: String) -> Result<(), String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.soft_delete_task(&id)?;
    emit_tasks_updated(&app);
    Ok(())
}

#[tauri::command]
fn restore_task(app: AppHandle, state: State<DbState>, id: String) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.restore_task(&id)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn defer_task(
    app: AppHandle,
    state: State<DbState>,
    id: String,
    mode: String,
    logical_today: String,
) -> Result<Task, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let task = db.defer_task(&id, &mode, &logical_today)?;
    emit_tasks_updated(&app);
    Ok(task)
}

#[tauri::command]
fn rollover_tasks(
    app: AppHandle,
    state: State<DbState>,
    action: String,
    ids: Vec<String>,
    logical_today: String,
) -> Result<(), String> {
    let mut db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.rollover_tasks(&action, &ids, &logical_today)?;
    emit_tasks_updated(&app);
    Ok(())
}

#[tauri::command]
fn reorder_tasks(
    app: AppHandle,
    state: State<DbState>,
    ordered_ids: Vec<String>,
) -> Result<(), String> {
    let mut db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.reorder_tasks(&ordered_ids)?;
    emit_tasks_updated(&app);
    Ok(())
}

#[tauri::command]
fn add_subtask(
    app: AppHandle,
    state: State<DbState>,
    task_id: String,
    title: String,
) -> Result<Subtask, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let sub = db.add_subtask(&task_id, &title)?;
    emit_tasks_updated(&app);
    Ok(sub)
}

#[tauri::command]
fn toggle_subtask(
    app: AppHandle,
    state: State<DbState>,
    subtask_id: String,
) -> Result<Subtask, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    let sub = db.toggle_subtask(&subtask_id)?;
    emit_tasks_updated(&app);
    Ok(sub)
}

#[tauri::command]
fn rename_subtask(
    app: AppHandle,
    state: State<DbState>,
    subtask_id: String,
    title: String,
) -> Result<(), String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.rename_subtask(&subtask_id, &title)?;
    emit_tasks_updated(&app);
    Ok(())
}

#[tauri::command]
fn delete_subtask(
    app: AppHandle,
    state: State<DbState>,
    subtask_id: String,
) -> Result<(), String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.delete_subtask(&subtask_id)?;
    emit_tasks_updated(&app);
    Ok(())
}

#[tauri::command]
fn reorder_subtasks(
    app: AppHandle,
    state: State<DbState>,
    task_id: String,
    ordered_ids: Vec<String>,
) -> Result<(), String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.reorder_subtasks(&task_id, &ordered_ids)?;
    emit_tasks_updated(&app);
    Ok(())
}

#[tauri::command]
fn get_settings(state: State<DbState>) -> Result<Settings, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.get_settings()
}

#[tauri::command]
fn save_settings(
    app: AppHandle,
    state: State<DbState>,
    settings: Settings,
) -> Result<Settings, String> {
    let saved = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        let mut next = settings;
        if next.ai_api_token.trim().is_empty() {
            let existing = db.get_settings().unwrap_or_default();
            next.ai_api_token = if existing.ai_api_token.trim().is_empty() {
                db::generate_ai_api_token()
            } else {
                existing.ai_api_token
            };
        }
        db.save_settings(next)?
    };
    if let Some(api_state) = app.try_state::<ApiServerState>() {
        api_state.sync(&saved)?;
    }
    let autolaunch = app.autolaunch();
    if saved.autostart_enabled {
        let _ = autolaunch.enable();
    } else {
        let _ = autolaunch.disable();
    }
    if let Some(main_win) = app.get_webview_window("main") {
        match saved.window_mode.as_str() {
            "capsule" => {
                let _ = main_win.set_always_on_top(true);
                apply_macos_fullscreen_overlay_mode(&main_win, true, true);
            }
            "ear" => {
                let _ = main_win.set_always_on_top(true);
                apply_macos_fullscreen_overlay_mode(&main_win, true, true);
            }
            _ => {
                let _ = main_win.set_always_on_top(true);
                apply_macos_fullscreen_overlay_mode(&main_win, true, false);
            }
        }
    }
    reposition_reminder_popup_if_visible(&app, &saved);
    sync_tray_menu_state(
        &app,
        Some(&saved.window_mode),
        None,
        Some(&saved.shortcut_quick_capture),
        Some(&saved.shortcut_toggle_mode),
    );
    bump_hot_state_rev(&app);
    let _ = app.emit("settings-updated", &saved);
    Ok(saved)
}

#[tauri::command]
fn set_window_mode(
    app: AppHandle,
    state: State<DbState>,
    mode: String,
) -> Result<String, String> {
    let applied = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        apply_window_mode(&app, &db, &mode)?
    };
    if applied == "capsule" {
        let _ = hide_capsule_preview_window(&app);
    }
    sync_tray_menu_state(&app, Some(&applied), None, None, None);
    Ok(applied)
}

#[tauri::command]
fn set_drawer_pinned(
    app: AppHandle,
    state: State<DbState>,
    pinned: bool,
) -> Result<Settings, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    set_drawer_pinned_window(&app, &db, pinned)
}

#[tauri::command]
fn set_drawer_dock_edge(
    app: AppHandle,
    state: State<DbState>,
    edge: String,
) -> Result<Settings, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    set_drawer_dock_edge_window(&app, &db, &edge)
}

#[tauri::command]
fn set_ear_y_ratio(
    app: AppHandle,
    state: State<DbState>,
    y_ratio: f64,
) -> Result<Settings, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    set_ear_y_ratio_window(&app, &db, y_ratio)
}

#[tauri::command]
fn set_ear_surface_layout(
    app: AppHandle,
    state: State<DbState>,
    width: f64,
    height: f64,
    interactive: bool,
) -> Result<(), String> {
    let settings = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        db.get_settings()?
    };
    apply_ear_surface_layout_for_settings(&app, &settings, width, height, interactive)
}

#[tauri::command]
fn set_panel_headroom(
    app: AppHandle,
    state: State<DbState>,
    top_extra: f64,
) -> Result<f64, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    set_panel_headroom_window(&app, &db, top_extra)
}

#[tauri::command]
fn set_capsule_layout(
    app: AppHandle,
    state: State<DbState>,
    width: Option<f64>,
    top_extra: f64,
    bottom_extra: f64,
    base_height_override: Option<f64>,
) -> Result<String, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    set_capsule_layout_window(&app, &db, width, top_extra, bottom_extra, base_height_override)
}

#[tauri::command]
fn set_capsule_collapsed(
    app: AppHandle,
    state: State<DbState>,
    collapsed: bool,
    passive_peek: Option<bool>,
) -> Result<bool, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    set_capsule_collapsed_window(&app, &db, collapsed, passive_peek.unwrap_or(false))
}

#[tauri::command]
fn finish_capsule_drag(app: AppHandle, state: State<DbState>) -> Result<Settings, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    finish_capsule_drag_window(&app, &db)
}

#[tauri::command]
fn quit_app(app: AppHandle, state: State<DbState>) -> Result<(), String> {
    if let Ok(db) = state.0.lock() {
        if let Some(win) = app.get_webview_window("main") {
            if let Ok(settings) = db.get_settings() {
                save_current_window_geometry(&app, &win, &db, &settings.window_mode);
            }
        }
        let _ = db.pause_all_running_focus();
    }
    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn read_clipboard_text() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "macos")]
        {
            let output = std::process::Command::new("pbpaste")
                .args(["-Prefer", "txt"])
                .env("LANG", "en_US.UTF-8")
                .env("LC_CTYPE", "UTF-8")
                .output()
                .map_err(|e| format!("pbpaste failed: {e}"))?;
            if !output.status.success() {
                return Ok(String::new());
            }
            // Reject non-UTF8 / binary clipboard payloads so Quick Capture never shows mojibake
            return match String::from_utf8(output.stdout) {
                Ok(text) => {
                    let has_ctrl_garbage = text
                        .chars()
                        .any(|c| c == '\u{FFFD}' || (c.is_control() && !matches!(c, '\n' | '\r' | '\t')));
                    if has_ctrl_garbage {
                        Ok(String::new())
                    } else {
                        Ok(text)
                    }
                }
                Err(_) => Ok(String::new()),
            };
        }
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let output = std::process::Command::new("powershell")
                .args(["-NoProfile", "-Command", "Get-Clipboard -Raw"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("powershell clipboard failed: {e}"))?;
            if !output.status.success() {
                return Ok(String::new());
            }
            return Ok(String::from_utf8_lossy(&output.stdout).to_string());
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            Ok(String::new())
        }
    })
    .await
    .map_err(|e| format!("clipboard task failed: {e}"))?
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    platform::open_external_url(&url)?;
    Ok(())
}

#[tauri::command]
async fn toggle_quick_capture(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || toggle_quick_capture_window(&app))
        .await
        .map_err(|e| format!("toggle quick capture task: {e}"))?
}

#[tauri::command]
fn hide_quick_capture(app: AppHandle) -> Result<(), String> {
    hide_quick_capture_window(&app)
}

#[tauri::command]
fn set_quick_capture_expanded(app: AppHandle, expanded: bool) -> Result<(), String> {
    set_quick_capture_expanded_window(&app, expanded)
}

#[tauri::command]
fn set_quick_capture_height(app: AppHandle, height: f64) -> Result<(), String> {
    set_quick_capture_height_window(&app, height)
}

#[tauri::command]
async fn show_reminder_popup(
    app: AppHandle,
    state: State<'_, DbState>,
    payload: ReminderPopupPayload,
) -> Result<(), String> {
    let settings = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        db.get_settings().unwrap_or_default()
    };
    tauri::async_runtime::spawn_blocking(move || {
        show_reminder_popup_window(&app, &settings, payload)
    })
    .await
    .map_err(|e| format!("show reminder popup task: {e}"))?
}

#[tauri::command]
fn save_reminder_popup_position(app: AppHandle, state: State<DbState>) -> Result<Settings, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    save_reminder_popup_position_window(&app, &db)
}

#[tauri::command]
fn get_reminder_popup(app: AppHandle) -> Result<Option<ReminderPopupPayload>, String> {
    Ok(get_reminder_popup_data(&app))
}

#[tauri::command]
fn hide_reminder_popup(app: AppHandle) -> Result<(), String> {
    hide_reminder_popup_window(&app)
}

#[tauri::command]
async fn show_capsule_preview(
    app: AppHandle,
    state: State<'_, DbState>,
    payload: CapsulePreviewPayload,
) -> Result<CapsulePreviewPayload, String> {
    let settings = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        db.get_settings().unwrap_or_default()
    };
    tauri::async_runtime::spawn_blocking(move || {
        show_capsule_preview_window(&app, &settings, payload)
    })
    .await
    .map_err(|e| format!("show capsule preview task: {e}"))?
}

#[tauri::command]
fn get_capsule_preview(app: AppHandle) -> Option<CapsulePreviewPayload> {
    get_capsule_preview_data(&app)
}

#[tauri::command]
fn hide_capsule_preview(app: AppHandle) -> Result<(), String> {
    hide_capsule_preview_window(&app)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn handle_reminder_popup_action(
    app: AppHandle,
    state: State<DbState>,
    action: String,
    kind: String,
    id: String,
    task_id: Option<String>,
    is_preview: bool,
    logical_today: String,
) -> Result<(), String> {
    hide_reminder_popup_window(&app)?;

    if !is_preview {
        if let Some(tid) = task_id.as_deref() {
            if action == "focus_task" {
                let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
                let _ = db.toggle_focus(tid);
                emit_tasks_updated(&app);
            } else if action == "defer_1h" {
                let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
                let _ = db.defer_task(tid, "+1h", &logical_today);
                emit_tasks_updated(&app);
            }
        }
    }

    let _ = app.emit(
        "reminder-popup-action",
        ReminderPopupActionEvent {
            action,
            kind,
            id,
            task_id,
            is_preview,
        },
    );

    Ok(())
}


#[tauri::command]
fn set_presentation_dnd(
    app: AppHandle,
    dnd_state: State<PresentationDndState>,
    enabled: bool,
) -> Result<(), String> {
    if let Ok(mut guard) = dnd_state.0.lock() {
        *guard = enabled;
    }
    if enabled {
        let _ = hide_reminder_popup_window(&app);
        let _ = hide_quick_capture_window(&app);
        let _ = hide_capsule_preview_window(&app);
    }
    let _ = app.emit("presentation-dnd-changed", enabled);
    sync_tray_menu_state(&app, None, Some(enabled), None, None);
    Ok(())
}

#[tauri::command]
fn is_fullscreen_app_active() -> bool {
    screen_state::is_fullscreen_app_active()
}

#[tauri::command]
fn reset_panel_size(app: AppHandle, state: State<DbState>) -> Result<Settings, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    reset_panel_size_window(&app, &db)
}

#[tauri::command]
fn update_shortcuts(
    app: AppHandle,
    state: State<DbState>,
    quick_capture: String,
    toggle_mode: String,
) -> Result<Settings, String> {
    apply_shortcuts(&app, &quick_capture, &toggle_mode)?;
    let saved = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        let mut settings = db.get_settings()?;
        settings.shortcut_quick_capture = quick_capture;
        settings.shortcut_toggle_mode = toggle_mode;
        db.save_settings(settings)?
    };
    sync_tray_menu_state(
        &app,
        None,
        None,
        Some(&saved.shortcut_quick_capture),
        Some(&saved.shortcut_toggle_mode),
    );
    bump_hot_state_rev(&app);
    let _ = app.emit("settings-updated", &saved);
    Ok(saved)
}

fn decode_base64_bytes(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity((input.len() * 3) / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err(format!("invalid base64 byte: {b}")),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Ok(out)
}

#[tauri::command]
async fn export_to_file(
    app: AppHandle,
    state: State<'_, DbState>,
    format: String,
    logical_today: String,
    appearance_prefs: Option<serde_json::Value>,
) -> Result<Option<String>, String> {
    let (content, default_name, filter_name, ext) = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        if format == "md" {
            (
                db.export_markdown(&logical_today)?,
                format!("FloatPlan-{logical_today}.md"),
                "Markdown",
                "md",
            )
        } else {
            (
                db.export_json_with_appearance(appearance_prefs)?,
                format!("FloatPlan-backup-{logical_today}.json"),
                "JSON",
                "json",
            )
        }
    };

    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _dialog_guard = NativeDialogGuard::enter();
        let mut dialog = app_clone
            .dialog()
            .file()
            .add_filter(filter_name, &[ext])
            .set_file_name(&default_name);
        if let Some(main_win) = app_clone.get_webview_window("main") {
            if main_win.is_visible().unwrap_or(false) {
                dialog = dialog.set_parent(&main_win);
            }
        }
        let Some(path) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path_buf = path
            .into_path()
            .map_err(|e| format!("invalid export path: {e}"))?;
        fs::write(&path_buf, content).map_err(|e| format!("write export file: {e}"))?;
        Ok(Some(path_buf.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| format!("export dialog task failed: {e}"))?
}

#[tauri::command]
async fn save_share_image(
    app: AppHandle,
    bytes_base64: Option<String>,
    bytes: Option<Vec<u8>>,
    default_name: String,
) -> Result<Option<String>, String> {
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _dialog_guard = NativeDialogGuard::enter();
        let raw_bytes = if let Some(b64) = bytes_base64 {
            decode_base64_bytes(&b64)?
        } else if let Some(raw) = bytes {
            raw
        } else {
            return Err("missing image data".to_string());
        };

        let mut dialog = app_clone
            .dialog()
            .file()
            .add_filter("PNG Image", &["png"])
            .set_file_name(&default_name);
        if let Some(main_win) = app_clone.get_webview_window("main") {
            if main_win.is_visible().unwrap_or(false) {
                dialog = dialog.set_parent(&main_win);
            }
        }
        let Some(path) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path_buf = path
            .into_path()
            .map_err(|e| format!("invalid share image path: {e}"))?;
        fs::write(&path_buf, raw_bytes).map_err(|e| format!("write share image: {e}"))?;
        Ok(Some(path_buf.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| format!("save share image task failed: {e}"))?
}

/// Route B T2.1: Zero-Base64 Tauri v2 Raw Binary poster save command.
/// Accepts `ArrayBuffer` / `Uint8Array` directly via `tauri::ipc::Request` with
/// `x-default-name` header — zero Base64 encoding or UTF-8 bloat on IPC.
#[tauri::command]
async fn save_share_image_raw(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<Option<String>, String> {
    let raw_bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.clone(),
        tauri::ipc::InvokeBody::Json(_) => {
            return Err("expected raw binary PNG payload".to_string());
        }
    };
    let default_name = request
        .headers()
        .get("x-default-name")
        .and_then(|v| v.to_str().ok())
        .map(|s| {
            let mut out = Vec::with_capacity(s.len());
            let bytes = s.as_bytes();
            let mut i = 0;
            while i < bytes.len() {
                if bytes[i] == b'%' && i + 2 < bytes.len() {
                    if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                        if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                            out.push(val);
                            i += 3;
                            continue;
                        }
                    }
                }
                out.push(bytes[i]);
                i += 1;
            }
            String::from_utf8(out).unwrap_or_else(|_| s.to_string())
        })
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "FloatPlan-share.png".to_string());

    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _dialog_guard = NativeDialogGuard::enter();
        let mut dialog = app_clone
            .dialog()
            .file()
            .add_filter("PNG Image", &["png"])
            .set_file_name(&default_name);
        if let Some(main_win) = app_clone.get_webview_window("main") {
            if main_win.is_visible().unwrap_or(false) {
                dialog = dialog.set_parent(&main_win);
            }
        }
        let Some(path) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path_buf = path
            .into_path()
            .map_err(|e| format!("invalid image save path: {e}"))?;
        fs::write(&path_buf, raw_bytes).map_err(|e| format!("write share image: {e}"))?;
        Ok(Some(path_buf.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| format!("save raw share image task failed: {e}"))?
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportBackupResult {
    tasks_imported: usize,
    appearance_prefs: Option<serde_json::Value>,
}

#[tauri::command]
async fn import_from_file(app: AppHandle, state: State<'_, DbState>) -> Result<ImportBackupResult, String> {
    let app_clone = app.clone();
    let json_opt = tauri::async_runtime::spawn_blocking(move || -> Result<Option<String>, String> {
        let _dialog_guard = NativeDialogGuard::enter();
        let mut dialog = app_clone.dialog().file().add_filter("JSON", &["json"]);
        if let Some(main_win) = app_clone.get_webview_window("main") {
            if main_win.is_visible().unwrap_or(false) {
                dialog = dialog.set_parent(&main_win);
            }
        }
        let Some(path) = dialog.blocking_pick_file() else {
            return Ok(None);
        };
        let path_buf = path
            .into_path()
            .map_err(|e| format!("invalid import path: {e}"))?;
        let json_str =
            fs::read_to_string(&path_buf).map_err(|e| format!("read import file: {e}"))?;
        Ok(Some(json_str))
    })
    .await
    .map_err(|e| format!("import dialog task failed: {e}"))??;

    let Some(json_str) = json_opt else {
        return Ok(ImportBackupResult {
            tasks_imported: 0,
            appearance_prefs: None,
        });
    };

    let (count, imported_appearance, imported_settings) = {
        let mut db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        let (count, appearance_prefs) = db.import_json_with_result(&json_str)?;
        let settings = db.get_settings().ok();
        (count, appearance_prefs, settings)
    };
    if let Some(settings) = imported_settings {
        if let Some(api_state) = app.try_state::<ApiServerState>() {
            let _ = api_state.sync(&settings);
        }
        sync_tray_menu_state(
            &app,
            Some(&settings.window_mode),
            None,
            Some(&settings.shortcut_quick_capture),
            Some(&settings.shortcut_toggle_mode),
        );
        let _ = app.emit("settings-updated", &settings);
    }
    emit_tasks_updated(&app);
    Ok(ImportBackupResult {
        tasks_imported: count,
        appearance_prefs: imported_appearance,
    })
}

#[tauri::command]
fn get_ai_integration_info(
    state: State<DbState>,
    api_state: State<ApiServerState>,
) -> Result<AiIntegrationInfo, String> {
    let settings = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        db.ensure_ai_api_token()?
    };
    let (running, bound_port) = api_state.status();
    Ok(build_ai_integration_info(&settings, running, bound_port))
}

#[tauri::command]
fn detect_local_ai_tools() -> Vec<DetectedAiTool> {
    probe_local_ai_tools()
}

#[tauri::command]
fn configure_local_ai_tool_mcp(
    tool: String,
    config_path: String,
    connect: bool,
    api_port: Option<u16>,
) -> Result<ConfigureMcpResult, String> {
    apply_local_ai_tool_mcp(&tool, &config_path, connect, api_port.unwrap_or(21740))
}

#[tauri::command]
fn regenerate_ai_api_token(
    app: AppHandle,
    state: State<DbState>,
    api_state: State<ApiServerState>,
) -> Result<AiIntegrationInfo, String> {
    let updated = {
        let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
        db.regenerate_ai_api_token()?
    };
    api_state.sync(&updated)?;
    let _ = app.emit("settings-updated", &updated);
    let (running, bound_port) = api_state.status();
    Ok(build_ai_integration_info(&updated, running, bound_port))
}

fn strip_shortcut_key_prefix(part: &str) -> &str {
    let trimmed = part.trim();
    if trimmed.len() == 4 && trimmed[..3].eq_ignore_ascii_case("key") {
        &trimmed[3..]
    } else if trimmed.len() == 6 && trimmed[..5].eq_ignore_ascii_case("digit") {
        &trimmed[5..]
    } else {
        trimmed
    }
}

fn normalize_tray_accelerator(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let parts: Vec<&str> = trimmed
        .split('+')
        .map(strip_shortcut_key_prefix)
        .filter(|part| !part.is_empty())
        .collect();
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("+"))
    }
}

fn tray_primary_icon(
    window_mode: &str,
    dnd_enabled: bool,
    visible: bool,
) -> tauri::image::Image<'static> {
    if dnd_enabled || !visible {
        tauri::include_image!("./icons/tray-window.png")
    } else if window_mode == "capsule" || window_mode == "ear" {
        tauri::include_image!("./icons/tray-expand.png")
    } else {
        tauri::include_image!("./icons/tray-collapse.png")
    }
}

fn resolve_tray_dnd_label(dnd_enabled: bool, is_en: bool) -> &'static str {
    if dnd_enabled {
        if is_en {
            "Presentation DND · On"
        } else {
            "投屏免打扰 · 已开启"
        }
    } else if is_en {
        "Presentation DND"
    } else {
        "投屏免打扰"
    }
}

fn tray_dnd_icon(dnd_enabled: bool) -> tauri::image::Image<'static> {
    if dnd_enabled {
        tauri::include_image!("./icons/tray-dnd-on.png")
    } else {
        tauri::include_image!("./icons/tray-dnd-off.png")
    }
}

fn is_english_locale(language: &str) -> bool {
    let norm = language.trim().to_ascii_lowercase();
    if norm == "en" || norm.starts_with("en-") || norm.starts_with("en_") {
        return true;
    }
    if norm == "zh-cn" || norm.starts_with("zh") {
        return false;
    }
    for env_key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(val) = std::env::var(env_key) {
            let v = val.trim().to_ascii_lowercase();
            if !v.is_empty() {
                return v.starts_with("en");
            }
        }
    }
    false
}

fn resolve_tray_primary_label_localized(
    window_mode: &str,
    dnd_enabled: bool,
    visible: bool,
    is_en: bool,
) -> &'static str {
    if dnd_enabled || !visible {
        if is_en {
            "Open Drawer"
        } else {
            "展开抽屉"
        }
    } else if window_mode == "capsule" || window_mode == "ear" {
        if is_en {
            "Open Drawer"
        } else {
            "展开抽屉"
        }
    } else if is_en {
        "Collapse to Ear Tab"
    } else {
        "收起为耳签"
    }
}

#[cfg(test)]
fn resolve_tray_primary_label(window_mode: &str, dnd_enabled: bool, visible: bool) -> &'static str {
    resolve_tray_primary_label_localized(window_mode, dnd_enabled, visible, false)
}

fn sync_tray_menu_state(
    app: &AppHandle,
    window_mode: Option<&str>,
    dnd_enabled: Option<bool>,
    quick_capture_shortcut: Option<&str>,
    toggle_mode_shortcut: Option<&str>,
) {
    let db_settings = app
        .try_state::<DbState>()
        .and_then(|s| s.0.lock().ok().and_then(|db| db.get_settings().ok()));
    let mode = window_mode
        .map(str::to_string)
        .or_else(|| db_settings.as_ref().map(|s| s.window_mode.clone()))
        .unwrap_or_else(|| "panel".to_string());
    let is_en = db_settings
        .as_ref()
        .map(|s| is_english_locale(&s.language))
        .unwrap_or(false);
    let dnd = match dnd_enabled {
        Some(v) => v,
        None => app
            .try_state::<PresentationDndState>()
            .and_then(|s| s.0.lock().ok().map(|v| *v))
            .unwrap_or(false),
    };
    let visible = app
        .get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(true);
    let primary_label = resolve_tray_primary_label_localized(&mode, dnd, visible, is_en);
    let primary_icon = tray_primary_icon(&mode, dnd, visible);
    let capture_label = if is_en { "Quick Capture" } else { "快速记录" };
    let dnd_label = resolve_tray_dnd_label(dnd, is_en);
    let dnd_icon = tray_dnd_icon(dnd);
    let quit_label = if is_en { "Quit Floating Todo" } else { "退出微澜待办" };
    let qc_accel = quick_capture_shortcut
        .map(str::to_string)
        .or_else(|| db_settings.as_ref().map(|s| s.shortcut_quick_capture.clone()))
        .and_then(|sc| normalize_tray_accelerator(&sc));
    let tm_accel = toggle_mode_shortcut
        .map(str::to_string)
        .or_else(|| db_settings.as_ref().map(|s| s.shortcut_toggle_mode.clone()))
        .and_then(|sc| normalize_tray_accelerator(&sc));

    if let Some(tray_state) = app.try_state::<TrayMenuState>() {
        if let Ok(guard) = tray_state.0.lock() {
            if let Some(handles) = guard.as_ref() {
                let _ = handles.primary_item.set_text(primary_label);
                let _ = handles.primary_item.set_icon_templated(Some(primary_icon));
                let _ = handles.primary_item.set_accelerator(tm_accel.as_deref());
                let _ = handles.capture_item.set_text(capture_label);
                let _ = handles.capture_item.set_accelerator(qc_accel.as_deref());
                let _ = handles.dnd_item.set_text(dnd_label);
                let _ = handles.dnd_item.set_icon_templated(Some(dnd_icon));
                let _ = handles.quit_item.set_text(quit_label);
            }
        }
    }
}

fn setup_tray(app: &AppHandle, initial_settings: &Settings) -> Result<(), String> {
    let is_en = is_english_locale(&initial_settings.language);
    let initial_primary_label =
        resolve_tray_primary_label_localized(&initial_settings.window_mode, false, true, is_en);
    let initial_primary_icon = tray_primary_icon(&initial_settings.window_mode, false, true);
    let tm_accel = normalize_tray_accelerator(&initial_settings.shortcut_toggle_mode);
    let qc_accel = normalize_tray_accelerator(&initial_settings.shortcut_quick_capture);

    let primary_item = IconMenuItem::with_id(
        app,
        "primary_window_action",
        initial_primary_label,
        true,
        None,
        tm_accel.as_deref(),
    )
    .map_err(|e| format!("tray item: {e}"))?;
    let _ = primary_item.set_icon_templated(Some(initial_primary_icon));

    let capture_item = IconMenuItem::with_id(
        app,
        "quick_capture",
        if is_en { "Quick Capture" } else { "快速记录" },
        true,
        None,
        qc_accel.as_deref(),
    )
    .map_err(|e| format!("tray item: {e}"))?;
    let _ = capture_item.set_icon_templated(Some(tauri::include_image!("./icons/tray-capture.png")));

    let sep1 = PredefinedMenuItem::separator(app).map_err(|e| format!("tray sep: {e}"))?;
    let dnd_item = IconMenuItem::with_id(
        app,
        "presentation_dnd",
        resolve_tray_dnd_label(false, is_en),
        true,
        None,
        None::<&str>,
    )
    .map_err(|e| format!("tray item: {e}"))?;
    let _ = dnd_item.set_icon_templated(Some(tray_dnd_icon(false)));
    let sep2 = PredefinedMenuItem::separator(app).map_err(|e| format!("tray sep: {e}"))?;
    let quit_item = IconMenuItem::with_id(
        app,
        "quit",
        if is_en { "Quit Floating Todo" } else { "退出微澜待办" },
        true,
        None,
        None::<&str>,
    )
    .map_err(|e| format!("tray item: {e}"))?;
    let _ = quit_item.set_icon_templated(Some(tauri::include_image!("./icons/tray-quit.png")));

    if let Some(tray_state) = app.try_state::<TrayMenuState>() {
        if let Ok(mut guard) = tray_state.0.lock() {
            *guard = Some(TrayMenuHandles {
                primary_item: primary_item.clone(),
                capture_item: capture_item.clone(),
                dnd_item: dnd_item.clone(),
                quit_item: quit_item.clone(),
            });
        }
    }

    let menu = Menu::with_items(
        app,
        &[&primary_item, &capture_item, &sep1, &dnd_item, &sep2, &quit_item],
    )
    .map_err(|e| format!("tray menu: {e}"))?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("微澜待办 Floating Todo")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "primary_window_action" => {
                let was_dnd = app
                    .try_state::<PresentationDndState>()
                    .and_then(|s| s.0.lock().ok().map(|v| *v))
                    .unwrap_or(false);
                let main_win = app.get_webview_window("main");
                let visible = main_win
                    .as_ref()
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false);
                let frontmost = main_win
                    .as_ref()
                    .map(|w| is_main_window_frontmost(w, true))
                    .unwrap_or(false);
                let current_mode = app
                    .try_state::<DbState>()
                    .and_then(|s| s.0.lock().ok().and_then(|db| db.get_settings().ok()))
                    .map(|s| s.window_mode)
                    .unwrap_or_else(|| "panel".to_string());

                match resolve_primary_recall_action(&current_mode, was_dnd, visible, frontmost) {
                    PrimaryRecallAction::SwitchToPanel => {
                        if was_dnd {
                            if let Some(dnd_state) = app.try_state::<PresentationDndState>() {
                                if let Ok(mut guard) = dnd_state.0.lock() {
                                    *guard = false;
                                }
                            }
                            let _ = app.emit("presentation-dnd-changed", false);
                        }
                        if let Some(db_state) = app.try_state::<DbState>() {
                            if let Ok(db) = db_state.0.lock() {
                                let _ = apply_window_mode(app, &db, "panel");
                            }
                        }
                        sync_tray_menu_state(app, Some("panel"), Some(false), None, None);
                    }
                    PrimaryRecallAction::BringPanelToFront => {
                        if let Some(win) = main_win {
                            bring_main_panel_to_front(&win);
                        }
                        sync_tray_menu_state(app, Some("panel"), Some(false), None, None);
                    }
                    PrimaryRecallAction::CollapseToEar => {
                        let mut target_mode = "ear";
                        if let Some(db_state) = app.try_state::<DbState>() {
                            if let Ok(db) = db_state.0.lock() {
                                target_mode = if db
                                    .get_settings()
                                    .map(|s| s.ear_focus_strip_pinned)
                                    .unwrap_or(false)
                                {
                                    "capsule"
                                } else {
                                    "ear"
                                };
                                let _ = apply_window_mode(app, &db, target_mode);
                            }
                        }
                        sync_tray_menu_state(app, Some(target_mode), Some(false), None, None);
                    }
                }
            }
            "quick_capture" => {
                let app_handle = app.clone();
                std::thread::spawn(move || {
                    open_drawer_and_focus_capture(&app_handle);
                });
            }
            "presentation_dnd" => {
                let next_enabled = if let Some(dnd_state) = app.try_state::<PresentationDndState>() {
                    if let Ok(mut guard) = dnd_state.0.lock() {
                        *guard = !*guard;
                        *guard
                    } else {
                        false
                    }
                } else {
                    false
                };
                if next_enabled {
                    let _ = hide_reminder_popup_window(app);
                    let _ = hide_quick_capture_window(app);
                    let _ = hide_capsule_preview_window(app);
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.hide();
                    }
                } else if let Some(win) = app.get_webview_window("main") {
                    let is_capsule = app
                        .try_state::<DbState>()
                        .and_then(|s| s.0.lock().ok().and_then(|db| db.get_settings().ok()))
                        .map(|s| s.window_mode == "capsule")
                        .unwrap_or(false);
                    if is_capsule {
                        let _ = win.show();
                    } else {
                        bring_main_panel_to_front(&win);
                    }
                }
                let _ = app.emit("presentation-dnd-changed", next_enabled);
                sync_tray_menu_state(app, None, Some(next_enabled), None, None);
            }
            "quit" => {
                if let Some(db_state) = app.try_state::<DbState>() {
                    if let Ok(db) = db_state.0.lock() {
                        if let Some(win) = app.get_webview_window("main") {
                            if let Ok(settings) = db.get_settings() {
                                save_current_window_geometry(app, &win, &db, &settings.window_mode);
                            }
                        }
                        let _ = db.pause_all_running_focus();
                    }
                }
                app.exit(0);
            }
            _ => {}
        });

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .show_menu_on_left_click(true)
            .icon_templated(tauri::include_image!("./icons/tray-template.png"));
    }
    #[cfg(not(target_os = "macos"))]
    {
        builder = builder
            .show_menu_on_left_click(false)
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    let app = tray.app_handle();
                    if let Some(win) = app.get_webview_window("main") {
                        let was_dnd = app
                            .try_state::<PresentationDndState>()
                            .and_then(|s| s.0.lock().ok().map(|v| *v))
                            .unwrap_or(false);
                        if was_dnd {
                            if let Some(dnd_state) = app.try_state::<PresentationDndState>() {
                                if let Ok(mut guard) = dnd_state.0.lock() {
                                    *guard = false;
                                }
                            }
                            let _ = app.emit("presentation-dnd-changed", false);
                        }
                        if !win.is_visible().unwrap_or(false) {
                            if let Some(db_state) = app.try_state::<DbState>() {
                                if let Ok(db) = db_state.0.lock() {
                                    let _ = apply_window_mode(app, &db, "panel");
                                }
                            }
                        }
                        bring_main_panel_to_front(&win);
                        sync_tray_menu_state(app, None, Some(false), None, None);
                    }
                }
            });
        if let Some(icon) = app.default_window_icon().cloned() {
            builder = builder.icon(icon);
        }
    }

    builder.build(app).map_err(|e| format!("build tray: {e}"))?;
    Ok(())
}

fn parse_shortcut(raw: &str, label: &str) -> Result<Shortcut, String> {
    Shortcut::from_str(raw.trim()).map_err(|e| format!("{label} 快捷键无效 ({raw}): {e}"))
}

fn apply_shortcuts(
    app: &AppHandle,
    quick_capture: &str,
    toggle_mode: &str,
) -> Result<(), String> {
    apply_shortcuts_internal(app, quick_capture, toggle_mode, true)
}

fn apply_shortcuts_internal(
    app: &AppHandle,
    quick_capture: &str,
    toggle_mode: &str,
    rollback_on_partial_failure: bool,
) -> Result<(), String> {
    let qc = parse_shortcut(quick_capture, "极速录入")?;
    let tm = parse_shortcut(toggle_mode, "切换面板/胶囊")?;

    if qc == tm {
        return Err("2 个全局快捷键不能重复".to_string());
    }

    let prev = app
        .try_state::<ShortcutStateStore>()
        .and_then(|s| s.0.lock().ok().map(|g| g.clone()))
        .unwrap_or_default();

    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    let mut errors = Vec::new();
    let reg_qc = match gs.register(qc) {
        Ok(()) => Some(qc),
        Err(e) => {
            errors.push(format!("极速录入 快捷键已被系统或其他应用占用 ({e})"));
            None
        }
    };
    let reg_tm = match gs.register(tm) {
        Ok(()) => Some(tm),
        Err(e) => {
            errors.push(format!("切换面板/胶囊 快捷键已被系统或其他应用占用 ({e})"));
            None
        }
    };

    if !errors.is_empty() && rollback_on_partial_failure {
        let _ = gs.unregister_all();
        if let Some(p_qc) = prev.quick_capture {
            let _ = gs.register(p_qc);
        }
        if let Some(p_tm) = prev.toggle_mode {
            let _ = gs.register(p_tm);
        }
        return Err(errors.join("；"));
    }

    if let Some(store) = app.try_state::<ShortcutStateStore>() {
        if let Ok(mut lock) = store.0.lock() {
            lock.quick_capture = reg_qc;
            lock.toggle_mode = reg_tm;
        }
    }

    if !errors.is_empty() {
        return Err(errors.join("；"));
    }

    Ok(())
}

fn open_drawer_and_focus_capture(app: &AppHandle) {
    let was_dnd = app
        .try_state::<PresentationDndState>()
        .and_then(|s| s.0.lock().ok().map(|v| *v))
        .unwrap_or(false);
    if was_dnd {
        if let Some(dnd_state) = app.try_state::<PresentationDndState>() {
            if let Ok(mut guard) = dnd_state.0.lock() {
                *guard = false;
            }
        }
        let _ = app.emit("presentation-dnd-changed", false);
    }
    if let Some(db_state) = app.try_state::<DbState>() {
        if let Ok(db) = db_state.0.lock() {
            let _ = apply_window_mode(app, &db, "panel");
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        bring_main_panel_to_front(&win);
    }
    sync_tray_menu_state(app, Some("panel"), Some(false), None, None);
    let _ = app.emit("focus-capture-input", ());
}

fn setup_shortcuts(app: &AppHandle, settings: &Settings) {
    if let Err(e) = app.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(move |app, shortcut, event| {
                if event.state() != ShortcutState::Pressed {
                    return;
                }
                let active = app
                    .try_state::<ShortcutStateStore>()
                    .and_then(|s| s.0.lock().ok().map(|v| v.clone()))
                    .unwrap_or_default();

                if active.quick_capture.as_ref() == Some(shortcut) {
                    let app_handle = app.clone();
                    std::thread::spawn(move || {
                        open_drawer_and_focus_capture(&app_handle);
                    });
                } else if active.toggle_mode.as_ref() == Some(shortcut) {
                    let was_dnd = app
                        .try_state::<PresentationDndState>()
                        .and_then(|s| s.0.lock().ok().map(|v| *v))
                        .unwrap_or(false);
                    if was_dnd {
                        if let Some(dnd_state) = app.try_state::<PresentationDndState>() {
                            if let Ok(mut guard) = dnd_state.0.lock() {
                                *guard = false;
                            }
                        }
                        let _ = app.emit("presentation-dnd-changed", false);
                    }
                    let main_win = app.get_webview_window("main");
                    let visible = main_win
                        .as_ref()
                        .and_then(|w| w.is_visible().ok())
                        .unwrap_or(false);
                    let frontmost = main_win
                        .as_ref()
                        .map(|w| is_main_window_frontmost(w, false))
                        .unwrap_or(false);
                    let current_mode = app
                        .try_state::<DbState>()
                        .and_then(|s| s.0.lock().ok().and_then(|db| db.get_settings().ok()))
                        .map(|s| s.window_mode)
                        .unwrap_or_else(|| "panel".to_string());

                    match resolve_primary_recall_action(&current_mode, was_dnd, visible, frontmost) {
                        PrimaryRecallAction::SwitchToPanel => {
                            if let Some(db_state) = app.try_state::<DbState>() {
                                if let Ok(db) = db_state.0.lock() {
                                    let _ = apply_window_mode(app, &db, "panel");
                                }
                            }
                            sync_tray_menu_state(app, Some("panel"), Some(false), None, None);
                        }
                        PrimaryRecallAction::BringPanelToFront => {
                            if let Some(win) = main_win {
                                bring_main_panel_to_front(&win);
                            }
                            sync_tray_menu_state(app, Some("panel"), Some(false), None, None);
                        }
                        PrimaryRecallAction::CollapseToEar => {
                            let mut target_mode = "ear";
                            if let Some(db_state) = app.try_state::<DbState>() {
                                if let Ok(db) = db_state.0.lock() {
                                    target_mode = if db
                                        .get_settings()
                                        .map(|s| s.ear_focus_strip_pinned)
                                        .unwrap_or(false)
                                    {
                                        "capsule"
                                    } else {
                                        "ear"
                                    };
                                    let _ = apply_window_mode(app, &db, target_mode);
                                }
                            }
                            sync_tray_menu_state(app, Some(target_mode), Some(false), None, None);
                        }
                    }
                }
            })
            .build(),
    ) {
        eprintln!("Failed to init global shortcut plugin: {e}");
        return;
    }

    if let Err(e) = apply_shortcuts_internal(
        app,
        &settings.shortcut_quick_capture,
        &settings.shortcut_toggle_mode,
        false,
    ) {
        eprintln!("Shortcut registration warning: {e}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    platform::init_platform_env();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .manage(PresentationDndState(Mutex::new(false)))
        .manage(TrayMenuState(Mutex::new(None)))
        .manage(CapsuleLayoutState(Mutex::new(0.0)))
        .manage(PanelHeadroomState(Mutex::new(0.0)))
        .manage(CapsuleCollapsedState(Mutex::new(false)))
        .manage(PassiveEdgePeekState(Mutex::new(false)))
        .manage(ReminderPopupState(Mutex::new(None)))
        .manage(CapsulePreviewState(Mutex::new(None)))
        .manage(ShortcutStateStore(Mutex::new(ActiveShortcuts::default())))
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            #[cfg(feature = "verify-harness")]
            let app_data_dir = match verify_harness::resolve_verify_data_dir() {
                Some(custom_dir) => custom_dir,
                None => app
                    .path()
                    .app_data_dir()
                    .map_err(|e| format!("app_data_dir: {e}"))?,
            };
            #[cfg(not(feature = "verify-harness"))]
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("app_data_dir: {e}"))?;
            let db = Database::open(&app_data_dir)?;
            let initial_settings = db
                .ensure_ai_api_token()
                .unwrap_or_else(|_| db.get_settings().unwrap_or_default());
            let db_arc = Arc::new(Mutex::new(db));

            app.manage(DbState(Arc::clone(&db_arc)));
            let app_handle_for_api = app.handle().clone();
            let on_mutated: OnTasksMutated = Arc::new(move || {
                emit_tasks_updated(&app_handle_for_api);
            });
            let api_server =
                ApiServerState::new(app_data_dir.clone(), Arc::clone(&db_arc), on_mutated);
            let app_handle_for_pulse = app.handle().clone();
            api_server.set_attention_handler(Arc::new(move |payload| {
                let _ = app_handle_for_pulse.emit("focus-attention-pulse", payload);
            }));
            let app_handle_for_activity = app.handle().clone();
            api_server.set_activity_handler(Arc::new(move |payload| {
                let _ = app_handle_for_activity.emit("ai-activity", payload);
            }));
            if let Err(e) = api_server.sync(&initial_settings) {
                eprintln!("AI API server startup warning: {e}");
            }
            app.manage(api_server);
            {
                let db_state = app.state::<DbState>();
                if let Ok(db) = db_state.0.lock() {
                    let _ = apply_window_mode(app.handle(), &db, &initial_settings.window_mode);
                };
            }
            setup_shortcuts(app.handle(), &initial_settings);
            if let Err(e) = setup_tray(app.handle(), &initial_settings) {
                eprintln!("Tray setup warning: {e}");
            }

            // Defer daily SQLite VACUUM INTO backup & expired trash cleanup off the startup UI thread
            let db_for_maintenance = Arc::clone(&db_arc);
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(3));
                if let Ok(db) = db_for_maintenance.lock() {
                    db.run_startup_maintenance();
                }
            });

            let screen_stop = Arc::new(AtomicBool::new(false));
            app.manage(ScreenMonitorStopState(Arc::clone(&screen_stop)));
            app.manage(HotStateRev::new(1));
            app.manage(WebViewLifecycleStateStore(Mutex::new(
                floatplan_core::capsule::WebViewLifecycleManager::new(
                    floatplan_core::capsule::WebViewLifecycleManager::DEFAULT_IDLE_TTL_SECS,
                ),
            )));
            let (capsule_host_impl, capsule_engine_status) = capsule_host::create_capsule_host();
            app.manage(CapsuleHostState(Mutex::new(capsule_host_impl)));
            app.manage(CapsuleEngineStatusState(capsule_engine_status));
            screen_state::spawn_screen_state_monitor(
                Arc::clone(&db_arc),
                app.handle().clone(),
                screen_stop,
            );

            if let Some(main_win) = app.get_webview_window("main") {
                let app_handle = app.handle().clone();
                main_win.on_window_event(move |event| {
                    match event {
                        WindowEvent::Moved(_) => {
                            if crate::window::is_programmatic_move() {
                                return;
                            }
                            crate::window::record_user_window_move();
                            let epoch = crate::window::next_move_debounce_epoch();
                            let app_for_move = app_handle.clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(std::time::Duration::from_millis(220));
                                if crate::window::current_move_debounce_epoch() != epoch {
                                    return;
                                }
                                if let (Some(win), Some(db_state)) = (
                                    app_for_move.get_webview_window("main"),
                                    app_for_move.try_state::<DbState>(),
                                ) {
                                    if let Ok(db) = db_state.0.lock() {
                                        if let Ok(settings) = db.get_settings() {
                                            save_current_window_geometry(
                                                &app_for_move,
                                                &win,
                                                &db,
                                                &settings.window_mode,
                                            );
                                        }
                                    }
                                }
                            });
                        }
                        WindowEvent::CloseRequested { .. } => {
                            if let (Some(win), Some(db_state)) = (
                                app_handle.get_webview_window("main"),
                                app_handle.try_state::<DbState>(),
                            ) {
                                if let Ok(db) = db_state.0.lock() {
                                    if let Ok(settings) = db.get_settings() {
                                        save_current_window_geometry(
                                            &app_handle,
                                            &win,
                                            &db,
                                            &settings.window_mode,
                                        );
                                    }
                                }
                            }
                        }
                        WindowEvent::Focused(false) => {
                            let mut collapsed_mode: Option<&'static str> = None;
                            if let (Some(win), Some(db_state)) = (
                                app_handle.get_webview_window("main"),
                                app_handle.try_state::<DbState>(),
                            ) {
                                if let Ok(db) = db_state.0.lock() {
                                    if let Ok(settings) = db.get_settings() {
                                        save_current_window_geometry(
                                            &app_handle,
                                            &win,
                                            &db,
                                            &settings.window_mode,
                                        );
                                        if settings.window_mode == "panel"
                                            && !settings.drawer_pinned
                                            && !should_ignore_drawer_blur()
                                        {
                                            let target_mode = if settings.ear_focus_strip_pinned {
                                                "capsule"
                                            } else {
                                                "ear"
                                            };
                                            let _ = apply_window_mode(&app_handle, &db, target_mode);
                                            collapsed_mode = Some(target_mode);
                                        }
                                    }
                                }
                            }
                            if let Some(mode) = collapsed_mode {
                                sync_tray_menu_state(&app_handle, Some(mode), None, None, None);
                            }
                        }
                        _ => {}
                    }
                });
            }

            Ok(())
        });

    macro_rules! attach_invoke_handler {
        ($b:expr $(, $extra:path)* $(,)?) => {
            $b.invoke_handler(tauri::generate_handler![
                get_snapshot,
                search_tasks,
                list_recent_tasks,
                create_task,
                update_task,
                toggle_complete,
                set_task_completed,
                toggle_focus,
                stop_focus,
                set_focus_state,
                jump_to_source_window,
                soft_delete_task,
                restore_task,
                defer_task,
                rollover_tasks,
                reorder_tasks,
                add_subtask,
                toggle_subtask,
                rename_subtask,
                delete_subtask,
                reorder_subtasks,
                get_settings,
                save_settings,
                set_window_mode,
                set_drawer_pinned,
                set_drawer_dock_edge,
                set_ear_y_ratio,
                set_ear_surface_layout,
                set_panel_headroom,
                set_capsule_layout,
                set_capsule_collapsed,
                finish_capsule_drag,
                read_clipboard_text,
                open_external_url,
                toggle_quick_capture,
                hide_quick_capture,
                set_quick_capture_expanded,
                set_quick_capture_height,
                show_reminder_popup,
                get_reminder_popup,
                hide_reminder_popup,
                show_capsule_preview,
                get_capsule_preview,
                hide_capsule_preview,
                save_reminder_popup_position,
                handle_reminder_popup_action,
                set_presentation_dnd,
                is_fullscreen_app_active,
                quit_app,
                reset_panel_size,
                update_shortcuts,
                export_to_file,
                save_share_image,
                import_from_file,
                get_ai_integration_info,
                regenerate_ai_api_token,
                detect_local_ai_tools,
                configure_local_ai_tool_mcp,
                commands::window::open_sub_window,
                hud_set_mode,
                get_panel_bootstrap,
                save_share_image_raw,
                webview_lifecycle_set_guards,
                get_capsule_engine_status,
                $($extra,)*
            ])
        };
    }

    #[cfg(feature = "verify-harness")]
    let builder = attach_invoke_handler!(
        builder,
        verify_harness::verify_get_config,
        verify_harness::verify_get_db_diagnostics,
        verify_harness::verify_get_window_geometry,
        verify_harness::verify_prepare_window,
        verify_harness::verify_capture_window,
        verify_harness::verify_write_report,
        verify_harness::verify_read_report,
        verify_harness::verify_exit,
    );
    #[cfg(not(feature = "verify-harness"))]
    let builder = attach_invoke_handler!(builder);

    builder
        .build(tauri::generate_context!())
        .expect("error while building FloatPlan")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(stop_state) = app_handle.try_state::<ScreenMonitorStopState>() {
                    stop_state.0.store(true, Ordering::Relaxed);
                }
                if let Some(srv) = app_handle.try_state::<ApiServerState>() {
                    srv.stop();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::window::{capsule_dimensions, resolve_reminder_popup_position, PANEL_WIDTH};

    #[test]
    fn parses_custom_shortcut_strings() {
        for raw in ["Alt+Space", "Alt+L", "Alt+M", "Super+Shift+K", "Control+Alt+P"] {
            assert!(Shortcut::from_str(raw).is_ok(), "failed to parse {raw}");
        }
    }

    #[test]
    fn serializes_reminder_popup_payload_and_panel_width() {
        assert_eq!(PANEL_WIDTH, 420.0);
        assert_eq!(crate::window::PANEL_HEIGHT, 720.0);
        let payload = ReminderPopupPayload {
            kind: "task".to_string(),
            id: "r1".to_string(),
            title: "Check deadline".to_string(),
            subtitle: "10 min left".to_string(),
            task_id: Some("t1".to_string()),
            is_preview: true,
            dock_edge: Some("right".to_string()),
        };
        let json = serde_json::to_string(&payload).expect("serialize payload");
        assert!(json.contains("\"taskId\":\"t1\""));
        assert!(json.contains("\"isPreview\":true"));
    }

    #[test]
    fn computes_capsule_dimensions_and_reminder_positions() {
        assert_eq!(capsule_dimensions("compact"), (268.0, 34.0));
        assert_eq!(capsule_dimensions("standard"), (332.0, 40.0));
        assert_eq!(capsule_dimensions("large"), (392.0, 46.0));

        let bounds = (0.0, 0.0, 1440.0, 900.0);
        let mut s = Settings::default();
        assert_eq!(resolve_reminder_popup_position(&s, bounds), (1072.0, 48.0));

        s.reminder_position = "top-left".to_string();
        assert_eq!(resolve_reminder_popup_position(&s, bounds), (20.0, 48.0));

        s.reminder_position = "top-center".to_string();
        assert_eq!(resolve_reminder_popup_position(&s, bounds), (546.0, 48.0));

        s.reminder_position = "bottom-right".to_string();
        assert_eq!(resolve_reminder_popup_position(&s, bounds), (1072.0, 822.0));

        s.reminder_position = "custom".to_string();
        s.reminder_x = Some(400);
        s.reminder_y = Some(250);
        assert_eq!(resolve_reminder_popup_position(&s, bounds), (400.0, 250.0));

        // Reminder preview follows real time capsule screen position & dock edge
        use crate::window::resolve_reminder_preview_position;
        let mut cap = Settings::default();
        cap.capsule_size = "standard".to_string(); // 332x40
        cap.capsule_x = Some(500);
        cap.capsule_y = Some(300);
        cap.capsule_dock_edge = "none".to_string();
        let (px, py, edge) = resolve_reminder_preview_position(&cap, bounds);
        assert_eq!(edge, "none");
        assert_eq!(px, 492.0); // 500 + (332 - 348)/2
        assert_eq!(py, 293.0); // 300 + (40 - 54)/2

        cap.capsule_dock_edge = "right".to_string();
        let (rx, ry, redge) = resolve_reminder_preview_position(&cap, bounds);
        assert_eq!(redge, "right");
        assert_eq!(rx, 1440.0 - 348.0 - 2.0);
        assert_eq!(ry, 293.0);

        cap.capsule_dock_edge = "left".to_string();
        let (lx, ly, ledge) = resolve_reminder_preview_position(&cap, bounds);
        assert_eq!(ledge, "left");
        assert_eq!(lx, 2.0);
        assert_eq!(ly, 293.0);

        cap.capsule_dock_edge = "top".to_string();
        let (tx, ty, tedge) = resolve_reminder_preview_position(&cap, bounds);
        assert_eq!(tedge, "top");
        assert_eq!(tx, 492.0);
        assert_eq!(ty, 28.0);

        let legacy: Settings = serde_json::from_str(
            r#"{"opacity":0.8,"dailyCapacityMin":480,"rolloverHour":4,"sortMode":"smart","showCapsuleTimer":false,"soundEnabled":true,"autostartEnabled":false,"windowMode":"panel"}"#,
        )
        .expect("deserialize legacy settings");
        assert_eq!(legacy.capsule_size, "standard");
        assert!((legacy.capsule_opacity - 0.84).abs() < f64::EPSILON);
        assert!(legacy.capsule_show_over_fullscreen);
        assert_eq!(legacy.reminder_position, "top-right");
        assert_eq!(legacy.reminder_x, None);
        assert_eq!(legacy.language, "auto");
        assert!(legacy.capsule_auto_hide);
        assert_eq!(legacy.capsule_dock_edge, "none");
    }

    #[test]
    fn resolves_capsule_edge_docking() {
        use crate::window::resolve_capsule_dock;
        let bounds = (0.0, 0.0, 1440.0, 900.0);

        let (edge_l, xl, _) = resolve_capsule_dock(8.0, 300.0, 264.0, 34.0, bounds);
        assert_eq!(edge_l, "left");
        assert_eq!(xl, 2.0);

        let (edge_r, xr, _) = resolve_capsule_dock(1165.0, 300.0, 264.0, 34.0, bounds);
        assert_eq!(edge_r, "right");
        assert_eq!(xr, 1440.0 - 264.0 - 2.0);

        let (edge_t, _, yt) = resolve_capsule_dock(500.0, 35.0, 264.0, 34.0, bounds);
        assert_eq!(edge_t, "top");
        assert_eq!(yt, 28.0);

        let (edge_n, _, _) = resolve_capsule_dock(500.0, 300.0, 264.0, 34.0, bounds);
        assert_eq!(edge_n, "none");

        // Default initial capsule position (bx + 48) must NOT auto-trap into left dock
        let (edge_default, _, _) = resolve_capsule_dock(48.0, 830.0, 280.0, 34.0, bounds);
        assert_eq!(edge_default, "none");

        // Explicit collapse always picks nearest edge from live coordinates
        use crate::window::resolve_nearest_dock_edge;
        assert_eq!(resolve_nearest_dock_edge(900.0, 300.0, 280.0, 34.0, bounds), "right");
        assert_eq!(resolve_nearest_dock_edge(180.0, 300.0, 280.0, 34.0, bounds), "left");
        assert_eq!(resolve_nearest_dock_edge(600.0, 60.0, 280.0, 34.0, bounds), "top");
    }

    #[test]
    fn resolves_dynamic_tray_primary_labels() {
        assert_eq!(resolve_tray_primary_label("panel", false, true), "收起为耳签");
        assert_eq!(resolve_tray_primary_label("ear", false, true), "展开抽屉");
        assert_eq!(resolve_tray_primary_label("capsule", false, true), "展开抽屉");
        assert_eq!(resolve_tray_primary_label("panel", true, false), "展开抽屉");
        assert_eq!(resolve_tray_primary_label("capsule", false, false), "展开抽屉");

        assert_eq!(
            resolve_tray_primary_label_localized("panel", false, true, true),
            "Collapse to Ear Tab"
        );
        assert_eq!(
            resolve_tray_primary_label_localized("ear", false, true, true),
            "Open Drawer"
        );
        assert_eq!(
            resolve_tray_primary_label_localized("capsule", false, true, true),
            "Open Drawer"
        );
        assert_eq!(
            resolve_tray_primary_label_localized("panel", true, false, true),
            "Open Drawer"
        );
    }

    #[test]
    fn normalizes_tray_accelerators_stripping_key_and_digit_prefixes() {
        assert_eq!(normalize_tray_accelerator("Alt+KeyK").as_deref(), Some("Alt+K"));
        assert_eq!(normalize_tray_accelerator("Shift+Digit1").as_deref(), Some("Shift+1"));
        assert_eq!(normalize_tray_accelerator("Alt+N").as_deref(), Some("Alt+N"));
        assert_eq!(normalize_tray_accelerator("Alt+Space").as_deref(), Some("Alt+Space"));
        assert_eq!(normalize_tray_accelerator("  "), None);
    }

    #[test]
    fn resolves_tray_dnd_labels() {
        assert_eq!(resolve_tray_dnd_label(false, false), "投屏免打扰");
        assert_eq!(resolve_tray_dnd_label(true, false), "投屏免打扰 · 已开启");
        assert_eq!(resolve_tray_dnd_label(false, true), "Presentation DND");
        assert_eq!(resolve_tray_dnd_label(true, true), "Presentation DND · On");
    }

    #[test]
    fn decodes_base64_image_payload() {
        assert_eq!(decode_base64_bytes("SGVsbG8=").unwrap(), b"Hello");
        assert_eq!(decode_base64_bytes("iVBORw0KGgo=").unwrap(), &[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    }
}
