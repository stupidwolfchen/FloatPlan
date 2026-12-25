use crate::db::Database;
use crate::DbState;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
#[cfg(any(target_os = "macos", target_os = "windows"))]
use std::process::Command;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Position, Size, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyConfig {
    pub active: bool,
    pub suite: String,
    pub out_dir: String,
    pub platform: String,
    pub fixed_date: String,
    pub data_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyDbDiagnostics {
    pub journal_mode: String,
    pub indexes: Vec<String>,
    pub task_count: i64,
    pub subtask_count: i64,
    pub daily_focus_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyWindowGeometry {
    pub label: String,
    pub visible: bool,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub logical_width: f64,
    pub logical_height: f64,
    pub scale_factor: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyCaptureResult {
    pub scene_id: String,
    pub window_label: String,
    pub file: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub bytes: u64,
}

pub fn resolve_verify_data_dir() -> Option<PathBuf> {
    std::env::var("FLOATPLAN_DATA_DIR")
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

fn current_platform_name() -> String {
    if let Ok(explicit) = std::env::var("FLOATPLAN_VERIFY_PLATFORM") {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    match std::env::consts::OS {
        "macos" => "macos".to_string(),
        "windows" => "windows".to_string(),
        other => other.to_string(),
    }
}

#[tauri::command]
pub fn verify_get_config() -> VerifyConfig {
    let suite = std::env::var("FLOATPLAN_VERIFY_SUITE")
        .unwrap_or_default()
        .trim()
        .to_string();
    let out_dir = std::env::var("FLOATPLAN_VERIFY_OUT_DIR")
        .unwrap_or_else(|_| "artifacts".to_string())
        .trim()
        .to_string();
    let fixed_date = std::env::var("FLOATPLAN_VERIFY_FIXED_DATE")
        .unwrap_or_else(|_| "2026-12-25".to_string())
        .trim()
        .to_string();
    let data_dir = std::env::var("FLOATPLAN_DATA_DIR")
        .unwrap_or_default()
        .trim()
        .to_string();

    VerifyConfig {
        active: !suite.is_empty(),
        suite,
        out_dir,
        platform: current_platform_name(),
        fixed_date,
        data_dir,
    }
}

#[tauri::command]
pub fn verify_get_db_diagnostics(state: State<DbState>) -> Result<VerifyDbDiagnostics, String> {
    let db = state.0.lock().map_err(|_| "db lock poisoned".to_string())?;
    db.verify_diagnostics()
}

#[tauri::command]
pub fn verify_get_window_geometry(
    app: AppHandle,
    window_label: String,
) -> Result<VerifyWindowGeometry, String> {
    let win = app
        .get_webview_window(&window_label)
        .ok_or_else(|| format!("window '{window_label}' not found"))?;
    let visible = win.is_visible().unwrap_or(false);
    let pos = win
        .outer_position()
        .map_err(|e| format!("outer_position: {e}"))?;
    let size = win.outer_size().map_err(|e| format!("outer_size: {e}"))?;
    let scale = win.scale_factor().unwrap_or(1.0).max(0.5);
    Ok(VerifyWindowGeometry {
        label: window_label,
        visible,
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        logical_width: (size.width as f64 / scale).round(),
        logical_height: (size.height as f64 / scale).round(),
        scale_factor: scale,
    })
}

#[tauri::command]
pub fn verify_prepare_window(
    app: AppHandle,
    window_label: String,
    logical_x: Option<f64>,
    logical_y: Option<f64>,
    logical_width: Option<f64>,
    logical_height: Option<f64>,
) -> Result<VerifyWindowGeometry, String> {
    let win = app
        .get_webview_window(&window_label)
        .ok_or_else(|| format!("window '{window_label}' not found"))?;
    let scale = win.scale_factor().unwrap_or(1.0).max(0.5);

    if let (Some(w), Some(h)) = (logical_width, logical_height) {
        let pw = (w * scale).round().max(1.0) as u32;
        let ph = (h * scale).round().max(1.0) as u32;
        win.set_size(Size::Physical(PhysicalSize::new(pw, ph)))
            .map_err(|e| format!("set_size: {e}"))?;
    }
    if let (Some(x), Some(y)) = (logical_x, logical_y) {
        let px = (x * scale).round() as i32;
        let py = (y * scale).round() as i32;
        win.set_position(Position::Physical(PhysicalPosition::new(px, py)))
            .map_err(|e| format!("set_position: {e}"))?;
    }

    let _ = win.show();
    let _ = win.set_focus();
    verify_get_window_geometry(app, window_label)
}

#[cfg(target_os = "macos")]
fn capture_region_native(
    out_file: &Path,
    phys_x: i32,
    phys_y: i32,
    phys_w: u32,
    phys_h: u32,
    scale: f64,
) -> Result<(), String> {
    let lx = ((phys_x as f64) / scale).round().max(0.0) as i32;
    let ly = ((phys_y as f64) / scale).round().max(0.0) as i32;
    let lw = ((phys_w as f64) / scale).round().max(1.0) as u32;
    let lh = ((phys_h as f64) / scale).round().max(1.0) as u32;
    let rect = format!("{lx},{ly},{lw},{lh}");

    let output = Command::new("screencapture")
        .args(["-x", "-R", &rect, out_file.to_string_lossy().as_ref()])
        .output()
        .map_err(|e| format!("spawn screencapture: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("screencapture failed: {stderr}"));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn capture_region_native(
    out_file: &Path,
    phys_x: i32,
    phys_y: i32,
    phys_w: u32,
    phys_h: u32,
    _scale: f64,
) -> Result<(), String> {
    let escaped_path = out_file.to_string_lossy().replace('\'', "''");
    let script = format!(
        r#"
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class VerifyDpi {{
  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();
}}
"@
[void][VerifyDpi]::SetProcessDPIAware()
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$x = [Math]::Max($bounds.X, [Math]::Min($bounds.Right - 1, {phys_x}))
$y = [Math]::Max($bounds.Y, [Math]::Min($bounds.Bottom - 1, {phys_y}))
$w = [Math]::Max(1, [Math]::Min({phys_w}, $bounds.Right - $x))
$h = [Math]::Max(1, [Math]::Min({phys_h}, $bounds.Bottom - $y))
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size $w, $h))
$bmp.Save('{escaped_path}', [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
"#
    );

    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let output = Command::new("pwsh")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
        .or_else(|_| {
            Command::new("powershell")
                .creation_flags(CREATE_NO_WINDOW)
                .args(["-NoProfile", "-NonInteractive", "-Command", &script])
                .output()
        })
        .map_err(|e| format!("spawn powershell capture: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("windows capture failed: {stderr}"));
    }
    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn capture_region_native(
    _out_file: &Path,
    _phys_x: i32,
    _phys_y: i32,
    _phys_w: u32,
    _phys_h: u32,
    _scale: f64,
) -> Result<(), String> {
    Err("native region screenshot capture is only implemented on macOS and Windows".to_string())
}

#[tauri::command]
pub fn verify_capture_window(
    app: AppHandle,
    window_label: String,
    scene_id: String,
    out_dir: String,
) -> Result<VerifyCaptureResult, String> {
    let win = app
        .get_webview_window(&window_label)
        .ok_or_else(|| format!("window '{window_label}' not found"))?;
    let pos = win
        .outer_position()
        .map_err(|e| format!("outer_position: {e}"))?;
    let size = win.outer_size().map_err(|e| format!("outer_size: {e}"))?;
    let scale = win.scale_factor().unwrap_or(1.0).max(0.5);

    let dir = PathBuf::from(&out_dir).join("screenshots");
    fs::create_dir_all(&dir).map_err(|e| format!("create screenshots dir: {e}"))?;
    let file_name = format!("{scene_id}.png");
    let out_file = dir.join(&file_name);

    capture_region_native(&out_file, pos.x, pos.y, size.width, size.height, scale)?;

    let bytes = fs::metadata(&out_file)
        .map(|m| m.len())
        .map_err(|e| format!("stat screenshot: {e}"))?;
    if bytes == 0 {
        return Err(format!("captured screenshot {file_name} is empty"));
    }

    Ok(VerifyCaptureResult {
        scene_id,
        window_label,
        file: format!("screenshots/{file_name}"),
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        scale_factor: scale,
        bytes,
    })
}

#[tauri::command]
pub fn verify_write_report(
    out_dir: String,
    file_name: String,
    content: String,
) -> Result<String, String> {
    let dir = PathBuf::from(&out_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("create out_dir: {e}"))?;
    let path = dir.join(&file_name);
    fs::write(&path, content.as_bytes()).map_err(|e| format!("write report: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn verify_read_report(out_dir: String, file_name: String) -> Result<Option<String>, String> {
    let path = PathBuf::from(&out_dir).join(&file_name);
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("read report: {e}"))?;
    Ok(Some(content))
}

#[tauri::command]
pub fn verify_exit(app: AppHandle, state: State<DbState>, exit_code: i32) -> Result<(), String> {
    if let Ok(db) = state.0.lock() {
        let _ = db.pause_all_running_focus();
    }
    app.exit(exit_code);
    Ok(())
}

impl Database {
    pub fn verify_diagnostics(&self) -> Result<VerifyDbDiagnostics, String> {
        let journal_mode = self.query_journal_mode()?;
        let indexes = self.list_index_names()?;
        let (task_count, subtask_count, daily_focus_count) = self.query_row_counts()?;
        Ok(VerifyDbDiagnostics {
            journal_mode,
            indexes,
            task_count,
            subtask_count,
            daily_focus_count,
        })
    }
}
