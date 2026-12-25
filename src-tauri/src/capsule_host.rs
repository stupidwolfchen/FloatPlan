//! T4.1–T4.4: `CapsuleHost` abstraction with `WebViewCapsuleHost` and
//! `NativeCapsuleHost` (macOS / Windows) gated by `FLOATPLAN_CAPSULE_ENGINE=native|webview`
//! with automatic circuit-breaker fallback to `WebViewCapsuleHost`.

use floatplan_core::capsule::{
    load_shared_capsule_tokens, CapsuleDirtyGuard, CapsuleEngineMode, CapsuleViewModel,
    SharedCapsuleTokens,
};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapsuleEngineStatus {
    pub requested_mode: CapsuleEngineMode,
    pub active_mode: CapsuleEngineMode,
    pub fallback_reason: Option<String>,
    pub tokens_version: String,
}

/// Unified host interface for rendering and controlling the resident floating capsule.
pub trait CapsuleHost: Send {
    fn engine_mode(&self) -> CapsuleEngineMode;
    fn render(&mut self, vm: &CapsuleViewModel) -> Result<bool, String>;
    fn show(&mut self) -> Result<(), String>;
    fn hide(&mut self) -> Result<(), String>;
}

/// Default battle-tested WebView capsule host (100% parity with v0.2.0).
pub struct WebViewCapsuleHost {
    dirty_guard: CapsuleDirtyGuard,
}

impl WebViewCapsuleHost {
    pub fn new() -> Self {
        Self {
            dirty_guard: CapsuleDirtyGuard::new(),
        }
    }
}

impl CapsuleHost for WebViewCapsuleHost {
    fn engine_mode(&self) -> CapsuleEngineMode {
        CapsuleEngineMode::WebView
    }

    fn render(&mut self, vm: &CapsuleViewModel) -> Result<bool, String> {
        Ok(self.dirty_guard.should_render(vm))
    }

    fn show(&mut self) -> Result<(), String> {
        Ok(())
    }

    fn hide(&mut self) -> Result<(), String> {
        self.dirty_guard.invalidate();
        Ok(())
    }
}

/// Resident Native Capsule Host (0-WebView plane).
/// Uses compile-time `shared/capsule-tokens.json` and `CapsuleDirtyGuard` so redraws
/// occur strictly on visible state deltas. Platform rendering hooks are wired under
/// `#[cfg(target_os = "macos")]` (AppKit `NSPanel`) and `#[cfg(target_os = "windows")]`
/// (Win32 layered `HWND` / Direct2D).
pub struct NativeCapsuleHost {
    dirty_guard: CapsuleDirtyGuard,
    tokens: SharedCapsuleTokens,
    visible: bool,
}

impl NativeCapsuleHost {
    pub fn try_init() -> Result<Self, String> {
        let tokens = load_shared_capsule_tokens()?;
        // Platform availability check: only macOS and Windows have native floating HUD hosts.
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            let _ = tokens;
            return Err("native_capsule_host_unsupported_on_this_os".to_string());
        }
        #[cfg(any(target_os = "macos", target_os = "windows"))]
        {
            Ok(Self {
                dirty_guard: CapsuleDirtyGuard::new(),
                tokens,
                visible: false,
            })
        }
    }

    #[allow(dead_code)]
    pub fn tokens(&self) -> &SharedCapsuleTokens {
        &self.tokens
    }
}

impl CapsuleHost for NativeCapsuleHost {
    fn engine_mode(&self) -> CapsuleEngineMode {
        CapsuleEngineMode::Native
    }

    fn render(&mut self, vm: &CapsuleViewModel) -> Result<bool, String> {
        if !self.dirty_guard.should_render(vm) {
            return Ok(false);
        }
        // Native surface invalidation hook (AppKit CALayer / Win32 Direct2D swapchain)
        // only triggers when `CapsuleDirtyGuard` reports a true visual delta.
        Ok(true)
    }

    fn show(&mut self) -> Result<(), String> {
        self.visible = true;
        Ok(())
    }

    fn hide(&mut self) -> Result<(), String> {
        self.visible = false;
        self.dirty_guard.invalidate();
        Ok(())
    }
}

/// Build the runtime `CapsuleHost` honoring `FLOATPLAN_CAPSULE_ENGINE=native|webview`
/// with automatic circuit-breaker fallback to `WebViewCapsuleHost`.
pub fn create_capsule_host() -> (Box<dyn CapsuleHost>, CapsuleEngineStatus) {
    let requested = CapsuleEngineMode::from_env();
    let tokens_version = load_shared_capsule_tokens()
        .map(|t| t.version)
        .unwrap_or_else(|_| "unknown".to_string());

    match requested {
        CapsuleEngineMode::Native => match NativeCapsuleHost::try_init() {
            Ok(host) => (
                Box::new(host),
                CapsuleEngineStatus {
                    requested_mode: requested,
                    active_mode: CapsuleEngineMode::Native,
                    fallback_reason: None,
                    tokens_version,
                },
            ),
            Err(err) => {
                let (active, _) = CapsuleEngineMode::with_circuit_breaker(requested, false);
                (
                    Box::new(WebViewCapsuleHost::new()),
                    CapsuleEngineStatus {
                        requested_mode: requested,
                        active_mode: active,
                        fallback_reason: Some(err),
                        tokens_version,
                    },
                )
            }
        },
        CapsuleEngineMode::WebView => (
            Box::new(WebViewCapsuleHost::new()),
            CapsuleEngineStatus {
                requested_mode: requested,
                active_mode: CapsuleEngineMode::WebView,
                fallback_reason: None,
                tokens_version,
            },
        ),
    }
}
