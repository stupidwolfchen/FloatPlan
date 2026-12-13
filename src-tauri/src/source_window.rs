use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SourceWindowMeta {
    pub source_app: Option<String>,
    pub source_bundle_id: Option<String>,
    pub source_window_title: Option<String>,
    pub source_pid: Option<i64>,
    pub source_cwd: Option<String>,
}

impl SourceWindowMeta {
    pub fn has_target(&self) -> bool {
        self.source_bundle_id
            .as_deref()
            .map(str::trim)
            .is_some_and(|s| !s.is_empty())
            || self
                .source_app
                .as_deref()
                .map(str::trim)
                .is_some_and(|s| !s.is_empty())
            || self
                .source_window_title
                .as_deref()
                .map(str::trim)
                .is_some_and(|s| !s.is_empty())
            || self.source_pid.is_some()
    }
}

fn non_empty_env(key: &str) -> Option<String> {
    std::env::var(key)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn map_term_program(term: &str) -> Option<(&'static str, &'static str)> {
    match term.to_ascii_lowercase().as_str() {
        "cursor" => Some(("Cursor", "com.todesktop.230313mzl4w4u92")),
        "vscode" | "visual studio code" => Some(("Visual Studio Code", "com.microsoft.VSCode")),
        "iterm.app" | "iterm2" | "iterm" => Some(("iTerm", "com.googlecode.iterm2")),
        "apple_terminal" | "terminal" => Some(("Terminal", "com.apple.Terminal")),
        "warpterminal" | "warp" => Some(("Warp", "dev.warp.Warp-Stable")),
        "ghostty" => Some(("Ghostty", "com.mitchellh.ghostty")),
        "wezterm" => Some(("WezTerm", "com.github.wez.wezterm")),
        "alacritty" => Some(("Alacritty", "org.alacritty")),
        "kitty" => Some(("kitty", "net.kovidgoyal.kitty")),
        "zed" => Some(("Zed", "dev.zed.Zed")),
        _ => None,
    }
}

fn map_bundle_to_app(bundle_id: &str) -> Option<&'static str> {
    match bundle_id {
        "com.todesktop.230313mzl4w4u92" => Some("Cursor"),
        "com.microsoft.VSCode" => Some("Visual Studio Code"),
        "com.googlecode.iterm2" => Some("iTerm"),
        "com.apple.Terminal" => Some("Terminal"),
        "dev.warp.Warp-Stable" => Some("Warp"),
        "com.mitchellh.ghostty" => Some("Ghostty"),
        "com.github.wez.wezterm" => Some("WezTerm"),
        "org.alacritty" => Some("Alacritty"),
        "net.kovidgoyal.kitty" => Some("kitty"),
        "dev.zed.Zed" => Some("Zed"),
        _ => None,
    }
}

pub fn detect_current_source_metadata() -> SourceWindowMeta {
    let cwd = std::env::current_dir()
        .ok()
        .map(|p| p.to_string_lossy().to_string())
        .filter(|s| !s.is_empty());

    let mut source_bundle_id = non_empty_env("__CFBundleIdentifier");
    let mut source_app: Option<String> = source_bundle_id
        .as_deref()
        .and_then(map_bundle_to_app)
        .map(str::to_string);

    if source_app.is_none() {
        if non_empty_env("CURSOR_TRACE_ID").is_some()
            || non_empty_env("VSCODE_GIT_ASKPASS_NODE")
                .as_deref()
                .is_some_and(|p| p.contains("Cursor"))
        {
            source_app = Some("Cursor".to_string());
            source_bundle_id.get_or_insert_with(|| "com.todesktop.230313mzl4w4u92".to_string());
        } else if let Some(term) = non_empty_env("TERM_PROGRAM") {
            if let Some((app, bundle)) = map_term_program(&term) {
                source_app = Some(app.to_string());
                source_bundle_id.get_or_insert_with(|| bundle.to_string());
            } else {
                source_app = Some(term);
            }
        } else if non_empty_env("WT_SESSION").is_some() {
            source_app = Some("WindowsTerminal".to_string());
        } else if non_empty_env("ITERM_SESSION_ID").is_some() {
            source_app = Some("iTerm".to_string());
            source_bundle_id.get_or_insert_with(|| "com.googlecode.iterm2".to_string());
        } else if non_empty_env("VSCODE_IPC_HOOK_CLI").is_some() {
            source_app = Some("Visual Studio Code".to_string());
            source_bundle_id.get_or_insert_with(|| "com.microsoft.VSCode".to_string());
        }
    }

    let source_window_title = cwd
        .as_deref()
        .and_then(|p| std::path::Path::new(p).file_name())
        .and_then(|n| n.to_str())
        .map(str::to_string);

    let source_pid = non_empty_env("KITTY_PID")
        .and_then(|v| v.parse::<i64>().ok())
        .or_else(|| {
            #[cfg(unix)]
            {
                Some(std::os::unix::process::parent_id() as i64)
            }
            #[cfg(not(unix))]
            {
                None
            }
        });

    SourceWindowMeta {
        source_app,
        source_bundle_id,
        source_window_title,
        source_pid,
        source_cwd: cwd,
    }
}

