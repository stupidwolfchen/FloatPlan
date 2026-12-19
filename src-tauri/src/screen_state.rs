use crate::DbState;
use chrono::{DateTime, Utc};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

#[cfg(target_os = "macos")]
mod macos_probe {
    use std::ffi::{c_char, c_void, CString};

    type CFTypeRef = *const c_void;
    type CFDictionaryRef = *const c_void;
    type CFStringRef = *const c_void;
    type CFAllocatorRef = *const c_void;
    type CFArrayRef = *const c_void;
    type CFNumberRef = *const c_void;
    type CFTypeID = usize;
    type CGDirectDisplayID = u32;
    type CGWindowListOption = u32;
    type CGWindowID = u32;

    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;
    const K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY: CGWindowListOption = 1 << 0;
    const K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS: CGWindowListOption = 1 << 4;
    const K_CG_NULL_WINDOW_ID: CGWindowID = 0;
    const K_CF_NUMBER_SINT64_TYPE: i32 = 4;
    const K_CF_NUMBER_FLOAT64_TYPE: i32 = 6;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGMainDisplayID() -> CGDirectDisplayID;
        fn CGDisplayIsAsleep(display: CGDirectDisplayID) -> u32;
        fn CGDisplayPixelsWide(display: CGDirectDisplayID) -> usize;
        fn CGDisplayPixelsHigh(display: CGDirectDisplayID) -> usize;
        fn CGSessionCopyCurrentDictionary() -> CFDictionaryRef;
        fn CGWindowListCopyWindowInfo(
            option: CGWindowListOption,
            relative_to_window: CGWindowID,
        ) -> CFArrayRef;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: CFTypeRef);
        fn CFStringCreateWithCString(
            alloc: CFAllocatorRef,
            c_str: *const c_char,
            encoding: u32,
        ) -> CFStringRef;
        fn CFDictionaryGetValue(dict: CFDictionaryRef, key: *const c_void) -> *const c_void;
        fn CFGetTypeID(cf: CFTypeRef) -> CFTypeID;
        fn CFBooleanGetTypeID() -> CFTypeID;
        fn CFBooleanGetValue(boolean: CFTypeRef) -> u8;
        fn CFNumberGetTypeID() -> CFTypeID;
        fn CFNumberGetValue(number: CFNumberRef, the_type: i32, value_ptr: *mut c_void) -> u8;
        fn CFDictionaryGetTypeID() -> CFTypeID;
        fn CFArrayGetCount(the_array: CFArrayRef) -> isize;
        fn CFArrayGetValueAtIndex(the_array: CFArrayRef, idx: isize) -> *const c_void;
    }

    unsafe fn dict_bool(dict: CFDictionaryRef, key_name: &str) -> Option<bool> {
        let Ok(c_key) = CString::new(key_name) else {
            return None;
        };
        let cf_key =
            CFStringCreateWithCString(std::ptr::null(), c_key.as_ptr(), K_CF_STRING_ENCODING_UTF8);
        if cf_key.is_null() {
            return None;
        }
        let val = CFDictionaryGetValue(dict, cf_key);
        let result = if !val.is_null() && CFGetTypeID(val) == CFBooleanGetTypeID() {
            Some(CFBooleanGetValue(val) != 0)
        } else {
            None
        };
        CFRelease(cf_key);
        result
    }

    unsafe fn dict_i64(dict: CFDictionaryRef, key_name: &str) -> Option<i64> {
        let Ok(c_key) = CString::new(key_name) else {
            return None;
        };
        let cf_key =
            CFStringCreateWithCString(std::ptr::null(), c_key.as_ptr(), K_CF_STRING_ENCODING_UTF8);
        if cf_key.is_null() {
            return None;
        }
        let val = CFDictionaryGetValue(dict, cf_key);
        let mut out: i64 = 0;
        let result = if !val.is_null()
            && CFGetTypeID(val) == CFNumberGetTypeID()
            && CFNumberGetValue(
                val,
                K_CF_NUMBER_SINT64_TYPE,
                (&mut out as *mut i64).cast::<c_void>(),
            ) != 0
        {
            Some(out)
        } else {
            None
        };
        CFRelease(cf_key);
        result
    }

    unsafe fn dict_f64(dict: CFDictionaryRef, key_name: &str) -> Option<f64> {
        let Ok(c_key) = CString::new(key_name) else {
            return None;
        };
        let cf_key =
            CFStringCreateWithCString(std::ptr::null(), c_key.as_ptr(), K_CF_STRING_ENCODING_UTF8);
        if cf_key.is_null() {
            return None;
        }
        let val = CFDictionaryGetValue(dict, cf_key);
        let mut out: f64 = 0.0;
        let result = if !val.is_null()
            && CFGetTypeID(val) == CFNumberGetTypeID()
            && CFNumberGetValue(
                val,
                K_CF_NUMBER_FLOAT64_TYPE,
                (&mut out as *mut f64).cast::<c_void>(),
            ) != 0
        {
            Some(out)
        } else {
            None
        };
        CFRelease(cf_key);
        result
    }

    /// Best-effort macOS check for another app occupying the full main display bounds
    /// (requires no Screen Recording permission). Fail-closed (returns false) on any error.
    pub fn is_other_app_fullscreen() -> bool {
        unsafe {
            let display_id = CGMainDisplayID();
            let screen_w = CGDisplayPixelsWide(display_id) as f64;
            let screen_h = CGDisplayPixelsHigh(display_id) as f64;
            if screen_w < 200.0 || screen_h < 200.0 {
                return false;
            }
            let own_pid = std::process::id() as i64;
            let windows = CGWindowListCopyWindowInfo(
                K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY | K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS,
                K_CG_NULL_WINDOW_ID,
            );
            if windows.is_null() {
                return false;
            }
            let key_bounds = CString::new("kCGWindowBounds").ok().map(|c| {
                CFStringCreateWithCString(std::ptr::null(), c.as_ptr(), K_CF_STRING_ENCODING_UTF8)
            });
            let mut found = false;
            let count = CFArrayGetCount(windows);
            for idx in 0..count {
                let entry = CFArrayGetValueAtIndex(windows, idx);
                if entry.is_null() || CFGetTypeID(entry) != CFDictionaryGetTypeID() {
                    continue;
                }
                let layer = dict_i64(entry, "kCGWindowLayer").unwrap_or(-1);
                if layer != 0 {
                    continue;
                }
                let pid = dict_i64(entry, "kCGWindowOwnerPID").unwrap_or(own_pid);
                if pid == own_pid {
                    continue;
                }
                let alpha = dict_f64(entry, "kCGWindowAlpha").unwrap_or(1.0);
                if alpha <= 0.1 {
                    continue;
                }
                let Some(cf_bounds_key) = key_bounds else {
                    continue;
                };
                if cf_bounds_key.is_null() {
                    continue;
                }
                let bounds_val = CFDictionaryGetValue(entry, cf_bounds_key);
                if bounds_val.is_null() || CFGetTypeID(bounds_val) != CFDictionaryGetTypeID() {
                    continue;
                }
                let w = dict_f64(bounds_val, "Width").unwrap_or(0.0);
                let h = dict_f64(bounds_val, "Height").unwrap_or(0.0);
                let x = dict_f64(bounds_val, "X").unwrap_or(999.0);
                let y = dict_f64(bounds_val, "Y").unwrap_or(999.0);
                if x.abs() <= 2.0
                    && y.abs() <= 2.0
                    && w >= screen_w - 4.0
                    && h >= screen_h - 4.0
                {
                    found = true;
                    break;
                }
            }
            if let Some(cf_bounds_key) = key_bounds {
                if !cf_bounds_key.is_null() {
                    CFRelease(cf_bounds_key);
                }
            }
            CFRelease(windows);
            found
        }
    }

    pub fn is_locked_or_asleep() -> bool {
        unsafe {
            let display_id = CGMainDisplayID();
            if CGDisplayIsAsleep(display_id) != 0 {
                return true;
            }
            let session = CGSessionCopyCurrentDictionary();
            if session.is_null() {
                return false;
            }
            let screen_locked = dict_bool(session, "CGSSessionScreenIsLocked").unwrap_or(false);
            let on_console = dict_bool(session, "kCGSSessionOnConsoleKey").unwrap_or(true);
            CFRelease(session);
            screen_locked || !on_console
        }
    }
}

