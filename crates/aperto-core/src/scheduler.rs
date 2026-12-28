use chrono::{DateTime, Datelike, Duration, Timelike, Utc};

use crate::types::{DailyAllowanceState, ScheduleMode, ScheduleWindow};

pub fn cycle_key(now: DateTime<Utc>, reset_hour: u8, reset_minute: u8) -> String {
    let current_mins = now.hour() * 60 + now.minute();
    let reset_mins = (reset_hour as u32) * 60 + (reset_minute as u32);
    let shifted = if current_mins < reset_mins {
        now - Duration::days(1)
    } else {
        now
    };
    shifted.format("%Y-%m-%d").to_string()
}

pub fn refresh_allowance(state: &mut DailyAllowanceState, now: DateTime<Utc>) {
    let key = cycle_key(now, state.reset_hour, state.reset_minute);
    if key != state.last_reset_key {
        state.used_minutes = 0;
        state.last_reset_key = key;
    }
}

pub fn is_window_active(window: &ScheduleWindow, now: DateTime<Utc>) -> bool {
    if !window.enabled {
        return false;
    }
    let day = now.weekday().num_days_from_sunday() as u8;
    let current_minute = (now.hour() * 60 + now.minute()) as u16;
    if window.all_day {
        return window.days_of_week.contains(&day);
    }
    if window.start_minute <= window.end_minute {
        window.days_of_week.contains(&day)
            && current_minute >= window.start_minute
            && current_minute < window.end_minute
    } else {
        let prev_day = (day + 6) % 7;
        (current_minute >= window.start_minute && window.days_of_week.contains(&day))
            || (current_minute < window.end_minute && window.days_of_week.contains(&prev_day))
    }
}

pub fn evaluate_schedule(
    windows: &[ScheduleWindow],
    allowance: &mut DailyAllowanceState,
    now: DateTime<Utc>,
) -> (ScheduleMode, bool, u32) {
    refresh_allowance(allowance, now);
    let remaining = allowance.daily_limit_minutes.saturating_sub(allowance.used_minutes);
    if let Some(strict) = windows
        .iter()
        .find(|w| is_window_active(w, now) && w.mode != ScheduleMode::Recreation)
    {
        return (strict.mode.clone(), true, remaining);
    }
    if windows
        .iter()
        .any(|w| is_window_active(w, now) && w.mode == ScheduleMode::Recreation)
        && remaining > 0
    {
        return (ScheduleMode::Recreation, false, remaining);
    }
    if remaining == 0 {
        (ScheduleMode::Focus, true, 0)
    } else {
        (ScheduleMode::Recreation, false, remaining)
    }
}
