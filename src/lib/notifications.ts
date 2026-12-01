import { NotificationPreferences } from "@/types";

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  master_enabled: false,
  hydration_hourly: true,
  quest_pending: true,
  quest_overtime: true,
  fatigue_warning: true,
  streak_rescue: true,
  step_goal: false,
  quiet_hours_start: "23:00",
  quiet_hours_end: "07:00",
  last_alerts: {},
};

export function mergeNotificationPreferences(
  raw?: Partial<NotificationPreferences> | null
): NotificationPreferences {
  return {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(raw || {}),
    last_alerts: {
      ...(raw?.last_alerts || {}),
    },
  };
}

/**
 * Checks whether the current local time in `timeZone` falls inside user quiet hours (e.g. 23:00 - 07:00).
 */
export function isWithinQuietHours(
  now: Date,
  timeZone?: string | null,
  startHHMM = "23:00",
  endHHMM = "07:00"
): boolean {
  try {
    let curHour = now.getHours();
    let curMin = now.getMinutes();

    if (timeZone) {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(now);
      const h = Number(parts.find((p) => p.type === "hour")?.value ?? curHour);
      const m = Number(parts.find((p) => p.type === "minute")?.value ?? curMin);
      curHour = h === 24 ? 0 : h;
      curMin = m;
    }

    const [sh, sm] = startHHMM.split(":").map(Number);
    const [eh, em] = endHHMM.split(":").map(Number);
    if ([sh, sm, eh, em].some(isNaN)) return false;

    const curMins = curHour * 60 + curMin;
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;

    if (startMins === endMins) return false;
    if (startMins < endMins) {
      return curMins >= startMins && curMins < endMins;
    }
    // Overnight quiet range (e.g. 23:00 to 07:00)
    return curMins >= startMins || curMins < endMins;
  } catch {
    return false;
  }
}

export function getLocalHourAndMinute(
  now: Date,
  timeZone?: string | null
): { hour: number; minute: number } {
  try {
    if (timeZone) {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(now);
      const h = Number(parts.find((p) => p.type === "hour")?.value ?? now.getHours());
      const m = Number(parts.find((p) => p.type === "minute")?.value ?? now.getMinutes());
      return { hour: h === 24 ? 0 : h, minute: m };
    }
  } catch {
    // fallback
  }
  return { hour: now.getHours(), minute: now.getMinutes() };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