#[cfg(target_os = "windows")]
mod windows_probe {
    use std::ffi::c_void;

    const DESKTOP_READOBJECTS: u32 = 0x0001;
    const SPI_GETSCREENSAVERRUNNING: u32 = 0x0072;

    #[link(name = "user32")]
    extern "system" {
        fn OpenInputDesktop(dw_flags: u32, f_inherit: i32, dw_desired_access: u32) -> *mut c_void;
        fn CloseDesktop(h_desktop: *mut c_void) -> i32;
        fn SystemParametersInfoW(
            ui_action: u32,
            ui_param: u32,
            pv_param: *mut c_void,
            f_win_ini: u32,
        ) -> i32;
    }

    unsafe fn dict_i64(dict: CFDictionaryRef, key_name: &str) -> Option<i64> {
        let Ok(c_key) = CString::new(key_name) else {
            return None;
        };
        let cf_key =
            CFStringCreateWithCString(std::ptr::null(), c_key.as_ptr(), K_CF_STRING_ENCODING_UTF8);
        if cf_key.is_null() {
            return None;
        }
        let val = CFDictionaryGetValue(dict, cf_key);
        let mut out: i64 = 0;
        let result = if !val.is_null()
            && CFGetTypeID(val) == CFNumberGetTypeID()
            && CFNumberGetValue(
                val,
                K_CF_NUMBER_SINT64_TYPE,
                (&mut out as *mut i64).cast::<c_void>(),
            ) != 0
        {
            Some(out)
        } else {
            None
        };
        CFRelease(cf_key);
        result
    }

