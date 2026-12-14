use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

/// Standardized async sub-window creation command.
/// Runs window creation off the main UI thread via `spawn_blocking` to prevent
/// Windows WebView2 deadlocks, starts hidden to eliminate white-flash, and
/// disables native drag-drop interception on Windows so HTML5 DnD works cleanly.
#[tauri::command]
pub async fn open_sub_window(
    app: AppHandle,
    label: String,
    route: String,
    title: String,
    width: Option<f64>,
    height: Option<f64>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(existing) = app.get_webview_window(&label) {
            let _ = existing.show();
            let _ = existing.set_focus();
            return Ok(());
        }

        let target_route = route.trim_start_matches('/').to_string();
        #[allow(unused_mut)]
        let mut builder = WebviewWindowBuilder::new(
            &app,
            &label,
            WebviewUrl::App(target_route.into()),
        )
        .title(&title)
        .inner_size(width.unwrap_or(520.0), height.unwrap_or(620.0))
        .visible(false)
        .decorations(true);

        #[cfg(target_os = "windows")]
        {
            builder = builder.disable_drag_drop_handler();
        }

        let _win = builder
            .build()
            .map_err(|e| format!("create sub window {label}: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("open_sub_window task failed: {e}"))?
}
