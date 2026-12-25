//! T3.1 / T4.1: Shared Capsule Theme Tokens, `CapsuleViewModel` Dirty-Flag Gating,
//! `CapsuleEngineMode` Feature Flag + Circuit Breaker, and `WebViewLifecycleManager`.
//!
//! Compile-time embeds `shared/capsule-tokens.json` so Rust Native Capsule and
//! WebView CSS share one exact visual contract.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const SHARED_CAPSULE_TOKENS_JSON: &str =
    include_str!("../../../../shared/capsule-tokens.json");

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CapsuleWidths {
    pub compact: u32,
    pub standard: u32,
    pub wide: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CapsuleGeometry {
    pub widths: CapsuleWidths,
    pub height: u32,
    pub border_radius: u32,
    pub progress_rail_height: u32,
    pub glass_blur_px: u32,
    pub stroke_width: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ThemePalette {
    pub bg_canvas: String,
    pub bg_surface: String,
    pub text_primary: String,
    pub brand_primary: String,
    pub glass_bg: String,
    pub glass_stroke: String,
    pub glass_opacity: f32,
    pub priority: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PresetModes {
    pub light: ThemePalette,
    pub dark: ThemePalette,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SharedCapsuleTokens {
    pub version: String,
    pub capsule: CapsuleGeometry,
    pub presets: HashMap<String, PresetModes>,
}

/// Parse the compile-time embedded `shared/capsule-tokens.json`.
pub fn load_shared_capsule_tokens() -> Result<SharedCapsuleTokens, String> {
    serde_json::from_str(SHARED_CAPSULE_TOKENS_JSON)
        .map_err(|e| format!("failed to parse shared/capsule-tokens.json: {e}"))
}

/// View-model pushed from Rust core to `CapsuleHost`.
/// Derives `PartialEq` so identical states skip redraw completely (zero idle wakeups).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CapsuleViewModel {
    pub title: String,
    pub status: String,
    pub priority: String,
    pub elapsed_secs: u64,
    pub estimated_secs: Option<u64>,
    pub progress_ratio: f32,
    pub active_focus_count: usize,
    pub pending_count: usize,
    pub theme_preset: String,
    pub theme_mode: String,
    pub size_tier: String,
    pub edge_peek_active: bool,
    pub quiet_mode_active: bool,
}

/// Dirty-flag diff guard ensuring `CapsuleHost::render` is only called when
/// the visible state actually changes.
#[derive(Debug, Default)]
pub struct CapsuleDirtyGuard {
    last_rendered: Option<CapsuleViewModel>,
}

impl CapsuleDirtyGuard {
    pub fn new() -> Self {
        Self::default()
    }

    /// Returns `true` if `next` differs from the last rendered snapshot and updates cache.
    pub fn should_render(&mut self, next: &CapsuleViewModel) -> bool {
        if self.last_rendered.as_ref() == Some(next) {
            return false;
        }
        self.last_rendered = Some(next.clone());
        true
    }

    pub fn invalidate(&mut self) {
        self.last_rendered = None;
    }
}

/// Runtime capsule engine selection (`FLOATPLAN_CAPSULE_ENGINE=native|webview`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CapsuleEngineMode {
    Native,
    WebView,
}

impl CapsuleEngineMode {
    /// Resolve from `FLOATPLAN_CAPSULE_ENGINE` environment variable.
    /// Defaults to `WebView` until native platform host is explicitly enabled or promoted,
    /// guaranteeing zero regression while allowing instant opt-in/rollback.
    pub fn from_env() -> Self {
        match std::env::var("FLOATPLAN_CAPSULE_ENGINE")
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase()
            .as_str()
        {
            "native" => Self::Native,
            _ => Self::WebView,
        }
    }

    /// Circuit-breaker resolution: if Native engine initialization fails, automatically
    /// fall back to `WebView` with a structured reason.
    pub fn with_circuit_breaker(requested: Self, native_init_ok: bool) -> (Self, Option<&'static str>) {
        match (requested, native_init_ok) {
            (Self::Native, true) => (Self::Native, None),
            (Self::Native, false) => (
                Self::WebView,
                Some("native_capsule_init_failed_fallback_to_webview"),
            ),
            (Self::WebView, _) => (Self::WebView, None),
        }
    }
}

/// T3.1: On-Demand WebView Plane lifecycle state machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WebViewLifecycleState {
    Destroyed,
    Spawning,
    Visible,
    HiddenWarm,
}

/// Active-operation guards that block WebView reaping while user work is in flight.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveOperationGuards {
    pub has_unsaved_ime_or_draft: bool,
    pub poster_export_in_progress: bool,
    pub settings_modal_open: bool,
}

impl ActiveOperationGuards {
    pub fn any_active(&self) -> bool {
        self.has_unsaved_ime_or_draft || self.poster_export_in_progress || self.settings_modal_open
    }
}

/// Controls lazy creation and idle TTL destruction of the heavy React WebView panel.
/// Default idle TTL is 180 seconds (configurable).
#[derive(Debug, Clone)]
pub struct WebViewLifecycleManager {
    state: WebViewLifecycleState,
    idle_ttl_ms: i64,
    hidden_since_ms: Option<i64>,
    guards: ActiveOperationGuards,
}

impl WebViewLifecycleManager {
    pub const DEFAULT_IDLE_TTL_SECS: u64 = 180;

    pub fn new(idle_ttl_secs: u64) -> Self {
        Self {
            state: WebViewLifecycleState::Destroyed,
            idle_ttl_ms: (idle_ttl_secs as i64).saturating_mul(1000),
            hidden_since_ms: None,
            guards: ActiveOperationGuards::default(),
        }
    }