    unsafe fn dict_f64(dict: CFDictionaryRef, key_name: &str) -> Option<f64> {
        let Ok(c_key) = CString::new(key_name) else {
            return None;
        };
        let cf_key =
            CFStringCreateWithCString(std::ptr::null(), c_key.as_ptr(), K_CF_STRING_ENCODING_UTF8);
        if cf_key.is_null() {
            return None;
        }
        let val = CFDictionaryGetValue(dict, cf_key);
        let mut out: f64 = 0.0;
        let result = if !val.is_null()
            && CFGetTypeID(val) == CFNumberGetTypeID()
            && CFNumberGetValue(
                val,
                K_CF_NUMBER_FLOAT64_TYPE,
                (&mut out as *mut f64).cast::<c_void>(),
            ) != 0
        {
            Some(out)
        } else {
            None
        };
        CFRelease(cf_key);
        result
    }

    /// Best-effort macOS check for another app occupying the full main display bounds
    /// (requires no Screen Recording permission). Fail-closed (returns false) on any error.
    pub fn is_other_app_fullscreen() -> bool {
        unsafe {
            let display_id = CGMainDisplayID();
            let screen_w = CGDisplayPixelsWide(display_id) as f64;
            let screen_h = CGDisplayPixelsHigh(display_id) as f64;
            if screen_w < 200.0 || screen_h < 200.0 {
                return false;
            }
            let own_pid = std::process::id() as i64;
            let windows = CGWindowListCopyWindowInfo(
                K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY | K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS,
                K_CG_NULL_WINDOW_ID,
            );
            if windows.is_null() {
                return false;
            }
            let key_bounds = CString::new("kCGWindowBounds").ok().map(|c| {
                CFStringCreateWithCString(std::ptr::null(), c.as_ptr(), K_CF_STRING_ENCODING_UTF8)
            });
            let mut found = false;
            let count = CFArrayGetCount(windows);
            for idx in 0..count {
                let entry = CFArrayGetValueAtIndex(windows, idx);
                if entry.is_null() || CFGetTypeID(entry) != CFDictionaryGetTypeID() {
                    continue;
                }
                let layer = dict_i64(entry, "kCGWindowLayer").unwrap_or(-1);
                if layer != 0 {
                    continue;
                }
                let pid = dict_i64(entry, "kCGWindowOwnerPID").unwrap_or(own_pid);
                if pid == own_pid {
                    continue;
                }
                let alpha = dict_f64(entry, "kCGWindowAlpha").unwrap_or(1.0);
                if alpha <= 0.1 {
                    continue;
                }
                let Some(cf_bounds_key) = key_bounds else {
                    continue;
                };
                if cf_bounds_key.is_null() {
                    continue;
                }
                let bounds_val = CFDictionaryGetValue(entry, cf_bounds_key);
                if bounds_val.is_null() || CFGetTypeID(bounds_val) != CFDictionaryGetTypeID() {
                    continue;
                }
                let w = dict_f64(bounds_val, "Width").unwrap_or(0.0);
                let h = dict_f64(bounds_val, "Height").unwrap_or(0.0);
                let x = dict_f64(bounds_val, "X").unwrap_or(999.0);
                let y = dict_f64(bounds_val, "Y").unwrap_or(999.0);
                if x.abs() <= 2.0
                    && y.abs() <= 2.0
                    && w >= screen_w - 4.0
                    && h >= screen_h - 4.0
                {
                    found = true;
                    break;
                }
            }
            if let Some(cf_bounds_key) = key_bounds {
                if !cf_bounds_key.is_null() {
                    CFRelease(cf_bounds_key);
                }
            }
            CFRelease(windows);
            found
        }
    }

