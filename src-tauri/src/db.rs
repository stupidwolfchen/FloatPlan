use crate::source_window::SourceWindowMeta;
use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, NaiveDateTime, TimeZone, Utc, Weekday};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Subtask {
    pub id: String,
    pub task_id: String,
    pub title: String,
    pub completed: bool,
    pub sort_order: i64,
    pub created_at: String,
}


const CN_HOLIDAYS_2026_2027: &[&str] = &[
    "2026-01-01", "2026-01-02", "2026-01-03",
    "2026-02-15", "2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19",
    "2026-02-20", "2026-02-21", "2026-02-22", "2026-02-23",
    "2026-04-04", "2026-04-05", "2026-04-06",
    "2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04", "2026-05-05",
    "2026-06-19", "2026-06-20", "2026-06-21",
    "2026-09-25", "2026-09-26", "2026-09-27",
    "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06", "2026-10-07",
    "2027-01-01", "2027-01-02", "2027-01-03",
    "2027-02-05", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-02-10", "2027-02-11",
    "2027-04-03", "2027-04-04", "2027-04-05",
    "2027-05-01", "2027-05-02", "2027-05-03", "2027-05-04", "2027-05-05",
    "2027-06-09", "2027-06-10", "2027-06-11",
    "2027-09-15",
    "2027-10-01", "2027-10-02", "2027-10-03", "2027-10-04", "2027-10-05", "2027-10-06", "2027-10-07",
];

const CN_MAKEUP_WORKDAYS_2026_2027: &[&str] = &[
    "2026-01-04", "2026-02-14", "2026-02-28", "2026-05-09", "2026-09-20", "2026-10-10",
    "2027-01-31", "2027-02-14", "2027-04-24", "2027-05-08", "2027-09-26", "2027-10-09",
];

fn is_cn_holiday(date: NaiveDate) -> bool {
    let key = date.format("%Y-%m-%d").to_string();
    CN_HOLIDAYS_2026_2027.contains(&key.as_str())
}

fn is_cn_makeup_workday(date: NaiveDate) -> bool {
    let key = date.format("%Y-%m-%d").to_string();
    CN_MAKEUP_WORKDAYS_2026_2027.contains(&key.as_str())
}

fn is_workday(date: NaiveDate, respect_cn_holidays: bool) -> bool {
    if respect_cn_holidays {
        if is_cn_makeup_workday(date) {
            return true;
        }
        if is_cn_holiday(date) {
            return false;
        }
    }
    !matches!(date.weekday(), Weekday::Sat | Weekday::Sun)
}

fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => if is_leap_year(year) { 29 } else { 28 },
        _ => 30,
    }
}

fn add_months_clamped(year: i32, month: u32, anchor_day: u32, delta_months: i32) -> Option<NaiveDate> {
    let zero_idx = year * 12 + (month as i32 - 1) + delta_months;
    let target_year = zero_idx.div_euclid(12);
    let target_month = (zero_idx.rem_euclid(12) + 1) as u32;
    let max_day = days_in_month(target_year, target_month);
    let clamped_day = anchor_day.clamp(1, max_day);
    NaiveDate::from_ymd_opt(target_year, target_month, clamped_day)
}

fn parse_custom_interval_days(rule: &str) -> Option<u32> {
    let rest = rule.strip_prefix("every:")?.strip_suffix('d')?;
    let n = rest.parse::<u32>().ok()?;
    if (1..=365).contains(&n) {
        Some(n)
    } else {
        None
    }
}

fn normalize_recurrence(raw: Option<&str>) -> Option<String> {
    let normalized = raw?.trim().to_ascii_lowercase();
    match normalized.as_str() {
        "daily" => Some("daily".to_string()),
        "weekdays" => Some("weekdays".to_string()),
        "weekly" => Some("weekly".to_string()),
        "biweekly" => Some("biweekly".to_string()),
        "monthly" => Some("monthly".to_string()),
        other => {
            let n = parse_custom_interval_days(other)?;
            match n {
                1 => Some("daily".to_string()),
                7 => Some("weekly".to_string()),
                14 => Some("biweekly".to_string()),
                v => Some(format!("every:{v}d")),
            }
        }
    }
}

fn next_recurrence_date(
    scheduled_date: &str,
    rule: &str,
    today_date: &str,
    respect_cn_holidays: bool,
) -> Option<String> {
    let base_str = if today_date > scheduled_date {
        today_date
    } else {
        scheduled_date
    };
    let base = NaiveDate::parse_from_str(base_str, "%Y-%m-%d").ok()?;
    let scheduled = NaiveDate::parse_from_str(scheduled_date, "%Y-%m-%d").ok();
    let mut date = base;
    match rule {
        "daily" => {
            date += Duration::days(1);
        }
        "weekdays" => {
            date += Duration::days(1);
            while !is_workday(date, respect_cn_holidays) {
                date += Duration::days(1);
            }
        }
        "weekly" => {
            if let Some(sched) = scheduled {
                let target_wd = sched.weekday().num_days_from_monday() as i64;
                let base_wd = date.weekday().num_days_from_monday() as i64;
                let raw_delta = (target_wd - base_wd + 7) % 7;
                let delta = if raw_delta == 0 { 7 } else { raw_delta };
                date += Duration::days(delta);
            } else {
                date += Duration::days(7);
            }
        }
        "biweekly" => {
            if let Some(mut next) = scheduled {
                next += Duration::days(14);
                while next <= base {
                    next += Duration::days(14);
                }
                date = next;
            } else {
                date += Duration::days(14);
            }
        }
        "monthly" => {
            let anchor = scheduled.unwrap_or(base);
            let mut offset = 1i32;
            let mut candidate = add_months_clamped(anchor.year(), anchor.month(), anchor.day(), offset)?;
            while candidate <= base && offset < 240 {
                offset += 1;
                candidate = add_months_clamped(anchor.year(), anchor.month(), anchor.day(), offset)?;
            }
            date = candidate;
        }
        other => {
            let n = parse_custom_interval_days(other)?;
            date += Duration::days(n as i64);
        }
    }
    Some(date.format("%Y-%m-%d").to_string())
}

fn logical_date_for_local_dt(dt: DateTime<Local>, rollover_hour: u32) -> String {
    let adjusted = dt - Duration::hours(rollover_hour as i64);
    adjusted.date_naive().format("%Y-%m-%d").to_string()
}

fn logical_today_for_rollover(rollover_hour: u32) -> String {
    logical_date_for_local_dt(Local::now(), rollover_hour)
}

fn logical_day_start_utc(logical_date: &str, rollover_hour: u32) -> Option<DateTime<Utc>> {
    let date = NaiveDate::parse_from_str(logical_date, "%Y-%m-%d").ok()?;
    let naive = date.and_hms_opt(rollover_hour.clamp(0, 6), 0, 0)?;
    let local_dt = Local
        .from_local_datetime(&naive)
        .earliest()
        .or_else(|| Local.from_local_datetime(&naive).latest())?;
    Some(local_dt.with_timezone(&Utc))
}

fn shift_rfc3339_by_days(ts: Option<&str>, delta_days: i64) -> Option<String> {
    let raw = ts?;
    let parsed = DateTime::parse_from_rfc3339(raw).ok()?;
    let orig_local = parsed.with_timezone(&Local);
    let target_naive_date = orig_local.date_naive() + Duration::days(delta_days);
    let target_naive_dt = NaiveDateTime::new(target_naive_date, orig_local.time());
    let shifted_local = Local
        .from_local_datetime(&target_naive_dt)
        .earliest()
        .or_else(|| Local.from_local_datetime(&target_naive_dt).latest())
        .unwrap_or_else(|| orig_local + Duration::days(delta_days));
    Some(shifted_local.with_timezone(&Utc).to_rfc3339())
}

fn shift_task_timestamps_to_date(
    start_at: Option<&str>,
    due_at: Option<&str>,
    base_scheduled_date: &str,
    target_date: &str,
) -> (Option<String>, Option<String>) {
    let target = match NaiveDate::parse_from_str(target_date, "%Y-%m-%d") {
        Ok(d) => d,
        Err(_) => {
            return (
                start_at.map(|s| s.to_string()),
                due_at.map(|s| s.to_string()),
            )
        }
    };
    let anchor_date = start_at
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.with_timezone(&Local).date_naive())
        .or_else(|| NaiveDate::parse_from_str(base_scheduled_date, "%Y-%m-%d").ok())
        .unwrap_or(target);
    let delta_days = (target - anchor_date).num_days();
    (
        shift_rfc3339_by_days(start_at, delta_days),
        shift_rfc3339_by_days(due_at, delta_days),
    )
}

fn default_focus_state() -> String {
    "focusing".to_string()
}

pub fn normalize_tags(raw: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = Vec::<String>::new();
    for item in raw {
        let stripped = item.trim().trim_start_matches('#').trim();
        if stripped.is_empty() {
            continue;
        }
        let lower = stripped.to_lowercase();
        if !seen.contains(&lower) {
            seen.push(lower);
            out.push(stripped.to_string());
        }
    }
    out
}

fn tags_to_json(raw: &[String]) -> String {
    let normalized = normalize_tags(raw);
    serde_json::to_string(&normalized).unwrap_or_else(|_| "[]".to_string())
}

fn tags_from_json(raw: Option<String>) -> Vec<String> {
    let Some(json) = raw else {
        return Vec::new();
    };
    let parsed: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
    normalize_tags(&parsed)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub priority: String,
    pub estimated_min: Option<i64>,
    #[serde(default)]
    pub start_at: Option<String>,
    pub due_at: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub scheduled_date: String,
    #[serde(default)]
    pub recurrence: Option<String>,
    pub status: String,
    pub is_focused: bool,
    pub focus_started_at: Option<String>,
    #[serde(default = "default_focus_state")]
    pub focus_state: String,
    #[serde(default)]
    pub attention_message: Option<String>,
    #[serde(default)]
    pub source_app: Option<String>,
    #[serde(default)]
    pub source_bundle_id: Option<String>,
    #[serde(default)]
    pub source_window_title: Option<String>,
    #[serde(default)]
    pub source_pid: Option<i64>,
    #[serde(default)]
    pub source_cwd: Option<String>,
    pub actual_sec: i64,
    pub manual_order: i64,
    pub created_at: String,
    pub updated_at: String,
    pub completed_at: Option<String>,
    pub deleted_at: Option<String>,
    pub subtasks: Vec<Subtask>,
}

const TASK_SELECT_COLS: &str = "id, title, priority, estimated_min, start_at, due_at, notes, scheduled_date, status, is_focused, focus_started_at, COALESCE(focus_state, 'focusing'), attention_message, source_app, source_bundle_id, source_window_title, source_pid, source_cwd, actual_sec, manual_order, created_at, updated_at, completed_at, deleted_at, recurrence, COALESCE(tags, '[]')";

