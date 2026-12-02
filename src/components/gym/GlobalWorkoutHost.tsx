"use client";

import { useState, useEffect } from "react";
import { useAppSelector, useAppDispatch } from "@/store";
import { restoreWorkoutSession, maximizeSession } from "@/store/slices/workoutUiSlice";
import {
  restoreQuestSession,
  maximizeQuestSession,
  minimizeQuestSession,
  endQuestSession,
  updateQuestLiveFatigue,
} from "@/store/slices/questUiSlice";
import { getActiveSessionAction, clearActiveSessionAction, syncFatigueOnSessionAbandonAction } from "@/server/actions/player.actions";
import { ActiveWorkoutModal } from "./ActiveWorkoutModal";
import { LiveQuestStopwatch } from "@/components/quests/LiveQuestStopwatch";
import { triggerHaptic } from "@/lib/utils";
import { computeWindowOvertimeSeconds, getLocalDateStr } from "@/lib/date";
import { Dumbbell, Clock, Maximize2, X, ChevronDown, ChevronUp } from "lucide-react";
import { calculateSessionFatigueDelta, calculatePassiveFatigueDecay, determineTaskDomain } from "@/lib/calculations/fatigue";
import { AttributeType, Quest } from "@/types";

function extractQuestScheduledWindow(quest: Quest): { startTime: string; endTime: string } | null {
  const pc = quest.penalty_config as any;
  if (pc?.scheduled_start_time && pc?.scheduled_end_time) {
    return { startTime: pc.scheduled_start_time as string, endTime: pc.scheduled_end_time as string };
  }
  const match = quest.description?.match(/\[Time Window:\s*(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})\]/);
  if (match) {
    return { startTime: match[1], endTime: match[2] };
  }
  return null;
}

function getPreviousDoneSecondsToday(quest: Quest): number {
  const todayStr = getLocalDateStr();
  const isPartiallyDoneToday =
    (quest.status === "in_progress" || quest.last_completed_date === todayStr) &&
    quest.status !== "completed";
  return isPartiallyDoneToday
    ? (Number((quest.penalty_config as any)?.accumulated_seconds) ?? ((Number(quest.actual_duration_minutes) || 0) * 60))
    : 0;
}