    pub fn state(&self) -> WebViewLifecycleState {
        self.state
    }

    pub fn set_guards(&mut self, guards: ActiveOperationGuards) {
        self.guards = guards;
    }

    /// Request showing the panel. Returns `true` if the host must spawn a new WebView.
    pub fn request_show(&mut self) -> bool {
        self.hidden_since_ms = None;
        match self.state {
            WebViewLifecycleState::Destroyed => {
                self.state = WebViewLifecycleState::Spawning;
                true
            }
            WebViewLifecycleState::Spawning => false,
            WebViewLifecycleState::HiddenWarm | WebViewLifecycleState::Visible => {
                self.state = WebViewLifecycleState::Visible;
                false
            }
        }
    }

    /// Mark WebView as ready & visible after spawn finishes.
    pub fn mark_spawned_visible(&mut self) {
        self.hidden_since_ms = None;
        self.state = WebViewLifecycleState::Visible;
    }

    /// Panel hidden by user (switch to capsule or minimize). Starts idle TTL countdown.
    /// Returns the exact epoch ms when the WebView should be reaped.
    pub fn mark_hidden(&mut self, now_ms: i64) -> i64 {
        self.state = WebViewLifecycleState::HiddenWarm;
        self.hidden_since_ms = Some(now_ms);
        now_ms.saturating_add(self.idle_ttl_ms)
    }

    /// Evaluate whether the HiddenWarm WebView should be destroyed at `now_ms`.
    /// Respects active-operation guards (IME draft, poster export, open settings).
    pub fn try_reap_idle(&mut self, now_ms: i64) -> bool {
        if self.state != WebViewLifecycleState::HiddenWarm {
            return false;
        }
        if self.guards.any_active() {
            return false;
        }
        if let Some(since) = self.hidden_since_ms {
            if now_ms.saturating_sub(since) >= self.idle_ttl_ms {
                self.state = WebViewLifecycleState::Destroyed;
                self.hidden_since_ms = None;
                return true;
            }
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shared_capsule_tokens_parse_all_three_presets_and_two_modes() {
        let tokens = load_shared_capsule_tokens().expect("parse shared tokens");
        assert_eq!(tokens.capsule.widths.compact, 240);
        assert_eq!(tokens.capsule.widths.standard, 280);
        assert_eq!(tokens.capsule.widths.wide, 340);
        assert_eq!(tokens.capsule.glass_blur_px, 0);

        for preset in ["celadon", "mist", "neon"] {
            let modes = tokens
                .presets
                .get(preset)
                .unwrap_or_else(|| panic!("missing preset {preset}"));
            assert!(modes.light.bg_canvas.starts_with('#'));
            assert!(modes.dark.bg_canvas.starts_with('#'));
            for p in ["P0", "P1", "P2", "P3"] {
                assert!(modes.light.priority.contains_key(p));
                assert!(modes.dark.priority.contains_key(p));
            }
        }
    }

    #[test]
    fn dirty_guard_skips_identical_viewmodels() {
        let mut guard = CapsuleDirtyGuard::new();
        let vm = CapsuleViewModel {
            title: "Ship Route B".to_string(),
            status: "focusing".to_string(),
            priority: "P0".to_string(),
            elapsed_secs: 120,
            estimated_secs: Some(1800),
            progress_ratio: 0.066,
            active_focus_count: 1,
            pending_count: 4,
            theme_preset: "celadon".to_string(),
            theme_mode: "light".to_string(),
            size_tier: "standard".to_string(),
            edge_peek_active: false,
            quiet_mode_active: false,
        };
        assert!(guard.should_render(&vm));
        assert!(!guard.should_render(&vm));

        let mut vm2 = vm.clone();
        vm2.elapsed_secs = 121;
        assert!(guard.should_render(&vm2));
    }

    #[test]
    fn circuit_breaker_falls_back_cleanly() {
        assert_eq!(
            CapsuleEngineMode::with_circuit_breaker(CapsuleEngineMode::Native, true),
            (CapsuleEngineMode::Native, None)
        );
        let (mode, reason) =
            CapsuleEngineMode::with_circuit_breaker(CapsuleEngineMode::Native, false);
        assert_eq!(mode, CapsuleEngineMode::WebView);
        assert!(reason.is_some());
    }

    #[test]
    fn webview_lifecycle_respects_ttl_and_active_guards() {
        let mut mgr = WebViewLifecycleManager::new(180);
        assert_eq!(mgr.state(), WebViewLifecycleState::Destroyed);

        assert!(mgr.request_show());
        assert_eq!(mgr.state(), WebViewLifecycleState::Spawning);
        mgr.mark_spawned_visible();
        assert_eq!(mgr.state(), WebViewLifecycleState::Visible);

        let reap_at = mgr.mark_hidden(10_000);
        assert_eq!(reap_at, 190_000);
        assert_eq!(mgr.state(), WebViewLifecycleState::HiddenWarm);

        // Before TTL expires
        assert!(!mgr.try_reap_idle(189_999));

        // Guard active blocks reaping even past TTL
        mgr.set_guards(ActiveOperationGuards {
            has_unsaved_ime_or_draft: true,
            poster_export_in_progress: false,
            settings_modal_open: false,
        });
        assert!(!mgr.try_reap_idle(200_000));
        assert_eq!(mgr.state(), WebViewLifecycleState::HiddenWarm);

        // Clear guard -> reaps immediately
        mgr.set_guards(ActiveOperationGuards::default());
        assert!(mgr.try_reap_idle(200_000));
        assert_eq!(mgr.state(), WebViewLifecycleState::Destroyed);
    }
}