    pub fn is_locked_or_asleep() -> bool {
        unsafe {
            let desk = OpenInputDesktop(0, 0, DESKTOP_READOBJECTS);
            if desk.is_null() {
                return true;
            }
            CloseDesktop(desk);

            let mut screensaver_running: i32 = 0;
            let ok = SystemParametersInfoW(
                SPI_GETSCREENSAVERRUNNING,
                0,
                (&mut screensaver_running as *mut i32).cast::<c_void>(),
                0,
            );
            ok != 0 && screensaver_running != 0
        }
    }
}

pub fn is_screen_locked_or_asleep() -> bool {
    #[cfg(target_os = "macos")]
    {
        macos_probe::is_locked_or_asleep()
    }
    #[cfg(target_os = "windows")]
    {
        windows_probe::is_locked_or_asleep()
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        false
    }
}

pub fn is_fullscreen_app_active() -> bool {
    #[cfg(target_os = "macos")]
    {
        macos_probe::is_other_app_fullscreen()
    }
    #[cfg(not(target_os = "macos"))]
    {
        false
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ScreenAction {
    None,
    PauseAt(DateTime<Utc>),
    Resume(Vec<String>),
    ExciseSleepGap { sleep_start: DateTime<Utc> },
}

#[derive(Debug)]
pub struct ScreenMonitorTracker {
    was_locked: bool,
    last_tick: DateTime<Utc>,
    paused_ids: Vec<String>,
}

const SLEEP_GAP_THRESHOLD_SEC: i64 = 15;

impl ScreenMonitorTracker {
    pub fn new(initial_now: DateTime<Utc>, initial_locked: bool) -> Self {
        Self {
            was_locked: initial_locked,
            last_tick: initial_now,
            paused_ids: Vec::new(),
        }
    }

    pub fn record_paused(&mut self, ids: Vec<String>) {
        if !ids.is_empty() {
            self.paused_ids = ids;
        }
    }

    pub fn step(&mut self, now: DateTime<Utc>, is_locked: bool) -> ScreenAction {
        let wall_delta = (now - self.last_tick).num_seconds();
        if !self.was_locked && wall_delta > SLEEP_GAP_THRESHOLD_SEC {
            let sleep_start = self.last_tick;
            self.last_tick = now;
            self.was_locked = is_locked;
            if is_locked {
                return ScreenAction::PauseAt(sleep_start);
            }
            return ScreenAction::ExciseSleepGap { sleep_start };
        }

        if !self.was_locked && is_locked {
            self.was_locked = true;
            self.last_tick = now;
            return ScreenAction::PauseAt(now);
        }

        if self.was_locked && !is_locked {
            self.was_locked = false;
            self.last_tick = now;
            if self.paused_ids.is_empty() {
                return ScreenAction::None;
            }
            let ids = std::mem::take(&mut self.paused_ids);
            return ScreenAction::Resume(ids);
        }

        self.last_tick = now;
        ScreenAction::None
    }
}

pub fn spawn_screen_state_monitor(
    db: Arc<Mutex<crate::Database>>,
    app: AppHandle,
    stop_flag: Arc<AtomicBool>,
) {
    std::thread::spawn(move || {
        let mut tracker = ScreenMonitorTracker::new(Utc::now(), is_screen_locked_or_asleep());
        while !stop_flag.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_secs(2));
            if stop_flag.load(Ordering::Relaxed) {
                break;
            }
            let now = Utc::now();
            let locked = is_screen_locked_or_asleep();
            match tracker.step(now, locked) {
                ScreenAction::None => {}
                ScreenAction::PauseAt(at) => {
                    if let Ok(guard) = db.lock() {
                        if let Ok(paused_ids) = guard.pause_running_focus_at(at) {
                            if !paused_ids.is_empty() {
                                tracker.record_paused(paused_ids);
                                crate::emit_tasks_updated(&app);
                            }
                        }
                    }
                }
                ScreenAction::Resume(ids) => {
                    if let Ok(guard) = db.lock() {
                        if let Ok(resumed) = guard.resume_focus_after_screen_unlock(&ids) {
                            if !resumed.is_empty() {
                                crate::emit_tasks_updated(&app);
                            }
                        }
                    }
                }
                ScreenAction::ExciseSleepGap { sleep_start } => {
                    if let Ok(guard) = db.lock() {
                        if let Ok(paused_ids) = guard.pause_running_focus_at(sleep_start) {
                            if !paused_ids.is_empty() {
                                let _ = guard.resume_focus_after_screen_unlock(&paused_ids);
                                crate::emit_tasks_updated(&app);
                            }
                        }
                    }
                }
            }
        }
        let _ = app.try_state::<DbState>();
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    #[test]
    fn screen_monitor_pauses_on_lock_and_resumes_on_unlock() {
        let t0 = Utc::now();
        let mut tracker = ScreenMonitorTracker::new(t0, false);

        assert_eq!(
            tracker.step(t0 + Duration::seconds(2), false),
            ScreenAction::None
        );

        let lock_at = t0 + Duration::seconds(4);
        assert_eq!(tracker.step(lock_at, true), ScreenAction::PauseAt(lock_at));
        tracker.record_paused(vec!["task-1".to_string(), "task-2".to_string()]);

        // Remains locked across ticks
        assert_eq!(
            tracker.step(lock_at + Duration::seconds(60), true),
            ScreenAction::None
        );

        // Unlocks
        let unlock_at = lock_at + Duration::seconds(62);
        assert_eq!(
            tracker.step(unlock_at, false),
            ScreenAction::Resume(vec!["task-1".to_string(), "task-2".to_string()])
        );

        // Next unlock cycle without new paused IDs does nothing
        assert_eq!(
            tracker.step(unlock_at + Duration::seconds(2), true),
            ScreenAction::PauseAt(unlock_at + Duration::seconds(2))
        );
        assert_eq!(
            tracker.step(unlock_at + Duration::seconds(4), false),
            ScreenAction::None
        );
    }

    #[test]
    fn screen_monitor_excises_wall_clock_sleep_gap() {
        let t0 = Utc::now();
        let mut tracker = ScreenMonitorTracker::new(t0, false);

        // Woke directly to unlocked desktop after 30 minutes of sleep
        let t_wake = t0 + Duration::minutes(30);
        assert_eq!(
            tracker.step(t_wake, false),
            ScreenAction::ExciseSleepGap { sleep_start: t0 }
        );

        // Woke to lock screen after 30 minutes of sleep
        let t1 = t_wake + Duration::seconds(2);
        assert_eq!(tracker.step(t1, false), ScreenAction::None);
        let t_wake_locked = t1 + Duration::minutes(30);
        assert_eq!(
            tracker.step(t_wake_locked, true),
            ScreenAction::PauseAt(t1)
        );
        tracker.record_paused(vec!["task-sleep".to_string()]);
        assert_eq!(
            tracker.step(t_wake_locked + Duration::seconds(10), false),
            ScreenAction::Resume(vec!["task-sleep".to_string()])
        );
    }
}
