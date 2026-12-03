import { DayOfWeek } from "@/types";

export const DAYS_OF_WEEK_MAP: DayOfWeek[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * Formats a Date into YYYY-MM-DD in the specified IANA timezone or the runtime's local timezone.
 * Never uses UTC `.toISOString().split("T")[0]` unless timezone is explicitly "UTC".
 */
export function getLocalDateStr(d: Date = new Date(), timeZone?: string): string {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);
    } catch {
      // Fallback to local if timezone string is invalid
    }
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns DayOfWeek name ("Sunday".."Saturday") for a Date in the specified timezone or local timezone.
 */
export function getLocalDayOfWeek(d: Date = new Date(), timeZone?: string): DayOfWeek {
  if (timeZone) {
    try {
      const weekday = new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        timeZone,
      }).format(d);
      if (DAYS_OF_WEEK_MAP.includes(weekday as DayOfWeek)) {
        return weekday as DayOfWeek;
      }
    } catch {
      // Fallback below
    }
  }
  return DAYS_OF_WEEK_MAP[d.getDay()];
}

/**
 * Returns numeric day index (0 = Sunday .. 6 = Saturday) in the specified timezone or local timezone.
 */
export function getLocalDayIndex(d: Date = new Date(), timeZone?: string): number {
  const dayName = getLocalDayOfWeek(d, timeZone);
  return DAYS_OF_WEEK_MAP.indexOf(dayName);
}

/**
 * Extracts a YYYY-MM-DD local calendar date string from an ISO timestamp or date string.
 * If the string is already YYYY-MM-DD, returns it unchanged.
 */
export function extractLocalDateFromTimestamp(
  isoOrDate?: string | null,
  timeZone?: string
): string | null {
  if (!isoOrDate) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    return isoOrDate;
  }
  const parsed = new Date(isoOrDate);
  if (isNaN(parsed.getTime())) {
    return isoOrDate.split("T")[0] || null;
  }
  return getLocalDateStr(parsed, timeZone);
}

/**
 * Computes exact UTC ISO start (00:00:00.000) and end (23:59:59.999) bounds
 * for a given local YYYY-MM-DD calendar date in a specific IANA timezone.
 */
export function getUtcBoundsForLocalDate(
  dateStr: string,
  timeZone?: string
): { startUtcIso: string; endUtcIso: string } {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) {
    const fallbackStart = new Date();
    fallbackStart.setHours(0, 0, 0, 0);
    const fallbackEnd = new Date();
    fallbackEnd.setHours(23, 59, 59, 999);
    return {
      startUtcIso: fallbackStart.toISOString(),
      endUtcIso: fallbackEnd.toISOString(),
    };
  }

  if (timeZone) {
    try {
      const approxNoonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).formatToParts(approxNoonUtc);

      const map: Record<string, number> = {};
      for (const p of parts) {
        if (p.type !== "literal") {
          map[p.type] = parseInt(p.value, 10);
        }
      }
      const hourVal = map.hour === 24 ? 0 : map.hour;
      const tzAsUtcMs = Date.UTC(
        map.year,
        map.month - 1,
        map.day,
        hourVal,
        map.minute,
        map.second,
        0
      );
      const offsetMs = tzAsUtcMs - approxNoonUtc.getTime();
      const startUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - offsetMs;
      const endUtcMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999) - offsetMs;

      return {
        startUtcIso: new Date(startUtcMs).toISOString(),
        endUtcIso: new Date(endUtcMs).toISOString(),
      };
    } catch {
      // Fallback below
    }
  }

  const startLocal = new Date(y, m - 1, d, 0, 0, 0, 0);
  const endLocal = new Date(y, m - 1, d, 23, 59, 59, 999);
  return {
    startUtcIso: startLocal.toISOString(),
    endUtcIso: endLocal.toISOString(),
  };
}