pub fn activate_source_window(meta: &SourceWindowMeta) -> Result<String, String> {
    if !meta.has_target() {
        return Err("No source window metadata recorded for this task".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        use std::process::Command;

        let mut activated = false;
        if let Some(bundle_id) = meta.source_bundle_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let status = Command::new("open")
                .args(["-b", bundle_id])
                .status()
                .map_err(|e| format!("open -b failed: {e}"))?;
            activated = status.success();
        }
        if !activated {
            if let Some(app_name) = meta.source_app.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                let status = Command::new("open")
                    .args(["-a", app_name])
                    .status()
                    .map_err(|e| format!("open -a failed: {e}"))?;
                activated = status.success();
            }
        }

        // Best-effort window title raise via System Events (gracefully ignored if Accessibility permission is not granted)
        if activated {
            if let (Some(app_name), Some(win_title)) = (
                meta.source_app.as_deref().map(str::trim).filter(|s| !s.is_empty()),
                meta.source_window_title.as_deref().map(str::trim).filter(|s| !s.is_empty()),
            ) {
                let escaped_app = app_name.replace('\\', "\\\\").replace('"', "\\\"");
                let escaped_title = win_title.replace('\\', "\\\\").replace('"', "\\\"");
                let script = format!(
                    r#"tell application "System Events"
                        if exists process "{escaped_app}" then
                            tell process "{escaped_app}"
                                set frontmost to true
                                repeat with w in windows
                                    if (name of w as text) contains "{escaped_title}" then
                                        perform action "AXRaise" of w
                                        exit repeat
                                    end if
                                end repeat
                            end tell
                        end if
                    end tell"#
                );
                let _ = Command::new("osascript").args(["-e", &script]).output();
            }
            return Ok(meta
                .source_app
                .clone()
                .or_else(|| meta.source_bundle_id.clone())
                .unwrap_or_else(|| "source app".to_string()));
        }

        return Err("Unable to activate source application".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let title_filter = meta.source_window_title.as_deref().unwrap_or("");
        let app_filter = meta.source_app.as_deref().unwrap_or("");
        let pid_val = meta.source_pid.unwrap_or(0).to_string();

        let ps = r#"
$sig = '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);'
$w32 = Add-Type -MemberDefinition $sig -Name Win32Focus -Namespace FloatPlan -PassThru
$target = $null
$pidNum = 0
[void][int]::TryParse($env:FP_TARGET_PID, [ref]$pidNum)
if ($pidNum -gt 0) {
  $p = Get-Process -Id $pidNum -ErrorAction SilentlyContinue
  if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) { $target = $p }
}
$titleNeedle = $env:FP_TARGET_TITLE
if (-not $target -and -not [string]::IsNullOrEmpty($titleNeedle)) {
  $target = Get-Process | Where-Object {
    $_.MainWindowHandle -ne [IntPtr]::Zero -and
    $_.MainWindowTitle.IndexOf($titleNeedle, [StringComparison]::OrdinalIgnoreCase) -ge 0
  } | Select-Object -First 1
}
$appNeedle = $env:FP_TARGET_APP
if (-not $target -and -not [string]::IsNullOrEmpty($appNeedle)) {
  $target = Get-Process | Where-Object {
    $_.MainWindowHandle -ne [IntPtr]::Zero -and (
      $_.ProcessName.IndexOf($appNeedle, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or
      $_.MainWindowTitle.IndexOf($appNeedle, [StringComparison]::OrdinalIgnoreCase) -ge 0
    )
  } | Select-Object -First 1
}
if ($target) {
  $w32::ShowWindow($target.MainWindowHandle, 9) | Out-Null
  $w32::SetForegroundWindow($target.MainWindowHandle) | Out-Null
  exit 0
}
exit 1
"#;

        let status = Command::new("powershell")
            .args(["-NoProfile", "-Command", ps])
            .env("FP_TARGET_PID", &pid_val)
            .env("FP_TARGET_TITLE", title_filter)
            .env("FP_TARGET_APP", app_filter)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("powershell switch failed: {e}"))?;
        if status.success() {
            return Ok(meta
                .source_app
                .clone()
                .or_else(|| meta.source_window_title.clone())
                .unwrap_or_else(|| "source window".to_string()));
        }
        return Err("Source window no longer available".to_string());
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("Source window switching is supported on macOS and Windows".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_common_term_programs_and_detects_cwd() {
        assert_eq!(
            map_term_program("iTerm.app"),
            Some(("iTerm", "com.googlecode.iterm2"))
        );
        assert_eq!(
            map_term_program("ghostty"),
            Some(("Ghostty", "com.mitchellh.ghostty"))
        );
        assert_eq!(
            map_bundle_to_app("com.todesktop.230313mzl4w4u92"),
            Some("Cursor")
        );

        let meta = detect_current_source_metadata();
        assert!(meta.source_cwd.is_some());

        let empty = SourceWindowMeta::default();
        assert!(!empty.has_target());
        assert!(activate_source_window(&empty).is_err());
    }
}
