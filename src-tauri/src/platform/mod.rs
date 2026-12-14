use std::path::{Path, PathBuf};
use std::process::{Child, Command};

/// Early platform environment initialization called at the start of `run()`.
/// Currently a lightweight hook for GUI $PATH / graphics environment setup.
pub fn init_platform_env() {
    #[cfg(target_os = "linux")]
    {
        // Only apply conservative fallbacks if user did not explicitly set WebKit/NVIDIA overrides.
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
            && std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none()
            && Path::new("/proc/driver/nvidia/version").exists()
            && std::env::var_os("WAYLAND_DISPLAY").is_some()
        {
            std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1");
        }
    }
}

/// Strip Windows extended-length verbatim path prefix (`\\?\` or `\\?\UNC\`) safely
/// so paths passed to external tools or UI remain human- and tool-friendly.
#[allow(dead_code)]
pub fn simplify_path(path: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(s) = path.to_str() {
            if let Some(unc) = s.strip_prefix(r"\\?\UNC\") {
                return PathBuf::from(format!(r"\\{unc}"));
            }
            if let Some(rest) = s.strip_prefix(r"\\?\") {
                return PathBuf::from(rest);
            }
        }
        path.to_path_buf()
    }
    #[cfg(not(target_os = "windows"))]
    {
        path.to_path_buf()
    }
}

/// Cross-platform canonicalize that strips Windows `\\?\` verbatim prefixes.
#[allow(dead_code)]
pub fn canonicalize_path(path: &Path) -> std::io::Result<PathBuf> {
    let abs = std::fs::canonicalize(path)?;
    Ok(simplify_path(&abs))
}

/// Configure a `std::process::Command` so Windows GUI apps never flash a console window.
#[allow(dead_code)]
pub fn configure_background_command(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = cmd;
    }
}

/// Open an external http/https URL using the host OS handler without flashing a Windows console
/// or truncating `&` query parameters via `cmd /C start`.
pub fn open_external_url(url: &str) -> Result<Child, String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Only http/https URLs are supported".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("open url: {e}"))
    }
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("rundll32");
        cmd.args(["url.dll,FileProtocolHandler", trimmed]);
        configure_background_command(&mut cmd);
        cmd.spawn().map_err(|e| format!("open url: {e}"))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("open url: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_external_url_rejects_non_http_schemes() {
        assert!(open_external_url("file:///etc/passwd").is_err());
        assert!(open_external_url("javascript:alert(1)").is_err());
    }

    #[test]
    fn simplify_path_preserves_regular_paths() {
        let p = Path::new("/tmp/floatplan");
        assert_eq!(simplify_path(p), p);
    }
}