function getWallClockInTimezone(
  d: Date,
  timeZone?: string | null
): { dateStr: string; secsSinceMidnight: number } {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).formatToParts(d);
      const map: Record<string, string> = {};
      for (const p of parts) {
        if (p.type !== "literal") map[p.type] = p.value;
      }
      const hour = map.hour === "24" ? 0 : parseInt(map.hour, 10);
      const minute = parseInt(map.minute, 10);
      const second = parseInt(map.second, 10);
      return {
        dateStr: `${map.year}-${map.month}-${map.day}`,
        secsSinceMidnight: (hour * 60 + minute) * 60 + second,
      };
    } catch {
      // Fallback to runtime local getters below
    }
  }
  return {
    dateStr: getLocalDateStr(d),
    secsSinceMidnight: (d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds(),
  };
}

/**
 * Computes overtime seconds relative to a quest's scheduled [startTime – endTime] wall-clock window
 * in the caller's timezone (or server-resolved timezone), handling both same-day shifts that run
 * past midnight and overnight shifts.
 */
export function computeWindowOvertimeSeconds(params: {
  startTime?: string | null;
  endTime?: string | null;
  now?: Date;
  timeZone?: string | null;
  sessionStartedAtIso?: string | null;
}): { isWindowOvertime: boolean; windowOvertimeSeconds: number } {
  const { startTime, endTime, now = new Date(), timeZone, sessionStartedAtIso } = params;
  if (!startTime || !endTime) {
    return { isWindowOvertime: false, windowOvertimeSeconds: 0 };
  }

  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) {
    return { isWindowOvertime: false, windowOvertimeSeconds: 0 };
  }

  const startSecs = (sh * 60 + sm) * 60;
  const endSecs = (eh * 60 + em) * 60;
  const nowWall = getWallClockInTimezone(now, timeZone);

  let dayDiff = 0;
  let startedSecs = nowWall.secsSinceMidnight;
  if (sessionStartedAtIso) {
    const parsedStart = new Date(sessionStartedAtIso);
    if (!isNaN(parsedStart.getTime())) {
      const startWall = getWallClockInTimezone(parsedStart, timeZone);
      startedSecs = startWall.secsSinceMidnight;
      const [ny, nm, nd] = nowWall.dateStr.split("-").map(Number);
      const [sy, smon, sd] = startWall.dateStr.split("-").map(Number);
      if (ny && nm && nd && sy && smon && sd) {
        dayDiff = Math.max(
          0,
          Math.round((Date.UTC(ny, nm - 1, nd) - Date.UTC(sy, smon - 1, sd)) / 86400000)
        );
      }
    }
  }

  let isOver = false;
  let overSecs = 0;

  if (endSecs >= startSecs) {
    // Daytime shift (e.g. 10:45 to 19:30), including spillover past midnight
    if (dayDiff >= 1) {
      isOver = true;
      overSecs = Math.max(0, dayDiff * 86400 + nowWall.secsSinceMidnight - endSecs);
    } else if (nowWall.secsSinceMidnight >= endSecs) {
      isOver = true;
      overSecs = nowWall.secsSinceMidnight - endSecs;
    }
  } else {
    // Overnight shift (e.g. 22:00 to 06:00)
    if (dayDiff >= 2 || (dayDiff === 1 && startedSecs < startSecs && nowWall.secsSinceMidnight >= endSecs)) {
      const endOffsetDays = startedSecs >= startSecs ? 1 : 0;
      isOver = true;
      overSecs = Math.max(0, (dayDiff - endOffsetDays) * 86400 + nowWall.secsSinceMidnight - endSecs);
    } else if (nowWall.secsSinceMidnight >= endSecs && nowWall.secsSinceMidnight < startSecs) {
      isOver = true;
      overSecs = nowWall.secsSinceMidnight - endSecs;
    }
  }

  return {
    isWindowOvertime: isOver,
    windowOvertimeSeconds: Math.max(0, Math.round(overSecs)),
  };
}

/**
 * Resolves scheduled window ([Time Window: HH:MM – HH:MM] / penalty_config.scheduled_start_time &
 * scheduled_end_time) OR explicit quest deadline (YYYY-MM-DDTHH:MM) to determine whether a quest
 * has crossed its scheduled end time and how many overtime seconds have elapsed past that limit.
 */
