"use client";

import { useState, useEffect } from "react";
import { NotificationPreferences } from "@/types";
import { DEFAULT_NOTIFICATION_PREFS, mergeNotificationPreferences, urlBase64ToUint8Array } from "@/lib/notifications";
import { saveNotificationPreferencesAction } from "@/server/actions/notifications.actions";
import { triggerHaptic } from "@/lib/utils";
import {
  Bell,
  BellOff,
  Droplets,
  Clock,
  Flame,
  Brain,
  Zap,
  Footprints,
  X,
  CheckCircle2,
  AlertTriangle,
  Send,
  Moon,
  Smartphone,
} from "lucide-react";

interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPrefs?: Partial<NotificationPreferences> | null;
  waterTargetMl: number;
  stepTarget: number;
  onSaved?: (prefs: NotificationPreferences) => void;
}

const ALERT_ITEMS: {
  key: keyof Pick<
    NotificationPreferences,
    | "hydration_hourly"
    | "quest_pending"
    | "quest_overtime"
    | "fatigue_warning"
    | "streak_rescue"
    | "step_goal"
  >;
  title: string;
  desc: string;
  icon: any;
}[] = [
  {
    key: "hydration_hourly",
    title: "Hourly Hydration Check-In",
    desc: "Pings every ~1 hour while awake only until your daily water goal is met.",
    icon: Droplets,
  },
  {
    key: "quest_pending",
    title: "Pending Scheduled Quest Window",
    desc: "Alerts when a quest's start window opens and status is still pending.",
    icon: Clock,
  },
  {
    key: "quest_overtime",
    title: "Quest Overtime & Surge Alert",
    desc: "Alerts when an active timer passes its scheduled end time into Overtime.",
    icon: Flame,
  },
  {
    key: "fatigue_warning",
    title: "Biological Fatigue & 26h Drain Guard",
    desc: "Warns when Fatigue crosses 75%/90% or awake time nears 26h XP drain.",
    icon: Brain,
  },
  {
    key: "streak_rescue",
    title: "Evening Streak Rescue",
    desc: "Alerts after 8:30 PM if today's Hunter Streak isn't secured yet.",
    icon: Zap,
  },
  {
    key: "step_goal",
    title: "Afternoon Step Goal Nudge",
    desc: "Reminds after 5:00 PM if daily steps remain below your walking target.",
    icon: Footprints,
  },
];