export function GlobalWorkoutHost() {
  const dispatch = useAppDispatch();

  // Workout state from Redux
  const isWorkoutActive = useAppSelector((state) => state.workoutUi.isActive);

  // Quest state from Redux
  const isQuestActive = useAppSelector((state) => state.questUi.isActive);
  const isQuestMinimized = useAppSelector((state) => state.questUi.isMinimized);
  const activeQuest = useAppSelector((state) => state.questUi.quest);
  const questStartedAtTimestamp = useAppSelector((state) => state.questUi.startedAtTimestamp);

  const questUiState = useAppSelector((state) => state.questUi);
  const [questElapsedSeconds, setQuestElapsedSeconds] = useState(0);
  const [surgeRemainingSecs, setSurgeRemainingSecs] = useState(0);
  const [isQuestMicroPill, setIsQuestMicroPill] = useState(false);

  // Live cellular hydration surge listener
  useEffect(() => {
    if (typeof window === "undefined") return;

    const checkSurge = () => {
      const stored = localStorage.getItem("sd_last_hydration_surge_at");
      if (stored) {
        const diffMs = Date.now() - new Date(stored).getTime();
        const rem = Math.max(0, Math.floor((5 * 60 * 1000 - diffMs) / 1000));
        setSurgeRemainingSecs(rem);
      } else {
        setSurgeRemainingSecs(0);
      }
    };

    checkSurge();
    const interval = setInterval(checkSurge, 1000);

    const handleSurge = () => {
      setSurgeRemainingSecs(300);
      triggerHaptic("success");
    };

    window.addEventListener("hydrationSurgeTriggered", handleSurge);
    return () => {
      clearInterval(interval);
      window.removeEventListener("hydrationSurgeTriggered", handleSurge);
    };
  }, []);

  // 1. Restore persisted sessions from Supabase on mount / refresh if Redux is empty
  useEffect(() => {
    let isMounted = true;
    async function restoreSessionFromCloud() {
      try {
        const session = await getActiveSessionAction();
        if (!isMounted) return;

        if (!session) {
          // If session was completed or paused on another device, clear local active state
          if (isQuestActive) {
            dispatch(endQuestSession());
          }
          return;
        }

        const isWorkout =
          session.type === "workout" ||
          Boolean(session.exercises) ||
          Boolean(session.dayName);

        if (isWorkout && !isWorkoutActive) {
          dispatch(restoreWorkoutSession(session));
        } else if ((session.type === "quest" || (!isWorkout && Boolean(session.session_id))) && !isQuestActive) {
          dispatch(restoreQuestSession(session));
        }
      } catch (err) {
        console.error("Failed to restore active session in GlobalHost:", err);
      }
    }

    if (!isWorkoutActive && !isQuestActive) {
      restoreSessionFromCloud();
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        restoreSessionFromCloud();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      isMounted = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [isWorkoutActive, isQuestActive, dispatch]);

  // 2. Authoritative live ticker for active quest in Redux (Single source of truth)
  useEffect(() => {
    if (!isQuestActive || !questStartedAtTimestamp || !activeQuest) return;

    const tick = () => {
      const now = Date.now();
      const elapsedSecs = Math.max(0, Math.floor((now - questStartedAtTimestamp) / 1000));
      setQuestElapsedSeconds(elapsedSecs);

      const targetMins = activeQuest.estimated_duration_minutes || 60;
      const previousDoneSecs = getPreviousDoneSecondsToday(activeQuest);
      const targetRemainingForSession = Math.max(0.1, targetMins - previousDoneSecs / 60);
      const scheduledWindow = extractQuestScheduledWindow(activeQuest);
      const startedAtIso = new Date(questStartedAtTimestamp).toISOString();
      const windowOt = scheduledWindow
        ? computeWindowOvertimeSeconds({
            startTime: scheduledWindow.startTime,
            endTime: scheduledWindow.endTime,
            now: new Date(now),
            sessionStartedAtIso: startedAtIso,
          })
        : { isWindowOvertime: false, windowOvertimeSeconds: 0 };

      const isMeditationQuest =
        activeQuest.category === "meditation" ||
        activeQuest.description?.includes("[MEDITATION_PROTOCOL]") ||
        activeQuest.title.toLowerCase().includes("meditat");

      const linkedAttrs = Object.keys(activeQuest.attribute_rewards || {});

      const liveFatigue = calculateSessionFatigueDelta({
        durationMinutes: elapsedSecs / 60,
        targetMinutes: targetRemainingForSession,
        explicitOvertimeMinutes: windowOt.windowOvertimeSeconds / 60,
        isFun: activeQuest.is_fun,
        linkedAttributes: linkedAttrs as AttributeType[],
        category: activeQuest.category,
        currentMentalFatigue: questUiState.initialMentalFatigue,
        currentPhysicalFatigue: questUiState.initialPhysicalFatigue,
        isMeditation: isMeditationQuest,
        hunterLevel: questUiState.hunterLevel || 1,
        priority: activeQuest.priority,
        difficulty: activeQuest.difficulty,
        isHydrationSurge: surgeRemainingSecs > 0,
      });

      const passiveDecay = calculatePassiveFatigueDecay(
        startedAtIso,
        questUiState.initialMentalFatigue,
        questUiState.initialPhysicalFatigue,
        undefined,
        { hunterLevel: questUiState.hunterLevel || 1 }
      );

      const domain = determineTaskDomain(linkedAttrs as AttributeType[], activeQuest.category);

      // Same-day repeat limit break accumulates fatigue 25% faster
      const fatigueMultiplier = questUiState.isRepeatSession ? 1.25 : 1.0;
      const effectiveMentalDelta = liveFatigue.mentalDelta * fatigueMultiplier;
      const effectivePhysicalDelta = liveFatigue.physicalDelta * fatigueMultiplier;

      let totalMental: number;
      let totalPhysical: number;

      if (isMeditationQuest || activeQuest.is_fun) {
        totalMental = Math.max(0, Math.min(100, Number((questUiState.initialMentalFatigue + effectiveMentalDelta).toFixed(2))));
        totalPhysical = Math.max(0, Math.min(100, Number((passiveDecay.newPhysicalFatigue + effectivePhysicalDelta).toFixed(2))));
      } else if (domain === "mental") {
        totalMental = Math.max(0, Math.min(100, Number((questUiState.initialMentalFatigue + effectiveMentalDelta).toFixed(2))));
        totalPhysical = Math.max(0, Math.min(100, Number((passiveDecay.newPhysicalFatigue + effectivePhysicalDelta).toFixed(2))));
      } else if (domain === "physical") {
        totalPhysical = Math.max(0, Math.min(100, Number((questUiState.initialPhysicalFatigue + effectivePhysicalDelta).toFixed(2))));
        totalMental = Math.max(0, Math.min(100, Number((passiveDecay.newMentalFatigue + effectiveMentalDelta).toFixed(2))));
      } else {
        totalMental = Math.max(0, Math.min(100, Number((questUiState.initialMentalFatigue + effectiveMentalDelta).toFixed(2))));
        totalPhysical = Math.max(0, Math.min(100, Number((questUiState.initialPhysicalFatigue + effectivePhysicalDelta).toFixed(2))));
      }

      dispatch(updateQuestLiveFatigue({
        currentPhysicalFatigue: totalPhysical,
        currentMentalFatigue: totalMental,
      }));
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [
    isQuestActive,
    questStartedAtTimestamp,
    activeQuest,
    questUiState.initialMentalFatigue,
    questUiState.initialPhysicalFatigue,
    questUiState.hunterLevel,
    surgeRemainingSecs,
    dispatch,
  ]);

  // Handlers for Quest Minimized Capsule
  const handleResumeQuest = () => {
    triggerHaptic("heavy");
    dispatch(maximizeQuestSession());
  };

  const handleDiscardQuest = async () => {
    if (activeQuest?.category === "sleep" || activeQuest?.id === "system-compulsory-sleep-stasis") {
      // Mistake start guard (< 1 minute / < 60 seconds): safe discard without penalty or lock
      if (questElapsedSeconds < 60) {
        triggerHaptic("medium");
        await clearActiveSessionAction();
        dispatch(endQuestSession());
        return;
      }
      // If over 60 seconds, maximize UI to show the Sleep Deprivation warning modal
      triggerHaptic("heavy");
      dispatch(maximizeQuestSession());
      return;
    }

    if (!confirm("Discard this active directive? Elapsed time and potential rewards will be lost.")) return;
    triggerHaptic("medium");
    await syncFatigueOnSessionAbandonAction(
      questUiState.currentPhysicalFatigue,
      questUiState.currentMentalFatigue
    );
    await clearActiveSessionAction();
    dispatch(endQuestSession());
  };

  // ---------------------------------------------------------------------------
  // A. WORKOUT PIPELINE: If active in Redux, render ActiveWorkoutModal
  //    (Handles full lifting screen or minimized floating capsule)
  // ---------------------------------------------------------------------------
  if (isWorkoutActive) {
    return <ActiveWorkoutModal />;
  }

  // ---------------------------------------------------------------------------
  // B. QUEST PIPELINE: Maximized modal view
  // ---------------------------------------------------------------------------
  if (isQuestActive && !isQuestMinimized && activeQuest) {
    return (
      <LiveQuestStopwatch
        quest={activeQuest}
        onClose={() => dispatch(minimizeQuestSession())}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // C. QUEST PIPELINE: Universal Minimized Floating Capsule with Live Fatigue
  // ---------------------------------------------------------------------------
  if (isQuestActive && isQuestMinimized && activeQuest) {
    const targetMins = activeQuest.estimated_duration_minutes || 60;
    const targetSecs = targetMins * 60;
    const previousDoneSeconds = getPreviousDoneSecondsToday(activeQuest);

    const totalCumulativeSecs = previousDoneSeconds + questElapsedSeconds;
    const scheduledWindow = extractQuestScheduledWindow(activeQuest);
    const windowOt = scheduledWindow
      ? computeWindowOvertimeSeconds({
          startTime: scheduledWindow.startTime,
          endTime: scheduledWindow.endTime,
          sessionStartedAtIso: questStartedAtTimestamp
            ? new Date(questStartedAtTimestamp).toISOString()
            : null,
        })
      : { isWindowOvertime: false, windowOvertimeSeconds: 0 };

    const isTimerOvertime = totalCumulativeSecs >= targetSecs;
    const isOvertime = isTimerOvertime || windowOt.isWindowOvertime;

    const dispHrs = Math.floor(totalCumulativeSecs / 3600);
    const dispMins = Math.floor((totalCumulativeSecs % 3600) / 60);
    const dispSecs = totalCumulativeSecs % 60;
    const timeFormatted = dispHrs > 0
      ? `${String(dispHrs).padStart(2, "0")}:${String(dispMins).padStart(2, "0")}:${String(dispSecs).padStart(2, "0")}`
      : `${String(dispMins).padStart(2, "0")}:${String(dispSecs).padStart(2, "0")}`;

    const isMeditationQuest =
      activeQuest.category === "meditation" ||
      activeQuest.description?.includes("[MEDITATION_PROTOCOL]") ||
      activeQuest.title.toLowerCase().includes("meditat");

    const linkedAttrs = Object.keys(activeQuest.attribute_rewards || {});
    const funHasGrowth = linkedAttrs.some(
      (a) => a === "intelligence" || a === "strength" || a === "endurance" || a === "agility" || a === "vitality"
    );
    const isPureFunQuest = Boolean(activeQuest.is_fun && (!funHasGrowth || linkedAttrs.length === 0));

    const timerOvertimeSecs = Math.max(0, totalCumulativeSecs - targetSecs);
    const overtimeSecs = Math.max(timerOvertimeSecs, windowOt.windowOvertimeSeconds);
    const overtimeMins = Math.floor(overtimeSecs / 60);
    const liveDrainXp = Math.round(overtimeSecs * 0.50);
    const overtimeBlocks = Math.floor(overtimeMins / 5);
    const meditationSurgePercent = overtimeBlocks * 10;

    const totalMental = questUiState.currentMentalFatigue;
    const totalPhysical = questUiState.currentPhysicalFatigue;
    const isMentalPurge =
      isMeditationQuest ||
      (activeQuest.is_fun && (!funHasGrowth || linkedAttrs.length === 0));

    if (isQuestMicroPill) {
      return (
        <div
          style={{ position: "fixed" }}
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[9999] w-[90%] sm:w-[92%] max-w-sm solo-notification-modal is-floating rounded-full py-1 px-2.5 sm:px-3 shadow-2xl flex items-center justify-between gap-2 text-white animate-in slide-in-from-bottom-3 font-hud border border-cyan-400/60 bg-[#070b14]/95 backdrop-blur-md cursor-pointer hover:border-cyan-300 transition-all select-none"
          onClick={() => {
            triggerHaptic("light");
            setIsQuestMicroPill(false);
          }}
          title="Tap to expand controls"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-5 h-5 rounded-full bg-cyan-950 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-[0_0_8px_#00e5ff] shrink-0">
              <Clock className="w-2.5 h-2.5 animate-pulse text-cyan-300" />
            </div>
            <span className="text-[10px] font-solo font-bold text-cyan-400 uppercase truncate max-w-[100px] sm:max-w-[150px]">
              {activeQuest.title}
            </span>
            <span
              className={`text-[9.5px] font-mono px-1.5 py-0.2 rounded border shrink-0 ${
                isOvertime
                  ? "bg-amber-950/80 text-amber-300 border-amber-500/50"
                  : "bg-cyan-950/60 text-cyan-300 border-cyan-500/40"
              }`}
            >
              ⏱ {timeFormatted}
            </span>
            <span className="text-[9px] font-mono text-slate-400 hidden xs:inline shrink-0">
              M:{totalMental.toFixed(0)}%
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleResumeQuest();
              }}
              className="p-1 rounded-full bg-cyan-500/20 hover:bg-cyan-500/40 text-cyan-300 text-[9px] font-solo flex items-center gap-0.5 px-2 transition border border-cyan-500/30"
              title="Resume Full Quest Screen"
            >
              <Maximize2 className="w-2.5 h-2.5" />
              <span className="text-[9px]">UI</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic("light");
                setIsQuestMicroPill(false);
              }}
              className="p-1 rounded-full text-slate-400 hover:text-white transition"
              title="Expand Details"
            >
              <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        style={{ position: "fixed" }}
        className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[9999] w-[94%] sm:w-[95%] max-w-lg solo-notification-modal is-floating rounded-2xl p-2.5 sm:p-3 shadow-2xl flex items-center justify-between gap-2.5 text-white animate-in slide-in-from-bottom-3 font-hud border border-cyan-500/40 backdrop-blur-md"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-cyan-950/80 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-[0_0_10px_#00e5ff] shrink-0">
            <Clock className="w-4 h-4 animate-pulse text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-solo font-bold text-cyan-400 tracking-wider uppercase truncate max-w-[140px] sm:max-w-[200px]">
                {activeQuest.title}
              </span>
              <span
                className={`text-[9.5px] font-mono px-1.5 py-0.2 rounded border shrink-0 ${
                  isOvertime
                    ? "bg-amber-950/80 text-amber-300 border-amber-500/50 animate-pulse"
                    : "bg-cyan-950/50 text-cyan-300 border-cyan-500/30"
                }`}
              >
                ⏱ {timeFormatted} {isOvertime ? `(+${overtimeMins}m)` : ""}
              </span>
            </div>

            {/* Live Dual Fatigue Telemetry */}
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span className={`text-[9.5px] font-mono px-1 rounded flex items-center gap-0.5 ${
                totalMental >= 85
                  ? "text-red-300 bg-red-950/80 border border-red-500 animate-pulse"
                  : isMentalPurge
                  ? "text-emerald-400 bg-emerald-950/60 border border-emerald-500/30"
                  : "text-cyan-300 bg-cyan-950/50 border border-cyan-500/30"
              }`}>
                MNT: {totalMental.toFixed(1)}%
              </span>

              <span className={`text-[9.5px] font-mono px-1 rounded flex items-center gap-0.5 ${
                totalPhysical >= 85
                  ? "text-red-300 bg-red-950/80 border border-red-500 animate-pulse"
                  : totalPhysical >= 50
                  ? "text-amber-300 bg-amber-950/60 border border-amber-500/30"
                  : "text-cyan-300 bg-cyan-950/50 border border-cyan-500/30"
              }`}>
                PHY: {totalPhysical.toFixed(1)}%
              </span>

              {surgeRemainingSecs > 0 && (
                <span className="text-[9.5px] font-mono text-cyan-300 bg-cyan-950/80 border border-cyan-400/60 px-1 rounded flex items-center gap-0.5 animate-pulse">
                  <span>💧</span>
                  <span>SURGE {Math.floor(surgeRemainingSecs / 60)}:{String(surgeRemainingSecs % 60).padStart(2, "0")}</span>
                </span>
              )}

              {/* Overtime Live XP Drain for Pure Fun */}
              {isPureFunQuest && isOvertime && liveDrainXp > 0 && (
                <span className="text-[9.5px] font-mono font-bold text-red-400 bg-red-950/80 border border-red-500/60 px-1 rounded animate-pulse">
                  ⚡ -{liveDrainXp} XP
                </span>
              )}

              {/* Overtime Live EXP Surge for Meditation */}
              {isMeditationQuest && isOvertime && overtimeBlocks > 0 && (
                <span className="text-[9.5px] font-mono font-bold text-cyan-300 bg-cyan-950/80 border border-cyan-400/60 px-1 rounded animate-pulse">
                  🧘 +{meditationSurgePercent}% EXP
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              setIsQuestMicroPill(true);
            }}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700/80 hover:border-cyan-400 text-slate-400 hover:text-cyan-300 transition"
            title="Collapse to Micro-Pill (Free up bottom screen)"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResumeQuest}
            className="solo-btn py-1.5 px-2.5 sm:px-3 text-[10px] font-solo flex items-center gap-1 shadow-[0_0_10px_rgba(0,229,255,0.4)]"
          >
            <Maximize2 className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">RESUME UI</span>
            <span className="sm:hidden">UI ▲</span>
          </button>
          <button
            type="button"
            onClick={handleDiscardQuest}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-red-500 text-slate-400 hover:text-red-400 transition"
            title="Discard session"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return null;
}
