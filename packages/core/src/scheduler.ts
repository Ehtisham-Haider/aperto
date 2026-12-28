import type { DailyAllowanceState, ScheduleMode, ScheduleWindow } from './types.js';

export function getCycleKey(now: Date, resetHour: number, resetMinute: number): string {
  const shifted = new Date(now.getTime());
  const currentMinutes = shifted.getHours() * 60 + shifted.getMinutes();
  const resetMinutes = resetHour * 60 + resetMinute;
  if (currentMinutes < resetMinutes) {
    shifted.setDate(shifted.getDate() - 1);
  }
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, '0');
  const d = String(shifted.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function refreshDailyAllowance(state: DailyAllowanceState, now: Date): DailyAllowanceState {
  const currentKey = getCycleKey(now, state.resetHour, state.resetMinute);
  if (currentKey !== state.lastResetKey) {
    return {
      ...state,
      usedMinutes: 0,
      lastResetKey: currentKey,
    };
  }
  return state;
}

export function consumeRecreationMinutes(
  state: DailyAllowanceState,
  minutes: number,
  now: Date
): { state: DailyAllowanceState; remainingMinutes: number; exhausted: boolean } {
  const refreshed = refreshDailyAllowance(state, now);
  const nextUsed = Math.max(0, refreshed.usedMinutes + Math.max(0, minutes));
  const updated: DailyAllowanceState = { ...refreshed, usedMinutes: nextUsed };
  const remainingMinutes = Math.max(0, updated.dailyLimitMinutes - updated.usedMinutes);
  return {
    state: updated,
    remainingMinutes,
    exhausted: remainingMinutes === 0,
  };
}

export function isWindowActive(window: ScheduleWindow, now: Date): boolean {
  if (!window.enabled) return false;

  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;

  if (window.customDate && window.customDate !== todayStr) {
    return false;
  }

  const day = now.getDay();
  const currentMinute = now.getHours() * 60 + now.getMinutes();

  if (window.allDay) {
    return window.customDate === todayStr || window.daysOfWeek.includes(day);
  }

  // Standard same-day window
  if (window.startMinute <= window.endMinute) {
    const dayMatch = window.customDate === todayStr || window.daysOfWeek.includes(day);
    return dayMatch && currentMinute >= window.startMinute && currentMinute < window.endMinute;
  }

  // Overnight wrap (e.g. 22:00 -> 06:00)
  const prevDay = (day + 6) % 7;
  if (currentMinute >= window.startMinute) {
    return window.daysOfWeek.includes(day);
  }
  if (currentMinute < window.endMinute) {
    return window.daysOfWeek.includes(prevDay);
  }
  return false;
}

export function evaluateSchedule(
  windows: ScheduleWindow[],
  allowance: DailyAllowanceState,
  now: Date
): { activeMode: ScheduleMode; restrictionsActive: boolean; activeWindows: ScheduleWindow[]; allowanceRemaining: number } {
  const refreshedAllowance = refreshDailyAllowance(allowance, now);
  const allowanceRemaining = Math.max(0, refreshedAllowance.dailyLimitMinutes - refreshedAllowance.usedMinutes);
  const activeWindows = windows.filter((w) => isWindowActive(w, now));

  const strictWindow = activeWindows.find((w) => w.mode !== 'recreation');
  if (strictWindow) {
    return {
      activeMode: strictWindow.mode,
      restrictionsActive: true,
      activeWindows,
      allowanceRemaining,
    };
  }

  const recreationWindow = activeWindows.find((w) => w.mode === 'recreation');
  if (recreationWindow && allowanceRemaining > 0) {
    return {
      activeMode: 'recreation',
      restrictionsActive: false,
      activeWindows,
      allowanceRemaining,
    };
  }

  return {
    activeMode: allowanceRemaining > 0 ? 'recreation' : 'focus',
    restrictionsActive: allowanceRemaining === 0,
    activeWindows,
    allowanceRemaining,
  };
}
