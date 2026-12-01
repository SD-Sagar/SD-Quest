import { cookies } from "next/headers";
import { DayOfWeek } from "@/types";
import {
  DAYS_OF_WEEK_MAP,
  getLocalDateStr,
  getLocalDayOfWeek,
  getLocalDayIndex,
  getUtcBoundsForLocalDate,
} from "./date";

export interface ServerLocalDateContext {
  todayStr: string;
  dayName: DayOfWeek;
  dayIndex: number;
  timeZone?: string;
  startUtcIso: string;
  endUtcIso: string;
}

/**
 * Resolves the hunter's true local date, weekday, timezone, and UTC day window
 * using `user_tz` (always live — never stale across midnight!) with fallback to `user_date`.
 */
export async function resolveServerLocalContext(): Promise<ServerLocalDateContext> {
  let userTz: string | undefined;
  let userDate: string | undefined;

  try {
    const cookieStore = await cookies();
    userTz = cookieStore.get("user_tz")?.value;
    userDate = cookieStore.get("user_date")?.value;
  } catch {
    // Non-request context fallback
  }

  const now = new Date();

  // Always prefer live IANA timezone first so stale user_date cookies cannot bleed across 12:00 AM
  if (userTz) {
    try {
      const todayStr = getLocalDateStr(now, userTz);
      const dayName = getLocalDayOfWeek(now, userTz);
      const dayIndex = getLocalDayIndex(now, userTz);
      const { startUtcIso, endUtcIso } = getUtcBoundsForLocalDate(todayStr, userTz);
      return { todayStr, dayName, dayIndex, timeZone: userTz, startUtcIso, endUtcIso };
    } catch {
      // Invalid timezone string; fall through to userDate
    }
  }

  if (userDate && /^\d{4}-\d{2}-\d{2}$/.test(userDate)) {
    const [y, m, d] = userDate.split("-").map(Number);
    const localDate = new Date(y, m - 1, d);
    const dayIndex = localDate.getDay();
    const dayName = DAYS_OF_WEEK_MAP[dayIndex];
    const { startUtcIso, endUtcIso } = getUtcBoundsForLocalDate(userDate);
    return { todayStr: userDate, dayName, dayIndex, startUtcIso, endUtcIso };
  }

  const todayStr = getLocalDateStr(now);
  const dayIndex = now.getDay();
  const dayName = DAYS_OF_WEEK_MAP[dayIndex];
  const { startUtcIso, endUtcIso } = getUtcBoundsForLocalDate(todayStr);
  return { todayStr, dayName, dayIndex, startUtcIso, endUtcIso };
}
