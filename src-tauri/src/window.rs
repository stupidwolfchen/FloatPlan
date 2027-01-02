use crate::db::{Database, Settings};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

pub const EAR_WIDTH: f64 = 28.0;
pub const EAR_HEIGHT: f64 = 84.0;
#[allow(dead_code)]
pub const EAR_FOCUS_WIDTH: f64 = 34.0;
#[allow(dead_code)]
pub const EAR_FOCUS_HEIGHT: f64 = 116.0;
pub const FOCUS_STRIP_WIDTH: f64 = 296.0;
pub const FOCUS_STRIP_HEIGHT: f64 = 48.0;
pub const PANEL_WIDTH: f64 = 420.0;
pub const PANEL_HEIGHT: f64 = 840.0;
pub const MIN_PANEL_WIDTH: f64 = 380.0;
pub const MIN_PANEL_HEIGHT: f64 = 500.0;
pub const MAX_PANEL_WIDTH: f64 = 640.0;
pub const MAX_PANEL_HEIGHT: f64 = 1600.0;
pub const DRAWER_HEIGHT_RATIO: f64 = 0.92;
pub const DRAWER_MAX_HEIGHT: f64 = 1200.0;
pub const DRAWER_EDGE_MARGIN_X: f64 = 6.0;
pub const DRAWER_EDGE_MARGIN_Y: f64 = 10.0;
pub const DRAWER_OPEN_BLUR_GRACE_MS: u64 = 350;
pub const CAPSULE_WIDTH: f64 = 332.0;
pub const CAPSULE_HEIGHT: f64 = 40.0;
pub const MIN_CAPSULE_WIDTH: f64 = 210.0;
pub const MAX_CAPSULE_WIDTH: f64 = 420.0;
pub const QUICK_CAPTURE_WIDTH: f64 = 540.0;
pub const QUICK_CAPTURE_HEIGHT: f64 = 196.0;
pub const QUICK_CAPTURE_MIN_HEIGHT: f64 = 164.0;
pub const QUICK_CAPTURE_MAX_HEIGHT: f64 = 520.0;
pub const QUICK_CAPTURE_EXPANDED_HEIGHT: f64 = 310.0;
pub const REMINDER_POPUP_WIDTH: f64 = 348.0;
pub const REMINDER_POPUP_HEIGHT: f64 = 54.0;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReminderPopupPayload {
    pub kind: String,
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub task_id: Option<String>,
    pub is_preview: bool,
    #[serde(default)]
    pub dock_edge: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReminderPopupActionEvent {
    pub action: String,
    pub kind: String,
    pub id: String,
    pub task_id: Option<String>,
    pub is_preview: bool,
}

pub struct CapsuleLayoutState(pub Mutex<f64>);
pub struct PanelHeadroomState(pub Mutex<f64>);
pub struct CapsuleCollapsedState(pub Mutex<bool>);
pub struct PassiveEdgePeekState(pub Mutex<bool>);

/// Monotonic generation counter for the main window's frame updates.
/// Prevents stale async `run_on_main_thread` closures (e.g., an in-flight capsule
/// layout resize) from overwriting a newer panel expansion on macOS.
static MAIN_WINDOW_FRAME_EPOCH: AtomicU64 = AtomicU64::new(0);
static PROGRAMMATIC_MOVE_UNTIL_MS: AtomicU64 = AtomicU64::new(0);
static LAST_USER_MOVE_MS: AtomicU64 = AtomicU64::new(0);
static MOVE_DEBOUNCE_EPOCH: AtomicU64 = AtomicU64::new(0);
static LAST_DRAWER_OPEN_MS: AtomicU64 = AtomicU64::new(0);
static NATIVE_DIALOG_OPEN_COUNT: AtomicUsize = AtomicUsize::new(0);
static CAPSULE_DRAWER_ACTIVE: AtomicBool = AtomicBool::new(false);

pub fn set_native_dialog_open(open: bool) {
    if open {
        NATIVE_DIALOG_OPEN_COUNT.fetch_add(1, Ordering::SeqCst);
    } else {
        let mut cur = NATIVE_DIALOG_OPEN_COUNT.load(Ordering::SeqCst);
        while cur > 0 {
            match NATIVE_DIALOG_OPEN_COUNT.compare_exchange_weak(
                cur,
                cur - 1,
                Ordering::SeqCst,
                Ordering::SeqCst,
            ) {
                Ok(_) => break,
                Err(actual) => cur = actual,
            }
        }
    }
}

pub struct NativeDialogGuard;

impl NativeDialogGuard {
    pub fn enter() -> Self {
        set_native_dialog_open(true);
        Self
    }
}

impl Drop for NativeDialogGuard {
    fn drop(&mut self) {
        set_native_dialog_open(false);
    }
}

pub fn mark_drawer_opened() {
    LAST_DRAWER_OPEN_MS.store(now_epoch_ms(), Ordering::SeqCst);
}

pub fn should_ignore_drawer_blur() -> bool {
    if NATIVE_DIALOG_OPEN_COUNT.load(Ordering::SeqCst) > 0 {
        return true;
    }
    let opened_at = LAST_DRAWER_OPEN_MS.load(Ordering::Relaxed);
    opened_at > 0 && now_epoch_ms().saturating_sub(opened_at) < DRAWER_OPEN_BLUR_GRACE_MS
}

pub fn compute_default_drawer_height(safe_h: f64) -> f64 {
    let max_allowed_h = (safe_h - DRAWER_EDGE_MARGIN_Y * 2.0).max(EAR_HEIGHT);
    (safe_h * DRAWER_HEIGHT_RATIO)
        .clamp(MIN_PANEL_HEIGHT, DRAWER_MAX_HEIGHT)
        .min(max_allowed_h)
}

pub fn compute_drawer_rect(
    bounds: (f64, f64, f64, f64),
    dock_edge: &str,
    y_ratio: f64,
    mode: &str,
    custom_width: Option<u32>,
    custom_height: Option<u32>,
) -> (f64, f64, f64, f64) {
    let (bx, by, bw, bh) = bounds;
    let clamped_ratio = y_ratio.clamp(0.12, 0.88);
    let safe_w = bw.max(MIN_PANEL_WIDTH);
    let safe_h = bh.max(EAR_HEIGHT);
    let is_left = dock_edge == "left";

    if mode == "ear" {
        let x = if is_left { bx } else { bx + safe_w - EAR_WIDTH };
        let center_y = by + safe_h * clamped_ratio;
        let max_y = (by + safe_h - EAR_HEIGHT).max(by);
        let y = (center_y - EAR_HEIGHT * 0.5).clamp(by, max_y);
        return (x, y, EAR_WIDTH, EAR_HEIGHT);
    }

    let w = (custom_width.unwrap_or(PANEL_WIDTH as u32) as f64)
        .clamp(MIN_PANEL_WIDTH, MAX_PANEL_WIDTH)
        .min(safe_w);
    let max_allowed_h = (safe_h - DRAWER_EDGE_MARGIN_Y * 2.0).max(EAR_HEIGHT);
    let default_h = compute_default_drawer_height(safe_h);
    let h = match custom_height {
        Some(ch) => (ch as f64)
            .clamp(MIN_PANEL_HEIGHT, MAX_PANEL_HEIGHT)
            .min(max_allowed_h),
        None => default_h,
    };
    let x = if is_left {
        bx + DRAWER_EDGE_MARGIN_X
    } else {
        (bx + safe_w - w - DRAWER_EDGE_MARGIN_X).max(bx)
    };
    let center_y = by + safe_h * clamped_ratio;
    let min_y = by + DRAWER_EDGE_MARGIN_Y.min((safe_h - h).max(0.0) * 0.5);
    let max_y = (by + safe_h - h - DRAWER_EDGE_MARGIN_Y).max(min_y);
    let y = (center_y - h * 0.5).clamp(min_y, max_y);
    (x, y, w, h)
}

pub fn compute_focus_strip_rect(
    bounds: (f64, f64, f64, f64),
    dock_edge: &str,
    y_ratio: f64,
) -> (f64, f64, f64, f64) {
    let (bx, by, bw, bh) = bounds;
    let clamped_ratio = y_ratio.clamp(0.12, 0.88);
    let safe_w = bw.max(FOCUS_STRIP_WIDTH);
    let safe_h = bh.max(FOCUS_STRIP_HEIGHT);
    let w = FOCUS_STRIP_WIDTH;
    let h = FOCUS_STRIP_HEIGHT;
    let x = if dock_edge == "left" {
        bx
    } else {
        (bx + safe_w - w).max(bx)
    };
    let center_y = by + safe_h * clamped_ratio;
    let max_y = (by + safe_h - h).max(by);
    let y = (center_y - h * 0.5).clamp(by, max_y);
    (x, y, w, h)
}

fn next_main_window_frame_epoch() -> u64 {
    MAIN_WINDOW_FRAME_EPOCH.fetch_add(1, Ordering::SeqCst) + 1
}

fn now_epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn mark_programmatic_move(grace_ms: u64) {
    let until = now_epoch_ms().saturating_add(grace_ms);
    PROGRAMMATIC_MOVE_UNTIL_MS.store(until, Ordering::SeqCst);
}

pub fn is_programmatic_move() -> bool {
    now_epoch_ms() <= PROGRAMMATIC_MOVE_UNTIL_MS.load(Ordering::SeqCst)
}

pub fn record_user_window_move() {
    LAST_USER_MOVE_MS.store(now_epoch_ms(), Ordering::SeqCst);
}

pub fn is_user_dragging() -> bool {
    let last = LAST_USER_MOVE_MS.load(Ordering::SeqCst);
    last > 0 && now_epoch_ms().saturating_sub(last) <= 320
}

pub fn next_move_debounce_epoch() -> u64 {
    MOVE_DEBOUNCE_EPOCH.fetch_add(1, Ordering::SeqCst) + 1
}

pub fn current_move_debounce_epoch() -> u64 {
    MOVE_DEBOUNCE_EPOCH.load(Ordering::SeqCst)
}
pub struct ReminderPopupState(pub Mutex<Option<ReminderPopupPayload>>);

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CapsulePreviewPayload {
    pub kind: String,
    pub capsule_size: String,
    pub dock_edge: String,
    pub opacity: f64,
    pub locale: Option<String>,
    pub run_id: u64,
}

pub struct CapsulePreviewState(pub Mutex<Option<CapsulePreviewPayload>>);

pub const EDGE_DOCK_THRESHOLD: f64 = 24.0;
pub const COLLAPSED_SIDE_W: f64 = 24.0;
pub const COLLAPSED_SIDE_H: f64 = 108.0;
pub const COLLAPSED_TOP_W: f64 = 136.0;
pub const COLLAPSED_TOP_H: f64 = 22.0;

pub fn resolve_capsule_dock(
    x: f64,
    y: f64,
    win_w: f64,
    win_h: f64,
    bounds: (f64, f64, f64, f64),
) -> (String, f64, f64) {
    let (bx, by, bw, bh) = bounds;
    let top_safe_y = by + 28.0;
    let left_dist = (x - bx).abs();
    let right_dist = ((bx + bw) - (x + win_w)).abs();
    let top_dist = (y - top_safe_y).abs();

    let clamped_y = y.clamp(top_safe_y, (by + bh - win_h - 8.0).max(top_safe_y));
    let clamped_x = x.clamp(bx + 4.0, (bx + bw - win_w - 4.0).max(bx + 4.0));

    if left_dist <= EDGE_DOCK_THRESHOLD && left_dist <= right_dist && left_dist <= top_dist {
        ("left".to_string(), bx + 2.0, clamped_y)
    } else if right_dist <= EDGE_DOCK_THRESHOLD && right_dist <= top_dist {
        (
            "right".to_string(),
            (bx + bw - win_w - 2.0).max(bx + 2.0),
            clamped_y,
        )
    } else if top_dist <= EDGE_DOCK_THRESHOLD {
        ("top".to_string(), clamped_x, top_safe_y)
    } else {
        ("none".to_string(), clamped_x, clamped_y)
    }
}

/// Resolve the closest screen edge when explicitly collapsing the capsule to an edge handle.
/// Always uses the capsule's live position instead of a stale saved `capsule_dock_edge`.
pub fn resolve_nearest_dock_edge(
    x: f64,
    y: f64,
    win_w: f64,
    win_h: f64,
    bounds: (f64, f64, f64, f64),
) -> String {
    let (direct_edge, _, _) = resolve_capsule_dock(x, y, win_w, win_h, bounds);
    if direct_edge != "none" {
        return direct_edge;
    }
    let (bx, by, bw, _) = bounds;
    let top_safe_y = by + 28.0;
    let left_dist = (x - bx).abs();
    let right_dist = ((bx + bw) - (x + win_w)).abs();
    let top_dist = (y - top_safe_y).abs();
    if top_dist <= 80.0 && top_dist < left_dist && top_dist < right_dist {
        "top".to_string()
    } else if left_dist <= right_dist {
        "left".to_string()
    } else {
        "right".to_string()
    }
}

pub fn capsule_dimensions(size: &str) -> (f64, f64) {
    match size {
        "compact" => (268.0, 34.0),
        "large" => (392.0, 46.0),
        _ => (CAPSULE_WIDTH, CAPSULE_HEIGHT),
    }
}

pub fn resolve_reminder_popup_position(
    settings: &crate::db::Settings,
    bounds: (f64, f64, f64, f64),
) -> (f64, f64) {
    let (bx, by, bw, bh) = bounds;
    let margin = 20.0;
    let top_y = by + 48.0;
    let bottom_y = by + bh - REMINDER_POPUP_HEIGHT - 24.0;
    let left_x = bx + margin;
    let right_x = bx + bw - REMINDER_POPUP_WIDTH - margin;
    let center_x = bx + (bw - REMINDER_POPUP_WIDTH) / 2.0;

    let (raw_x, raw_y) = match settings.reminder_position.as_str() {
        "top-left" => (left_x, top_y),
        "top-center" => (center_x, top_y),
        "bottom-right" => (right_x, bottom_y),
        "bottom-left" => (left_x, bottom_y),
        "custom" => match (settings.reminder_x, settings.reminder_y) {
            (Some(x), Some(y)) => (x as f64, y as f64),
            _ => (right_x, top_y),
        },
        _ => (right_x, top_y),
    };

    clamp_to_bounds(
        raw_x,
        raw_y,
        REMINDER_POPUP_WIDTH,
        REMINDER_POPUP_HEIGHT,
        bounds,
    )
}

pub fn resolve_reminder_preview_position(
    settings: &crate::db::Settings,
    bounds: (f64, f64, f64, f64),
) -> (f64, f64, String) {
    let (bx, by, bw, bh) = bounds;
    let (cap_w, cap_h) = capsule_dimensions(&settings.capsule_size);
    let default_x = settings
        .capsule_x
        .map(|v| v as f64)
        .unwrap_or(bx + bw - cap_w - 24.0);
    let default_y = settings
        .capsule_y
        .map(|v| v as f64)
        .unwrap_or(by + 48.0);
    let (cx, cy) = clamp_to_bounds(default_x, default_y, cap_w, cap_h, bounds);
    let centered_x = cx + (cap_w - REMINDER_POPUP_WIDTH) / 2.0;
    let centered_y = cy + (cap_h - REMINDER_POPUP_HEIGHT) / 2.0;

    let edge = if matches!(settings.capsule_dock_edge.as_str(), "left" | "right" | "top") {
        settings.capsule_dock_edge.clone()
    } else {
        "none".to_string()
    };

    let (x, y) = match edge.as_str() {
        "right" => (
            (bx + bw - REMINDER_POPUP_WIDTH - 2.0).max(bx + 2.0),
            centered_y.clamp(
                by + 28.0,
                (by + bh - REMINDER_POPUP_HEIGHT - 12.0).max(by + 28.0),
            ),
        ),
        "left" => (
            bx + 2.0,
            centered_y.clamp(
                by + 28.0,
                (by + bh - REMINDER_POPUP_HEIGHT - 12.0).max(by + 28.0),
            ),
        ),
        "top" => (
            centered_x.clamp(
                bx + 12.0,
                (bx + bw - REMINDER_POPUP_WIDTH - 12.0).max(bx + 12.0),
            ),
            by + 28.0,
        ),
        _ => clamp_to_bounds(
            centered_x,
            centered_y,
            REMINDER_POPUP_WIDTH,
            REMINDER_POPUP_HEIGHT,
            bounds,
        ),
    };
    (x, y, edge)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrimaryRecallAction {
    SwitchToPanel,
    BringPanelToFront,
    CollapseToEar,
}

/// Decide what the tray primary action or `Alt+M` shortcut should do:
/// - If DND was active, the window is hidden, or we are in ear/capsule mode -> open Drawer Panel.
/// - If Drawer Panel is already open but buried behind other windows -> bring Panel to front.
/// - If Drawer Panel is open and already frontmost -> collapse into Edge Ear Tab.
pub fn resolve_primary_recall_action(
    window_mode: &str,
    was_dnd: bool,
    is_visible: bool,
    is_frontmost: bool,
) -> PrimaryRecallAction {
    if was_dnd || !is_visible || window_mode == "capsule" || window_mode == "ear" {
        PrimaryRecallAction::SwitchToPanel
    } else if !is_frontmost {
        PrimaryRecallAction::BringPanelToFront
    } else {
        PrimaryRecallAction::CollapseToEar
    }
}

#[cfg(target_os = "macos")]
fn is_macos_app_active() -> bool {
    unsafe {
        if let Some(cls) = objc2::runtime::AnyClass::get(c"NSApplication") {
            let app_obj: *mut objc2::runtime::AnyObject = objc2::msg_send![cls, sharedApplication];
            if !app_obj.is_null() {
                let active: objc2::runtime::Bool = objc2::msg_send![app_obj, isActive];
                return active.as_bool();
            }
        }
    }
    false
}

/// Determine whether the main window is currently frontmost and ready to toggle away.
/// On macOS, clicking a menu-bar tray menu briefly resigns key focus from the window while
/// keeping `NSApp.isActive == true`, so `for_tray_menu = true` treats an active app with a
/// visible panel as frontmost while a panel buried behind Chrome/IDE (`isActive == false`)
/// is treated as unfocused and brought to front instead of collapsed.
pub fn is_main_window_frontmost(win: &WebviewWindow, for_tray_menu: bool) -> bool {
    if !win.is_visible().unwrap_or(false) || win.is_minimized().unwrap_or(false) {
        return false;
    }
    if win.is_focused().unwrap_or(false) {
        return true;
    }
    #[cfg(target_os = "macos")]
    {
        if for_tray_menu && is_macos_app_active() {
            return true;
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = for_tray_menu;
    }
    false
}

/// Raise and focus the normal (non-always-on-top) main panel window onto the active desktop.
pub fn bring_main_panel_to_front(win: &WebviewWindow) {
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();

    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSNormalWindowLevel, NSWindow, NSWindowCollectionBehavior};

        let win_clone = win.clone();
        let _ = win.run_on_main_thread(move || {
            if let Ok(raw_ptr) = win_clone.ns_window() {
                let ptr = raw_ptr as *mut NSWindow;
                if !ptr.is_null() {
                    unsafe {
                        let ns_win: &NSWindow = &*ptr;
                        ns_win.setCollectionBehavior(NSWindowCollectionBehavior::MoveToActiveSpace);
                        ns_win.setLevel(NSNormalWindowLevel);
                        if !ns_win.isOnActiveSpace() {
                            ns_win.orderOut(None);
                        }
                        if let Some(cls) = objc2::runtime::AnyClass::get(c"NSApplication") {
                            let app_obj: *mut objc2::runtime::AnyObject =
                                objc2::msg_send![cls, sharedApplication];
                            if !app_obj.is_null() {
                                let _: () =
                                    objc2::msg_send![app_obj, activateIgnoringOtherApps: true];
                            }
                        }
                        ns_win.makeKeyAndOrderFront(None);
                    }
                }
            }
        });
    }
}

#[cfg(target_os = "macos")]
unsafe fn ensure_nspanel(ptr: *mut objc2_app_kit::NSWindow, floating: bool) {
    use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
    use objc2::{sel, ClassType};
    use objc2_app_kit::NSPanel;
    use std::sync::OnceLock;

    extern "C-unwind" fn can_become_key_window(_this: &AnyObject, _sel: Sel) -> Bool {
        Bool::YES
    }

    extern "C-unwind" fn can_become_main_window(_this: &AnyObject, _sel: Sel) -> Bool {
        Bool::NO
    }

    static PANEL_CLASS: OnceLock<&'static AnyClass> = OnceLock::new();
    let panel_cls = *PANEL_CLASS.get_or_init(|| {
        if let Some(existing) = AnyClass::get(c"FloatPlanPanel") {
            return existing;
        }
        let mut builder = ClassBuilder::new(c"FloatPlanPanel", NSPanel::class())
            .expect("register FloatPlanPanel subclass");
        builder.add_method(
            sel!(canBecomeKeyWindow),
            can_become_key_window as extern "C-unwind" fn(_, _) -> _,
        );
        builder.add_method(
            sel!(canBecomeMainWindow),
            can_become_main_window as extern "C-unwind" fn(_, _) -> _,
        );
        builder.register()
    });

    let obj = ptr as *mut AnyObject;
    let target_cls = panel_cls as *const AnyClass;
    if objc2::ffi::object_getClass(obj as *const AnyObject) != target_cls {
        objc2::ffi::object_setClass(obj, target_cls);
    }

    let panel: &NSPanel = &*(ptr as *const NSPanel);
    panel.setFloatingPanel(floating);
    panel.setHidesOnDeactivate(false);
    panel.setBecomesKeyOnlyIfNeeded(false);
}

/// Configure the main panel window as a regular non-always-on-top desktop window on macOS:
/// normal window level, stays in its current desktop Space, and never forces over fullscreen apps.
#[cfg(target_os = "macos")]
pub fn apply_macos_normal_panel_mode(win: &WebviewWindow) {
    use objc2_app_kit::{
        NSNormalWindowLevel, NSPanel, NSWindow, NSWindowCollectionBehavior, NSWindowStyleMask,
    };

    let _ = win.set_always_on_top(false);
    let win_clone = win.clone();
    let _ = win.run_on_main_thread(move || {
        if let Ok(raw_ptr) = win_clone.ns_window() {
            let ptr = raw_ptr as *mut NSWindow;
            if !ptr.is_null() {
                unsafe {
                    ensure_nspanel(ptr, false);
                    let ns_win: &NSWindow = &*ptr;
                    let mut mask = ns_win.styleMask();
                    mask.remove(NSWindowStyleMask::NonactivatingPanel);
                    ns_win.setStyleMask(mask);
                    let panel: &NSPanel = &*(ptr as *const NSPanel);
                    panel.setFloatingPanel(false);
                    panel.setBecomesKeyOnlyIfNeeded(false);
                    ns_win.setCollectionBehavior(NSWindowCollectionBehavior::MoveToActiveSpace);
                    ns_win.setLevel(NSNormalWindowLevel);
                    ns_win.setHidesOnDeactivate(false);
                    ns_win.invalidateShadow();
                    ns_win.displayIfNeeded();
                }
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub fn apply_macos_normal_panel_mode(win: &WebviewWindow) {
    let _ = win.set_always_on_top(false);
}

#[cfg(target_os = "macos")]
pub fn apply_macos_fullscreen_overlay_mode(
    win: &WebviewWindow,
    enabled: bool,
    non_activating: bool,
) {
    use objc2_app_kit::{
        NSFloatingWindowLevel, NSPanel, NSStatusWindowLevel, NSWindow, NSWindowCollectionBehavior,
        NSWindowStyleMask,
    };

    let win_clone = win.clone();
    let _ = win.run_on_main_thread(move || {
        if let Ok(raw_ptr) = win_clone.ns_window() {
            let ptr = raw_ptr as *mut NSWindow;
            if !ptr.is_null() {
                unsafe {
                    ensure_nspanel(ptr, true);
                    let ns_win: &NSWindow = &*ptr;
                    let mut mask = ns_win.styleMask();
                    // Only use NonactivatingPanel for non-typing overlay surfaces (capsule / reminder).
                    // Interactive text-input windows (panel / quick-capture) must remain activating key
                    // windows and stay below NSPopUpMenuWindowLevel (101) so macOS IME candidate popups
                    // always appear cleanly above the window.
                    if non_activating {
                        mask.insert(NSWindowStyleMask::NonactivatingPanel);
                    } else {
                        mask.remove(NSWindowStyleMask::NonactivatingPanel);
                    }
                    ns_win.setStyleMask(mask);
                    let panel: &NSPanel = &*(ptr as *const NSPanel);
                    panel.setBecomesKeyOnlyIfNeeded(non_activating);

                    if enabled {
                        ns_win.setCollectionBehavior(
                            NSWindowCollectionBehavior::CanJoinAllSpaces
                                | NSWindowCollectionBehavior::FullScreenAuxiliary
                                | NSWindowCollectionBehavior::Stationary
                                | NSWindowCollectionBehavior::IgnoresCycle,
                        );
                        // NSStatusWindowLevel (25) floats over full-screen Spaces while staying
                        // strictly below InputMethodKit IME candidate windows (level 101).
                        ns_win.setLevel(if non_activating {
                            NSStatusWindowLevel
                        } else {
                            NSFloatingWindowLevel
                        });
                        ns_win.setHidesOnDeactivate(false);
                        ns_win.invalidateShadow();
                        ns_win.displayIfNeeded();
                        if win_clone.is_visible().unwrap_or(false) {
                            if !ns_win.isOnActiveSpace() {
                                // Re-order the window after updating NSPanel + FullScreenAuxiliary so
                                // macOS WindowServer migrates it onto the active (including fullscreen) Space.
                                ns_win.orderOut(None);
                                ns_win.orderFrontRegardless();
                            } else if non_activating {
                                ns_win.orderFrontRegardless();
                            }
                        }
                    } else {
                        ns_win.setCollectionBehavior(NSWindowCollectionBehavior::MoveToActiveSpace);
                        ns_win.setLevel(NSFloatingWindowLevel);
                        ns_win.invalidateShadow();
                        ns_win.displayIfNeeded();
                    }
                }
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub fn apply_macos_fullscreen_overlay_mode(
    _win: &WebviewWindow,
    _enabled: bool,
    _non_activating: bool,
) {}

pub fn apply_macos_fullscreen_overlay(win: &WebviewWindow, enabled: bool) {
    apply_macos_fullscreen_overlay_mode(win, enabled, true);
}

#[cfg(target_os = "macos")]
fn show_non_activating_window(win: &WebviewWindow) {
    use objc2_app_kit::{NSPanel, NSWindow, NSWindowStyleMask};

    let win_clone = win.clone();
    let _ = win.run_on_main_thread(move || {
        if let Ok(raw_ptr) = win_clone.ns_window() {
            let ptr = raw_ptr as *mut NSWindow;
            if !ptr.is_null() {
                unsafe {
                    ensure_nspanel(ptr, true);
                    let ns_win: &NSWindow = &*ptr;
                    let mut mask = ns_win.styleMask();
                    mask.insert(NSWindowStyleMask::NonactivatingPanel);
                    ns_win.setStyleMask(mask);
                    let panel: &NSPanel = &*(ptr as *const NSPanel);
                    panel.setBecomesKeyOnlyIfNeeded(true);
                    ns_win.setHidesOnDeactivate(false);
                    ns_win.orderFrontRegardless();
                }
            }
        }
    });
}

#[cfg(target_os = "windows")]
fn apply_windows_nonactivating_style(win: &WebviewWindow, non_activating: bool) {
    const GWL_EXSTYLE: i32 = -20;
    const WS_EX_NOACTIVATE: isize = 0x0800_0000;
    const WS_EX_TOOLWINDOW: isize = 0x0000_0080;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOZORDER: u32 = 0x0004;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_FRAMECHANGED: u32 = 0x0020;

    #[link(name = "user32")]
    extern "system" {
        fn GetWindowLongPtrW(hWnd: isize, nIndex: i32) -> isize;
        fn SetWindowLongPtrW(hWnd: isize, nIndex: i32, dwNewLong: isize) -> isize;
        fn SetWindowPos(
            hWnd: isize,
            hWndInsertAfter: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            uFlags: u32,
        ) -> i32;
    }

    let _ = win.set_skip_taskbar(non_activating);
    if let Ok(hwnd) = win.hwnd() {
        let hwnd_val = hwnd.0 as isize;
        unsafe {
            let cur = GetWindowLongPtrW(hwnd_val, GWL_EXSTYLE);
            let next = if non_activating {
                cur | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            } else {
                cur & !(WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW)
            };
            if next != cur {
                let _ = SetWindowLongPtrW(hwnd_val, GWL_EXSTYLE, next);
                let _ = SetWindowPos(
                    hwnd_val,
                    0,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                );
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn apply_windows_nonactivating_style(_win: &WebviewWindow, _non_activating: bool) {}

#[cfg(not(target_os = "macos"))]
fn show_non_activating_window(win: &WebviewWindow) {
    apply_windows_nonactivating_style(win, true);
    let _ = win.set_focusable(false);
    let _ = win.show();
}

fn apply_passive_peek_window_mode(app: &AppHandle, win: &WebviewWindow, active: bool) {
    if let Some(state) = app.try_state::<PassiveEdgePeekState>() {
        if let Ok(mut lock) = state.0.lock() {
            *lock = active;
        }
    }
    if active {
        let _ = win.set_focusable(false);
    } else {
        let _ = win.set_focusable(true);
    }
}

#[cfg(target_os = "macos")]
fn refresh_macos_window_frame(
    win: &WebviewWindow,
    w: f64,
    h: f64,
    cx: f64,
    cy: f64,
    epoch: Option<u64>,
    bring_to_front: bool,
) {
    use objc2_app_kit::NSWindow;

    let win_clone = win.clone();
    let _ = win.run_on_main_thread(move || {
        if let Some(expected) = epoch {
            if MAIN_WINDOW_FRAME_EPOCH.load(Ordering::SeqCst) != expected {
                return;
            }
        }
        mark_programmatic_move(220);
        let mut applied_atomic = false;
        if let Ok(raw_ptr) = win_clone.ns_window() {
            let ptr = raw_ptr as *mut NSWindow;
            if !ptr.is_null() {
                unsafe {
                    let ns_win: &NSWindow = &*ptr;
                    let scale = win_clone.scale_factor().unwrap_or(1.0);
                    if let Ok(cur_pos) = win_clone.outer_position() {
                        let cur_x = cur_pos.x as f64 / scale;
                        let cur_y = cur_pos.y as f64 / scale;
                        let mut frame = ns_win.frame();
                        // Cocoa origin is bottom-left; keep top edge aligned with logical (cx, cy).
                        let top_edge_cocoa = frame.origin.y + frame.size.height;
                        frame.origin.x += cx - cur_x;
                        frame.origin.y = top_edge_cocoa - h - (cy - cur_y);
                        frame.size.width = w;
                        frame.size.height = h;
                        ns_win.setFrame_display(frame, true);
                        applied_atomic = true;
                    }
                    if !applied_atomic {
                        let _ = win_clone.set_size(LogicalSize::new(w, h));
                        let _ = win_clone.set_position(LogicalPosition::new(cx, cy));
                    }
                    ns_win.invalidateShadow();
                    ns_win.displayIfNeeded();
                    if bring_to_front && win_clone.is_visible().unwrap_or(false) {
                        ns_win.orderFrontRegardless();
                    }
                }
            }
        }
        if !applied_atomic {
            let _ = win_clone.set_size(LogicalSize::new(w, h));
            let _ = win_clone.set_position(LogicalPosition::new(cx, cy));
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn refresh_macos_window_frame(
    _win: &WebviewWindow,
    _w: f64,
    _h: f64,
    _cx: f64,
    _cy: f64,
    _epoch: Option<u64>,
    _bring_to_front: bool,
) {}

fn primary_logical_bounds(win: &WebviewWindow) -> (f64, f64, f64, f64) {
    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten());
    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let w = area.size.width as f64 / scale;
        let h = area.size.height as f64 / scale;
        if w > 0.0 && h > 0.0 {
            return (
                area.position.x as f64 / scale,
                area.position.y as f64 / scale,
                w,
                h,
            );
        }
        let pos = monitor.position();
        let size = monitor.size();
        return (
            pos.x as f64 / scale,
            pos.y as f64 / scale,
            size.width as f64 / scale,
            size.height as f64 / scale,
        );
    }
    (0.0, 0.0, 1440.0, 900.0)
}

pub fn clamp_to_bounds(
    x: f64,
    y: f64,
    win_w: f64,
    win_h: f64,
    bounds: (f64, f64, f64, f64),
) -> (f64, f64) {
    let (bx, by, bw, bh) = bounds;
    let margin = 12.0;
    let min_x = bx + margin;
    let min_y = by + margin + 24.0;
    let max_x = (bx + bw - win_w - margin).max(min_x);
    let max_y = (by + bh - win_h - margin).max(min_y);
    let clamped_x = x.clamp(min_x, max_x);
    let clamped_y = y.clamp(min_y, max_y);
    (clamped_x, clamped_y)
}

pub fn save_current_window_geometry(
    app: &AppHandle,
    win: &WebviewWindow,
    db: &Database,
    mode: &str,
) {
    let is_collapsed = app
        .try_state::<CapsuleCollapsedState>()
        .and_then(|s| s.0.lock().ok().map(|v| *v))
        .unwrap_or(false);
    if mode == "capsule" && is_collapsed {
        return;
    }

    let scale = win.scale_factor().unwrap_or(1.0);
    let top_extra = if mode == "capsule" {
        app.try_state::<CapsuleLayoutState>()
            .and_then(|s| s.0.lock().ok().map(|v| *v))
            .unwrap_or(0.0)
    } else {
        app.try_state::<PanelHeadroomState>()
            .and_then(|s| s.0.lock().ok().map(|v| *v))
            .unwrap_or(0.0)
    };
    let pos_opt = win.outer_position().ok().map(|pos| {
        (
            (pos.x as f64 / scale).round() as i32,
            ((pos.y as f64 / scale) + top_extra).round() as i32,
        )
    });
    let size_opt = win.inner_size().ok().and_then(|sz| {
        let raw_w = (sz.width as f64 / scale).round();
        let raw_h = ((sz.height as f64 / scale) - top_extra).round();
        // Guard against persisting a transient capsule-sized frame as panel geometry
        if raw_w < MIN_PANEL_WIDTH - 20.0 || raw_h < MIN_PANEL_HEIGHT - 20.0 {
            return None;
        }
        let lw = raw_w.clamp(MIN_PANEL_WIDTH, MAX_PANEL_WIDTH) as u32;
        let lh = raw_h.clamp(MIN_PANEL_HEIGHT, MAX_PANEL_HEIGHT) as u32;
        Some((lw, lh))
    });

    if let Ok(mut settings) = db.get_settings() {
        if mode == "ear" {
            if let Some((lx, ly)) = pos_opt {
                let (bx, by, bw, bh) = primary_logical_bounds(win);
                let center_x = lx as f64 + EAR_WIDTH * 0.5;
                let center_y = ly as f64 + EAR_HEIGHT * 0.5;
                let next_edge = if center_x < bx + bw * 0.5 {
                    "left"
                } else {
                    "right"
                };
                let next_ratio = if bh > 1.0 {
                    ((center_y - by) / bh).clamp(0.12, 0.88)
                } else {
                    settings.drawer_y_ratio
                };
                settings.drawer_dock_edge = next_edge.to_string();
                settings.drawer_y_ratio = next_ratio;
                let (sx, sy, _, _) = compute_drawer_rect(
                    (bx, by, bw, bh),
                    &settings.drawer_dock_edge,
                    settings.drawer_y_ratio,
                    "ear",
                    settings.panel_width,
                    None,
                );
                if (sx - lx as f64).abs() > 1.0 || (sy - ly as f64).abs() > 1.0 {
                    mark_programmatic_move(240);
                    let _ = win.set_position(LogicalPosition::new(sx, sy));
                }
            }
        } else if mode == "capsule" {
            if let Some((lx, ly)) = pos_opt {
                let (base_w, base_h) = capsule_dimensions(&settings.capsule_size);
                let bounds = primary_logical_bounds(win);
                let (edge, snap_x, snap_y) =
                    resolve_capsule_dock(lx as f64, ly as f64, base_w, base_h, bounds);
                let prev_edge = settings.capsule_dock_edge.clone();
                settings.capsule_dock_edge = edge.clone();
                settings.capsule_x = Some(snap_x.round() as i32);
                settings.capsule_y = Some(snap_y.round() as i32);

                if (snap_x - lx as f64).abs() > 1.0 || (snap_y - ly as f64).abs() > 1.0 {
                    mark_programmatic_move(240);
                    let _ = win.set_position(LogicalPosition::new(snap_x, snap_y - top_extra));
                }
                if prev_edge != edge {
                    let _ = app.emit("capsule-dock-changed", &edge);
                }
            }
        } else {
            if let Some((lx, ly)) = pos_opt {
                settings.panel_x = Some(lx);
                settings.panel_y = Some(ly);
            }
            if let Some((lw, lh)) = size_opt {
                settings.panel_width = Some(lw);
                settings.panel_height = Some(lh);
                if !is_programmatic_move() {
                    let (_, _, _, bh) = primary_logical_bounds(win);
                    let safe_h = bh.max(EAR_HEIGHT);
                    let default_h = compute_default_drawer_height(safe_h);
                    if (lh as f64 - default_h).abs() > 8.0 {
                        settings.drawer_custom_height = Some(lh);
                    } else if settings.drawer_custom_height.is_some() {
                        settings.drawer_custom_height = None;
                    }
                }
            }
        }
        if let Ok(saved) = db.save_settings(settings) {
            if mode == "capsule" || mode == "ear" {
                let _ = app.emit("settings-updated", &saved);
            }
        }
    }
}

pub fn finish_capsule_drag_window(app: &AppHandle, db: &Database) -> Result<crate::db::Settings, String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;
    save_current_window_geometry(app, &win, db, "capsule");
    db.get_settings()
}

pub fn apply_window_mode(
    app: &AppHandle,
    db: &Database,
    mode: &str,
) -> Result<String, String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    let mut settings = db.get_settings()?;
    let prev_mode = settings.window_mode.clone();

    if prev_mode != mode {
        save_current_window_geometry(app, &win, db, &prev_mode);
        settings = db.get_settings()?;
    }

    if let Some(layout_state) = app.try_state::<CapsuleLayoutState>() {
        if let Ok(mut lock) = layout_state.0.lock() {
            *lock = 0.0;
        }
    }
    if let Some(panel_hr) = app.try_state::<PanelHeadroomState>() {
        if let Ok(mut lock) = panel_hr.0.lock() {
            *lock = 0.0;
        }
    }
    if let Some(collapsed_state) = app.try_state::<CapsuleCollapsedState>() {
        if let Ok(mut lock) = collapsed_state.0.lock() {
            *lock = false;
        }
    }
    apply_passive_peek_window_mode(app, &win, false);

    let target_mode = match mode {
        "capsule" => "capsule".to_string(),
        "ear" => "ear".to_string(),
        _ => "panel".to_string(),
    };
    settings.window_mode = target_mode.clone();
    let settings = db.save_settings(settings)?;

    let bounds = primary_logical_bounds(&win);

    let (w, h, cx, cy) = match target_mode.as_str() {
        "ear" => {
            let _ = win.set_resizable(false);
            let _ = win.set_min_size(None::<LogicalSize<f64>>);
            let _ = win.set_max_size(None::<LogicalSize<f64>>);
            let (rx, ry, rw, rh) = compute_drawer_rect(
                bounds,
                &settings.drawer_dock_edge,
                settings.drawer_y_ratio,
                "ear",
                settings.panel_width,
                None,
            );
            (rw, rh, rx, ry)
        }
        "capsule" => {
            let _ = win.set_resizable(false);
            let _ = win.set_min_size(None::<LogicalSize<f64>>);
            let _ = win.set_max_size(None::<LogicalSize<f64>>);
            let (rx, ry, rw, rh) = compute_focus_strip_rect(
                bounds,
                &settings.drawer_dock_edge,
                settings.drawer_y_ratio,
            );
            (rw, rh, rx, ry)
        }
        _ => {
            mark_drawer_opened();
            let _ = win.set_resizable(true);
            let _ = win.set_min_size(Some(LogicalSize::new(MIN_PANEL_WIDTH, MIN_PANEL_HEIGHT)));
            let _ = win.set_max_size(Some(LogicalSize::new(MAX_PANEL_WIDTH, MAX_PANEL_HEIGHT)));
            let (rx, ry, rw, rh) = compute_drawer_rect(
                bounds,
                &settings.drawer_dock_edge,
                settings.drawer_y_ratio,
                "panel",
                settings.panel_width,
                settings.drawer_custom_height,
            );
            (rw, rh, rx, ry)
        }
    };

    let frame_epoch = next_main_window_frame_epoch();
    mark_programmatic_move(260);
    win.set_size(LogicalSize::new(w, h))
        .map_err(|e| format!("set_size: {e}"))?;

    let _ = win.set_position(LogicalPosition::new(cx, cy));
    CAPSULE_DRAWER_ACTIVE.store(false, Ordering::SeqCst);
    match target_mode.as_str() {
        "ear" => {
            let _ = win.set_always_on_top(true);
            let _ = win.set_skip_taskbar(true);
            apply_macos_fullscreen_overlay_mode(&win, true, true);
            apply_windows_nonactivating_style(&win, true);
            let _ = win.show();
            refresh_macos_window_frame(&win, w, h, cx, cy, Some(frame_epoch), true);
        }
        "capsule" => {
            let _ = win.set_always_on_top(true);
            let _ = win.set_skip_taskbar(true);
            apply_macos_fullscreen_overlay_mode(&win, true, true);
            apply_windows_nonactivating_style(&win, true);
            let _ = win.show();
            refresh_macos_window_frame(&win, w, h, cx, cy, Some(frame_epoch), true);
        }
        _ => {
            let _ = win.set_always_on_top(true);
            let _ = win.set_skip_taskbar(false);
            // enabled=true, non_activating=false -> CanJoinAllSpaces + FullScreenAuxiliary + NSFloatingWindowLevel (< IME 101)
            // without NonactivatingPanel so macOS CJK IME candidate popups float cleanly above the drawer.
            apply_macos_fullscreen_overlay_mode(&win, true, false);
            apply_windows_nonactivating_style(&win, false);
            let _ = win.show();
            refresh_macos_window_frame(&win, w, h, cx, cy, Some(frame_epoch), false);
            bring_main_panel_to_front(&win);
        }
    }
    let _ = app.emit("window-mode-changed", &target_mode);

    Ok(target_mode)
}

pub fn set_drawer_pinned_window(
    app: &AppHandle,
    db: &Database,
    pinned: bool,
) -> Result<Settings, String> {
    let mut settings = db.get_settings()?;
    settings.drawer_pinned = pinned;
    let saved = db.save_settings(settings)?;
    let _ = app.emit("settings-updated", &saved);
    Ok(saved)
}

pub fn set_drawer_dock_edge_window(
    app: &AppHandle,
    db: &Database,
    edge: &str,
) -> Result<Settings, String> {
    let mut settings = db.get_settings()?;
    settings.drawer_dock_edge = if edge == "left" {
        "left".to_string()
    } else {
        "right".to_string()
    };
    let saved = db.save_settings(settings)?;
    if saved.window_mode == "ear" || saved.window_mode == "capsule" || saved.window_mode == "panel" {
        let _ = apply_window_mode(app, db, &saved.window_mode);
    }
    let _ = app.emit("settings-updated", &saved);
    Ok(saved)
}

pub fn set_ear_y_ratio_window(
    app: &AppHandle,
    db: &Database,
    y_ratio: f64,
) -> Result<Settings, String> {
    let mut settings = db.get_settings()?;
    settings.drawer_y_ratio = y_ratio.clamp(0.12, 0.88);
    let saved = db.save_settings(settings)?;
    if saved.window_mode == "ear" || saved.window_mode == "capsule" {
        if let Some(win) = app.get_webview_window("main") {
            let bounds = primary_logical_bounds(&win);
            let (rx, ry, rw, rh) = if saved.window_mode == "capsule" {
                compute_focus_strip_rect(
                    bounds,
                    &saved.drawer_dock_edge,
                    saved.drawer_y_ratio,
                )
            } else {
                compute_drawer_rect(
                    bounds,
                    &saved.drawer_dock_edge,
                    saved.drawer_y_ratio,
                    "ear",
                    saved.panel_width,
                    None,
                )
            };
            let epoch = next_main_window_frame_epoch();
            mark_programmatic_move(160);
            let _ = win.set_position(LogicalPosition::new(rx, ry));
            refresh_macos_window_frame(&win, rw, rh, rx, ry, Some(epoch), true);
        }
    }
    let _ = app.emit("settings-updated", &saved);
    Ok(saved)
}

pub fn apply_ear_surface_layout_for_settings(
    app: &AppHandle,
    settings: &Settings,
    width: f64,
    height: f64,
    interactive: bool,
) -> Result<(), String> {
    if settings.window_mode != "ear" {
        return Ok(());
    }
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    let bounds = primary_logical_bounds(&win);
    let (bx, by, bw, bh) = bounds;
    let w = if width.is_finite() { width } else { EAR_WIDTH }.clamp(EAR_WIDTH, 340.0);
    let h = if height.is_finite() { height } else { EAR_HEIGHT }.clamp(EAR_HEIGHT, 460.0);
    let safe_w = bw.max(w);
    let safe_h = bh.max(h);
    let rx = if settings.drawer_dock_edge == "left" {
        bx
    } else {
        (bx + safe_w - w).max(bx)
    };
    let clamped_ratio = settings.drawer_y_ratio.clamp(0.12, 0.88);
    let center_y = by + safe_h * clamped_ratio;
    let margin_y = 8.0_f64.min((safe_h - h).max(0.0) * 0.5);
    let min_y = by + margin_y;
    let max_y = (by + safe_h - h - margin_y).max(min_y);
    let ry = (center_y - h * 0.5).clamp(min_y, max_y);

    let epoch = next_main_window_frame_epoch();
    mark_programmatic_move(220);

    let non_activating = !interactive;
    apply_macos_fullscreen_overlay_mode(&win, true, non_activating);
    apply_windows_nonactivating_style(&win, non_activating);

    #[cfg(not(target_os = "macos"))]
    {
        win.set_size(LogicalSize::new(w, h))
            .map_err(|e| format!("set_ear_surface_layout size: {e}"))?;
        let _ = win.set_position(LogicalPosition::new(rx, ry));
    }
    refresh_macos_window_frame(&win, w, h, rx, ry, Some(epoch), non_activating);

    if interactive {
        let _ = win.set_focus();
    }

    Ok(())
}

pub fn reset_panel_size_window(app: &AppHandle, db: &Database) -> Result<crate::db::Settings, String> {
    let mut settings = db.get_settings()?;
    settings.panel_width = None;
    settings.panel_height = None;
    settings.drawer_custom_height = None;
    let saved = db.save_settings(settings)?;

    if saved.window_mode == "panel" {
        if let Some(win) = app.get_webview_window("main") {
            let extra = app
                .try_state::<PanelHeadroomState>()
                .and_then(|st| st.0.lock().ok().map(|v| *v))
                .unwrap_or(0.0);
            let bounds = primary_logical_bounds(&win);
            let (cx, cy, target_w, base_h) = compute_drawer_rect(
                bounds,
                &saved.drawer_dock_edge,
                saved.drawer_y_ratio,
                "panel",
                None,
                None,
            );
            let target_h = base_h + extra;
            mark_programmatic_move(260);
            let _ = win.set_size(LogicalSize::new(target_w, target_h));
            let _ = win.set_position(LogicalPosition::new(cx, cy - extra));
        }
    }
    let _ = app.emit("settings-updated", &saved);
    Ok(saved)
}

pub fn set_capsule_collapsed_window(
    app: &AppHandle,
    db: &Database,
    collapsed: bool,
    passive_peek: bool,
) -> Result<bool, String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;
    let mut settings = db.get_settings()?;
    if settings.window_mode != "capsule" {
        return Ok(false);
    }

    let was_collapsed = app
        .try_state::<CapsuleCollapsedState>()
        .and_then(|s| s.0.lock().ok().map(|v| *v))
        .unwrap_or(false);

    let bounds = primary_logical_bounds(&win);
    let (bx, by, bw, bh) = bounds;
    let (base_w, base_h) = capsule_dimensions(&settings.capsule_size);

    if collapsed {
        if !was_collapsed {
            let scale = win.scale_factor().unwrap_or(1.0);
            let top_extra = app
                .try_state::<CapsuleLayoutState>()
                .and_then(|s| s.0.lock().ok().map(|v| *v))
                .unwrap_or(0.0);
            if let Ok(pos) = win.outer_position() {
                let lx = (pos.x as f64 / scale).round();
                let ly = ((pos.y as f64 / scale) + top_extra).round();
                if lx >= bx - 64.0 && lx <= bx + bw + 64.0 && ly >= by - 64.0 && ly <= by + bh + 64.0 {
                    settings.capsule_x = Some(lx as i32);
                    settings.capsule_y = Some(ly as i32);
                }
            }
        }

        let cur_x = settings.capsule_x.map(|v| v as f64).unwrap_or(bx + 48.0);
        let cur_y = settings
            .capsule_y
            .map(|v| v as f64)
            .unwrap_or(by + bh - base_h - 36.0);

        // When collapsing from an expanded capsule, always resolve from its live coordinates
        // so dragging to the right/top edge and collapsing never snaps back to a stale left edge.
        let edge = if !was_collapsed {
            resolve_nearest_dock_edge(cur_x, cur_y, base_w, base_h, bounds)
        } else if matches!(settings.capsule_dock_edge.as_str(), "left" | "right" | "top") {
            settings.capsule_dock_edge.clone()
        } else {
            resolve_nearest_dock_edge(cur_x, cur_y, base_w, base_h, bounds)
        };
        if settings.capsule_dock_edge != edge {
            settings.capsule_dock_edge = edge.clone();
            let saved = db.save_settings(settings)?;
            let _ = app.emit("capsule-dock-changed", &edge);
            let _ = app.emit("settings-updated", &saved);
        } else {
            let _ = db.save_settings(settings);
        }

        if let Some(collapsed_state) = app.try_state::<CapsuleCollapsedState>() {
            if let Ok(mut lock) = collapsed_state.0.lock() {
                *lock = true;
            }
        }
        if let Some(layout_state) = app.try_state::<CapsuleLayoutState>() {
            if let Ok(mut lock) = layout_state.0.lock() {
                *lock = 0.0;
            }
        }

        let (cw, ch, cx, cy) = match edge.as_str() {
            "right" => (
                COLLAPSED_SIDE_W,
                COLLAPSED_SIDE_H,
                bx + bw - COLLAPSED_SIDE_W,
                cur_y.clamp(by + 28.0, (by + bh - COLLAPSED_SIDE_H - 12.0).max(by + 28.0)),
            ),
            "top" => (
                COLLAPSED_TOP_W,
                COLLAPSED_TOP_H,
                cur_x.clamp(bx + 12.0, (bx + bw - COLLAPSED_TOP_W - 12.0).max(bx + 12.0)),
                by + 26.0,
            ),
            _ => (
                COLLAPSED_SIDE_W,
                COLLAPSED_SIDE_H,
                bx,
                cur_y.clamp(by + 28.0, (by + bh - COLLAPSED_SIDE_H - 12.0).max(by + 28.0)),
            ),
        };

        apply_passive_peek_window_mode(app, &win, false);
        let frame_epoch = next_main_window_frame_epoch();
        mark_programmatic_move(260);
        win.set_size(LogicalSize::new(cw, ch))
            .map_err(|e| format!("set collapsed size: {e}"))?;
        let _ = win.set_position(LogicalPosition::new(cx, cy));
        refresh_macos_window_frame(&win, cw, ch, cx, cy, Some(frame_epoch), true);
        let _ = app.emit("capsule-collapsed-changed", true);
        Ok(true)
    } else {
        if let Some(collapsed_state) = app.try_state::<CapsuleCollapsedState>() {
            if let Ok(mut lock) = collapsed_state.0.lock() {
                *lock = false;
            }
        }
        apply_passive_peek_window_mode(app, &win, passive_peek);
        if passive_peek {
            apply_macos_fullscreen_overlay_mode(&win, settings.capsule_show_over_fullscreen, true);
        }
        let raw_x = settings.capsule_x.map(|v| v as f64).unwrap_or(bx + 24.0);
        let raw_y = settings
            .capsule_y
            .map(|v| v as f64)
            .unwrap_or(by + bh - base_h - 36.0);
        let peek_extra = if passive_peek { 40.0 } else { 0.0 };
        let (cx, cy) = match settings.capsule_dock_edge.as_str() {
            "left" => (
                bx + 2.0,
                raw_y.clamp(by + 28.0, (by + bh - base_h - peek_extra - 8.0).max(by + 28.0)),
            ),
            "right" => (
                (bx + bw - base_w - 2.0).max(bx + 2.0),
                raw_y.clamp(by + 28.0, (by + bh - base_h - peek_extra - 8.0).max(by + 28.0)),
            ),
            "top" => (
                raw_x.clamp(bx + 4.0, (bx + bw - base_w - 4.0).max(bx + 4.0)),
                by + 28.0,
            ),
            _ => clamp_to_bounds(raw_x, raw_y, base_w, base_h + peek_extra, bounds),
        };

        let frame_epoch = next_main_window_frame_epoch();
        mark_programmatic_move(260);
        win.set_size(LogicalSize::new(base_w, base_h + peek_extra))
            .map_err(|e| format!("restore capsule size: {e}"))?;
        let _ = win.set_position(LogicalPosition::new(cx, cy));
        refresh_macos_window_frame(&win, base_w, base_h + peek_extra, cx, cy, Some(frame_epoch), true);
        let _ = app.emit("capsule-collapsed-changed", false);
        Ok(false)
    }
}

/// Expand or collapse transparent top headroom above the main panel card so the
/// companion pet can roam outside the top border without shrinking panel card height.
pub fn set_panel_headroom_window(
    app: &AppHandle,
    db: &Database,
    top_extra: f64,
) -> Result<f64, String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    let settings = db.get_settings().unwrap_or_default();
    if settings.window_mode == "capsule" {
        return Ok(0.0);
    }

    let target_extra = top_extra.clamp(0.0, 96.0);
    let prev_extra = app
        .try_state::<PanelHeadroomState>()
        .and_then(|s| s.0.lock().ok().map(|v| *v))
        .unwrap_or(0.0);

    if (prev_extra - target_extra).abs() <= 0.5 {
        return Ok(prev_extra);
    }
    if is_user_dragging() {
        return Ok(prev_extra);
    }

    let scale = win.scale_factor().unwrap_or(1.0);
    let bounds = primary_logical_bounds(&win);
    let (bx, by, bw, bh) = bounds;

    let (cur_w, cur_h) = win
        .inner_size()
        .map(|sz| (sz.width as f64 / scale, sz.height as f64 / scale))
        .unwrap_or((PANEL_WIDTH, PANEL_HEIGHT + prev_extra));
    let (cur_x, cur_y) = win
        .outer_position()
        .map(|pos| (pos.x as f64 / scale, pos.y as f64 / scale))
        .unwrap_or((bx + bw - cur_w - 24.0, by + 52.0));

    let card_w = cur_w.clamp(MIN_PANEL_WIDTH, MAX_PANEL_WIDTH);
    let card_h = (cur_h - prev_extra).clamp(MIN_PANEL_HEIGHT, MAX_PANEL_HEIGHT);
    let card_y = cur_y + prev_extra;

    // Keep the card at its exact screen Y whenever there is room above; if near top edge, clamp cleanly
    let max_fit_extra = (bh - card_h - 32.0).max(0.0);
    let applied_extra = target_extra.min(max_fit_extra);
    let new_h = card_h + applied_extra;
    let raw_y = card_y - applied_extra;
    let new_y = raw_y.clamp(by + 24.0, (by + bh - new_h - 8.0).max(by + 24.0));
    let new_x = cur_x.clamp(bx + 4.0, (bx + bw - card_w - 4.0).max(bx + 4.0));

    let _ = win.set_min_size(Some(LogicalSize::new(
        MIN_PANEL_WIDTH,
        MIN_PANEL_HEIGHT + applied_extra,
    )));
    let _ = win.set_max_size(Some(LogicalSize::new(
        MAX_PANEL_WIDTH,
        MAX_PANEL_HEIGHT + applied_extra,
    )));

    let frame_epoch = next_main_window_frame_epoch();
    mark_programmatic_move(240);
    #[cfg(target_os = "macos")]
    {
        refresh_macos_window_frame(&win, card_w, new_h, new_x, new_y, Some(frame_epoch), false);
    }
    #[cfg(not(target_os = "macos"))]
    {
        win.set_size(LogicalSize::new(card_w, new_h))
            .map_err(|e| format!("set_panel_headroom size: {e}"))?;
        let _ = win.set_position(LogicalPosition::new(new_x, new_y));
        let _ = frame_epoch;
    }

    if let Some(panel_hr) = app.try_state::<PanelHeadroomState>() {
        if let Ok(mut lock) = panel_hr.0.lock() {
            *lock = applied_extra;
        }
    }

    Ok(applied_extra)
}

pub fn set_capsule_layout_window(
    app: &AppHandle,
    db: &Database,
    width: Option<f64>,
    top_extra: f64,
    bottom_extra: f64,
    base_height_override: Option<f64>,
) -> Result<String, String> {
    let is_collapsed = app
        .try_state::<CapsuleCollapsedState>()
        .and_then(|s| s.0.lock().ok().map(|v| *v))
        .unwrap_or(false);
    if is_collapsed {
        return Ok("top".to_string());
    }

    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;

    let settings = db.get_settings().unwrap_or_default();
    // Critical guard: ignore stale/in-flight capsule layout IPC once the window has switched to panel mode
    if settings.window_mode != "capsule" {
        return Ok("top".to_string());
    }
    let (base_w, preset_h) = capsule_dimensions(&settings.capsule_size);
    let base_h = base_height_override
        .map(|h| h.clamp(12.0, 64.0))
        .unwrap_or(preset_h);
    // Strictly lock capsule width to the canonical size preset so double-click, hover,
    // or transient popovers never shrink or shift capsule width across platforms.
    let _ = width;
    let clamped_w = base_w.clamp(MIN_CAPSULE_WIDTH, MAX_CAPSULE_WIDTH);
    let t_extra = top_extra.clamp(0.0, 128.0);
    let b_extra = bottom_extra.clamp(0.0, 420.0);

    let last_top = app
        .try_state::<CapsuleLayoutState>()
        .and_then(|s| s.0.lock().ok().map(|v| *v))
        .unwrap_or(0.0);

    let scale = win.scale_factor().unwrap_or(1.0);
    let bounds = primary_logical_bounds(&win);
    let (bx, by, bw, bh) = bounds;
    let fallback_x = settings.capsule_x.map(|v| v as f64).unwrap_or(bx + 24.0);
    let fallback_y = settings
        .capsule_y
        .map(|v| v as f64)
        .unwrap_or(by + bh - base_h - 36.0);
    let (pill_x, pill_y) = if let Ok(pos) = win.outer_position() {
        let px = pos.x as f64 / scale;
        let py = (pos.y as f64 / scale) + last_top;
        if px >= bx - 64.0 && px <= bx + bw + 64.0 && py >= by - 64.0 && py <= by + bh + 64.0 {
            (px, py)
        } else {
            (fallback_x, fallback_y)
        }
    } else {
        (fallback_x, fallback_y)
    };

    let (placement, raw_win_y, new_top_extra) = if t_extra > 0.0 && pill_y - t_extra >= bounds.1 + 28.0 {
        ("top", pill_y - t_extra, t_extra)
    } else if t_extra > 0.0 {
        ("bottom", pill_y, 0.0)
    } else {
        ("top", pill_y, 0.0)
    };

    // Never reposition the window while the user is actively dragging it
    if is_user_dragging() {
        return Ok(placement.to_string());
    }

    let win_h = base_h + t_extra + b_extra;
    // Derive dock edge from live (pill_x, pill_y) instead of stale DB settings so hover/layout
    // updates can never teleport a newly moved capsule back to the left edge.
    let (live_edge, _, _) = resolve_capsule_dock(pill_x, pill_y, clamped_w, base_h, bounds);
    let clamped_x = pill_x.clamp(bx + 4.0, (bx + bw - clamped_w - 4.0).max(bx + 4.0));
    let clamped_y = raw_win_y.clamp(by + 28.0, (by + bh - win_h - 8.0).max(by + 28.0));
    let (cx, cy) = match live_edge.as_str() {
        "left" => (bx + 2.0, clamped_y),
        "right" => ((bx + bw - clamped_w - 2.0).max(bx + 2.0), clamped_y),
        "top" => (clamped_x, by + 28.0),
        _ => (clamped_x, clamped_y),
    };

    // Skip redundant native resize/reposition when the window already matches the target frame
    // (e.g., right after undocking from the edge strip), avoiding a second OS frame flush.
    let same_frame = if let (Ok(cur_size), Ok(cur_pos)) = (win.outer_size(), win.outer_position()) {
        let cur_w = cur_size.width as f64 / scale;
        let cur_h = cur_size.height as f64 / scale;
        let cur_x = cur_pos.x as f64 / scale;
        let cur_y = cur_pos.y as f64 / scale;
        (cur_w - clamped_w).abs() <= 1.0
            && (cur_h - win_h).abs() <= 1.0
            && (cur_x - cx).abs() <= 1.0
            && (cur_y - cy).abs() <= 1.0
            && (last_top - new_top_extra).abs() <= 0.5
    } else {
        false
    };

    let is_passive_peek = app
        .try_state::<PassiveEdgePeekState>()
        .and_then(|s| s.0.lock().ok().map(|v| *v))
        .unwrap_or(false);
    let has_drawer = b_extra > 0.0 && !is_passive_peek;
    let prev_drawer = CAPSULE_DRAWER_ACTIVE.swap(has_drawer, Ordering::SeqCst);
    if prev_drawer != has_drawer {
        apply_macos_fullscreen_overlay_mode(&win, settings.capsule_show_over_fullscreen, !has_drawer);
    }

    if !same_frame {
        let frame_epoch = next_main_window_frame_epoch();
        mark_programmatic_move(240);
        #[cfg(target_os = "macos")]
        {
            refresh_macos_window_frame(&win, clamped_w, win_h, cx, cy, Some(frame_epoch), true);
        }
        #[cfg(not(target_os = "macos"))]
        {
            win.set_size(LogicalSize::new(clamped_w, win_h))
                .map_err(|e| format!("set_capsule_layout size: {e}"))?;
            let _ = win.set_position(LogicalPosition::new(cx, cy));
            let _ = frame_epoch;
        }
    }

    if let Some(layout_state) = app.try_state::<CapsuleLayoutState>() {
        if let Ok(mut lock) = layout_state.0.lock() {
            *lock = new_top_extra;
        }
    }

    Ok(placement.to_string())
}

static LAST_QUICK_CAPTURE_SHOW_MS: AtomicU64 = AtomicU64::new(0);

fn ensure_quick_capture_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("quick-capture") {
        return Ok(win);
    }

    let win = WebviewWindowBuilder::new(
        app,
        "quick-capture",
        WebviewUrl::App("index.html?view=quick-capture".into()),
    )
    .title("微澜待办 · 快速记录")
    .inner_size(QUICK_CAPTURE_WIDTH, QUICK_CAPTURE_HEIGHT)
    .visible(false)
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .shadow(false)
    .resizable(false)
    .skip_taskbar(true)
    .build()
    .map_err(|e| format!("create quick-capture window: {e}"))?;

    let app_handle = app.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::Focused(false) = event {
            #[cfg(feature = "verify-harness")]
            if std::env::var("FLOATPLAN_VERIFY_SUITE")
                .map(|v| !v.trim().is_empty())
                .unwrap_or(false)
            {
                return;
            }
            let shown_at = LAST_QUICK_CAPTURE_SHOW_MS.load(Ordering::Relaxed);
            if now_epoch_ms().saturating_sub(shown_at) < 350 {
                return;
            }
            let _ = hide_quick_capture_window(&app_handle);
        }
    });

    Ok(win)
}

fn ensure_reminder_popup_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("reminder-popup") {
        return Ok(win);
    }

    let win = WebviewWindowBuilder::new(
        app,
        "reminder-popup",
        WebviewUrl::App("index.html?view=reminder-popup".into()),
    )
    .title("微澜待办 · 提醒")
    .inner_size(REMINDER_POPUP_WIDTH, REMINDER_POPUP_HEIGHT)
    .visible(false)
    .focused(false)
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .shadow(false)
    .resizable(false)
    .skip_taskbar(true)
    .build()
    .map_err(|e| format!("create reminder-popup window: {e}"))?;

    let app_handle = app.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::Moved(_) = event {
            let is_preview = app_handle
                .try_state::<ReminderPopupState>()
                .and_then(|s| s.0.lock().ok().and_then(|g| g.as_ref().map(|p| p.is_preview)))
                .unwrap_or(false);
            if is_preview {
                return;
            }
            if let (Some(w), Some(db_state)) = (
                app_handle.get_webview_window("reminder-popup"),
                app_handle.try_state::<crate::DbState>(),
            ) {
                if w.is_visible().unwrap_or(false) {
                    if let Ok(db) = db_state.0.lock() {
                        let _ = save_reminder_popup_position_window(&app_handle, &db);
                    }
                }
            }
        }
    });

    Ok(win)
}

pub fn toggle_quick_capture_window(app: &AppHandle) -> Result<(), String> {
    let win = ensure_quick_capture_window(app)?;

    if win.is_visible().unwrap_or(false) {
        let _ = win.hide();
        return Ok(());
    }

    let bounds = primary_logical_bounds(&win);
    let x = bounds.0 + (bounds.2 - QUICK_CAPTURE_WIDTH) / 2.0;
    let y = bounds.1 + (bounds.3 * 0.20);
    let _ = win.set_size(LogicalSize::new(QUICK_CAPTURE_WIDTH, QUICK_CAPTURE_HEIGHT));
    let _ = win.set_position(LogicalPosition::new(x, y));
    let show_over_fullscreen = app
        .try_state::<crate::DbState>()
        .and_then(|s| s.0.lock().ok().and_then(|db| db.get_settings().ok()))
        .map(|s| s.capsule_show_over_fullscreen)
        .unwrap_or(true);
    LAST_QUICK_CAPTURE_SHOW_MS.store(now_epoch_ms(), Ordering::Relaxed);
    apply_macos_fullscreen_overlay_mode(&win, show_over_fullscreen, false);
    let _ = win.show();
    let _ = win.set_focus();
    let _ = app.emit("quick-capture-opened", ());
    Ok(())
}

pub fn set_quick_capture_height_window(app: &AppHandle, height: f64) -> Result<(), String> {
    let Some(win) = app.get_webview_window("quick-capture") else {
        return Ok(());
    };
    let bounds = primary_logical_bounds(&win);
    let max_h = QUICK_CAPTURE_MAX_HEIGHT.min((bounds.3 - 96.0).max(QUICK_CAPTURE_MIN_HEIGHT));
    let target_h = height.clamp(QUICK_CAPTURE_MIN_HEIGHT, max_h);
    let scale = win.scale_factor().unwrap_or(1.0);
    let cur_h = win
        .outer_size()
        .map(|s| s.height as f64 / scale)
        .unwrap_or(QUICK_CAPTURE_HEIGHT);
    if (cur_h - target_h).abs() <= 1.0 {
        return Ok(());
    }
    let cur_pos = win.outer_position().ok().map(|p| (p.x as f64 / scale, p.y as f64 / scale));
    let bottom_limit = bounds.1 + bounds.3 - 24.0;
    let clamped_pos = cur_pos.and_then(|(x, y)| {
        if y + target_h > bottom_limit {
            let next_y = (bottom_limit - target_h).max(bounds.1 + 28.0);
            if (next_y - y).abs() > 1.0 {
                return Some((x, next_y));
            }
        }
        None
    });

    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::NSWindow;
        let win_clone = win.clone();
        let _ = win.run_on_main_thread(move || {
            let _ = win_clone.set_size(LogicalSize::new(QUICK_CAPTURE_WIDTH, target_h));
            if let Some((nx, ny)) = clamped_pos {
                let _ = win_clone.set_position(LogicalPosition::new(nx, ny));
            }
            if let Ok(raw_ptr) = win_clone.ns_window() {
                let ptr = raw_ptr as *mut NSWindow;
                if !ptr.is_null() {
                    unsafe {
                        let ns_win: &NSWindow = &*ptr;
                        ns_win.invalidateShadow();
                        ns_win.displayIfNeeded();
                    }
                }
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = win.set_size(LogicalSize::new(QUICK_CAPTURE_WIDTH, target_h));
        if let Some((nx, ny)) = clamped_pos {
            let _ = win.set_position(LogicalPosition::new(nx, ny));
        }
    }
    Ok(())
}

pub fn set_quick_capture_expanded_window(app: &AppHandle, expanded: bool) -> Result<(), String> {
    let target_h = if expanded {
        QUICK_CAPTURE_EXPANDED_HEIGHT
    } else {
        QUICK_CAPTURE_HEIGHT
    };
    set_quick_capture_height_window(app, target_h)
}

pub fn hide_quick_capture_window(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("quick-capture") {
        let _ = win.hide();
    }
    Ok(())
}

#[allow(dead_code)]
fn avoid_main_panel_overlap(
    app: &AppHandle,
    default_x: f64,
    default_y: f64,
    w: f64,
    h: f64,
    bounds: (f64, f64, f64, f64),
) -> (f64, f64) {
    let Some(main_win) = app.get_webview_window("main") else {
        return (default_x, default_y);
    };
    if !main_win.is_visible().unwrap_or(false) {
        return (default_x, default_y);
    }
    let scale = main_win.scale_factor().unwrap_or(1.0);
    let (Ok(pos), Ok(size)) = (main_win.outer_position(), main_win.outer_size()) else {
        return (default_x, default_y);
    };

    let mx = pos.x as f64 / scale;
    let my = pos.y as f64 / scale;
    let mw = size.width as f64 / scale;
    let mh = size.height as f64 / scale;

    let pad = 6.0;
    let overlaps = default_x < mx + mw + pad
        && default_x + w > mx - pad
        && default_y < my + mh + pad
        && default_y + h > my - pad;
    if !overlaps {
        return (default_x, default_y);
    }

    let (bx, by, bw, _bh) = bounds;
    let above_y = my - h - 14.0;
    let (cand_x, cand_y) = if above_y >= by + 28.0 {
        (mx + (mw - w) / 2.0, above_y)
    } else if mx + mw + 16.0 + w <= bx + bw - 12.0 {
        (mx + mw + 16.0, my + 12.0)
    } else {
        (mx - w - 16.0, my + 12.0)
    };

    clamp_to_bounds(cand_x, cand_y, w, h, bounds)
}

pub fn show_reminder_popup_window(
    app: &AppHandle,
    settings: &Settings,
    mut payload: ReminderPopupPayload,
) -> Result<(), String> {
    let win = ensure_reminder_popup_window(app)?;
    let bounds_win = app.get_webview_window("main").unwrap_or_else(|| win.clone());
    let bounds = primary_logical_bounds(&bounds_win);
    let (x, y) = if payload.is_preview {
        let (px, py, edge) = resolve_reminder_preview_position(&settings, bounds);
        payload.dock_edge = Some(edge);
        (px, py)
    } else {
        payload.dock_edge = None;
        resolve_reminder_popup_position(&settings, bounds)
    };

    if let Some(state) = app.try_state::<ReminderPopupState>() {
        if let Ok(mut lock) = state.0.lock() {
            *lock = Some(payload.clone());
        }
    }

    let _ = win.set_always_on_top(true);
    if payload.is_preview {
        let _ = win.set_focusable(false);
    } else {
        let _ = win.set_focusable(true);
    }
    apply_macos_fullscreen_overlay(&win, settings.capsule_show_over_fullscreen);
    let _ = win.set_size(LogicalSize::new(
        REMINDER_POPUP_WIDTH,
        REMINDER_POPUP_HEIGHT,
    ));
    let _ = win.set_position(LogicalPosition::new(x, y));
    if payload.is_preview {
        show_non_activating_window(&win);
    } else {
        let _ = win.show();
    }
    apply_macos_fullscreen_overlay(&win, settings.capsule_show_over_fullscreen);
    refresh_macos_window_frame(&win, REMINDER_POPUP_WIDTH, REMINDER_POPUP_HEIGHT, x, y, None, true);
    let _ = win.emit("reminder-popup-data", &payload);
    let _ = app.emit("reminder-popup-data", &payload);
    Ok(())
}

pub fn reposition_reminder_popup_if_visible(app: &AppHandle, settings: &crate::db::Settings) {
    if let Some(win) = app.get_webview_window("reminder-popup") {
        if win.is_visible().unwrap_or(false) {
            apply_macos_fullscreen_overlay(&win, settings.capsule_show_over_fullscreen);
            let bounds = primary_logical_bounds(&win);
            let (x, y) = resolve_reminder_popup_position(settings, bounds);
            let _ = win.set_position(LogicalPosition::new(x, y));
        }
    }
}

pub fn save_reminder_popup_position_window(
    app: &AppHandle,
    db: &Database,
) -> Result<crate::db::Settings, String> {
    let is_preview = app
        .try_state::<ReminderPopupState>()
        .and_then(|s| s.0.lock().ok().and_then(|g| g.as_ref().map(|p| p.is_preview)))
        .unwrap_or(false);
    if is_preview {
        return db.get_settings();
    }
    let win = app
        .get_webview_window("reminder-popup")
        .ok_or_else(|| "reminder-popup window not found".to_string())?;
    let mut settings = db.get_settings()?;
    let scale = win.scale_factor().unwrap_or(1.0);
    let bounds = primary_logical_bounds(&win);
    let (resolved_x, resolved_y) = resolve_reminder_popup_position(&settings, bounds);

    if let Ok(pos) = win.outer_position() {
        let lx = (pos.x as f64 / scale).round();
        let ly = (pos.y as f64 / scale).round();
        let moved = (lx - resolved_x).abs() > 4.0 || (ly - resolved_y).abs() > 4.0;
        if moved || settings.reminder_position == "custom" {
            settings.reminder_position = "custom".to_string();
            settings.reminder_x = Some(lx as i32);
            settings.reminder_y = Some(ly as i32);
            let saved = db.save_settings(settings)?;
            let _ = app.emit("settings-updated", &saved);
            return Ok(saved);
        }
    }
    Ok(settings)
}

pub fn get_reminder_popup_data(app: &AppHandle) -> Option<ReminderPopupPayload> {
    app.try_state::<ReminderPopupState>()
        .and_then(|s| s.0.lock().ok().and_then(|g| g.clone()))
}

pub fn hide_reminder_popup_window(app: &AppHandle) -> Result<(), String> {
    if let Some(state) = app.try_state::<ReminderPopupState>() {
        if let Ok(mut lock) = state.0.lock() {
            *lock = None;
        }
    }
    if let Some(win) = app.get_webview_window("reminder-popup") {
        let _ = win.hide();
    }
    Ok(())
}

pub fn resolve_capsule_preview_frame(
    settings: &crate::db::Settings,
    capsule_size: &str,
    kind: &str,
    bounds: (f64, f64, f64, f64),
) -> (f64, f64, f64, f64, String) {
    let (bx, by, bw, bh) = bounds;
    let (base_w, base_h) = capsule_dimensions(capsule_size);
    let default_x = settings
        .capsule_x
        .map(|v| v as f64)
        .unwrap_or(bx + bw - base_w - 24.0);
    let default_y = settings
        .capsule_y
        .map(|v| v as f64)
        .unwrap_or(by + 48.0);
    let (cx, cy) = clamp_to_bounds(default_x, default_y, base_w, base_h, bounds);

    if kind == "edge_peek" {
        let edge = if matches!(settings.capsule_dock_edge.as_str(), "left" | "right" | "top") {
            settings.capsule_dock_edge.clone()
        } else {
            let dist_left = (cx - bx).abs();
            let dist_right = ((bx + bw) - (cx + base_w)).abs();
            if dist_left <= dist_right {
                "left".to_string()
            } else {
                "right".to_string()
            }
        };
        let peek_h = base_h + 40.0;
        let (px, py) = match edge.as_str() {
            "right" => (
                bx + bw - base_w - 2.0,
                cy.clamp(by + 28.0, (by + bh - peek_h - 12.0).max(by + 28.0)),
            ),
            "top" => (
                cx.clamp(bx + 12.0, (bx + bw - base_w - 12.0).max(bx + 12.0)),
                by + 28.0,
            ),
            _ => (
                bx + 2.0,
                cy.clamp(by + 28.0, (by + bh - peek_h - 12.0).max(by + 28.0)),
            ),
        };
        return (px, py, base_w, peek_h, edge);
    }

    (cx, cy, base_w, base_h, settings.capsule_dock_edge.clone())
}

fn ensure_capsule_preview_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("capsule-preview") {
        return Ok(win);
    }

    let win = WebviewWindowBuilder::new(
        app,
        "capsule-preview",
        WebviewUrl::App("index.html?view=capsule-preview".into()),
    )
    .title("微澜待办 · 胶囊预览")
    .inner_size(CAPSULE_WIDTH, CAPSULE_HEIGHT)
    .visible(false)
    .focused(false)
    .transparent(true)
    .decorations(false)
    .always_on_top(true)
    .shadow(false)
    .resizable(false)
    .skip_taskbar(true)
    .build()
    .map_err(|e| format!("create capsule-preview window: {e}"))?;

    let _ = win.set_focusable(false);

    Ok(win)
}

pub fn show_capsule_preview_window(
    app: &AppHandle,
    settings: &Settings,
    mut payload: CapsulePreviewPayload,
) -> Result<CapsulePreviewPayload, String> {
    let win = ensure_capsule_preview_window(app)?;
    let bounds_win = app.get_webview_window("main").unwrap_or_else(|| win.clone());
    let bounds = primary_logical_bounds(&bounds_win);
    let (x, y, w, h, resolved_edge) =
        resolve_capsule_preview_frame(&settings, &payload.capsule_size, &payload.kind, bounds);
    payload.dock_edge = resolved_edge;

    if let Some(state) = app.try_state::<CapsulePreviewState>() {
        if let Ok(mut lock) = state.0.lock() {
            *lock = Some(payload.clone());
        }
    }

    let _ = win.set_always_on_top(true);
    let _ = win.set_focusable(false);
    apply_macos_fullscreen_overlay(&win, settings.capsule_show_over_fullscreen);
    let _ = win.set_size(LogicalSize::new(w, h));
    let _ = win.set_position(LogicalPosition::new(x, y));
    show_non_activating_window(&win);
    apply_macos_fullscreen_overlay(&win, settings.capsule_show_over_fullscreen);
    refresh_macos_window_frame(&win, w, h, x, y, None, true);
    let _ = win.emit("capsule-preview-data", &payload);
    let _ = app.emit("capsule-preview-data", &payload);
    Ok(payload)
}

pub fn get_capsule_preview_data(app: &AppHandle) -> Option<CapsulePreviewPayload> {
    app.try_state::<CapsulePreviewState>()
        .and_then(|s| s.0.lock().ok().and_then(|g| g.clone()))
}

pub fn hide_capsule_preview_window(app: &AppHandle) -> Result<(), String> {
    if let Some(state) = app.try_state::<CapsulePreviewState>() {
        if let Ok(mut lock) = state.0.lock() {
            *lock = None;
        }
    }
    if let Some(win) = app.get_webview_window("capsule-preview") {
        let _ = win.hide();
    }
    Ok(())
}

/// Compute top-center anchored logical (x, y) coordinates when morphing between
/// unified v0.2 HUD modes (`capsule`, `capture`, `today`, `week`), clamped inside
/// the active monitor work area.
pub fn resolve_hud_mode_geometry(
    current_x: f64,
    current_y: f64,
    current_w: f64,
    target_w: f64,
    target_h: f64,
    bounds: (f64, f64, f64, f64),
) -> (f64, f64) {
    let center_x = current_x + current_w * 0.5;
    let raw_x = center_x - target_w * 0.5;
    clamp_to_bounds(raw_x, current_y, target_w, target_h, bounds)
}

/// Apply a v0.2 Liquid HUD mode resize anchored to top-center while preserving
/// macOS NSPanel non-activating vs IME-safe activating semantics.
pub fn apply_hud_mode_window(
    app: &AppHandle,
    mode: &str,
    width: f64,
    height: f64,
    non_activating: bool,
) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_string())?;
    let target_w = width.clamp(240.0, 1280.0);
    let target_h = height.clamp(34.0, 960.0);
    let scale = win.scale_factor().unwrap_or(1.0).max(1.0);
    let bounds = primary_logical_bounds(&win);
    let (cur_x, cur_y, cur_w) = match (win.outer_position(), win.outer_size()) {
        (Ok(pos), Ok(size)) => (
            pos.x as f64 / scale,
            pos.y as f64 / scale,
            size.width as f64 / scale,
        ),
        _ => (
            bounds.0 + (bounds.2 - target_w) * 0.5,
            bounds.1 + 36.0,
            target_w,
        ),
    };
    let (next_x, next_y) =
        resolve_hud_mode_geometry(cur_x, cur_y, cur_w, target_w, target_h, bounds);

    let epoch = MAIN_WINDOW_FRAME_EPOCH.fetch_add(1, Ordering::SeqCst) + 1;
    let is_capsule = mode == "capsule";
    let _ = win.set_resizable(!is_capsule);
    if is_capsule {
        let _ = win.set_always_on_top(true);
        apply_macos_fullscreen_overlay_mode(&win, true, non_activating);
    } else {
        let _ = win.set_always_on_top(false);
        apply_macos_normal_panel_mode(&win);
    }
    let _ = win.set_size(LogicalSize::new(target_w, target_h));
    let _ = win.set_position(LogicalPosition::new(next_x, next_y));
    refresh_macos_window_frame(&win, target_w, target_h, next_x, next_y, Some(epoch), is_capsule);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        clamp_to_bounds, resolve_hud_mode_geometry, resolve_primary_recall_action,
        PrimaryRecallAction,
    };

    #[test]
    fn resolve_primary_recall_action_brings_buried_panel_to_front_before_collapsing() {
        assert_eq!(
            resolve_primary_recall_action("panel", false, true, false),
            PrimaryRecallAction::BringPanelToFront
        );
        assert_eq!(
            resolve_primary_recall_action("panel", false, true, true),
            PrimaryRecallAction::CollapseToEar
        );
        assert_eq!(
            resolve_primary_recall_action("ear", false, true, true),
            PrimaryRecallAction::SwitchToPanel
        );
        assert_eq!(
            resolve_primary_recall_action("capsule", false, true, true),
            PrimaryRecallAction::SwitchToPanel
        );
        assert_eq!(
            resolve_primary_recall_action("capsule", false, true, false),
            PrimaryRecallAction::SwitchToPanel
        );
        assert_eq!(
            resolve_primary_recall_action("panel", true, false, false),
            PrimaryRecallAction::SwitchToPanel
        );
        assert_eq!(
            resolve_primary_recall_action("panel", false, false, false),
            PrimaryRecallAction::SwitchToPanel
        );
    }

    #[test]
    fn compute_drawer_rect_clamps_left_right_ear_and_drawer() {
        let bounds = (0.0, 25.0, 1440.0, 875.0);
        let (ex, ey, ew, eh) = super::compute_drawer_rect(bounds, "right", 0.5, "ear", None, None);
        assert_eq!(ew, super::EAR_WIDTH);
        assert_eq!(eh, super::EAR_HEIGHT);
        assert_eq!(ex, 1440.0 - super::EAR_WIDTH);
        assert!(ey >= 25.0 && ey + eh <= 900.0);

        let (lx, _, lw, lh) =
            super::compute_drawer_rect(bounds, "left", 0.0, "panel", Some(420), None);
        assert_eq!(lx, super::DRAWER_EDGE_MARGIN_X);
        assert_eq!(lw, 420.0);
        assert!((lh - 875.0 * super::DRAWER_HEIGHT_RATIO).abs() < 0.01);

        let (rx, ry, rw, rh) =
            super::compute_drawer_rect(bounds, "right", 1.5, "panel", Some(999), None);
        assert_eq!(rw, super::MAX_PANEL_WIDTH);
        assert_eq!(rx, 1440.0 - super::MAX_PANEL_WIDTH - super::DRAWER_EDGE_MARGIN_X);
        assert!(ry >= 25.0 + super::DRAWER_EDGE_MARGIN_Y);
        assert!(ry + rh <= 900.0 - super::DRAWER_EDGE_MARGIN_Y + 0.01);
    }

    #[test]
    fn compute_drawer_rect_scales_by_screen_height_and_preserves_custom_height() {
        // 14" laptop work area: 92% of 875 = 805
        let laptop = (0.0, 25.0, 1440.0, 875.0);
        let (_, _, _, lh) =
            super::compute_drawer_rect(laptop, "right", 0.42, "panel", None, None);
        assert!((lh - 805.0).abs() < 0.01);
        assert!((super::compute_default_drawer_height(875.0) - 805.0).abs() < 0.01);

        // 1080p work area (taskbar subtracted) and full height
        let fhd_work = (0.0, 0.0, 1920.0, 1040.0);
        let (_, _, _, fhd_h) =
            super::compute_drawer_rect(fhd_work, "right", 0.42, "panel", None, None);
        assert!((fhd_h - 1040.0 * 0.92).abs() < 0.01);

        let fhd_full = (0.0, 0.0, 1920.0, 1080.0);
        let (_, _, _, fhd_full_h) =
            super::compute_drawer_rect(fhd_full, "right", 0.42, "panel", None, None);
        assert!((fhd_full_h - 1080.0 * 0.92).abs() < 0.01);

        // Tall / 4K screens cap default auto-fit height at DRAWER_MAX_HEIGHT (1200)
        let tall = (0.0, 0.0, 2560.0, 1400.0);
        let (_, _, _, tall_h) =
            super::compute_drawer_rect(tall, "right", 0.5, "panel", None, None);
        assert!((tall_h - 1200.0).abs() < 0.01);

        let uhd = (0.0, 0.0, 3840.0, 2120.0);
        let (_, _, _, uhd_h) =
            super::compute_drawer_rect(uhd, "right", 0.5, "panel", None, None);
        assert!((uhd_h - 1200.0).abs() < 0.01);

        // Explicit custom_height is preserved (can exceed 1200px default cap up to MAX_PANEL_HEIGHT)
        let (_, _, _, custom_mid) =
            super::compute_drawer_rect(tall, "right", 0.5, "panel", None, Some(980));
        assert!((custom_mid - 980.0).abs() < 0.01);

        let (_, _, _, custom_tall) =
            super::compute_drawer_rect(uhd, "right", 0.5, "panel", None, Some(1420));
        assert!((custom_tall - 1420.0).abs() < 0.01);

        let (_, _, _, custom_over_max) =
            super::compute_drawer_rect(uhd, "right", 0.5, "panel", None, Some(1800));
        assert!((custom_over_max - super::MAX_PANEL_HEIGHT).abs() < 0.01);

        let (_, _, _, custom_under_min) =
            super::compute_drawer_rect(tall, "right", 0.5, "panel", None, Some(300));
        assert!((custom_under_min - super::MIN_PANEL_HEIGHT).abs() < 0.01);

        // Smaller screens clamp both custom and default heights inside vertical edge margins
        let compact = (0.0, 0.0, 1280.0, 640.0);
        let (_, cy, _, ch) =
            super::compute_drawer_rect(compact, "right", 0.5, "panel", None, Some(1000));
        assert!((ch - 620.0).abs() < 0.01);
        assert!((cy - super::DRAWER_EDGE_MARGIN_Y).abs() < 0.01);

        let tiny = (0.0, 20.0, 1024.0, 480.0);
        let (_, ty, _, th) =
            super::compute_drawer_rect(tiny, "left", 0.5, "panel", None, None);
        assert!((th - 460.0).abs() < 0.01);
        assert!(ty >= 20.0 + super::DRAWER_EDGE_MARGIN_Y - 0.01);
        assert!(ty + th <= 500.0 - super::DRAWER_EDGE_MARGIN_Y + 0.01);
    }

    #[test]
    fn compute_focus_strip_rect_clamps_left_right_and_vertical_bounds() {
        let bounds = (0.0, 25.0, 1440.0, 875.0);
        let (lx, ly, lw, lh) = super::compute_focus_strip_rect(bounds, "left", 0.5);
        assert_eq!(lw, super::FOCUS_STRIP_WIDTH);
        assert_eq!(lh, super::FOCUS_STRIP_HEIGHT);
        assert_eq!(lx, 0.0);
        assert!((ly - (25.0 + 875.0 * 0.5 - 24.0)).abs() < 0.01);

        let (rx_top, ry_top, rw_top, rh_top) = super::compute_focus_strip_rect(bounds, "right", 0.0);
        assert_eq!(rw_top, super::FOCUS_STRIP_WIDTH);
        assert_eq!(rh_top, super::FOCUS_STRIP_HEIGHT);
        assert_eq!(rx_top, 1440.0 - super::FOCUS_STRIP_WIDTH);
        assert!((ry_top - (25.0 + 875.0 * 0.12 - 24.0)).abs() < 0.01);
        assert!(ry_top >= 25.0);

        let (rx_bot, ry_bot, _, rh_bot) = super::compute_focus_strip_rect(bounds, "right", 1.5);
        assert_eq!(rx_bot, 1440.0 - super::FOCUS_STRIP_WIDTH);
        assert!((ry_bot - (25.0 + 875.0 * 0.88 - 24.0)).abs() < 0.01);
        assert!(ry_bot + rh_bot <= 900.0 + 0.01);

        // Tight vertical & horizontal bounds clamp cleanly within bounds
        let tight = (10.0, 20.0, 800.0, 80.0);
        let (tx, ty, _, _) = super::compute_focus_strip_rect(tight, "left", 0.0);
        assert_eq!(tx, 10.0);
        assert_eq!(ty, 20.0);

        let (bx_r, by_b, _, _) = super::compute_focus_strip_rect(tight, "right", 1.0);
        assert_eq!(bx_r, 10.0 + 800.0 - super::FOCUS_STRIP_WIDTH);
        assert_eq!(by_b, 20.0 + 80.0 - super::FOCUS_STRIP_HEIGHT);

        let narrow = (10.0, 20.0, 200.0, 600.0);
        let (nx, _, _, _) = super::compute_focus_strip_rect(narrow, "right", 0.5);
        assert_eq!(nx, 10.0);
    }

    #[test]
    fn clamp_to_bounds_handles_window_taller_or_wider_than_screen() {
        // Matches macOS menubar inset (by = 25.0) where previously min_y (61.0) > max_y (37.0)
        let (x, y) = clamp_to_bounds(100.0, 100.0, 1200.0, 900.0, (0.0, 25.0, 1000.0, 800.0));
        assert_eq!(x, 12.0);
        assert_eq!(y, 61.0);
    }

    #[test]
    fn resolve_hud_mode_geometry_anchors_top_center_and_clamps() {
        let bounds = (0.0, 0.0, 1440.0, 900.0);
        // Morphing from 332px capsule centered at x=720 (left=554) to 520px capture keeps center at 720 (left=460)
        let (x, y) = resolve_hud_mode_geometry(554.0, 40.0, 332.0, 520.0, 112.0, bounds);
        assert!((x - 460.0).abs() < 0.01);
        assert!((y - 40.0).abs() < 0.01);

        // Near right edge: morphing to 920px week workbench clamps cleanly inside right margin
        let (wx, _) = resolve_hud_mode_geometry(1100.0, 40.0, 332.0, 920.0, 660.0, bounds);
        assert!(wx + 920.0 <= 1440.0);
    }
}