fn task_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let raw_tags: Option<String> = row.get(25)?;
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        priority: row.get(2)?,
        estimated_min: row.get(3)?,
        start_at: row.get(4)?,
        due_at: row.get(5)?,
        notes: row.get(6)?,
        tags: tags_from_json(raw_tags),
        scheduled_date: row.get(7)?,
        status: row.get(8)?,
        is_focused: row.get::<_, i64>(9)? != 0,
        focus_started_at: row.get(10)?,
        focus_state: row.get(11)?,
        attention_message: row.get(12)?,
        source_app: row.get(13)?,
        source_bundle_id: row.get(14)?,
        source_window_title: row.get(15)?,
        source_pid: row.get(16)?,
        source_cwd: row.get(17)?,
        actual_sec: row.get(18)?,
        manual_order: row.get(19)?,
        created_at: row.get(20)?,
        updated_at: row.get(21)?,
        completed_at: row.get(22)?,
        deleted_at: row.get(23)?,
        recurrence: row.get(24)?,
        subtasks: Vec::new(),
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuietTimeRange {
    pub start_time: String,
    pub end_time: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PeriodicReminder {
    pub id: String,
    pub title: String,
    pub interval_min: i64,
    pub start_time: String,
    pub end_time: String,
    pub weekdays_only: bool,
    pub enabled: bool,
    #[serde(default)]
    pub quiet_ranges: Vec<QuietTimeRange>,
}

pub fn default_periodic_reminders() -> Vec<PeriodicReminder> {
    vec![PeriodicReminder {
        id: "rest-default".to_string(),
        title: "久坐休息，起来活动一下".to_string(),
        interval_min: 60,
        start_time: "09:00".to_string(),
        end_time: "18:00".to_string(),
        weekdays_only: true,
        enabled: true,
        quiet_ranges: vec![QuietTimeRange {
            start_time: "12:00".to_string(),
            end_time: "13:30".to_string(),
        }],
    }]
}

fn default_shortcut_quick_capture() -> String {
    "Alt+N".to_string()
}

fn default_shortcut_toggle_mode() -> String {
    "Alt+M".to_string()
}

fn default_drawer_dock_edge() -> String {
    "right".to_string()
}

fn default_drawer_y_ratio() -> f64 {
    0.42
}

fn default_capsule_size() -> String {
    "standard".to_string()
}

fn default_reminder_position() -> String {
    "top-right".to_string()
}

fn default_capsule_opacity() -> f64 {
    0.84
}

fn default_language() -> String {
    "auto".to_string()
}

fn default_true() -> bool {
    true
}

fn default_edge_peek_interval() -> u32 {
    15
}

fn default_ai_api_port() -> u16 {
    21740
}

fn default_capsule_dock_edge() -> String {
    "none".to_string()
}

pub fn generate_ai_api_token() -> String {
    Uuid::new_v4().simple().to_string()
}

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Ok(Some(Option::<T>::deserialize(deserializer)?))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub opacity: f64,
    pub daily_capacity_min: i64,
    pub rollover_hour: i64,
    pub sort_mode: String,
    pub show_capsule_timer: bool,
    pub sound_enabled: bool,
    pub autostart_enabled: bool,
    pub window_mode: String,
    #[serde(default = "default_periodic_reminders")]
    pub periodic_reminders: Vec<PeriodicReminder>,
    #[serde(default = "default_shortcut_quick_capture")]
    pub shortcut_quick_capture: String,
    #[serde(default = "default_shortcut_toggle_mode")]
    pub shortcut_toggle_mode: String,
    #[serde(default = "default_drawer_dock_edge")]
    pub drawer_dock_edge: String,
    #[serde(default = "default_drawer_y_ratio")]
    pub drawer_y_ratio: f64,
    #[serde(default)]
    pub drawer_pinned: bool,
    #[serde(default = "default_true")]
    pub drawer_hover_open: bool,
    #[serde(default)]
    pub ear_focus_strip_pinned: bool,
    #[serde(default)]
    pub reminders_muted: bool,
    #[serde(default)]
    pub reminders_muted_until: Option<String>,
    pub panel_x: Option<i32>,
    pub panel_y: Option<i32>,
    #[serde(default)]
    pub panel_width: Option<u32>,
    #[serde(default)]
    pub panel_height: Option<u32>,
    #[serde(default)]
    pub drawer_custom_height: Option<u32>,
    pub capsule_x: Option<i32>,
    pub capsule_y: Option<i32>,
    #[serde(default = "default_capsule_opacity")]
    pub capsule_opacity: f64,
    #[serde(default = "default_capsule_size")]
    pub capsule_size: String,
    #[serde(default = "default_true")]
    pub capsule_show_over_fullscreen: bool,
    #[serde(default = "default_true")]
    pub capsule_auto_hide: bool,
    #[serde(default = "default_true")]
    pub capsule_edge_peek: bool,
    #[serde(default = "default_edge_peek_interval")]
    pub capsule_edge_peek_interval_min: u32,
    #[serde(default = "default_capsule_dock_edge")]
    pub capsule_dock_edge: String,
    #[serde(default = "default_reminder_position")]
    pub reminder_position: String,
    #[serde(default)]
    pub reminder_x: Option<i32>,
    #[serde(default)]
    pub reminder_y: Option<i32>,
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default)]
    pub respect_cn_holidays: bool,
    #[serde(default = "default_true")]
    pub ai_api_enabled: bool,
    #[serde(default = "default_ai_api_port")]
    pub ai_api_port: u16,
    #[serde(default)]
    pub ai_api_token: String,
    #[serde(default = "default_true")]
    pub auto_complete_on_subtasks_done: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            opacity: 0.96,
            daily_capacity_min: 480,
            rollover_hour: 4,
            sort_mode: "smart".to_string(),
            show_capsule_timer: false,
            sound_enabled: true,
            autostart_enabled: false,
            window_mode: "panel".to_string(),
            periodic_reminders: default_periodic_reminders(),
            shortcut_quick_capture: default_shortcut_quick_capture(),
            shortcut_toggle_mode: default_shortcut_toggle_mode(),
            drawer_dock_edge: default_drawer_dock_edge(),
            drawer_y_ratio: default_drawer_y_ratio(),
            drawer_pinned: false,
            drawer_hover_open: true,
            ear_focus_strip_pinned: false,
            reminders_muted: false,
            reminders_muted_until: None,
            panel_x: None,
            panel_y: None,
            panel_width: None,
            panel_height: None,
            drawer_custom_height: None,
            capsule_x: None,
            capsule_y: None,
            capsule_opacity: default_capsule_opacity(),
            capsule_size: default_capsule_size(),
            capsule_show_over_fullscreen: true,
            capsule_auto_hide: true,
            capsule_edge_peek: true,
            capsule_edge_peek_interval_min: 15,
            capsule_dock_edge: default_capsule_dock_edge(),
            reminder_position: default_reminder_position(),
            reminder_x: None,
            reminder_y: None,
            language: default_language(),
            respect_cn_holidays: false,
            ai_api_enabled: true,
            ai_api_port: default_ai_api_port(),
            ai_api_token: String::new(),
            auto_complete_on_subtasks_done: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupStatus {
    pub db_ok: bool,
    pub db_path: String,
    pub last_backup_at: Option<String>,
    pub backup_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSnapshot {
    pub logical_today: String,
    pub today_tasks: Vec<Task>,
    #[serde(default)]
    pub inbox_tasks: Vec<Task>,
    pub rollover_tasks: Vec<Task>,
    pub upcoming_tasks: Vec<Task>,
    pub today_focused_sec: i64,
    pub settings: Settings,
    pub backup_status: BackupStatus,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskFilter {
    pub date: Option<String>,
    pub status: Option<String>,
    pub priority: Option<String>,
    pub query: Option<String>,
    #[serde(default)]
    pub include_deleted: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTaskInput {
    pub title: String,
    pub priority: Option<String>,
    pub estimated_min: Option<i64>,
    #[serde(default)]
    pub start_at: Option<String>,
    pub due_at: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub scheduled_date: String,
    #[serde(default)]
    pub recurrence: Option<String>,
    #[serde(default)]
    pub source_app: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskInput {
    pub id: String,
    pub title: Option<String>,
    pub priority: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub estimated_min: Option<Option<i64>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub start_at: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub due_at: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub notes: Option<Option<String>>,
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    pub scheduled_date: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub recurrence: Option<Option<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyFocusLog {
    pub logical_date: String,
    pub focused_sec: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportPayload {
    pub version: u32,
    pub exported_at: String,
    pub settings: Settings,
    pub tasks: Vec<Task>,
    #[serde(default)]
    pub daily_focus_logs: Vec<DailyFocusLog>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub appearance_prefs: Option<serde_json::Value>,
}

pub struct Database {
    conn: Connection,
    db_path: PathBuf,
    backup_dir: Option<PathBuf>,
}

impl Database {
    pub fn open(app_data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(app_data_dir).map_err(|e| format!("create app data dir: {e}"))?;
        let db_path = app_data_dir.join("floating-todo.db");
        let backup_dir = app_data_dir.join("backups");
        fs::create_dir_all(&backup_dir).map_err(|e| format!("create backup dir: {e}"))?;

        let conn = Connection::open(&db_path).map_err(|e| format!("open sqlite: {e}"))?;
        let mut db = Self {
            conn,
            db_path,
            backup_dir: Some(backup_dir),
        };
        db.init_schema()?;
        Ok(db)
    }

    #[cfg(test)]
    pub fn open_in_memory(backup_dir: Option<PathBuf>) -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| format!("open memory sqlite: {e}"))?;
        let mut db = Self {
            conn,
            db_path: PathBuf::from(":memory:"),
            backup_dir,
        };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&mut self) -> Result<(), String> {
        self.conn
            .execute_batch(
                "
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = NORMAL;
                PRAGMA busy_timeout = 5000;
                PRAGMA foreign_keys = ON;

                CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    priority TEXT NOT NULL DEFAULT 'P1',
                    estimated_min INTEGER,
                    start_at TEXT,
                    due_at TEXT,
                    notes TEXT,
                    scheduled_date TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    is_focused INTEGER NOT NULL DEFAULT 0,
                    focus_started_at TEXT,
                    focus_state TEXT NOT NULL DEFAULT 'focusing',
                    attention_message TEXT,
                    source_app TEXT,
                    source_bundle_id TEXT,
                    source_window_title TEXT,
                    source_pid INTEGER,
                    source_cwd TEXT,
                    actual_sec INTEGER NOT NULL DEFAULT 0,
                    manual_order INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    completed_at TEXT,
                    deleted_at TEXT
                );

                CREATE INDEX IF NOT EXISTS idx_tasks_scheduled_date ON tasks(scheduled_date);
                CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

                CREATE TABLE IF NOT EXISTS subtasks (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    completed INTEGER NOT NULL DEFAULT 0,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON subtasks(task_id);

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS daily_focus_logs (
                    logical_date TEXT PRIMARY KEY,
                    focused_sec INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                );
                ",
            )
            .map_err(|e| format!("init schema: {e}"))?;

        self.ensure_task_column("start_at", "TEXT")?;
        self.ensure_task_column("notes", "TEXT")?;
        self.ensure_task_column("focus_state", "TEXT NOT NULL DEFAULT 'focusing'")?;
        self.ensure_task_column("attention_message", "TEXT")?;
        self.ensure_task_column("source_app", "TEXT")?;
        self.ensure_task_column("source_bundle_id", "TEXT")?;
        self.ensure_task_column("source_window_title", "TEXT")?;
        self.ensure_task_column("source_pid", "INTEGER")?;
        self.ensure_task_column("source_cwd", "TEXT")?;
        self.ensure_task_column("recurrence", "TEXT")?;
        self.ensure_task_column("tags", "TEXT NOT NULL DEFAULT '[]'")?;

        floatplan_core::storage::apply_route_b_pragmas(&self.conn)
            .map_err(|e| format!("apply route b pragmas: {e}"))?;
        floatplan_core::storage::ensure_route_b_indexes(&self.conn)
            .map_err(|e| format!("ensure route b indexes: {e}"))?;

        self.migrate_panel_opacity_default()?;
        self.migrate_quick_capture_shortcut_v3()?;

        Ok(())
    }

    fn migrate_panel_opacity_default(&self) -> Result<(), String> {
        let migrated: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'panel_opacity_default_v2_migrated'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("read opacity migration flag: {e}"))?;
        if migrated.is_some() {
            return Ok(());
        }

        let raw_settings: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("read settings for opacity migration: {e}"))?;

        if let Some(json) = raw_settings {
            if let Ok(mut settings) = serde_json::from_str::<Settings>(&json) {
                if (settings.opacity - 0.92).abs() < 0.001 {
                    settings.opacity = 0.96;
                    let _ = self.save_settings(settings)?;
                }
            }
        }

        self.conn
            .execute(
                "INSERT INTO settings (key, value) VALUES ('panel_opacity_default_v2_migrated', '1') ON CONFLICT(key) DO UPDATE SET value = '1'",
                [],
            )
            .map_err(|e| format!("write opacity migration flag: {e}"))?;

        Ok(())
    }

    fn migrate_quick_capture_shortcut_v3(&self) -> Result<(), String> {
        let migrated: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'shortcut_quick_capture_v3_migrated'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("read shortcut migration flag: {e}"))?;
        if migrated.is_some() {
            return Ok(());
        }

        let raw_settings: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("read settings for shortcut migration: {e}"))?;

        if let Some(json) = raw_settings {
            if let Ok(mut settings) = serde_json::from_str::<Settings>(&json) {
                if settings.shortcut_quick_capture.eq_ignore_ascii_case("Alt+Space") {
                    settings.shortcut_quick_capture = "Alt+N".to_string();
                    let _ = self.save_settings(settings)?;
                }
            }
        }

        self.conn
            .execute(
                "INSERT INTO settings (key, value) VALUES ('shortcut_quick_capture_v3_migrated', '1') ON CONFLICT(key) DO UPDATE SET value = '1'",
                [],
            )
            .map_err(|e| format!("write shortcut migration flag: {e}"))?;

        Ok(())
    }

    fn ensure_task_column(&self, column_name: &str, column_def: &str) -> Result<(), String> {
        let mut stmt = self
            .conn
            .prepare("PRAGMA table_info(tasks)")
            .map_err(|e| format!("pragma table_info(tasks): {e}"))?;
        let mut rows = stmt
            .query([])
            .map_err(|e| format!("query pragma table_info: {e}"))?;
        while let Some(row) = rows.next().map_err(|e| format!("next pragma row: {e}"))? {
            let name: String = row.get(1).map_err(|e| format!("read column name: {e}"))?;
            if name == column_name {
                return Ok(());
            }
        }
        drop(rows);
        drop(stmt);
        self.conn
            .execute(
                &format!("ALTER TABLE tasks ADD COLUMN {column_name} {column_def}"),
                [],
            )
            .map_err(|e| format!("migrate {column_name}: {e}"))?;
        Ok(())
    }

    pub fn run_startup_maintenance(&self) {
        let _ = self.purge_expired_trash();
        let _ = self.ensure_daily_backup();
    }

    fn purge_expired_trash(&self) -> Result<(), String> {
        let cutoff = (Utc::now() - Duration::days(30)).to_rfc3339();
        self.conn
            .execute(
                "DELETE FROM tasks WHERE deleted_at IS NOT NULL AND deleted_at < ?1",
                params![cutoff],
            )
            .map_err(|e| format!("purge trash: {e}"))?;
        Ok(())
    }

    pub fn ensure_daily_backup(&self) -> Result<(), String> {
        let Some(backup_dir) = &self.backup_dir else {
            return Ok(());
        };
        fs::create_dir_all(backup_dir).map_err(|e| format!("create backup dir: {e}"))?;
        let today = Local::now().format("%Y-%m-%d").to_string();
        let target = backup_dir.join(format!("floating-todo-{today}.db"));
        if !target.exists() && self.db_path.exists() {
            // Use SQLite VACUUM INTO to a temp file and rename atomically so interrupted snapshots
            // never leave a corrupted backup that blocks regeneration on the same day.
            let tmp_target = backup_dir.join(format!("floating-todo-{today}.db.tmp"));
            let _ = fs::remove_file(&tmp_target);
            let tmp_str = tmp_target.to_string_lossy().replace('\'', "''");
            if let Err(e) = self.conn.execute_batch(&format!("VACUUM INTO '{tmp_str}';")) {
                let _ = fs::remove_file(&tmp_target);
                return Err(format!("vacuum backup: {e}"));
            }
            if let Err(e) = fs::rename(&tmp_target, &target) {
                let _ = fs::remove_file(&tmp_target);
                return Err(format!("finalize backup rename: {e}"));
            }
        }
        self.prune_old_backups(backup_dir, 7)?;
        Ok(())
    }

    fn prune_old_backups(&self, backup_dir: &Path, keep: usize) -> Result<(), String> {
        let mut entries: Vec<PathBuf> = fs::read_dir(backup_dir)
            .map_err(|e| format!("read backup dir: {e}"))?
            .filter_map(|e| e.ok().map(|entry| entry.path()))
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with("floating-todo-") && n.ends_with(".db"))
                    .unwrap_or(false)
            })
            .collect();

        entries.sort();
        if entries.len() > keep {
            let remove_count = entries.len() - keep;
            for old_path in entries.into_iter().take(remove_count) {
                let _ = fs::remove_file(old_path);
            }
        }
        Ok(())
    }

    pub fn get_backup_status(&self) -> BackupStatus {
        let db_ok = self
            .conn
            .query_row("SELECT 1", [], |row| row.get::<_, i64>(0))
            .is_ok();

        let (last_backup_at, backup_count) = match &self.backup_dir {
            Some(dir) if dir.exists() => {
                let mut names: Vec<String> = fs::read_dir(dir)
                    .ok()
                    .into_iter()
                    .flatten()
                    .filter_map(|e| e.ok())
                    .filter_map(|e| e.file_name().into_string().ok())
                    .filter(|n| n.starts_with("floating-todo-") && n.ends_with(".db"))
                    .collect();
                names.sort();
                let count = names.len();
                let last = names.last().map(|name| {
                    name.trim_start_matches("floating-todo-")
                        .trim_end_matches(".db")
                        .to_string()
                });
                (last, count)
            }
            _ => (None, 0),
        };

        BackupStatus {
            db_ok,
            db_path: self.db_path.to_string_lossy().to_string(),
            last_backup_at,
            backup_count,
        }
    }

    pub fn get_snapshot(&self, logical_today: &str) -> Result<AppSnapshot, String> {
        let snapshot_sql = format!(
            "
                SELECT {TASK_SELECT_COLS}
                FROM tasks
                WHERE deleted_at IS NULL
                  AND (
                    (scheduled_date = ?1 AND status != 'abandoned')
                    OR (scheduled_date != '' AND scheduled_date < ?1 AND status = 'pending')
                  )
                ORDER BY manual_order ASC, created_at ASC
            "
        );
        let mut stmt = self
            .conn
            .prepare_cached(&snapshot_sql)
            .map_err(|e| format!("prepare snapshot: {e}"))?;

        let rows = stmt
            .query_map(params![logical_today], task_from_row)
            .map_err(|e| format!("query snapshot: {e}"))?;

        let mut today_tasks = Vec::new();
        let mut rollover_tasks = Vec::new();

        for task_res in rows {
            let task = task_res.map_err(|e| format!("read task row: {e}"))?;
            let is_ongoing_cross_day = task
                .due_at
                .as_deref()
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.with_timezone(&Local).format("%Y-%m-%d").to_string() >= logical_today.to_string())
                .unwrap_or(false);

            if task.scheduled_date == logical_today || (task.status == "pending" && is_ongoing_cross_day) {
                today_tasks.push(task);
            } else {
                rollover_tasks.push(task);
            }
        }

        let inbox_sql = format!(
            "
                SELECT {TASK_SELECT_COLS}
                FROM tasks
                WHERE deleted_at IS NULL
                  AND scheduled_date = ''
                  AND status = 'pending'
                ORDER BY manual_order ASC, created_at ASC
            "
        );
        let mut inbox_stmt = self
            .conn
            .prepare_cached(&inbox_sql)
            .map_err(|e| format!("prepare inbox: {e}"))?;
        let inbox_rows = inbox_stmt
            .query_map([], task_from_row)
            .map_err(|e| format!("query inbox: {e}"))?;
        let mut inbox_tasks = Vec::new();
        for task_res in inbox_rows {
            inbox_tasks.push(task_res.map_err(|e| format!("read inbox row: {e}"))?);
        }

        let upcoming_end = NaiveDate::parse_from_str(logical_today, "%Y-%m-%d")
            .map(|d| (d + Duration::days(7)).format("%Y-%m-%d").to_string())
            .unwrap_or_else(|_| logical_today.to_string());
        let upcoming_sql = format!(
            "
                SELECT {TASK_SELECT_COLS}
                FROM tasks
                WHERE deleted_at IS NULL
                  AND status = 'pending'
                  AND scheduled_date > ?1
                  AND scheduled_date <= ?2
                ORDER BY scheduled_date ASC, manual_order ASC, created_at ASC
            "
        );
        let mut upcoming_stmt = self
            .conn
            .prepare_cached(&upcoming_sql)
            .map_err(|e| format!("prepare upcoming: {e}"))?;
        let upcoming_rows = upcoming_stmt
            .query_map(params![logical_today, upcoming_end], task_from_row)
            .map_err(|e| format!("query upcoming: {e}"))?;
        let mut upcoming_tasks = Vec::new();
        for task_res in upcoming_rows {
            upcoming_tasks.push(task_res.map_err(|e| format!("read upcoming row: {e}"))?);
        }

        // Route B T1.1: Targeted subtask loading strictly for returned task IDs (zero full-table scan)
        let task_ids: Vec<&str> = today_tasks
            .iter()
            .chain(inbox_tasks.iter())
            .chain(rollover_tasks.iter())
            .chain(upcoming_tasks.iter())
            .map(|t| t.id.as_str())
            .collect();
        let mut targeted_subtasks = floatplan_core::storage::load_subtasks_for_task_ids(&self.conn, &task_ids)
            .map_err(|e| format!("load targeted subtasks: {e}"))?;
        let attach_subs = |tasks: &mut Vec<Task>, map: &mut HashMap<String, Vec<floatplan_core::storage::CoreSubtask>>| {
            for task in tasks.iter_mut() {
                if let Some(subs) = map.remove(&task.id) {
                    task.subtasks = subs
                        .into_iter()
                        .map(|s| Subtask {
                            id: s.id,
                            task_id: s.task_id,
                            title: s.title,
                            completed: s.completed,
                            sort_order: s.sort_order,
                            created_at: s.created_at,
                        })
                        .collect();
                }
            }
        };
        attach_subs(&mut today_tasks, &mut targeted_subtasks);
        attach_subs(&mut inbox_tasks, &mut targeted_subtasks);
        attach_subs(&mut rollover_tasks, &mut targeted_subtasks);
        attach_subs(&mut upcoming_tasks, &mut targeted_subtasks);

        let today_focused_sec = self.get_daily_focused_sec(logical_today);
        let settings = self.get_settings()?;
        let backup_status = self.get_backup_status();

        Ok(AppSnapshot {
            logical_today: logical_today.to_string(),
            today_tasks,
            inbox_tasks,
            rollover_tasks,
            upcoming_tasks,
            today_focused_sec,
            settings,
            backup_status,
        })
    }

    fn load_subtasks_map(&self) -> Result<HashMap<String, Vec<Subtask>>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "
                SELECT id, task_id, title, completed, sort_order, created_at
                FROM subtasks
                ORDER BY sort_order ASC, created_at ASC
                ",
            )
            .map_err(|e| format!("prepare subtasks: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                Ok(Subtask {
                    id: row.get(0)?,
                    task_id: row.get(1)?,
                    title: row.get(2)?,
                    completed: row.get::<_, i64>(3)? != 0,
                    sort_order: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|e| format!("query subtasks: {e}"))?;

        let mut map: HashMap<String, Vec<Subtask>> = HashMap::new();
        for sub_res in rows {
            let sub = sub_res.map_err(|e| format!("read subtask: {e}"))?;
            map.entry(sub.task_id.clone()).or_default().push(sub);
        }
        Ok(map)
    }

    pub fn list_tasks_filtered(&self, filter: &TaskFilter) -> Result<Vec<Task>, String> {
        let sql = if filter.include_deleted {
            format!(
                "SELECT {TASK_SELECT_COLS} FROM tasks ORDER BY manual_order ASC, created_at ASC"
            )
        } else {
            format!(
                "SELECT {TASK_SELECT_COLS} FROM tasks WHERE deleted_at IS NULL ORDER BY manual_order ASC, created_at ASC"
            )
        };

        let mut stmt = self
            .conn
            .prepare_cached(&sql)
            .map_err(|e| format!("prepare list tasks: {e}"))?;

        let rows = stmt
            .query_map([], task_from_row)
            .map_err(|e| format!("query list tasks: {e}"))?;

        let date_filter = filter
            .date
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let status_filter = filter
            .status
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let priority_filter = filter
            .priority
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let query_filter = filter
            .query
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase);

        let mut tasks = Vec::new();
        for row in rows {
            let task = row.map_err(|e| format!("read task row: {e}"))?;
            if let Some(d) = date_filter {
                if task.scheduled_date != d {
                    continue;
                }
            }
            if let Some(s) = status_filter {
                if !task.status.eq_ignore_ascii_case(s) {
                    continue;
                }
            }
            if let Some(p) = priority_filter {
                if !task.priority.eq_ignore_ascii_case(p) {
                    continue;
                }
            }
            if let Some(ref q) = query_filter {
                if !task.title.to_lowercase().contains(q) {
                    continue;
                }
            }
            tasks.push(task);
        }

        // Route B T1.1: Targeted subtask loading strictly for matched task IDs
        if !tasks.is_empty() {
            let task_ids: Vec<&str> = tasks.iter().map(|t| t.id.as_str()).collect();
            let mut targeted_subtasks =
                floatplan_core::storage::load_subtasks_for_task_ids(&self.conn, &task_ids)
                    .map_err(|e| format!("load filtered subtasks: {e}"))?;
            for task in tasks.iter_mut() {
                if let Some(subs) = targeted_subtasks.remove(&task.id) {
                    task.subtasks = subs
                        .into_iter()
                        .map(|s| Subtask {
                            id: s.id,
                            task_id: s.task_id,
                            title: s.title,
                            completed: s.completed,
                            sort_order: s.sort_order,
                            created_at: s.created_at,
                        })
                        .collect();
                }
            }
        }

        Ok(tasks)
    }

    pub fn get_task_by_id(&self, id: &str) -> Result<Task, String> {
        let sql = format!("SELECT {TASK_SELECT_COLS} FROM tasks WHERE id = ?1");
        let mut task = self
            .conn
            .query_row(&sql, params![id], task_from_row)
            .map_err(|e| format!("task not found ({id}): {e}"))?;

        let mut stmt = self
            .conn
            .prepare(
                "
                SELECT id, task_id, title, completed, sort_order, created_at
                FROM subtasks WHERE task_id = ?1
                ORDER BY sort_order ASC, created_at ASC
                ",
            )
            .map_err(|e| format!("prepare task subtasks: {e}"))?;
        let subs = stmt
            .query_map(params![id], |row| {
                Ok(Subtask {
                    id: row.get(0)?,
                    task_id: row.get(1)?,
                    title: row.get(2)?,
                    completed: row.get::<_, i64>(3)? != 0,
                    sort_order: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|e| format!("query task subtasks: {e}"))?;
        for s in subs {
            task.subtasks.push(s.map_err(|e| format!("read subtask: {e}"))?);
        }
        Ok(task)
    }

    pub fn create_task(&self, input: CreateTaskInput) -> Result<Task, String> {
        let title = input.title.trim();
        if title.is_empty() {
            return Err("任务标题不能为空".to_string());
        }
        let now = Utc::now().to_rfc3339();
        let id = Uuid::new_v4().to_string();
        let priority = normalize_priority(input.priority.as_deref().unwrap_or("P1"));
        let scheduled_date = input.scheduled_date.trim().to_string();
        let tags_json = tags_to_json(&input.tags);
        let next_order: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(manual_order), -1) + 1 FROM tasks WHERE deleted_at IS NULL",
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);

        self.conn
            .execute(
                "
                INSERT INTO tasks (
                    id, title, priority, estimated_min, start_at, due_at, notes, tags, scheduled_date,
                    recurrence, source_app, status, is_focused, focus_started_at, actual_sec, manual_order,
                    created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'pending', 0, NULL, 0, ?12, ?13, ?13)
                ",
                params![
                    id,
                    title,
                    priority,
                    input.estimated_min,
                    input.start_at,
                    input.due_at,
                    input.notes,
                    tags_json,
                    scheduled_date,
                    normalize_recurrence(input.recurrence.as_deref()),
                    input.source_app,
                    next_order,
                    now
                ],
            )
            .map_err(|e| format!("create task: {e}"))?;

        self.get_task_by_id(&id)
    }

    pub fn create_task_with_subtasks(
        &mut self,
        input: CreateTaskInput,
        subtasks: &[String],
    ) -> Result<Task, String> {
        let title = input.title.trim();
        if title.is_empty() {
            return Err("任务标题不能为空".to_string());
        }
        let clean_subtasks: Vec<String> = subtasks
            .iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let now = Utc::now().to_rfc3339();
        let id = Uuid::new_v4().to_string();
        let priority = normalize_priority(input.priority.as_deref().unwrap_or("P1"));
        let scheduled_date = input.scheduled_date.trim().to_string();
        let tags_json = tags_to_json(&input.tags);

        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("begin create task tx: {e}"))?;

        let next_order: i64 = tx
            .query_row(
                "SELECT COALESCE(MAX(manual_order), -1) + 1 FROM tasks WHERE deleted_at IS NULL",
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);

        tx.execute(
            "
            INSERT INTO tasks (
                id, title, priority, estimated_min, start_at, due_at, notes, tags, scheduled_date,
                recurrence, source_app, status, is_focused, focus_started_at, actual_sec, manual_order,
                created_at, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'pending', 0, NULL, 0, ?12, ?13, ?13)
            ",
            params![
                id,
                title,
                priority,
                input.estimated_min,
                input.start_at,
                input.due_at,
                input.notes,
                tags_json,
                scheduled_date,
                normalize_recurrence(input.recurrence.as_deref()),
                input.source_app,
                next_order,
                now
            ],
        )
        .map_err(|e| format!("create task: {e}"))?;

        for (idx, sub_title) in clean_subtasks.iter().enumerate() {
            let sub_id = Uuid::new_v4().to_string();
            tx.execute(
                "INSERT INTO subtasks (id, task_id, title, completed, sort_order, created_at) VALUES (?1, ?2, ?3, 0, ?4, ?5)",
                params![sub_id, id, sub_title, idx as i64, now],
            )
            .map_err(|e| format!("create subtask: {e}"))?;
        }

        tx.commit().map_err(|e| format!("commit create task tx: {e}"))?;
        self.get_task_by_id(&id)
    }

    pub fn update_task(&self, input: UpdateTaskInput) -> Result<Task, String> {
        let existing = self.get_task_by_id(&input.id)?;
        let title = match input.title {
            Some(t) => {
                let trimmed = t.trim().to_string();
                if trimmed.is_empty() {
                    return Err("任务标题不能为空".to_string());
                }
                trimmed
            }
            None => existing.title.clone(),
        };
        let priority = input
            .priority
            .as_deref()
            .map(normalize_priority)
            .unwrap_or_else(|| existing.priority.clone());
        let estimated_min = input.estimated_min.unwrap_or(existing.estimated_min);
        let start_at = input.start_at.unwrap_or_else(|| existing.start_at.clone());
        let due_at = input.due_at.unwrap_or_else(|| existing.due_at.clone());
        let notes = input.notes.unwrap_or_else(|| existing.notes.clone());
        let tags_json = match input.tags {
            Some(ref next_tags) => tags_to_json(next_tags),
            None => tags_to_json(&existing.tags),
        };
        let scheduled_date = input
            .scheduled_date
            .map(|d| d.trim().to_string())
            .unwrap_or_else(|| existing.scheduled_date.clone());
        let recurrence = match input.recurrence {
            Some(opt) => normalize_recurrence(opt.as_deref()),
            None => existing.recurrence.clone(),
        };
        let now_utc = Utc::now();
        let now = now_utc.to_rfc3339();
        let date_changed = scheduled_date != existing.scheduled_date;

        if date_changed && existing.is_focused {
            let total_sec = self.settle_elapsed_and_log(&existing, now_utc);
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET title = ?1, priority = ?2, estimated_min = ?3, start_at = ?4, due_at = ?5,
                        notes = ?6, tags = ?7, scheduled_date = ?8, recurrence = ?9,
                        is_focused = 0, focus_started_at = NULL, focus_state = 'focusing',
                        actual_sec = ?10, updated_at = ?11
                    WHERE id = ?12
                    ",
                    params![
                        title,
                        priority,
                        estimated_min,
                        start_at,
                        due_at,
                        notes,
                        tags_json,
                        scheduled_date,
                        recurrence,
                        total_sec,
                        now,
                        input.id
                    ],
                )
        } else {
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET title = ?1, priority = ?2, estimated_min = ?3, start_at = ?4, due_at = ?5,
                        notes = ?6, tags = ?7, scheduled_date = ?8, recurrence = ?9, updated_at = ?10
                    WHERE id = ?11
                    ",
                    params![
                        title,
                        priority,
                        estimated_min,
                        start_at,
                        due_at,
                        notes,
                        tags_json,
                        scheduled_date,
                        recurrence,
                        now,
                        input.id
                    ],
                )
        }
            .map_err(|e| format!("update task: {e}"))?;

        self.get_task_by_id(&input.id)
    }

    pub fn search_tasks(
        &self,
        query: &str,
        tag: Option<&str>,
        limit: usize,
    ) -> Result<Vec<Task>, String> {
        let q = query.trim().to_lowercase();
        let tag_norm = tag
            .map(|t| t.trim().trim_start_matches('#').trim().to_lowercase())
            .filter(|t| !t.is_empty());
        let cap = limit.clamp(1, 200);

        let sql = format!(
            "
                SELECT {TASK_SELECT_COLS}
                FROM tasks
                WHERE deleted_at IS NULL
                  AND status != 'abandoned'
                ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END ASC, updated_at DESC
            "
        );
        let mut stmt = self
            .conn
            .prepare_cached(&sql)
            .map_err(|e| format!("prepare search_tasks: {e}"))?;
        let rows = stmt
            .query_map([], task_from_row)
            .map_err(|e| format!("query search_tasks: {e}"))?;

        let mut results = Vec::new();
        for row_res in rows {
            let task = row_res.map_err(|e| format!("read search row: {e}"))?;
            if let Some(ref target_tag) = tag_norm {
                if !task.tags.iter().any(|t| t.to_lowercase() == *target_tag) {
                    continue;
                }
            }
            if !q.is_empty() {
                let in_title = task.title.to_lowercase().contains(&q);
                let in_notes = task
                    .notes
                    .as_deref()
                    .map(|n| n.to_lowercase().contains(&q))
                    .unwrap_or(false);
                let in_tags = task.tags.iter().any(|t| t.to_lowercase().contains(&q));
                if !in_title && !in_notes && !in_tags {
                    continue;
                }
            }
            results.push(task);
            if results.len() >= cap {
                break;
            }
        }

        let ids: Vec<&str> = results.iter().map(|t| t.id.as_str()).collect();
        let mut targeted_subtasks = floatplan_core::storage::load_subtasks_for_task_ids(&self.conn, &ids)
            .map_err(|e| format!("load search subtasks: {e}"))?;
        for task in results.iter_mut() {
            if let Some(subs) = targeted_subtasks.remove(&task.id) {
                task.subtasks = subs
                    .into_iter()
                    .map(|s| Subtask {
                        id: s.id,
                        task_id: s.task_id,
                        title: s.title,
                        completed: s.completed,
                        sort_order: s.sort_order,
                        created_at: s.created_at,
                    })
                    .collect();
            }
        }

        Ok(results)
    }

    fn record_focus_segment(
        &self,
        started_at: DateTime<Utc>,
        ended_at: DateTime<Utc>,
        rollover_hour: u32,
    ) {
        if ended_at <= started_at {
            return;
        }
        let rollover = rollover_hour.clamp(0, 6);
        let mut cursor = started_at;
        let now_iso = Utc::now().to_rfc3339();
        while cursor < ended_at {
            let cursor_local = cursor.with_timezone(&Local);
            let logical_date = logical_date_for_local_dt(cursor_local, rollover);
            let next_date_naive = NaiveDate::parse_from_str(&logical_date, "%Y-%m-%d")
                .ok()
                .map(|d| d + Duration::days(1));
            let next_boundary_utc = next_date_naive
                .and_then(|d| logical_day_start_utc(&d.format("%Y-%m-%d").to_string(), rollover))
                .filter(|b| *b > cursor)
                .unwrap_or(ended_at);
            let seg_end = if next_boundary_utc < ended_at {
                next_boundary_utc
            } else {
                ended_at
            };
            let seg_sec = (seg_end - cursor).num_seconds().max(0);
            if seg_sec > 0 {
                let _ = self.conn.execute(
                    "
                    INSERT INTO daily_focus_logs (logical_date, focused_sec, updated_at)
                    VALUES (?1, ?2, ?3)
                    ON CONFLICT(logical_date) DO UPDATE SET
                        focused_sec = daily_focus_logs.focused_sec + excluded.focused_sec,
                        updated_at = excluded.updated_at
                    ",
                    params![logical_date, seg_sec, now_iso],
                );
            }
            if seg_end <= cursor {
                break;
            }
            cursor = seg_end;
        }
    }

    pub fn get_daily_focused_sec(&self, logical_today: &str) -> i64 {
        self.conn
            .query_row(
                "SELECT focused_sec FROM daily_focus_logs WHERE logical_date = ?1",
                params![logical_today],
                |row| row.get::<_, i64>(0),
            )
            .unwrap_or(0)
    }

    fn settle_elapsed_and_log(&self, existing: &Task, now: DateTime<Utc>) -> i64 {
        let Some(started_str) = existing.focus_started_at.as_deref() else {
            return existing.actual_sec;
        };
        let Some(started) = DateTime::parse_from_rfc3339(started_str).ok() else {
            return existing.actual_sec;
        };
        let started_utc = started.with_timezone(&Utc);
        let delta = (now - started_utc).num_seconds().max(0);
        if delta > 0 {
            let rollover = self
                .get_settings()
                .map(|s| s.rollover_hour.clamp(0, 6) as u32)
                .unwrap_or(4);
            self.record_focus_segment(started_utc, now, rollover);
        }
        existing.actual_sec + delta
    }

    pub fn toggle_complete(&self, id: &str) -> Result<Task, String> {
        let existing = self.get_task_by_id(id)?;
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();

        if existing.status == "completed" {
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET status = 'pending', completed_at = NULL, updated_at = ?1
                    WHERE id = ?2
                    ",
                    params![now, id],
                )
                .map_err(|e| format!("reopen task: {e}"))?;
        } else {
            let total_sec = self.settle_elapsed_and_log(&existing, now_dt);
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET status = 'completed', is_focused = 0, focus_started_at = NULL,
                        focus_state = 'focusing', attention_message = NULL,
                        actual_sec = ?1, completed_at = ?2, updated_at = ?2
                    WHERE id = ?3
                    ",
                    params![total_sec, now, id],
                )
                .map_err(|e| format!("complete task: {e}"))?;

            if let Some(rule) = normalize_recurrence(existing.recurrence.as_deref()) {
                let settings = self.get_settings().ok();
                let rollover_hour = settings
                    .as_ref()
                    .map(|s| s.rollover_hour.clamp(0, 6) as u32)
                    .unwrap_or(4);
                let respect_cn_holidays = settings
                    .as_ref()
                    .map(|s| s.respect_cn_holidays)
                    .unwrap_or(false);
                let today_str = logical_today_for_rollover(rollover_hour);
                if let Some(next_date) = next_recurrence_date(&existing.scheduled_date, &rule, &today_str, respect_cn_holidays) {
                    let exists_count: i64 = self
                        .conn
                        .query_row(
                            "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status = 'pending' AND title = ?1 AND scheduled_date = ?2 AND recurrence = ?3",
                            params![existing.title, next_date, rule],
                            |row| row.get(0),
                        )
                        .unwrap_or(0);
                    if exists_count == 0 {
                        let next_id = Uuid::new_v4().to_string();
                        let next_order: i64 = self
                            .conn
                            .query_row(
                                "SELECT COALESCE(MAX(manual_order), -1) + 1 FROM tasks WHERE deleted_at IS NULL",
                                [],
                                |row| row.get(0),
                            )
                            .unwrap_or(0);
                        let (next_start, next_due) = shift_task_timestamps_to_date(
                            existing.start_at.as_deref(),
                            existing.due_at.as_deref(),
                            &existing.scheduled_date,
                            &next_date,
                        );
                        let _ = self.conn.execute(
                            "
                            INSERT INTO tasks (
                                id, title, priority, estimated_min, start_at, due_at, notes, scheduled_date,
                                recurrence, source_app, status, is_focused, focus_started_at, actual_sec, manual_order,
                                created_at, updated_at
                            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'pending', 0, NULL, 0, ?11, ?12, ?12)
                            ",
                            params![
                                next_id,
                                existing.title,
                                existing.priority,
                                existing.estimated_min,
                                next_start,
                                next_due,
                                existing.notes,
                                next_date,
                                rule,
                                existing.source_app,
                                next_order,
                                now
                            ],
                        );
                        for (s_idx, sub) in existing.subtasks.iter().enumerate() {
                            let sub_id = Uuid::new_v4().to_string();
                            let _ = self.conn.execute(
                                "INSERT INTO subtasks (id, task_id, title, completed, sort_order, created_at) VALUES (?1, ?2, ?3, 0, ?4, ?5)",
                                params![sub_id, next_id, sub.title, s_idx as i64, now],
                            );
                        }
                    }
                }
            }
        }

        self.get_task_by_id(id)
    }

    pub fn set_task_completed(&self, id: &str, completed: bool) -> Result<Task, String> {
        let existing = self.get_task_by_id(id)?;
        if completed && existing.status == "completed" {
            return Ok(existing);
        }
        if !completed && existing.status == "pending" {
            return Ok(existing);
        }
        if !completed && existing.status == "abandoned" {
            let now = Utc::now().to_rfc3339();
            self.conn
                .execute(
                    "UPDATE tasks SET status = 'pending', completed_at = NULL, updated_at = ?1 WHERE id = ?2",
                    params![now, id],
                )
                .map_err(|e| format!("restore abandoned task to pending: {e}"))?;
            return self.get_task_by_id(id);
        }
        self.toggle_complete(id)
    }

    fn settle_and_unfocus_others(&self, except_id: &str, now_dt: DateTime<Utc>, now_iso: &str) -> Result<(), String> {
        let sql = format!(
            "SELECT {TASK_SELECT_COLS} FROM tasks WHERE deleted_at IS NULL AND is_focused = 1 AND id != ?1"
        );
        let mut stmt = self
            .conn
            .prepare(&sql)
            .map_err(|e| format!("prepare settle_and_unfocus_others: {e}"))?;
        let rows = stmt
            .query_map(params![except_id], task_from_row)
            .map_err(|e| format!("query settle_and_unfocus_others: {e}"))?;
        let mut others = Vec::new();
        for r in rows {
            others.push(r.map_err(|e| format!("read other focused task: {e}"))?);
        }
        drop(stmt);

        for other in others {
            let settled_sec = self.settle_elapsed_and_log(&other, now_dt);
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET is_focused = 0, focus_started_at = NULL, focus_state = 'focusing',
                        attention_message = NULL, actual_sec = ?1, updated_at = ?2
                    WHERE id = ?3
                    ",
                    params![settled_sec, now_iso, other.id],
                )
                .map_err(|e| format!("unfocus other task: {e}"))?;
        }
        Ok(())
    }

    pub fn toggle_focus(&self, id: &str) -> Result<Task, String> {
        let existing = self.get_task_by_id(id)?;
        if existing.status != "pending" {
            return Err("仅待办任务可进入专注".to_string());
        }
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();

        if !existing.is_focused {
            self.settle_and_unfocus_others(id, now_dt, &now)?;
            // Start single-task focus
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET is_focused = 1, focus_started_at = ?1, focus_state = 'focusing',
                        attention_message = NULL, updated_at = ?1
                    WHERE id = ?2
                    ",
                    params![now, id],
                )
                .map_err(|e| format!("start focus: {e}"))?;
        } else if existing.focus_started_at.is_some() {
            // Pause focus while keeping task active on capsule for quick resume
            let total_sec = self.settle_elapsed_and_log(&existing, now_dt);
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET focus_started_at = NULL, actual_sec = ?1, updated_at = ?2
                    WHERE id = ?3
                    ",
                    params![total_sec, now, id],
                )
                .map_err(|e| format!("pause focus: {e}"))?;
        } else {
            self.settle_and_unfocus_others(id, now_dt, &now)?;
            // Resume paused focus
            self.conn
                .execute(
                    "
                    UPDATE tasks
                    SET focus_started_at = ?1, focus_state = 'focusing',
                        attention_message = NULL, updated_at = ?1
                    WHERE id = ?2
                    ",
                    params![now, id],
                )
                .map_err(|e| format!("resume focus: {e}"))?;
        }

        self.get_task_by_id(id)
    }

    pub fn stop_focus(&self, id: &str) -> Result<Task, String> {
        let existing = self.get_task_by_id(id)?;
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        let total_sec = self.settle_elapsed_and_log(&existing, now_dt);

        self.conn
            .execute(
                "
                UPDATE tasks
                SET is_focused = 0, focus_started_at = NULL, focus_state = 'focusing',
                    attention_message = NULL, actual_sec = ?1, updated_at = ?2
                WHERE id = ?3
                ",
                params![total_sec, now, id],
            )
            .map_err(|e| format!("stop focus: {e}"))?;

        self.get_task_by_id(id)
    }

    pub fn pause_all_running_focus(&self) -> Result<usize, String> {
        let sql = format!("SELECT {TASK_SELECT_COLS} FROM tasks WHERE deleted_at IS NULL AND focus_started_at IS NOT NULL");
        let mut stmt = self
            .conn
            .prepare(&sql)
            .map_err(|e| format!("prepare pause_all_running_focus: {e}"))?;
        let rows = stmt
            .query_map([], task_from_row)
            .map_err(|e| format!("query pause_all_running_focus: {e}"))?;
        let mut running = Vec::new();
        for r in rows {
            running.push(r.map_err(|e| format!("read running task: {e}"))?);
        }
        drop(stmt);

        if running.is_empty() {
            return Ok(0);
        }

        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        let mut count = 0usize;
        for task in running {
            let total_sec = self.settle_elapsed_and_log(&task, now_dt);
            self.conn
                .execute(
                    "UPDATE tasks SET focus_started_at = NULL, actual_sec = ?1, updated_at = ?2 WHERE id = ?3",
                    params![total_sec, now, task.id],
                )
                .map_err(|e| format!("pause running focus on exit: {e}"))?;
            count += 1;
        }
        Ok(count)
    }

    pub fn pause_running_focus_at(&self, at: DateTime<Utc>) -> Result<Vec<String>, String> {
        let sql = format!(
            "SELECT {TASK_SELECT_COLS} FROM tasks WHERE deleted_at IS NULL AND status = 'pending' AND is_focused = 1 AND focus_started_at IS NOT NULL"
        );
        let mut stmt = self
            .conn
            .prepare(&sql)
            .map_err(|e| format!("prepare pause_running_focus_at: {e}"))?;
        let rows = stmt
            .query_map([], task_from_row)
            .map_err(|e| format!("query pause_running_focus_at: {e}"))?;
        let mut running = Vec::new();
        for r in rows {
            running.push(r.map_err(|e| format!("read running focus task: {e}"))?);
        }
        drop(stmt);

        if running.is_empty() {
            return Ok(Vec::new());
        }

        let at_str = at.to_rfc3339();
        let mut paused_ids = Vec::with_capacity(running.len());
        for task in running {
            let total_sec = self.settle_elapsed_and_log(&task, at);
            self.conn
                .execute(
                    "UPDATE tasks SET focus_started_at = NULL, actual_sec = ?1, updated_at = ?2 WHERE id = ?3",
                    params![total_sec, at_str, task.id],
                )
                .map_err(|e| format!("pause focus at timestamp: {e}"))?;
            paused_ids.push(task.id);
        }
        Ok(paused_ids)
    }

    pub fn resume_focus_after_screen_unlock(
        &self,
        task_ids: &[String],
    ) -> Result<Vec<String>, String> {
        if task_ids.is_empty() {
            return Ok(Vec::new());
        }
        let now = Utc::now().to_rfc3339();
        let mut resumed = Vec::new();
        for id in task_ids {
            if let Ok(task) = self.get_task_by_id(id) {
                if task.deleted_at.is_none()
                    && task.status == "pending"
                    && task.is_focused
                    && task.focus_started_at.is_none()
                {
                    self.conn
                        .execute(
                            "UPDATE tasks SET focus_started_at = ?1, updated_at = ?1 WHERE id = ?2",
                            params![now, id],
                        )
                        .map_err(|e| format!("resume focus after unlock: {e}"))?;
                    resumed.push(id.clone());
                }
            }
        }
        Ok(resumed)
    }

    pub fn set_focus_state(
        &self,
        id: &str,
        state: &str,
        attention_message: Option<&str>,
        source: Option<&SourceWindowMeta>,
        auto_focus: bool,
    ) -> Result<Task, String> {
        let normalized_state = match state.trim().to_ascii_lowercase().as_str() {
            "focusing" | "focus" | "active" => "focusing",
            "waiting" | "wait" | "pending_external" => "waiting",
            "needs_attention" | "attention" | "alert" | "ready" => "needs_attention",
            other => {
                return Err(format!(
                    "Invalid focusState '{other}'. Expected focusing, waiting, or needs_attention"
                ))
            }
        };

        let existing = self.get_task_by_id(id)?;
        if existing.status != "pending" {
            return Err("仅待办任务可更新专注状态".to_string());
        }
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        if !existing.is_focused && auto_focus && normalized_state == "focusing" {
            self.settle_and_unfocus_others(id, now_dt, &now)?;
        }

        let (next_is_focused, next_started_at, next_actual_sec, next_msg) = match normalized_state
        {
            "focusing" => {
                let will_focus = existing.is_focused || auto_focus;
                let started = if will_focus {
                    Some(existing.focus_started_at.clone().unwrap_or_else(|| now.clone()))
                } else {
                    None
                };
                (will_focus, started, existing.actual_sec, None)
            }
            _ => {
                // waiting / needs_attention: settle and pause active focus timer
                let total_sec = self.settle_elapsed_and_log(&existing, now_dt);
                let msg = attention_message
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);
                (existing.is_focused || auto_focus, None, total_sec, msg)
            }
        };

        let clean_opt = |opt: &Option<String>| {
            opt.as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
        };
        let next_source_app = source
            .and_then(|s| clean_opt(&s.source_app))
            .or(existing.source_app);
        let next_source_bundle_id = source
            .and_then(|s| clean_opt(&s.source_bundle_id))
            .or(existing.source_bundle_id);
        let next_source_window_title = source
            .and_then(|s| clean_opt(&s.source_window_title))
            .or(existing.source_window_title);
        let next_source_pid = source.and_then(|s| s.source_pid).or(existing.source_pid);
        let next_source_cwd = source
            .and_then(|s| clean_opt(&s.source_cwd))
            .or(existing.source_cwd);

        self.conn
            .execute(
                "
                UPDATE tasks
                SET is_focused = ?1,
                    focus_started_at = ?2,
                    actual_sec = ?3,
                    focus_state = ?4,
                    attention_message = ?5,
                    source_app = ?6,
                    source_bundle_id = ?7,
                    source_window_title = ?8,
                    source_pid = ?9,
                    source_cwd = ?10,
                    updated_at = ?11
                WHERE id = ?12
                ",
                params![
                    if next_is_focused { 1 } else { 0 },
                    next_started_at,
                    next_actual_sec,
                    normalized_state,
                    next_msg,
                    next_source_app,
                    next_source_bundle_id,
                    next_source_window_title,
                    next_source_pid,
                    next_source_cwd,
                    now,
                    id,
                ],
            )
            .map_err(|e| format!("set focus state: {e}"))?;

        self.get_task_by_id(id)
    }

    pub fn resolve_notify_target(
        &self,
        task_id: Option<&str>,
        title: Option<&str>,
    ) -> Result<String, String> {
        if let Some(id) = task_id.map(str::trim).filter(|s| !s.is_empty()) {
            let _ = self.get_task_by_id(id)?;
            return Ok(id.to_string());
        }

        let pending = self.list_tasks_filtered(&TaskFilter {
            status: Some("pending".to_string()),
            ..Default::default()
        })?;

        if let Some(q) = title.map(str::trim).filter(|s| !s.is_empty()) {
            let q_lower = q.to_ascii_lowercase();
            if let Some(exact) = pending
                .iter()
                .find(|t| t.is_focused && t.title.eq_ignore_ascii_case(q))
                .or_else(|| pending.iter().find(|t| t.title.eq_ignore_ascii_case(q)))
            {
                return Ok(exact.id.clone());
            }
            if let Some(partial) = pending
                .iter()
                .find(|t| t.is_focused && t.title.to_ascii_lowercase().contains(&q_lower))
                .or_else(|| {
                    pending
                        .iter()
                        .find(|t| t.title.to_ascii_lowercase().contains(&q_lower))
                })
            {
                return Ok(partial.id.clone());
            }
            return Err(format!("No pending task matching title '{q}'"));
        }

        let mut focused: Vec<&Task> = pending.iter().filter(|t| t.is_focused).collect();
        focused.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        if let Some(top) = focused.first() {
            return Ok(top.id.clone());
        }

        Err("No focused task found; pass a task ID or --title".to_string())
    }

    pub fn soft_delete_task(&self, id: &str) -> Result<(), String> {
        let existing = self.get_task_by_id(id)?;
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        let total_sec = self.settle_elapsed_and_log(&existing, now_dt);

        self.conn
            .execute(
                "
                UPDATE tasks
                SET deleted_at = ?1, is_focused = 0, focus_started_at = NULL,
                    actual_sec = ?2, updated_at = ?1
                WHERE id = ?3
                ",
                params![now, total_sec, id],
            )
            .map_err(|e| format!("soft delete task: {e}"))?;
        Ok(())
    }

    pub fn restore_task(&self, id: &str) -> Result<Task, String> {
        let now = Utc::now().to_rfc3339();
        self.conn
            .execute(
                "UPDATE tasks SET deleted_at = NULL, updated_at = ?1 WHERE id = ?2",
                params![now, id],
            )
            .map_err(|e| format!("restore task: {e}"))?;
        self.get_task_by_id(id)
    }

    pub fn defer_task(&self, id: &str, mode: &str, logical_today: &str) -> Result<Task, String> {
        let existing = self.get_task_by_id(id)?;
        let now_utc = Utc::now();
        let now = now_utc.to_rfc3339();

        match mode {
            "today" => {
                self.conn
                    .execute(
                        "UPDATE tasks SET scheduled_date = ?1, updated_at = ?2 WHERE id = ?3",
                        params![logical_today, now, id],
                    )
                    .map_err(|e| format!("defer today: {e}"))?;
            }
            "+1h" | "plus_1h" => {
                let base = existing
                    .due_at
                    .as_deref()
                    .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                    .map(|dt| dt.with_timezone(&Utc))
                    .filter(|dt| *dt > now_utc)
                    .unwrap_or(now_utc);
                let new_due = (base + Duration::hours(1)).to_rfc3339();
                self.conn
                    .execute(
                        "UPDATE tasks SET due_at = ?1, scheduled_date = ?2, updated_at = ?3 WHERE id = ?4",
                        params![new_due, logical_today, now, id],
                    )
                    .map_err(|e| format!("defer +1h: {e}"))?;
            }
            "tomorrow" => {
                let tomorrow = chrono::NaiveDate::parse_from_str(logical_today, "%Y-%m-%d")
                    .map(|d| (d + Duration::days(1)).format("%Y-%m-%d").to_string())
                    .map_err(|e| format!("invalid logical_today: {e}"))?;
                let new_start = existing.start_at.as_deref().and_then(|s| {
                    DateTime::parse_from_rfc3339(s)
                        .ok()
                        .map(|dt| (dt + Duration::days(1)).to_rfc3339())
                });
                let new_due = existing.due_at.as_deref().and_then(|s| {
                    DateTime::parse_from_rfc3339(s)
                        .ok()
                        .map(|dt| (dt + Duration::days(1)).to_rfc3339())
                });
                let total_sec = self.settle_elapsed_and_log(&existing, now_utc);
                self.conn
                    .execute(
                        "
                        UPDATE tasks
                        SET scheduled_date = ?1, start_at = ?2, due_at = ?3, is_focused = 0,
                            focus_started_at = NULL, actual_sec = ?4, updated_at = ?5
                        WHERE id = ?6
                        ",
                        params![tomorrow, new_start, new_due, total_sec, now, id],
                    )
                    .map_err(|e| format!("defer tomorrow: {e}"))?;
            }
            _ => return Err(format!("unknown defer mode: {mode}")),
        }

        self.get_task_by_id(id)
    }

    pub fn rollover_tasks(
        &mut self,
        action: &str,
        ids: &[String],
        logical_today: &str,
    ) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("begin tx: {e}"))?;

        match action {
            "move_all" => {
                for id in ids {
                    tx.execute(
                        "UPDATE tasks SET scheduled_date = ?1, updated_at = ?2 WHERE id = ?3 AND status = 'pending'",
                        params![logical_today, now, id],
                    )
                    .map_err(|e| format!("rollover move_all: {e}"))?;
                }
            }
            "move_to_inbox" => {
                for id in ids {
                    tx.execute(
                        "UPDATE tasks SET scheduled_date = '', start_at = NULL, due_at = NULL, is_focused = 0, focus_started_at = NULL, updated_at = ?1 WHERE id = ?2 AND status = 'pending'",
                        params![now, id],
                    )
                    .map_err(|e| format!("rollover move_to_inbox: {e}"))?;
                }
            }
            "abandon_all" => {
                for id in ids {
                    tx.execute(
                        "UPDATE tasks SET status = 'abandoned', is_focused = 0, focus_started_at = NULL, updated_at = ?1 WHERE id = ?2 AND status = 'pending'",
                        params![now, id],
                    )
                    .map_err(|e| format!("rollover abandon_all: {e}"))?;
                }
            }
            _ => return Err(format!("unknown rollover action: {action}")),
        }

        tx.commit().map_err(|e| format!("commit rollover: {e}"))?;
        Ok(())
    }

    pub fn reorder_tasks(&mut self, ordered_ids: &[String]) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("begin reorder tx: {e}"))?;

        for (idx, id) in ordered_ids.iter().enumerate() {
            tx.execute(
                "UPDATE tasks SET manual_order = ?1, updated_at = ?2 WHERE id = ?3",
                params![idx as i64, now, id],
            )
            .map_err(|e| format!("reorder task: {e}"))?;
        }
        tx.commit().map_err(|e| format!("commit reorder: {e}"))?;
        Ok(())
    }

    pub fn add_subtask(&self, task_id: &str, title: &str) -> Result<Subtask, String> {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return Err("子任务标题不能为空".to_string());
        }
        let _ = self.get_task_by_id(task_id)?;
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let sort_order: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM subtasks WHERE task_id = ?1",
                params![task_id],
                |row| row.get(0),
            )
            .unwrap_or(0);

        self.conn
            .execute(
                "INSERT INTO subtasks (id, task_id, title, completed, sort_order, created_at) VALUES (?1, ?2, ?3, 0, ?4, ?5)",
                params![id, task_id, trimmed, sort_order, now],
            )
            .map_err(|e| format!("add subtask: {e}"))?;

        Ok(Subtask {
            id,
            task_id: task_id.to_string(),
            title: trimmed.to_string(),
            completed: false,
            sort_order,
            created_at: now,
        })
    }

    pub fn toggle_subtask(&self, subtask_id: &str) -> Result<Subtask, String> {
        let mut sub = self
            .conn
            .query_row(
                "SELECT id, task_id, title, completed, sort_order, created_at FROM subtasks WHERE id = ?1",
                params![subtask_id],
                |row| {
                    Ok(Subtask {
                        id: row.get(0)?,
                        task_id: row.get(1)?,
                        title: row.get(2)?,
                        completed: row.get::<_, i64>(3)? != 0,
                        sort_order: row.get(4)?,
                        created_at: row.get(5)?,
                    })
                },
            )
            .map_err(|e| format!("subtask not found: {e}"))?;

        sub.completed = !sub.completed;
        self.conn
            .execute(
                "UPDATE subtasks SET completed = ?1 WHERE id = ?2",
                params![if sub.completed { 1 } else { 0 }, subtask_id],
            )
            .map_err(|e| format!("toggle subtask: {e}"))?;

        let auto_complete = self
            .get_settings()
            .map(|s| s.auto_complete_on_subtasks_done)
            .unwrap_or(true);
        if auto_complete {
            let (total_count, incomplete_count): (i64, i64) = self
                .conn
                .query_row(
                    "SELECT COUNT(*), COALESCE(SUM(CASE WHEN completed = 0 THEN 1 ELSE 0 END), 0) FROM subtasks WHERE task_id = ?1",
                    params![sub.task_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .unwrap_or((0, 0));
            if total_count > 0 {
                if let Ok(parent) = self.get_task_by_id(&sub.task_id) {
                    if incomplete_count == 0 && parent.status == "pending" {
                        let _ = self.toggle_complete(&sub.task_id)?;
                    } else if incomplete_count > 0 && parent.status == "completed" {
                        let _ = self.toggle_complete(&sub.task_id)?;
                    }
                }
            }
        }

        Ok(sub)
    }

    pub fn rename_subtask(&self, subtask_id: &str, title: &str) -> Result<(), String> {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return Err("subtask title cannot be empty".to_string());
        }
        self.conn
            .execute(
                "UPDATE subtasks SET title = ?1 WHERE id = ?2",
                params![trimmed, subtask_id],
            )
            .map_err(|e| format!("rename subtask: {e}"))?;
        Ok(())
    }

    pub fn delete_subtask(&self, subtask_id: &str) -> Result<(), String> {
        self.conn
            .execute("DELETE FROM subtasks WHERE id = ?1", params![subtask_id])
            .map_err(|e| format!("delete subtask: {e}"))?;
        Ok(())
    }

    pub fn reorder_subtasks(&self, task_id: &str, ordered_ids: &[String]) -> Result<(), String> {
        let tx = self
            .conn
            .unchecked_transaction()
            .map_err(|e| format!("begin reorder_subtasks tx: {e}"))?;
        for (idx, sub_id) in ordered_ids.iter().enumerate() {
            tx.execute(
                "UPDATE subtasks SET sort_order = ?1 WHERE id = ?2 AND task_id = ?3",
                params![idx as i64, sub_id, task_id],
            )
            .map_err(|e| format!("reorder subtask {sub_id}: {e}"))?;
        }
        tx.commit().map_err(|e| format!("commit reorder_subtasks: {e}"))?;
        Ok(())
    }

    pub fn get_settings(&self) -> Result<Settings, String> {
        let val: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("read settings: {e}"))?;

        match val {
            Some(json) => serde_json::from_str(&json).map_err(|e| format!("parse settings: {e}")),
            None => Ok(Settings::default()),
        }
    }

    pub fn save_settings(&self, mut settings: Settings) -> Result<Settings, String> {
        settings.opacity = settings.opacity.clamp(0.35, 1.0);
        settings.daily_capacity_min = settings.daily_capacity_min.clamp(60, 720);
        settings.rollover_hour = settings.rollover_hour.clamp(0, 6);
        if settings.sort_mode != "smart" && settings.sort_mode != "manual" {
            settings.sort_mode = "smart".to_string();
        }
        if settings.window_mode != "ear"
            && settings.window_mode != "panel"
            && settings.window_mode != "capsule"
        {
            settings.window_mode = "panel".to_string();
        }
        if settings.drawer_dock_edge != "left" && settings.drawer_dock_edge != "right" {
            settings.drawer_dock_edge = "right".to_string();
        }
        settings.drawer_y_ratio = settings.drawer_y_ratio.clamp(0.12, 0.88);
        for rule in &mut settings.periodic_reminders {
            rule.interval_min = rule.interval_min.clamp(5, 480);
            let trimmed = rule.title.trim().to_string();
            rule.title = if trimmed.is_empty() {
                "定期休息提醒".to_string()
            } else {
                trimmed
            };
        }

        let json = serde_json::to_string(&settings).map_err(|e| format!("serialize settings: {e}"))?;
        self.conn
            .execute(
                "INSERT INTO settings (key, value) VALUES ('app_settings', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![json],
            )
            .map_err(|e| format!("save settings: {e}"))?;
        Ok(settings)
    }

    pub fn ensure_ai_api_token(&self) -> Result<Settings, String> {
        let mut settings = self.get_settings()?;
        if settings.ai_api_token.trim().is_empty() {
            settings.ai_api_token = generate_ai_api_token();
            return self.save_settings(settings);
        }
        Ok(settings)
    }

    pub fn regenerate_ai_api_token(&self) -> Result<Settings, String> {
        let mut settings = self.get_settings()?;
        settings.ai_api_token = generate_ai_api_token();
        self.save_settings(settings)
    }

    pub fn export_json(&self) -> Result<String, String> {
        self.export_json_with_appearance(None)
    }

    pub fn export_json_with_appearance(
        &self,
        appearance_prefs: Option<serde_json::Value>,
    ) -> Result<String, String> {
        let subtasks_map = self.load_subtasks_map()?;
        let sql = format!(
            "SELECT {TASK_SELECT_COLS} FROM tasks WHERE deleted_at IS NULL ORDER BY scheduled_date DESC, manual_order ASC"
        );
        let mut stmt = self
            .conn
            .prepare(&sql)
            .map_err(|e| format!("prepare export: {e}"))?;

        let rows = stmt
            .query_map([], task_from_row)
            .map_err(|e| format!("query export: {e}"))?;

        let mut tasks = Vec::new();
        for r in rows {
            let mut task = r.map_err(|e| format!("read export row: {e}"))?;
            if let Some(subs) = subtasks_map.get(&task.id) {
                task.subtasks = subs.clone();
            }
            tasks.push(task);
        }

        let mut focus_stmt = self
            .conn
            .prepare("SELECT logical_date, focused_sec, updated_at FROM daily_focus_logs ORDER BY logical_date ASC")
            .map_err(|e| format!("prepare daily focus export: {e}"))?;
        let focus_rows = focus_stmt
            .query_map([], |row| {
                Ok(DailyFocusLog {
                    logical_date: row.get(0)?,
                    focused_sec: row.get(1)?,
                    updated_at: row.get(2)?,
                })
            })
            .map_err(|e| format!("query daily focus export: {e}"))?;
        let mut daily_focus_logs = Vec::new();
        for r in focus_rows {
            daily_focus_logs.push(r.map_err(|e| format!("read daily focus export row: {e}"))?);
        }

        let payload = ExportPayload {
            version: 2,
            exported_at: Utc::now().to_rfc3339(),
            settings: self.get_settings()?,
            tasks,
            daily_focus_logs,
            appearance_prefs,
        };
        serde_json::to_string_pretty(&payload).map_err(|e| format!("serialize export: {e}"))
    }

    pub fn export_markdown(&self, logical_today: &str) -> Result<String, String> {
        let snapshot = self.get_snapshot(logical_today)?;
        let mut out = String::new();
        out.push_str(&format!("# FloatPlan 今日计划 ({logical_today})\n\n"));

        let pending: Vec<&Task> = snapshot
            .today_tasks
            .iter()
            .filter(|t| t.status == "pending")
            .collect();
        let completed: Vec<&Task> = snapshot
            .today_tasks
            .iter()
            .filter(|t| t.status == "completed")
            .collect();

        out.push_str("## 待办任务\n\n");
        if pending.is_empty() {
            out.push_str("- （暂无待办任务）\n");
        } else {
            for t in pending {
                let est = t
                    .estimated_min
                    .map(|m| format!(" · 预估 {m}m"))
                    .unwrap_or_default();
                out.push_str(&format!("- [ ] [{}] {}{}\n", t.priority, t.title, est));
                for s in &t.subtasks {
                    let mark = if s.completed { "x" } else { " " };
                    out.push_str(&format!("  - [{mark}] {}\n", s.title));
                }
            }
        }

        out.push_str("\n## 已完成\n\n");
        if completed.is_empty() {
            out.push_str("- （暂无已完成任务）\n");
        } else {
            for t in completed {
                let actual_min = (t.actual_sec as f64 / 60.0).round() as i64;
                let est_str = t
                    .estimated_min
                    .map(|m| format!(" / 预估 {m}m"))
                    .unwrap_or_default();
                out.push_str(&format!(
                    "- [x] [{}] {}（实际 {}m{}）\n",
                    t.priority, t.title, actual_min, est_str
                ));
            }
        }

        Ok(out)
    }

    pub fn import_json(&mut self, json_str: &str) -> Result<usize, String> {
        let (count, _) = self.import_json_with_result(json_str)?;
        Ok(count)
    }

    pub fn import_json_with_result(
        &mut self,
        json_str: &str,
    ) -> Result<(usize, Option<serde_json::Value>), String> {
        let payload: ExportPayload =
            serde_json::from_str(json_str).map_err(|e| format!("无效的备份 JSON: {e}"))?;

        let tx = self
            .conn
            .transaction()
            .map_err(|e| format!("begin import tx: {e}"))?;

        let mut imported = 0usize;
        for task in &payload.tasks {
            if task.id.trim().is_empty() || task.title.trim().is_empty() {
                return Err("导入失败：备份中存在空 ID 或空标题的任务".to_string());
            }
            let normalized_status = normalize_status(&task.status);
            let normalized_focus_state = normalize_focus_state(&task.focus_state);
            let tags_json = tags_to_json(&task.tags);
            tx.execute(
                "
                INSERT INTO tasks (
                    id, title, priority, estimated_min, start_at, due_at, notes, tags, scheduled_date, recurrence, status,
                    is_focused, focus_started_at, focus_state, attention_message,
                    source_app, source_bundle_id, source_window_title, source_pid, source_cwd,
                    actual_sec, manual_order, created_at, updated_at, completed_at, deleted_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0, NULL, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    priority = excluded.priority,
                    estimated_min = excluded.estimated_min,
                    start_at = excluded.start_at,
                    due_at = excluded.due_at,
                    notes = excluded.notes,
                    tags = excluded.tags,
                    scheduled_date = excluded.scheduled_date,
                    recurrence = excluded.recurrence,
                    status = excluded.status,
                    focus_state = excluded.focus_state,
                    attention_message = excluded.attention_message,
                    source_app = excluded.source_app,
                    source_bundle_id = excluded.source_bundle_id,
                    source_window_title = excluded.source_window_title,
                    source_pid = excluded.source_pid,
                    source_cwd = excluded.source_cwd,
                    actual_sec = excluded.actual_sec,
                    manual_order = excluded.manual_order,
                    updated_at = excluded.updated_at,
                    completed_at = excluded.completed_at,
                    deleted_at = excluded.deleted_at
                ",
                params![
                    task.id,
                    task.title,
                    normalize_priority(&task.priority),
                    task.estimated_min,
                    task.start_at,
                    task.due_at,
                    task.notes,
                    tags_json,
                    task.scheduled_date,
                    normalize_recurrence(task.recurrence.as_deref()),
                    normalized_status,
                    normalized_focus_state,
                    task.attention_message,
                    task.source_app,
                    task.source_bundle_id,
                    task.source_window_title,
                    task.source_pid,
                    task.source_cwd,
                    task.actual_sec,
                    task.manual_order,
                    task.created_at,
                    task.updated_at,
                    task.completed_at,
                    task.deleted_at,
                ],
            )
            .map_err(|e| format!("import task: {e}"))?;

            tx.execute("DELETE FROM subtasks WHERE task_id = ?1", params![task.id])
                .map_err(|e| format!("clear subtasks on import: {e}"))?;
            for sub in &task.subtasks {
                if sub.id.trim().is_empty() || sub.title.trim().is_empty() {
                    continue;
                }
                tx.execute(
                    "
                    INSERT INTO subtasks (id, task_id, title, completed, sort_order, created_at)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                    ON CONFLICT(id) DO UPDATE SET
                        task_id = excluded.task_id,
                        title = excluded.title,
                        completed = excluded.completed,
                        sort_order = excluded.sort_order
                    ",
                    params![
                        sub.id,
                        task.id,
                        sub.title,
                        if sub.completed { 1 } else { 0 },
                        sub.sort_order,
                        sub.created_at,
                    ],
                )
                .map_err(|e| format!("import subtask: {e}"))?;
            }
            imported += 1;
        }

        for log in &payload.daily_focus_logs {
            if log.logical_date.trim().is_empty() || log.focused_sec < 0 {
                continue;
            }
            let updated_at = if log.updated_at.trim().is_empty() {
                Utc::now().to_rfc3339()
            } else {
                log.updated_at.clone()
            };
            tx.execute(
                "
                INSERT INTO daily_focus_logs (logical_date, focused_sec, updated_at)
                VALUES (?1, ?2, ?3)
                ON CONFLICT(logical_date) DO UPDATE SET
                    focused_sec = excluded.focused_sec,
                    updated_at = excluded.updated_at
                ",
                params![log.logical_date.trim(), log.focused_sec, updated_at],
            )
            .map_err(|e| format!("import daily focus log: {e}"))?;
        }

        tx.commit().map_err(|e| format!("commit import: {e}"))?;
        self.save_settings(payload.settings)?;
        Ok((imported, payload.appearance_prefs))
    }
}

