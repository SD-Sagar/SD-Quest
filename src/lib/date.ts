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