export function computeQuestOvertimeState(params: {
  quest: {
    category?: string | null;
    description?: string | null;
    penalty_config?: any;
    deadline?: string | null;
    start_date?: string | null;
    recurrence?: string | null;
    started_at?: string | null;
    is_sleep?: boolean;
  };
  now?: Date;
  timeZone?: string | null;
  sessionStartedAtIso?: string | null;
}): {
  isWindowOvertime: boolean;
  windowOvertimeSeconds: number;
  endTimeLabel: string;
  source: "window" | "deadline" | null;
} {
  const { quest, now = new Date(), timeZone, sessionStartedAtIso } = params;
  if (quest.category === "sleep" || quest.is_sleep) {
    return { isWindowOvertime: false, windowOvertimeSeconds: 0, endTimeLabel: "", source: null };
  }

  const nowWall = getWallClockInTimezone(now, timeZone);
  const pc = (quest.penalty_config as any) || {};
  const endTime =
    pc.scheduled_end_time ||
    quest.description?.match(/\[Time Window:\s*\d{1,2}:\d{2}\s*[–-]\s*(\d{1,2}:\d{2})\]/)?.[1];
  const startTime =
    pc.scheduled_start_time ||
    quest.description?.match(/\[Time Window:\s*(\d{1,2}:\d{2})\s*[–-]\s*\d{1,2}:\d{2}\]/)?.[1] ||
    (endTime ? "00:00" : undefined);

  // 1. Explicit daily / shift Time Window
  if (endTime && startTime) {
    const isOneTimeFuture =
      (!quest.recurrence || quest.recurrence === "none") &&
      Boolean(quest.start_date && quest.start_date > nowWall.dateStr) &&
      !sessionStartedAtIso;
    if (isOneTimeFuture) {
      return { isWindowOvertime: false, windowOvertimeSeconds: 0, endTimeLabel: endTime, source: "window" };
    }

    const res = computeWindowOvertimeSeconds({
      startTime,
      endTime,
      now,
      timeZone,
      sessionStartedAtIso: sessionStartedAtIso ?? quest.started_at ?? null,
    });
    return {
      isWindowOvertime: res.isWindowOvertime,
      windowOvertimeSeconds: res.windowOvertimeSeconds,
      endTimeLabel: endTime,
      source: "window",
    };
  }

  // 2. Fallback to explicit wall-clock deadline (e.g. "2026-12-03T19:30:00")
  if (quest.deadline) {
    const match = quest.deadline.match(/^(\d{4}-\d{2}-\d{2})T(\d{1,2}):(\d{2})/);
    if (match) {
      const dlDate = match[1];
      const dlHour = parseInt(match[2], 10);
      const dlMin = parseInt(match[3], 10);
      const dlLabel = `${String(dlHour).padStart(2, "0")}:${String(dlMin).padStart(2, "0")}`;
      const dlSecs = (dlHour * 60 + dlMin) * 60;

      const [ny, nm, nd] = nowWall.dateStr.split("-").map(Number);
      const [dy, dm, dd] = dlDate.split("-").map(Number);
      if (ny && nm && nd && dy && dm && dd) {
        const dayDiff = Math.round(
          (Date.UTC(ny, nm - 1, nd) - Date.UTC(dy, dm - 1, dd)) / 86400000
        );
        if (dayDiff > 0 || (dayDiff === 0 && nowWall.secsSinceMidnight >= dlSecs)) {
          return {
            isWindowOvertime: true,
            windowOvertimeSeconds: Math.max(0, dayDiff * 86400 + nowWall.secsSinceMidnight - dlSecs),
            endTimeLabel: dlLabel,
            source: "deadline",
          };
        }
      }
      return { isWindowOvertime: false, windowOvertimeSeconds: 0, endTimeLabel: dlLabel, source: "deadline" };
    }
  }

  return { isWindowOvertime: false, windowOvertimeSeconds: 0, endTimeLabel: "", source: null };
}
