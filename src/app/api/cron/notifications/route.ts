import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  mergeNotificationPreferences,
  isWithinQuietHours,
  getLocalHourAndMinute,
} from "@/lib/notifications";
import {
  hasVapidConfig,
  sendWebPushToDevices,
  StoredPushSubscription,
  PushNotificationPayload,
} from "@/lib/push-server";
import {
  computeQuestOvertimeState,
  getLocalDateStr,
  getLocalDayIndex,
  extractLocalDateFromTimestamp,
} from "@/lib/date";
import { getFatigueStatus, calculateCircadianAwakeStatus } from "@/lib/calculations/fatigue";

export const dynamic = "force-dynamic";

function canFireCooldown(lastIso: string | undefined, cooldownMinutes: number): boolean {
  if (!lastIso) return true;
  const elapsedMs = Date.now() - new Date(lastIso).getTime();
  return elapsedMs >= cooldownMinutes * 60 * 1000;
}

export async function GET(req: NextRequest) {
  return handleCronDispatch(req);
}

export async function POST(req: NextRequest) {
  return handleCronDispatch(req);
}

async function handleCronDispatch(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    const querySecret = req.nextUrl.searchParams.get("secret");
    if (authHeader !== `Bearer ${cronSecret}` && querySecret !== cronSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  if (!hasVapidConfig()) {
    return NextResponse.json({
      skipped: true,
      reason: "VAPID keys not configured",
    });
  }

  const supabase = createAdminClient();
  const now = new Date();

  try {
    const { data: profiles, error: profError } = await supabase
      .from("profiles")
      .select("*");

    if (profError || !profiles) {
      return NextResponse.json({ error: profError?.message || "Failed to load profiles" }, { status: 500 });
    }

    // Fetch table subscriptions once (if migrated)
    const { data: allSubs } = await supabase
      .from("push_subscriptions")
      .select("user_id, endpoint, p256dh, auth, user_agent");

    const subsByUser = new Map<string, StoredPushSubscription[]>();
    if (Array.isArray(allSubs)) {
      for (const s of allSubs) {
        const list = subsByUser.get(s.user_id) || [];
        list.push(s);
        subsByUser.set(s.user_id, list);
      }
    }

    let notificationsDispatched = 0;

    for (const profile of profiles as any[]) {
      const sessionState = (profile.active_session_state as any) || {};
      const prefs = mergeNotificationPreferences(
        profile.notification_preferences || sessionState.notification_preferences
      );

      if (!prefs.master_enabled) continue;

      const userSubs: StoredPushSubscription[] =
        subsByUser.get(profile.id) ||
        (Array.isArray(sessionState.push_subscriptions) ? sessionState.push_subscriptions : []);

      if (userSubs.length === 0) continue;

      const userTz = profile.user_timezone || sessionState.user_timezone || "UTC";
      const isSleeping = Boolean(sessionState.is_sleeping);
      if (isSleeping) continue;

      if (isWithinQuietHours(now, userTz, prefs.quiet_hours_start, prefs.quiet_hours_end)) {
        continue;
      }

      const todayStr = getLocalDateStr(now, userTz);
      const dayOfWeek = getLocalDayIndex(now, userTz);
      const { hour: localHour, minute: localMin } = getLocalHourAndMinute(now, userTz);
      const curDayMinutes = localHour * 60 + localMin;

      const waterTargetMl = Number(
        profile.daily_water_target_ml ?? sessionState.daily_water_target_ml ?? 3000
      );
      const stepTarget = Number(
        profile.daily_step_target ?? sessionState.daily_step_target ?? 6000
      );

      const alertsToSend: { key: string; payload: PushNotificationPayload }[] = [];
      const updatedLastAlerts: Record<string, string> = { ...(prefs.last_alerts || {}) };

      // 1. Hourly Water Check (strictly when below user goal + 55-60m cooldown)
      if (prefs.hydration_hourly) {
        const { data: waterRows } = await supabase
          .from("hydration_logs")
          .select("amount_ml, logged_at")
          .eq("user_id", profile.id)
          .eq("log_date", todayStr);

        const totalWaterMl = (waterRows || []).reduce((acc, r: any) => acc + (Number(r.amount_ml) || 0), 0);
        const lastDrinkAt = waterRows?.length
          ? waterRows[waterRows.length - 1]?.logged_at
          : undefined;

        if (
          totalWaterMl < waterTargetMl &&
          canFireCooldown(updatedLastAlerts.hydration_hourly, 55) &&
          canFireCooldown(lastDrinkAt, 55)
        ) {
          const remaining = waterTargetMl - totalWaterMl;
          alertsToSend.push({
            key: "hydration_hourly",
            payload: {
              title: "Hydration Protocol // Drink Water",
              body: `Logged ${totalWaterMl.toLocaleString()} / ${waterTargetMl.toLocaleString()} ml (${remaining.toLocaleString()} ml left). Tap to log & trigger Cellular Surge!`,
              url: "/",
              tag: "sd-quest-hydration",
            },
          });
        }
      }

      // 2 & 3. Quests: Pending scheduled window & Active Overtime
      if (prefs.quest_pending || prefs.quest_overtime) {
        const { data: userQuests } = await supabase
          .from("quests")
          .select("*")
          .eq("user_id", profile.id);

        for (const q of (userQuests || []) as any[]) {
          if (q.status === "completed") continue;
          const pc = q.penalty_config || {};
          const startTime =
            pc.scheduled_start_time ||
            q.description?.match(/\[Time Window:\s*(\d{1,2}:\d{2})\s*[–-]\s*\d{1,2}:\d{2}\]/)?.[1];
          const endTime =
            pc.scheduled_end_time ||
            q.description?.match(/\[Time Window:\s*\d{1,2}:\d{2}\s*[–-]\s*(\d{1,2}:\d{2})\]/)?.[1];

          // Verify quest is relevant today
          const isScheduledToday =
            !q.recurrence || q.recurrence === "none"
              ? q.start_date === todayStr || Boolean(q.deadline?.startsWith(todayStr))
              : q.recurrence === "daily" ||
                (q.recurrence === "weekdays" && dayOfWeek >= 1 && dayOfWeek <= 5) ||
                (q.recurrence === "weekly" &&
                  Array.isArray(q.recurrence_days) &&
                  q.recurrence_days.includes(dayOfWeek));

          if (!isScheduledToday) continue;

          // Pending window notification (within 30m after scheduled start or before deadline)
          if (prefs.quest_pending && q.status === "pending" && startTime) {
            const [sh, sm] = startTime.split(":").map(Number);
            const startMins = sh * 60 + sm;
            const alertKey = `quest_pending_${q.id}_${todayStr}`;
            if (curDayMinutes >= startMins && curDayMinutes <= startMins + 45 && canFireCooldown(updatedLastAlerts[alertKey], 180)) {
              alertsToSend.push({
                key: alertKey,
                payload: {
                  title: `Pending Directive: ${q.title}`,
                  body: `Scheduled window started at ${startTime}. Start timer or log progress when ready.`,
                  url: "/quests",
                  tag: `sd-quest-pending-${q.id}`,
                },
              });
            }
          }

          // Active overtime notification (matches either partially saved in_progress or live active stopwatch session)
          const isActiveOrInProgress = q.status === "in_progress" || sessionState.session_id === q.id;
          if (prefs.quest_overtime && isActiveOrInProgress) {
            const win = computeQuestOvertimeState({
              quest: q,
              now,
              timeZone: userTz,
              sessionStartedAtIso: sessionState.started_at || q.started_at || null,
            });
            const alertKey = `quest_overtime_${q.id}_${todayStr}`;
            if (win.isWindowOvertime && canFireCooldown(updatedLastAlerts[alertKey], 120)) {
              alertsToSend.push({
                key: alertKey,
                payload: {
                  title: `Overtime Surge Active: ${q.title}`,
                  body: `Scheduled end (${win.endTimeLabel}) passed. Fatigue & overtime attribute boost are accumulating.`,
                  url: "/",
                  tag: `sd-quest-overtime-${q.id}`,
                },
              });
            }
          }
        }
      }

      // 4. Fatigue & Circadian 26h Exhaustion Warning
      if (prefs.fatigue_warning) {
        const fatigue = getFatigueStatus(
          Number(profile.mental_fatigue) || 0,
          Number(profile.physical_fatigue) || 0
        );
        const circadian = calculateCircadianAwakeStatus({
          lastSleepStartedAt: profile.last_sleep_started_at || sessionState.last_sleep_started_at,
          lastSleepCompletedAt: profile.last_sleep_completed_at || sessionState.last_sleep_completed_at,
          rollingSleepMinutes: profile.rolling_sleep_minutes ?? sessionState.rolling_sleep_minutes,
          isCurrentlySleeping: false,
          createdAt: profile.created_at,
        });

        if (circadian.hoursAwakeLive >= 24.0 && canFireCooldown(updatedLastAlerts.circadian_warn, 90)) {
          alertsToSend.push({
            key: "circadian_warn",
            payload: {
              title: "Critical Circadian Warning // Sleep Required",
              body: `Awake ${circadian.hoursAwakeLive.toFixed(1)}h / 26.0h. Initiate Sleep Stasis before -50 XP/min exhaustion drain begins!`,
              url: "/quests",
              tag: "sd-quest-circadian",
            },
          });
        } else if (
          (fatigue.isNeuralLockout || Number(profile.mental_fatigue) >= 75 || Number(profile.physical_fatigue) >= 75) &&
          canFireCooldown(updatedLastAlerts.fatigue_warn, 120)
        ) {
          alertsToSend.push({
            key: "fatigue_warn",
            payload: {
              title: `Biological Strain Alert (${fatigue.statusLabel})`,
              body: `Mental ${profile.mental_fatigue}% • Physical ${profile.physical_fatigue}%. Drink water, rest, or purify with a Grace Coin.`,
              url: "/",
              tag: "sd-quest-fatigue",
            },
          });
        }
      }

      // 5. Evening Streak Rescue (between 20:30 and 22:45 local time if streak not yet secured today)
      if (prefs.streak_rescue && profile.last_streak_date !== todayStr && curDayMinutes >= 20 * 60 + 30) {
        const alertKey = `streak_rescue_${todayStr}`;
        if (canFireCooldown(updatedLastAlerts[alertKey], 720)) {
          alertsToSend.push({
            key: alertKey,
            payload: {
              title: "Streak Safeguard Alert // Midnight Approaching",
              body: "Complete 1 Main Directive + 1 Other Challenge before 12:00 AM to lock in today's Hunter Streak!",
              url: "/",
              tag: "sd-quest-streak",
            },
          });
        }
      }

      // 6. Late-Afternoon Step Goal Nudge (after 17:00 local if below stepTarget)
      if (prefs.step_goal && curDayMinutes >= 17 * 60) {
        const alertKey = `step_goal_${todayStr}`;
        if (canFireCooldown(updatedLastAlerts[alertKey], 720)) {
          const { data: actRow } = await supabase
            .from("activity_logs")
            .select("steps")
            .eq("user_id", profile.id)
            .eq("log_date", todayStr)
            .maybeSingle();

          const steps = Number(actRow?.steps || 0);
          if (steps < stepTarget) {
            alertsToSend.push({
              key: alertKey,
              payload: {
                title: "Kinetic Movement Goal Pending",
                body: `Current progress: ${steps.toLocaleString()} / ${stepTarget.toLocaleString()} steps today.`,
                url: "/",
                tag: "sd-quest-steps",
              },
            });
          }
        }
      }

      if (alertsToSend.length > 0) {
        // Send highest priority alerts (avoid flooding user with 5 simultaneous notifications)
        const batch = alertsToSend.slice(0, 2);
        for (const item of batch) {
          const res = await sendWebPushToDevices({
            supabaseClient: supabase,
            userId: profile.id,
            subscriptions: userSubs,
            payload: item.payload,
          });
          if (res.sentCount > 0) {
            notificationsDispatched += res.sentCount;
            updatedLastAlerts[item.key] = now.toISOString();
          }
        }

        // Persist updated deduplication timestamps
        const cleanAlerts = Object.fromEntries(Object.entries(updatedLastAlerts).slice(-25));
        const nextPrefs = { ...prefs, last_alerts: cleanAlerts };
        await supabase
          .from("profiles")
          .update({
            active_session_state: {
              ...sessionState,
              notification_preferences: nextPrefs,
            },
          })
          .eq("id", profile.id);
      }
    }

    return NextResponse.json({
      success: true,
      notificationsDispatched,
      evaluatedAt: now.toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Cron execution failed" }, { status: 500 });
  }
}