export function NotificationSettingsModal({
  isOpen,
  onClose,
  initialPrefs,
  waterTargetMl,
  stepTarget,
  onSaved,
}: NotificationSettingsModalProps) {
  const [prefs, setPrefs] = useState<NotificationPreferences>(() =>
    mergeNotificationPreferences(initialPrefs)
  );
  const [permissionState, setPermissionState] = useState<string>("default");
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [testing, setTesting] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{ type: "info" | "error"; text: string } | null>(null);

  useEffect(() => {
    setPrefs(mergeNotificationPreferences(initialPrefs));
  }, [initialPrefs, isOpen]);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    if ("Notification" in window) {
      setPermissionState(Notification.permission);
    } else {
      setPermissionState("unsupported");
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager?.getSubscription())
        .then((sub) => setIsSubscribed(Boolean(sub)))
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const clearNotificationsByPrefs = async (nextPrefs: NotificationPreferences) => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg || typeof reg.getNotifications !== "function") return;
      const openList = await reg.getNotifications();
      for (const notif of openList) {
        const tag = notif.tag || "";
        if (!nextPrefs.master_enabled) {
          notif.close();
          continue;
        }
        if (!nextPrefs.hydration_hourly && tag === "sd-quest-hydration") notif.close();
        if (!nextPrefs.quest_pending && tag.startsWith("sd-quest-pending")) notif.close();
        if (!nextPrefs.quest_overtime && tag.startsWith("sd-quest-overtime")) notif.close();
        if (!nextPrefs.fatigue_warning && (tag === "sd-quest-fatigue" || tag === "sd-quest-circadian")) notif.close();
        if (!nextPrefs.streak_rescue && tag === "sd-quest-streak") notif.close();
        if (!nextPrefs.step_goal && tag === "sd-quest-steps") notif.close();
      }
    } catch {
      // ignore notification query errors
    }
  };

  const ensureDevicePushSubscribed = async (): Promise<boolean> => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setStatusBanner({
        type: "error",
        text: "This browser does not support mobile web notifications. On iOS, install SD-Quest to Home Screen first (iOS 16.4+).",
      });
      return false;
    }

    let perm = Notification.permission;
    if (perm === "default") {
      perm = await Notification.requestPermission();
      setPermissionState(perm);
    }

    if (perm !== "granted") {
      setStatusBanner({
        type: "error",
        text: "Notification permission is blocked. Enable notifications in your phone/browser site settings.",
      });
      return false;
    }

    if (!("serviceWorker" in navigator)) return true;

    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidPublicKey || !reg.pushManager) {
        return true;
      }

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const subJson = sub.toJSON();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: subJson.keys,
          timezone: tz,
        }),
      });
      setIsSubscribed(true);
      return true;
    } catch (err: any) {
      console.warn("Push subscription setup note:", err);
      return true;
    }
  };

  const handleToggleMaster = async () => {
    triggerHaptic("medium");
    setStatusBanner(null);

    if (!prefs.master_enabled) {
      const ok = await ensureDevicePushSubscribed();
      if (!ok) return;
      const next = { ...prefs, master_enabled: true };
      setPrefs(next);
      setSaving(true);
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const res = await saveNotificationPreferencesAction(next, tz);
        onSaved?.(res.preferences);
        setStatusBanner({
          type: "info",
          text: isSubscribed
            ? "Mobile push notifications armed! Alerts will deliver even when app is closed."
            : "Alerts enabled for this device!",
        });
      } catch (e: any) {
        setStatusBanner({ type: "error", text: e?.message || "Failed to save preferences." });
      } finally {
        setSaving(false);
      }
    } else {
      const next = { ...prefs, master_enabled: false };
      setPrefs(next);
      setSaving(true);
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.ready.catch(() => null);
          const sub = await reg?.pushManager?.getSubscription();
          if (sub) {
            await fetch("/api/notifications/subscribe", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ endpoint: sub.endpoint }),
            }).catch(() => {});
            await sub.unsubscribe().catch(() => {});
            setIsSubscribed(false);
          }
        }
        const res = await saveNotificationPreferencesAction(next);
        await clearNotificationsByPrefs(next);
        onSaved?.(res.preferences);
        setStatusBanner({ type: "info", text: "All system mobile alerts paused and cleared." });
      } catch (e: any) {
        setStatusBanner({ type: "error", text: e?.message || "Failed to disable notifications." });
      } finally {
        setSaving(false);
      }
    }
  };

  const handleToggleOption = (
    key: keyof Pick<
      NotificationPreferences,
      | "hydration_hourly"
      | "quest_pending"
      | "quest_overtime"
      | "fatigue_warning"
      | "streak_rescue"
      | "step_goal"
    >
  ) => {
    triggerHaptic("light");
    setPrefs((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSavePrefs = async () => {
    triggerHaptic("heavy");
    setSaving(true);
    setStatusBanner(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (prefs.master_enabled) {
        await ensureDevicePushSubscribed();
      }
      const res = await saveNotificationPreferencesAction(prefs, tz);
      await clearNotificationsByPrefs(prefs);
      onSaved?.(res.preferences);
      setStatusBanner({
        type: "info",
        text: "Alert rules & quiet hours synced to System Server.",
      });
      setTimeout(() => onClose(), 900);
    } catch (e: any) {
      setStatusBanner({ type: "error", text: e?.message || "Failed to save alert settings." });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    triggerHaptic("medium");
    setTesting(true);
    setStatusBanner(null);

    try {
      const ok = await ensureDevicePushSubscribed();
      if (!ok) {
        setTesting(false);
        return;
      }

      const res = await fetch("/api/notifications/test", { method: "POST" });
      const data = await res.json().catch(() => ({}));

      if (data?.sentCount > 0) {
        setStatusBanner({
          type: "info",
          text: `Live Web Push delivered to ${data.sentCount} subscribed device(s)!`,
        });
      } else if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready.catch(() => null);
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification("SD-Quest // Test Alert", {
            body: `Water Goal: ${(waterTargetMl / 1000).toFixed(1)}L • Step Goal: ${stepTarget.toLocaleString()} steps. Stays until swiped or opened!`,
            icon: "/icons/icon-192x192.png",
            badge: "/icons/icon-72x72.png",
            tag: "sd-quest-local-test",
            requireInteraction: true,
          });
          setStatusBanner({
            type: "info",
            text: "Device Service Worker test notification triggered!",
          });
        } else if ("Notification" in window && Notification.permission === "granted") {
          new Notification("SD-Quest // Test Alert", {
            body: "Local alert permissions verified cleanly!",
          });
          setStatusBanner({ type: "info", text: "Local browser notification fired!" });
        }
      }
    } catch (err: any) {
      setStatusBanner({ type: "error", text: err?.message || "Failed to trigger test alert." });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg hunter-panel rounded-2xl sm:rounded-3xl border border-cyan-500/40 p-4 sm:p-6 shadow-[0_0_30px_rgba(0,229,255,0.18)] relative space-y-4 max-h-[90dvh] overflow-y-auto text-slate-200 font-hud"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-32 bg-cyan-500/10 blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-cyan-500/20 pb-3 relative z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-400/50 text-cyan-300 shrink-0 shadow-[0_0_12px_rgba(0,229,255,0.2)]">
              <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-wider font-solo truncate">
                MOBILE SYSTEM ALERTS
              </h2>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                Background Push &amp; Smart Trigger Controls
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Banner */}
        {statusBanner && (
          <div
            className={`p-3 rounded-2xl text-xs font-mono flex items-start gap-2 animate-in fade-in duration-200 relative z-10 ${
              statusBanner.type === "error"
                ? "bg-red-950/70 border border-red-500/50 text-red-200"
                : "bg-cyan-950/80 border border-cyan-400/50 text-cyan-200"
            }`}
          >
            {statusBanner.type === "error" ? (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        {/* Master Switch + Device Status Card */}
        <div className="p-3.5 sm:p-4 rounded-2xl bg-[#070b14] border border-cyan-500/35 space-y-3 relative z-10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Smartphone className="w-4 h-4 text-cyan-400 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs sm:text-sm font-bold text-white block truncate">
                  Master Mobile Notifications
                </span>
                <span className="text-[10px] font-mono text-slate-400 block truncate">
                  Device: {permissionState.toUpperCase()} • {isSubscribed ? "PUSH REGISTERED" : "LOCAL READY"}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={handleToggleMaster}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-black uppercase tracking-wider transition shrink-0 flex items-center gap-1.5 ${
                prefs.master_enabled
                  ? "bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-[0_0_15px_rgba(0,229,255,0.3)]"
                  : "bg-slate-900 border border-slate-700 text-slate-400 hover:text-white"
              }`}
            >
              {prefs.master_enabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              <span>{prefs.master_enabled ? "ON" : "OFF"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[10px] font-mono text-slate-400">
            <span>
              Active Targets: <strong className="text-cyan-300">{(waterTargetMl / 1000).toFixed(1)}L Water</strong> •{" "}
              <strong className="text-cyan-300">{stepTarget.toLocaleString()} Steps</strong>
            </span>
            <button
              type="button"
              disabled={testing}
              onClick={handleSendTest}
              className="px-2.5 py-1 rounded-lg bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/40 text-cyan-300 font-bold flex items-center gap-1 transition disabled:opacity-50"
            >
              <Send className="w-3 h-3" />
              <span>{testing ? "SENDING..." : "TEST ALERT"}</span>
            </button>
          </div>
        </div>

        {/* Individual Scenario Toggles */}
        <div className="space-y-2 relative z-10">
          <span className="text-[10px] font-mono font-bold text-cyan-400 uppercase tracking-wider block">
            INDIVIDUAL TRIGGER RULES
          </span>

          {ALERT_ITEMS.map((item) => {
            const Icon = item.icon;
            const enabled = Boolean(prefs[item.key]);

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleToggleOption(item.key)}
                className={`w-full p-3 rounded-2xl border text-left transition flex items-center justify-between gap-3 ${
                  enabled
                    ? "bg-cyan-950/35 border-cyan-500/50 text-white"
                    : "bg-[#070b14]/80 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`p-1.5 rounded-lg border shrink-0 mt-0.5 ${
                      enabled
                        ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-300"
                        : "bg-slate-900 border-slate-800 text-slate-500"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold block">{item.title}</span>
                    <span className="text-[10px] text-slate-400 font-mono leading-snug block">
                      {item.desc}
                    </span>
                  </div>
                </div>

                <div
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                    enabled ? "bg-cyan-500 justify-end" : "bg-slate-800 justify-start"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Quiet Hours Window */}
        <div className="p-3.5 rounded-2xl bg-[#070b14] border border-slate-800 space-y-2.5 relative z-10">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-cyan-400" />
              <span>Quiet Sleep Window (No Pings)</span>
            </span>
            <span className="text-[10px] font-mono text-slate-500">Auto-silenced in Sleep Stasis</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-mono text-slate-400 mb-1">Quiet Start</label>
              <input
                type="time"
                value={prefs.quiet_hours_start || DEFAULT_NOTIFICATION_PREFS.quiet_hours_start}
                onChange={(e) => setPrefs((p) => ({ ...p, quiet_hours_start: e.target.value }))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-cyan-400 [color-scheme:dark]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono text-slate-400 mb-1">Quiet End</label>
              <input
                type="time"
                value={prefs.quiet_hours_end || DEFAULT_NOTIFICATION_PREFS.quiet_hours_end}
                onChange={(e) => setPrefs((p) => ({ ...p, quiet_hours_end: e.target.value }))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-cyan-400 [color-scheme:dark]"
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-2 border-t border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 relative z-10">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-slate-300 transition"
          >
            CANCEL
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSavePrefs}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white font-mono font-black text-xs uppercase tracking-wider transition shadow-[0_0_15px_rgba(0,229,255,0.25)] disabled:opacity-50"
          >
            {saving ? "SAVING..." : "SAVE ALERT SETTINGS"}
          </button>
        </div>
      </div>
    </div>
  );
}