fn normalize_status(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "completed" => "completed".to_string(),
        "abandoned" => "abandoned".to_string(),
        _ => "pending".to_string(),
    }
}

fn normalize_focus_state(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "waiting" => "waiting".to_string(),
        "needs_attention" => "needs_attention".to_string(),
        _ => "focusing".to_string(),
    }
}

fn normalize_priority(raw: &str) -> String {
    match raw.to_ascii_uppercase().as_str() {
        "P0" => "P0".to_string(),
        "P1" => "P1".to_string(),
        "P2" => "P2".to_string(),
        "P3" => "P3".to_string(),
        _ => "P1".to_string(),
    }
}

#[cfg(feature = "verify-harness")]
impl Database {
    pub(crate) fn query_journal_mode(&self) -> Result<String, String> {
        self.conn
            .query_row("PRAGMA journal_mode;", [], |row| row.get::<_, String>(0))
            .map_err(|e| format!("query journal_mode: {e}"))
    }

    pub(crate) fn list_index_names(&self) -> Result<Vec<String>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name;")
            .map_err(|e| format!("prepare index query: {e}"))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| format!("query index names: {e}"))?;
        let mut names = Vec::new();
        for row in rows {
            names.push(row.map_err(|e| format!("read index name: {e}"))?);
        }
        Ok(names)
    }

    pub(crate) fn query_row_counts(&self) -> Result<(i64, i64, i64), String> {
        let tasks: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM tasks;", [], |r| r.get(0))
            .map_err(|e| format!("count tasks: {e}"))?;
        let subtasks: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM subtasks;", [], |r| r.get(0))
            .map_err(|e| format!("count subtasks: {e}"))?;
        let daily_focus: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM daily_focus_logs;", [], |r| r.get(0))
            .map_err(|e| format!("count daily_focus_logs: {e}"))?;
        Ok((tasks, subtasks, daily_focus))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Timelike;

    #[test]
    fn crud_subtasks_and_cascade() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let task = db
            .create_task(CreateTaskInput {
                title: "完成核心交互".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: Some(45),
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-06".to_string(),
            recurrence: None,
            source_app: None,
            })
            .expect("create task");

        assert_eq!(task.priority, "P1");
        assert_eq!(task.estimated_min, Some(45));

        let sub = db.add_subtask(&task.id, "拆分组件").expect("add subtask");
        assert!(!sub.completed);
        let toggled = db.toggle_subtask(&sub.id).expect("toggle subtask");
        assert!(toggled.completed);

        let snap = db.get_snapshot("2026-12-06").expect("snapshot");
        assert_eq!(snap.today_tasks.len(), 1);
        assert_eq!(snap.today_tasks[0].subtasks.len(), 1);
        assert!(snap.today_tasks[0].subtasks[0].completed);

        db.delete_subtask(&sub.id).expect("delete subtask");
        let after = db.get_task_by_id(&task.id).expect("task");
        assert!(after.subtasks.is_empty());
    }

    #[test]
    fn parallel_focus_and_soft_delete_restore() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let t1 = db
            .create_task(CreateTaskInput {
                title: "任务 A".to_string(),
                priority: Some("P0".to_string()),
                estimated_min: Some(30),
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-06".to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();
        let t2 = db
            .create_task(CreateTaskInput {
                title: "任务 B".to_string(),
                priority: Some("P2".to_string()),
                estimated_min: Some(20),
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-06".to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();

        let f1 = db.toggle_focus(&t1.id).unwrap();
        assert!(f1.is_focused && f1.focus_started_at.is_some());
        let f2 = db.toggle_focus(&t2.id).unwrap();
        let t1_after = db.get_task_by_id(&t1.id).unwrap();
        assert!(!t1_after.is_focused && t1_after.focus_started_at.is_none());
        assert!(f2.is_focused && f2.focus_started_at.is_some());

        let paused = db.toggle_focus(&t2.id).unwrap();
        assert!(paused.is_focused && paused.focus_started_at.is_none());

        let resumed = db.toggle_focus(&t2.id).unwrap();
        assert!(resumed.is_focused && resumed.focus_started_at.is_some());

        let completed = db.toggle_complete(&t2.id).unwrap();
        assert_eq!(completed.status, "completed");
        assert!(!completed.is_focused);

        db.soft_delete_task(&t1.id).unwrap();
        assert_eq!(db.get_snapshot("2026-12-06").unwrap().today_tasks.len(), 1);

        let restored = db.restore_task(&t1.id).unwrap();
        assert!(restored.deleted_at.is_none());
        assert_eq!(db.get_snapshot("2026-12-06").unwrap().today_tasks.len(), 2);
    }

    #[test]
    fn rollover_and_export_import() {
        let mut db = Database::open_in_memory(None).expect("open memory db");
        let old = db
            .create_task(CreateTaskInput {
                title: "昨日遗留".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: Some(60),
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-05".to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();
        db.add_subtask(&old.id, "收尾").unwrap();

        let snap = db.get_snapshot("2026-12-06").unwrap();
        assert_eq!(snap.rollover_tasks.len(), 1);
        assert_eq!(snap.today_tasks.len(), 0);

        db.rollover_tasks("move_all", &[old.id.clone()], "2026-12-06")
            .unwrap();
        let snap2 = db.get_snapshot("2026-12-06").unwrap();
        assert_eq!(snap2.rollover_tasks.len(), 0);
        assert_eq!(snap2.today_tasks.len(), 1);

        let json = db.export_json().unwrap();
        let md = db.export_markdown("2026-12-06").unwrap();
        assert!(md.contains("昨日遗留"));

        let mut db2 = Database::open_in_memory(None).expect("open second db");
        let count = db2.import_json(&json).unwrap();
        assert_eq!(count, 1);
        let snap3 = db2.get_snapshot("2026-12-06").unwrap();
        assert_eq!(snap3.today_tasks.len(), 1);
        assert_eq!(snap3.today_tasks[0].subtasks.len(), 1);
    }

    #[test]
    fn backup_pruning_keeps_last_seven() {
        let temp_dir = std::env::temp_dir().join(format!("floatplan_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).unwrap();
        for day in 1..=10 {
            let file = temp_dir.join(format!("floating-todo-2026-12-{day:02}.db"));
            fs::write(file, b"sqlite").unwrap();
        }
        let db = Database::open_in_memory(Some(temp_dir.clone())).unwrap();
        db.prune_old_backups(&temp_dir, 7).unwrap();
        let status = db.get_backup_status();
        assert_eq!(status.backup_count, 7);
        assert_eq!(status.last_backup_at.as_deref(), Some("2026-12-10"));
        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn legacy_settings_deserialize_with_periodic_defaults() {
        let legacy_json = r#"{
            "opacity": 0.85,
            "dailyCapacityMin": 300,
            "rolloverHour": 4,
            "sortMode": "smart",
            "showCapsuleTimer": false,
            "soundEnabled": true,
            "autostartEnabled": false,
            "windowMode": "panel",
            "panelX": null,
            "panelY": null,
            "capsuleX": null,
            "capsuleY": null
        }"#;
        let parsed: Settings = serde_json::from_str(legacy_json).expect("parse legacy settings");
        assert_eq!(parsed.panel_width, None);
        assert_eq!(parsed.panel_height, None);
        assert_eq!(parsed.periodic_reminders.len(), 1);
        assert_eq!(parsed.periodic_reminders[0].interval_min, 60);

        let db = Database::open_in_memory(None).expect("open memory db");
        let mut custom = parsed;
        custom.panel_width = Some(460);
        custom.panel_height = Some(720);
        custom.periodic_reminders[0].interval_min = 2; // Should clamp to 5
        custom.periodic_reminders[0].title = "   ".to_string(); // Should default
        let saved = db.save_settings(custom).expect("save settings");
        assert_eq!(saved.panel_width, Some(460));
        assert_eq!(saved.panel_height, Some(720));
        assert_eq!(saved.periodic_reminders[0].interval_min, 5);
        assert_eq!(saved.periodic_reminders[0].title, "定期休息提醒");

        let reloaded = db.get_settings().expect("reload settings");
        assert_eq!(reloaded, saved);
        assert_eq!(Settings::default().daily_capacity_min, 480);
    }

    #[test]
    fn single_task_exclusive_focus_switches_cleanly() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let mut ids = Vec::new();
        for idx in 0..5 {
            let task = db
                .create_task(CreateTaskInput {
                    title: format!("任务 {idx}"),
                    priority: Some("P2".to_string()),
                    estimated_min: Some(30),
                    start_at: None,
                    due_at: None,
                    notes: None,
                    tags: Vec::new(),
                    scheduled_date: "2026-12-07".to_string(),
                    recurrence: None,
                    source_app: None,
                })
                .unwrap();
            ids.push(task.id);
        }

        for id in &ids {
            assert!(db.toggle_focus(id).is_ok());
            let focused_count: i64 = db
                .conn
                .query_row(
                    "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND is_focused = 1",
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(focused_count, 1);
            let active = db.get_task_by_id(id).unwrap();
            assert!(active.is_focused && active.focus_started_at.is_some());
        }

        db.stop_focus(&ids[4]).unwrap();
        let focused_count: i64 = db
            .conn
            .query_row(
                "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND is_focused = 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(focused_count, 0);
    }

    #[test]
    fn update_task_clears_nullable_fields_with_json_null() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let task = db
            .create_task(CreateTaskInput {
                title: "支持清除截止时间".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: Some(45),
                start_at: Some("2026-12-07T09:00:00Z".to_string()),
                due_at: Some("2026-12-07T18:00:00Z".to_string()),
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-07".to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();

        // Update only priority; start_at, due_at and estimated_min omitted => keep existing
        let partial_json = format!(r#"{{"id": "{}", "priority": "P0"}}"#, task.id);
        let partial_input: UpdateTaskInput = serde_json::from_str(&partial_json).unwrap();
        let after_partial = db.update_task(partial_input).unwrap();
        assert_eq!(after_partial.priority, "P0");
        assert_eq!(after_partial.estimated_min, Some(45));
        assert_eq!(after_partial.start_at.as_deref(), Some("2026-12-07T09:00:00Z"));
        assert_eq!(after_partial.due_at.as_deref(), Some("2026-12-07T18:00:00Z"));

        // Explicitly pass null => clear all nullable fields
        let clear_json = format!(
            r#"{{"id": "{}", "estimatedMin": null, "startAt": null, "dueAt": null}}"#,
            task.id
        );
        let clear_input: UpdateTaskInput = serde_json::from_str(&clear_json).unwrap();
        let after_clear = db.update_task(clear_input).unwrap();
        assert_eq!(after_clear.estimated_min, None);
        assert_eq!(after_clear.start_at, None);
        assert_eq!(after_clear.due_at, None);
    }

    #[test]
    fn cross_day_task_stays_in_today_tasks_instead_of_rollover() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let ongoing = db
            .create_task(CreateTaskInput {
                title: "跨 3 天开发".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: Some(720),
                start_at: Some("2026-12-06T09:00:00+08:00".to_string()),
                due_at: Some("2026-12-09T18:00:00+08:00".to_string()),
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-06".to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();

        let snap = db.get_snapshot("2026-12-07").unwrap();
        assert!(snap.rollover_tasks.is_empty());
        assert_eq!(snap.today_tasks.len(), 1);
        assert_eq!(snap.today_tasks[0].id, ongoing.id);
    }

    #[test]
    fn ai_helpers_token_filter_subtasks_complete_and_defer() {
        let mut db = Database::open_in_memory(None).expect("open memory db");
        let s1 = db.ensure_ai_api_token().expect("ensure token");
        assert!(!s1.ai_api_token.is_empty());
        assert!(s1.ai_api_enabled);
        assert_eq!(s1.ai_api_port, 21740);

        let s1_again = db.ensure_ai_api_token().expect("ensure token idempotent");
        assert_eq!(s1_again.ai_api_token, s1.ai_api_token);

        let s2 = db.regenerate_ai_api_token().expect("regen token");
        assert!(!s2.ai_api_token.is_empty());
        assert_ne!(s2.ai_api_token, s1.ai_api_token);

        let created = db
            .create_task_with_subtasks(
                CreateTaskInput {
                    title: "准备 Sprint 评审".to_string(),
                    priority: Some("p0".to_string()),
                    estimated_min: Some(45),
                    start_at: None,
                    due_at: None,
                    notes: None,
                    tags: Vec::new(),
                    scheduled_date: "2026-12-08".to_string(),
            recurrence: None,
            source_app: None,
                },
                &["整理演示".to_string(), "  ".to_string(), "发送议程".to_string()],
            )
            .expect("create with subtasks");
        assert_eq!(created.priority, "P0");
        assert_eq!(created.subtasks.len(), 2);
        assert_eq!(created.subtasks[0].title, "整理演示");
        assert_eq!(created.subtasks[1].title, "发送议程");

        let filtered = db
            .list_tasks_filtered(&TaskFilter {
                date: Some("2026-12-08".to_string()),
                status: Some("pending".to_string()),
                priority: Some("p0".to_string()),
                query: Some("sprint".to_string()),
                include_deleted: false,
            })
            .expect("list filtered");
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].id, created.id);

        // Idempotent complete/reopen
        let c1 = db.set_task_completed(&created.id, true).unwrap();
        assert_eq!(c1.status, "completed");
        let c2 = db.set_task_completed(&created.id, true).unwrap();
        assert_eq!(c2.completed_at, c1.completed_at);
        let p1 = db.set_task_completed(&created.id, false).unwrap();
        assert_eq!(p1.status, "pending");
        let p2 = db.set_task_completed(&created.id, false).unwrap();
        assert_eq!(p2.status, "pending");

        // Defer modes: plus_1h, tomorrow, today
        let d1 = db.defer_task(&created.id, "plus_1h", "2026-12-08").unwrap();
        assert!(d1.due_at.is_some());
        let d2 = db.defer_task(&created.id, "tomorrow", "2026-12-08").unwrap();
        assert_eq!(d2.scheduled_date, "2026-12-09");
        let d3 = db.defer_task(&created.id, "today", "2026-12-08").unwrap();
        assert_eq!(d3.scheduled_date, "2026-12-08");
    }

    #[test]
    fn focus_state_machine_and_notify_resolution() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let task = db
            .create_task(CreateTaskInput {
                title: "Claude Code 重构登录模块".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: Some(45),
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-09".to_string(),
            recurrence: None,
            source_app: None,
            })
            .unwrap();

        let source = SourceWindowMeta {
            source_app: Some("Cursor".to_string()),
            source_bundle_id: Some("com.todesktop.230313mzl4w4u92".to_string()),
            source_window_title: Some("OPC".to_string()),
            source_pid: Some(1234),
            source_cwd: Some("/Users/dev/OPC".to_string()),
        };

        // Transition to waiting with auto_focus=true settles/pauses timer and binds source
        let waiting = db
            .set_focus_state(&task.id, "waiting", Some("Agent running tests"), Some(&source), true)
            .unwrap();
        assert!(waiting.is_focused);
        assert_eq!(waiting.focus_state, "waiting");
        assert!(waiting.focus_started_at.is_none());
        assert_eq!(waiting.attention_message.as_deref(), Some("Agent running tests"));
        assert_eq!(waiting.source_app.as_deref(), Some("Cursor"));

        // Resolve by partial title or active focus slot
        assert_eq!(db.resolve_notify_target(None, Some("重构登录")).unwrap(), task.id);
        assert_eq!(db.resolve_notify_target(None, None).unwrap(), task.id);

        // Transition to needs_attention preserves source metadata even if new notify passes None
        let attention = db
            .set_focus_state(&task.id, "needs_attention", Some("Tests failed, check output"), None, true)
            .unwrap();
        assert_eq!(attention.focus_state, "needs_attention");
        assert!(attention.focus_started_at.is_none());
        assert_eq!(attention.source_app.as_deref(), Some("Cursor"));
        assert_eq!(
            attention.attention_message.as_deref(),
            Some("Tests failed, check output")
        );

        // Returning to focusing resumes timer and clears attention_message
        let focusing = db
            .set_focus_state(&task.id, "focusing", None, None, true)
            .unwrap();
        assert_eq!(focusing.focus_state, "focusing");
        assert!(focusing.focus_started_at.is_some());
        assert_eq!(focusing.attention_message, None);
        assert_eq!(focusing.source_app.as_deref(), Some("Cursor"));
    }

    #[test]
    fn cross_midnight_recurring_task_preserves_span() {
        let start = Local
            .with_ymd_and_hms(2026, 12, 11, 22, 0, 0)
            .single()
            .unwrap()
            .with_timezone(&Utc)
            .to_rfc3339();
        let due = Local
            .with_ymd_and_hms(2026, 12, 12, 1, 0, 0)
            .single()
            .unwrap()
            .with_timezone(&Utc)
            .to_rfc3339();

        let (next_start, next_due) = shift_task_timestamps_to_date(
            Some(start.as_str()),
            Some(due.as_str()),
            "2026-12-11",
            "2026-12-12",
        );
        let ns = DateTime::parse_from_rfc3339(next_start.as_deref().unwrap())
            .unwrap()
            .with_timezone(&Local);
        let nd = DateTime::parse_from_rfc3339(next_due.as_deref().unwrap())
            .unwrap()
            .with_timezone(&Local);
        assert_eq!(ns.date_naive(), NaiveDate::from_ymd_opt(2026, 12, 12).unwrap());
        assert_eq!(ns.hour(), 22);
        assert_eq!(nd.date_naive(), NaiveDate::from_ymd_opt(2026, 12, 13).unwrap());
        assert_eq!(nd.hour(), 1);
        assert_eq!((nd - ns).num_hours(), 3);
    }

    #[test]
    fn daily_focus_logs_split_across_rollover_and_reset_per_day() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let start_utc = Local
            .with_ymd_and_hms(2026, 12, 10, 3, 50, 0)
            .single()
            .unwrap()
            .with_timezone(&Utc);
        let end_utc = Local
            .with_ymd_and_hms(2026, 12, 10, 4, 20, 0)
            .single()
            .unwrap()
            .with_timezone(&Utc);

        // With rollover_hour = 4: 03:50..04:00 (10m) belongs to 2026-12-09; 04:00..04:20 (20m) belongs to 2026-12-10
        db.record_focus_segment(start_utc, end_utc, 4);
        assert_eq!(db.get_daily_focused_sec("2026-12-09"), 600);
        assert_eq!(db.get_daily_focused_sec("2026-12-10"), 1200);
        assert_eq!(db.get_daily_focused_sec("2026-12-11"), 0);

        let snap_day10 = db.get_snapshot("2026-12-10").unwrap();
        assert_eq!(snap_day10.today_focused_sec, 1200);
        let snap_day11 = db.get_snapshot("2026-12-11").unwrap();
        assert_eq!(snap_day11.today_focused_sec, 0);
    }

    #[test]
    fn toggle_subtask_bidirectional_auto_complete_respects_setting() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let task = db
            .create_task(CreateTaskInput {
                title: "拆解需求".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: None,
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-14".to_string(),
                recurrence: None,
                source_app: None,
            })
            .unwrap();
        let s1 = db.add_subtask(&task.id, "步骤 1").unwrap();
        let s2 = db.add_subtask(&task.id, "步骤 2").unwrap();

        // Default setting is enabled: completing s1 keeps parent pending; completing s2 auto-completes parent
        db.toggle_subtask(&s1.id).unwrap();
        assert_eq!(db.get_task_by_id(&task.id).unwrap().status, "pending");
        db.toggle_subtask(&s2.id).unwrap();
        assert_eq!(db.get_task_by_id(&task.id).unwrap().status, "completed");

        // Unchecking s1 auto-reopens parent to pending
        db.toggle_subtask(&s1.id).unwrap();
        assert_eq!(db.get_task_by_id(&task.id).unwrap().status, "pending");

        // Disable setting: completing all subtasks leaves parent pending
        let mut settings = db.get_settings().unwrap();
        settings.auto_complete_on_subtasks_done = false;
        db.save_settings(settings).unwrap();

        db.toggle_subtask(&s1.id).unwrap();
        assert_eq!(db.get_task_by_id(&task.id).unwrap().status, "pending");
    }

    #[test]
    fn snapshot_includes_upcoming_7_days_only() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let make = |title: &str, date: &str| {
            db.create_task(CreateTaskInput {
                title: title.to_string(),
                priority: Some("P2".to_string()),
                estimated_min: None,
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: date.to_string(),
                recurrence: None,
                source_app: None,
            })
            .unwrap()
        };
        let _today = make("Today", "2026-12-14");
        let t_tomorrow = make("Tomorrow", "2026-12-15");
        let t_day7 = make("Day7", "2026-12-21");
        let _t_day8 = make("Day8", "2026-12-22");

        let snap = db.get_snapshot("2026-12-14").unwrap();
        assert_eq!(snap.today_tasks.len(), 1);
        assert_eq!(snap.upcoming_tasks.len(), 2);
        assert_eq!(snap.upcoming_tasks[0].id, t_tomorrow.id);
        assert_eq!(snap.upcoming_tasks[1].id, t_day7.id);
    }

    #[test]
    fn screen_lock_pause_and_unlock_resume_focus_correctly() {
        let db = Database::open_in_memory(None).expect("open memory db");
        let make = |title: &str| {
            db.create_task(CreateTaskInput {
                title: title.to_string(),
                priority: Some("P1".to_string()),
                estimated_min: None,
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2026-12-15".to_string(),
                recurrence: None,
                source_app: None,
            })
            .unwrap()
        };

        let running_task = make("Running Focus");
        let paused_task = make("Manually Paused");
        let completed_task = make("Will Complete");

        db.toggle_focus(&paused_task.id).unwrap();
        db.toggle_focus(&paused_task.id).unwrap(); // pause manually
        db.toggle_focus(&running_task.id).unwrap();
        // Simulate a paused secondary waiting task persisted in DB (e.g. from AI/legacy)
        db.conn
            .execute(
                "UPDATE tasks SET is_focused = 1, focus_started_at = NULL WHERE id = ?1",
                params![paused_task.id],
            )
            .unwrap();

        // Set deterministic focus_started_at = now - 120s
        let started_at = Utc::now() - Duration::seconds(120);
        db.conn
            .execute(
                "UPDATE tasks SET focus_started_at = ?1 WHERE id = ?2",
                params![started_at.to_rfc3339(), running_task.id],
            )
            .unwrap();

        let lock_at = started_at + Duration::seconds(120);
        let paused_ids = db.pause_running_focus_at(lock_at).unwrap();
        assert_eq!(paused_ids, vec![running_task.id.clone()]);
        assert!(!paused_ids.contains(&paused_task.id));

        let running_after_lock = db.get_task_by_id(&running_task.id).unwrap();
        assert!(running_after_lock.is_focused);
        assert!(running_after_lock.focus_started_at.is_none());
        assert_eq!(running_after_lock.actual_sec, 120);

        // Complete an unrelated task while locked
        db.toggle_complete(&completed_task.id).unwrap();

        let resumed = db.resume_focus_after_screen_unlock(&paused_ids).unwrap();
        assert_eq!(resumed, vec![running_task.id.clone()]);

        let running_after_unlock = db.get_task_by_id(&running_task.id).unwrap();
        assert!(running_after_unlock.focus_started_at.is_some());
        let manually_paused_after_unlock = db.get_task_by_id(&paused_task.id).unwrap();
        assert!(manually_paused_after_unlock.focus_started_at.is_none());
    }

    #[test]
    fn periodic_reminder_deserializes_legacy_json_without_quiet_ranges() {
        let legacy = r#"{"id":"rest","title":"Rest","intervalMin":60,"startTime":"09:00","endTime":"18:00","weekdaysOnly":true,"enabled":true}"#;
        let parsed: PeriodicReminder = serde_json::from_str(legacy).expect("parse legacy reminder");
        assert!(parsed.quiet_ranges.is_empty());

        let defaults = default_periodic_reminders();
        assert_eq!(defaults[0].quiet_ranges.len(), 1);
        assert_eq!(defaults[0].quiet_ranges[0].start_time, "12:00");
        assert_eq!(defaults[0].quiet_ranges[0].end_time, "13:30");
    }

    #[test]
    fn overdue_weekly_recurrence_preserves_original_weekday() {
        // 2026-12-14 is Monday; completed on Wednesday 2026-12-16 -> next Monday 2026-12-21
        assert_eq!(
            next_recurrence_date("2026-12-14", "weekly", "2026-12-16", false).as_deref(),
            Some("2026-12-21")
        );
        // Completed exactly 7 days late on Monday 2026-12-21 -> next Monday 2026-12-28
        assert_eq!(
            next_recurrence_date("2026-12-14", "weekly", "2026-12-21", false).as_deref(),
            Some("2026-12-28")
        );
    }

    #[test]
    fn p1_monthly_biweekly_custom_and_cn_workdays() {
        assert_eq!(normalize_recurrence(Some("monthly")).as_deref(), Some("monthly"));
        assert_eq!(normalize_recurrence(Some("biweekly")).as_deref(), Some("biweekly"));
        assert_eq!(normalize_recurrence(Some("every:3d")).as_deref(), Some("every:3d"));
        assert_eq!(normalize_recurrence(Some("every:1d")).as_deref(), Some("daily"));
        assert_eq!(normalize_recurrence(Some("every:7d")).as_deref(), Some("weekly"));
        assert_eq!(normalize_recurrence(Some("every:14d")).as_deref(), Some("biweekly"));
        assert_eq!(normalize_recurrence(Some("every:0d")), None);

        // Monthly end-of-month clamping (regular Feb, leap Feb, 30-day April)
        assert_eq!(
            next_recurrence_date("2026-01-31", "monthly", "2026-01-31", false).as_deref(),
            Some("2026-02-28")
        );
        assert_eq!(
            next_recurrence_date("2028-01-31", "monthly", "2028-01-31", false).as_deref(),
            Some("2028-02-29")
        );
        assert_eq!(
            next_recurrence_date("2026-03-31", "monthly", "2026-03-31", false).as_deref(),
            Some("2026-04-30")
        );
        // Biweekly preserves 14-day cadence when overdue
        assert_eq!(
            next_recurrence_date("2026-12-01", "biweekly", "2026-12-04", false).as_deref(),
            Some("2026-12-15")
        );
        assert_eq!(
            next_recurrence_date("2026-12-01", "biweekly", "2026-12-16", false).as_deref(),
            Some("2026-12-29")
        );
        // Custom interval
        assert_eq!(
            next_recurrence_date("2026-12-10", "every:3d", "2026-12-10", false).as_deref(),
            Some("2026-12-13")
        );
        // CN statutory holiday skip & makeup workday (2026-01-01..03 holiday, 2026-01-04 Sun makeup workday)
        assert_eq!(
            next_recurrence_date("2025-12-31", "weekdays", "2025-12-31", true).as_deref(),
            Some("2026-01-04")
        );
        // Without CN holidays flag, 2026-01-01 Thu is treated as normal weekday
        assert_eq!(
            next_recurrence_date("2025-12-31", "weekdays", "2025-12-31", false).as_deref(),
            Some("2026-01-01")
        );
    }

    #[test]
    fn unified_backup_round_trips_appearance_prefs_and_supports_v1() {
        let mut db = Database::open_in_memory(None).expect("open db");
        let prefs = serde_json::json!({ "preset": "mist", "petMode": "panel" });
        let exported = db.export_json_with_appearance(Some(prefs.clone())).expect("export v2");
        assert!(exported.contains(r#""version": 2"#));
        assert!(exported.contains(r#""appearancePrefs""#));

        let (_count, imported_prefs) = db.import_json_with_result(&exported).expect("import v2");
        assert_eq!(imported_prefs, Some(prefs));

        // v1 backup without appearancePrefs still imports cleanly
        let mut parsed: serde_json::Value = serde_json::from_str(&exported).expect("parse json");
        parsed["version"] = serde_json::json!(1);
        parsed.as_object_mut().unwrap().remove("appearancePrefs");
        let v1_str = serde_json::to_string(&parsed).expect("serialize v1");
        let (_c2, prefs_v1) = db.import_json_with_result(&v1_str).expect("import v1");
        assert!(prefs_v1.is_none());
    }

    #[test]
    fn export_and_import_json_preserves_daily_focus_logs() {
        let db = Database::open_in_memory(None).expect("open db");
        db.conn
            .execute(
                "INSERT INTO daily_focus_logs (logical_date, focused_sec, updated_at) VALUES (?1, ?2, ?3)",
                params!["2026-12-15", 3600_i64, "2026-12-15T18:00:00Z"],
            )
            .expect("seed focus log");

        let exported = db.export_json().expect("export json");
        let mut db2 = Database::open_in_memory(None).expect("open db2");
        db2.import_json(&exported).expect("import json");
        assert_eq!(db2.get_daily_focused_sec("2026-12-15"), 3600);
    }

    #[test]
    fn panel_opacity_migration_upgrades_legacy_092_once_and_preserves_custom() {
        // 1. Legacy default 0.92 migrates to 0.96 on first run
        let db = Database::open_in_memory(None).expect("open db");
        let mut legacy = Settings::default();
        legacy.opacity = 0.92;
        db.save_settings(legacy).expect("save legacy 0.92");
        db.conn
            .execute(
                "DELETE FROM settings WHERE key = 'panel_opacity_default_v2_migrated'",
                [],
            )
            .expect("clear migration flag");
        db.migrate_panel_opacity_default().expect("run migration");
        assert!((db.get_settings().unwrap().opacity - 0.96).abs() < 0.001);

        // 2. Manual 0.92 saved AFTER migration stays 0.92 on subsequent calls
        let mut manual = db.get_settings().unwrap();
        manual.opacity = 0.92;
        db.save_settings(manual).expect("save manual 0.92");
        db.migrate_panel_opacity_default().expect("re-run migration");
        assert!((db.get_settings().unwrap().opacity - 0.92).abs() < 0.001);

        // 3. Custom 0.85 is untouched even on first run
        let db_custom = Database::open_in_memory(None).expect("open db_custom");
        let mut custom = Settings::default();
        custom.opacity = 0.85;
        db_custom.save_settings(custom).expect("save custom 0.85");
        db_custom
            .conn
            .execute(
                "DELETE FROM settings WHERE key = 'panel_opacity_default_v2_migrated'",
                [],
            )
            .expect("clear migration flag");
        db_custom
            .migrate_panel_opacity_default()
            .expect("run custom migration");
        assert!((db_custom.get_settings().unwrap().opacity - 0.85).abs() < 0.001);
    }

    #[test]
    fn inbox_tags_search_and_move_to_inbox() {
        let mut db = Database::open_in_memory(None).expect("open db");
        let inbox_item = db
            .create_task(CreateTaskInput {
                title: "整理灵感清单".to_string(),
                priority: Some("P2".to_string()),
                estimated_min: Some(20),
                start_at: None,
                due_at: None,
                notes: Some("周末复盘用".to_string()),
                tags: vec!["#工作".to_string(), "工作".to_string(), "#Idea".to_string()],
                scheduled_date: "".to_string(),
                recurrence: None,
                source_app: None,
            })
            .unwrap();
        assert_eq!(inbox_item.tags, vec!["工作", "Idea"]);
        assert_eq!(inbox_item.scheduled_date, "");

        let old_task = db
            .create_task(CreateTaskInput {
                title: "昨日评审".to_string(),
                priority: Some("P1".to_string()),
                estimated_min: Some(30),
                start_at: None,
                due_at: None,
                notes: None,
                tags: vec!["设计".to_string()],
                scheduled_date: "2026-12-10".to_string(),
                recurrence: None,
                source_app: None,
            })
            .unwrap();

        let snap = db.get_snapshot("2026-12-15").unwrap();
        assert_eq!(snap.inbox_tasks.len(), 1);
        assert_eq!(snap.inbox_tasks[0].id, inbox_item.id);
        assert_eq!(snap.rollover_tasks.len(), 1);
        assert_eq!(snap.rollover_tasks[0].id, old_task.id);

        db.rollover_tasks("move_to_inbox", &[old_task.id.clone()], "2026-12-15")
            .unwrap();
        let snap2 = db.get_snapshot("2026-12-15").unwrap();
        assert_eq!(snap2.rollover_tasks.len(), 0);
        assert_eq!(snap2.inbox_tasks.len(), 2);

        let by_tag = db.search_tasks("", Some("#idea"), 20).unwrap();
        assert_eq!(by_tag.len(), 1);
        assert_eq!(by_tag[0].id, inbox_item.id);

        let by_note = db.search_tasks("周末复盘", None, 20).unwrap();
        assert_eq!(by_note.len(), 1);
        assert_eq!(by_note[0].id, inbox_item.id);
    }

    #[test]
    fn quick_capture_shortcut_migration_upgrades_alt_space_once() {
        let db = Database::open_in_memory(None).expect("open db");
        let mut legacy = Settings::default();
        legacy.shortcut_quick_capture = "Alt+Space".to_string();
        db.save_settings(legacy).unwrap();
        db.conn
            .execute(
                "DELETE FROM settings WHERE key = 'shortcut_quick_capture_v3_migrated'",
                [],
            )
            .unwrap();
        db.migrate_quick_capture_shortcut_v3().unwrap();
        assert_eq!(db.get_settings().unwrap().shortcut_quick_capture, "Alt+N");

        // Manual choice stays untouched on re-run
        let db_custom = Database::open_in_memory(None).expect("open db_custom");
        let mut custom = Settings::default();
        custom.shortcut_quick_capture = "Control+Shift+Space".to_string();
        db_custom.save_settings(custom).unwrap();
        db_custom
            .conn
            .execute(
                "DELETE FROM settings WHERE key = 'shortcut_quick_capture_v3_migrated'",
                [],
            )
            .unwrap();
        db_custom.migrate_quick_capture_shortcut_v3().unwrap();
        assert_eq!(
            db_custom.get_settings().unwrap().shortcut_quick_capture,
            "Control+Shift+Space"
        );
    }

    #[test]
    fn settings_ear_focus_strip_pinned_and_drawer_hover_open_defaults_and_roundtrip() {
        let defaults = Settings::default();
        assert!(!defaults.ear_focus_strip_pinned);
        assert!(defaults.drawer_hover_open);

        let default_json = serde_json::to_string(&defaults).expect("serialize defaults");
        assert!(default_json.contains("\"earFocusStripPinned\":false"));
        assert!(default_json.contains("\"drawerHoverOpen\":true"));

        let legacy: Settings = serde_json::from_str(
            r#"{"opacity":0.9,"dailyCapacityMin":480,"rolloverHour":4,"sortMode":"smart","showCapsuleTimer":false,"soundEnabled":true,"autostartEnabled":false,"windowMode":"panel"}"#,
        )
        .expect("deserialize legacy settings without earFocusStripPinned/drawerHoverOpen");
        assert!(!legacy.ear_focus_strip_pinned);
        assert!(legacy.drawer_hover_open);

        let explicit_false: Settings = serde_json::from_str(
            r#"{"opacity":0.9,"dailyCapacityMin":480,"rolloverHour":4,"sortMode":"smart","showCapsuleTimer":false,"soundEnabled":true,"autostartEnabled":false,"windowMode":"panel","drawerHoverOpen":false,"earFocusStripPinned":true}"#,
        )
        .expect("deserialize explicit persisted values");
        assert!(!explicit_false.drawer_hover_open);
        assert!(explicit_false.ear_focus_strip_pinned);

        let db = Database::open_in_memory(None).expect("open db");
        let mut s = db.get_settings().expect("read defaults");
        assert!(!s.ear_focus_strip_pinned);
        assert!(s.drawer_hover_open);

        s.ear_focus_strip_pinned = true;
        s.drawer_hover_open = false;
        db.save_settings(s).expect("save settings");
        let loaded = db.get_settings().expect("reload settings");
        assert!(loaded.ear_focus_strip_pinned);
        assert!(!loaded.drawer_hover_open);
    }

    #[test]
    fn settings_drawer_custom_height_and_default_priority_p1() {
        let defaults = Settings::default();
        assert_eq!(defaults.drawer_custom_height, None);

        let default_json = serde_json::to_string(&defaults).expect("serialize defaults");
        assert!(default_json.contains("\"drawerCustomHeight\":null"));

        let legacy: Settings = serde_json::from_str(
            r#"{"opacity":0.9,"dailyCapacityMin":480,"rolloverHour":4,"sortMode":"smart","showCapsuleTimer":false,"soundEnabled":true,"autostartEnabled":false,"windowMode":"panel"}"#,
        )
        .expect("deserialize legacy settings without drawerCustomHeight");
        assert_eq!(legacy.drawer_custom_height, None);

        let mut db = Database::open_in_memory(None).expect("open db");
        let mut s = db.get_settings().expect("read defaults");
        assert_eq!(s.drawer_custom_height, None);

        s.drawer_custom_height = Some(960);
        let saved = db.save_settings(s).expect("save drawer_custom_height");
        assert_eq!(saved.drawer_custom_height, Some(960));

        let saved_json = serde_json::to_string(&saved).expect("serialize saved settings");
        assert!(saved_json.contains("\"drawerCustomHeight\":960"));

        let loaded = db.get_settings().expect("reload settings");
        assert_eq!(loaded.drawer_custom_height, Some(960));

        let created = db
            .create_task(CreateTaskInput {
                title: "默认优先级任务".to_string(),
                priority: None,
                estimated_min: Some(30),
                start_at: None,
                due_at: None,
                notes: None,
                tags: Vec::new(),
                scheduled_date: "2027-01-02".to_string(),
                recurrence: None,
                source_app: None,
            })
            .expect("create task with default priority");
        assert_eq!(created.priority, "P1");

        let created_with_sub = db
            .create_task_with_subtasks(
                CreateTaskInput {
                    title: "带子任务默认优先级".to_string(),
                    priority: None,
                    estimated_min: None,
                    start_at: None,
                    due_at: None,
                    notes: None,
                    tags: Vec::new(),
                    scheduled_date: "2027-01-02".to_string(),
                    recurrence: None,
                    source_app: None,
                },
                &["步骤一".to_string()],
            )
            .expect("create task with subtasks and default priority");
        assert_eq!(created_with_sub.priority, "P1");

        assert_eq!(normalize_priority("unknown"), "P1");
        assert_eq!(normalize_priority(""), "P1");

        db.conn
            .execute(
                "INSERT INTO tasks (id, title, scheduled_date, created_at, updated_at) VALUES ('schema-default-1', 'schema check', '2027-01-02', '2027-01-02T00:00:00Z', '2027-01-02T00:00:00Z')",
                [],
            )
            .expect("insert task omitting priority");
        let schema_default = db
            .get_task_by_id("schema-default-1")
            .expect("fetch schema default task");
        assert_eq!(schema_default.priority, "P1");
    }
}
