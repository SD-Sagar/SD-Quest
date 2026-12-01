"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { getLocalDateStr } from "@/lib/date";
import { syncHunterTimezoneAction } from "@/server/actions/notifications.actions";

export function ClientTimezoneSync() {
  const router = useRouter();
  const lastCheckedDateRef = useRef<string>(getLocalDateStr());
  const hiddenAtRef = useRef<number | null>(null);
  const syncedTzRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const getCookies = () =>
        document.cookie.split("; ").reduce((acc: Record<string, string>, c) => {
          const [k, v] = c.split("=");
          if (k && v) acc[k] = decodeURIComponent(v);
          return acc;
        }, {});

      const syncDateAndCookies = (forceRefresh = false) => {
        const currentTz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz;
        const currentLocalDate = getLocalDateStr();
        const cookies = getCookies();
        let needsRefresh = forceRefresh;
        let rolledOver = false;

        if (currentTz && syncedTzRef.current !== currentTz) {
          syncedTzRef.current = currentTz;
          syncHunterTimezoneAction(currentTz).catch(() => {});
        }

        if (cookies["user_tz"] !== currentTz) {
          document.cookie = `user_tz=${encodeURIComponent(currentTz)}; path=/; max-age=31536000; SameSite=Lax`;
          needsRefresh = true;
        }

        if (cookies["user_date"] !== currentLocalDate || currentLocalDate !== lastCheckedDateRef.current) {
          rolledOver = currentLocalDate !== lastCheckedDateRef.current;
          lastCheckedDateRef.current = currentLocalDate;
          document.cookie = `user_date=${encodeURIComponent(currentLocalDate)}; path=/; max-age=86400; SameSite=Lax`;
          needsRefresh = true;
        }

        if (rolledOver) {
          const eventDetail = { newDate: currentLocalDate };
          window.dispatchEvent(new CustomEvent("dayRollover", { detail: eventDetail }));
          forwardToChannel("dayRollover", eventDetail);
        }

        if (needsRefresh) {
          router.refresh();
        }
      };

      // 1. Cross-Tab Synchronizer via BroadcastChannel
      let channel: BroadcastChannel | null = null;
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        channel = new BroadcastChannel("sd_quest_telemetry");

        channel.onmessage = (event) => {
          const { type, payload } = event.data || {};
          if (!type) return;

          window.dispatchEvent(new CustomEvent(type, { detail: payload }));

          if (type === "dayRollover") {
            const newDate = payload?.newDate || getLocalDateStr();
            lastCheckedDateRef.current = newDate;
            document.cookie = `user_date=${encodeURIComponent(newDate)}; path=/; max-age=86400; SameSite=Lax`;
            router.refresh();
          } else if (type === "workoutCompleted" || type === "hydrationUpdated" || type === "mealLogged") {
            router.refresh();
          }
        };
      }

      const forwardToChannel = (type: string, detail: any) => {
        try {
          channel?.postMessage({ type, payload: detail });
        } catch {
          // ignore
        }
      };

      const clearOpenedAppNotifications = () => {
        if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.getNotifications?.())
          .then((list) => {
            if (Array.isArray(list)) {
              list.forEach((n) => n.close());
            }
          })
          .catch(() => {});
      };

      // Initial mount sync & clear notifications upon opening the app
      syncDateAndCookies(false);
      clearOpenedAppNotifications();

      const onLocalHydration = (e: any) => forwardToChannel("hydrationUpdated", e.detail);
      const onLocalWorkout = (e: any) => forwardToChannel("workoutCompleted", e.detail);
      const onLocalMeal = (e: any) => forwardToChannel("mealLogged", e.detail);

      window.addEventListener("hydrationUpdated", onLocalHydration);
      window.addEventListener("workoutCompleted", onLocalWorkout);
      window.addEventListener("mealLogged", onLocalMeal);

      // 2. Zero-Refresh PWA Foreground / Unlock Auto-Sync
      const handleVisibilityChange = () => {
        if (document.visibilityState === "hidden") {
          hiddenAtRef.current = Date.now();
        } else if (document.visibilityState === "visible") {
          const awayMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
          hiddenAtRef.current = null;
          clearOpenedAppNotifications();
          // Auto-refresh whenever returning after >= 3s away OR if midnight passed
          syncDateAndCookies(awayMs >= 3000);
        }
      };

      const handleFocusOrOnline = () => {
        clearOpenedAppNotifications();
        syncDateAndCookies(true);
      };

      document.addEventListener("visibilitychange", handleVisibilityChange);
      window.addEventListener("focus", handleFocusOrOnline);
      window.addEventListener("online", handleFocusOrOnline);

      // 3. High-Precision Midnight Rollover Timer (12:00:01 AM Local Target)
      let midnightTimer: NodeJS.Timeout | null = null;
      const scheduleMidnightRoll = () => {
        const now = new Date();
        const nextMidnight = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + 1,
          0,
          0,
          1,
          0
        );
        const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

        midnightTimer = setTimeout(() => {
          syncDateAndCookies(true);
          scheduleMidnightRoll();
        }, msUntilMidnight);
      };
      scheduleMidnightRoll();

      // 4. Lightweight 10s Heartbeat Watcher (catches sleep/wake or OS clock transitions)
      const heartbeatInterval = setInterval(() => {
        const currentDay = getLocalDateStr();
        if (currentDay !== lastCheckedDateRef.current) {
          syncDateAndCookies(true);
        }
      }, 10000);

      return () => {
        if (channel) channel.close();
        if (midnightTimer) clearTimeout(midnightTimer);
        clearInterval(heartbeatInterval);
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        window.removeEventListener("focus", handleFocusOrOnline);
        window.removeEventListener("online", handleFocusOrOnline);
        window.removeEventListener("hydrationUpdated", onLocalHydration);
        window.removeEventListener("workoutCompleted", onLocalWorkout);
        window.removeEventListener("mealLogged", onLocalMeal);
      };
    } catch (err) {
      console.warn("Client timezone sync error:", err);
    }
  }, [router]);

  return null;
}
