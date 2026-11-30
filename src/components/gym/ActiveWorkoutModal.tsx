"use client";

import { useEffect, useState, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAppDispatch, useAppSelector } from "@/store";
import {
  confirmStartExercise,
  tickSetupTimer,
  adjustSetupTimer,
  tickLiftingSet,
  completeActiveSet,
  skipExerciseWithPenalty,
  abandonSession,
  skipPreCompletedMovement,
  redoPreCompletedMovementForBonus,
  tickTimer,
  adjustTimer,
  skipTimer,
  logSkips,
  finishSkippingPhase,
  swapCurrentExercise,
  minimizeSession,
  maximizeSession,
  endSession,
  addSetToCurrentExercise,
} from "@/store/slices/workoutUiSlice";
import { finishWorkoutAction, getTodaySkippingStatusAction } from "@/server/actions/workout.actions";
import {
  saveActiveSessionAction,
  clearActiveSessionAction,
  syncFatigueOnSessionAbandonAction,
} from "@/server/actions/player.actions";
import { triggerHaptic } from "@/lib/utils";
import { ActiveFatigueDock } from "@/components/character/ActiveFatigueDock";
import {
  playSetCompleteSound,
  playTimerCompleteSound,
  playLevelUpSound,
} from "@/lib/audio/soundEffects";
import {
  calculateDumbbellPlates,
  calculateAccurateWorkoutCalories,
  getMaxSetsForRank,
  getRepCeilingForRankAndSets,
  resolveExerciseEquipmentProfile,
} from "@/lib/calculations/gym";
import confetti from "canvas-confetti";
import {
  X,
  Dumbbell,
  Clock,
  CheckCircle2,
  Trophy,
  Info,
  ChevronRight,
  Flame,
  Zap,
  Layers,
  Award,
  RefreshCw,
  Sliders,
  AlertTriangle,
  Play,
  RotateCcw,
  Check,
  Plus,
  Minus,
  OctagonAlert,
  Sparkles,
  Minimize2,
  Maximize2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { DayOfWeek, EquipmentInventory, Profile, HunterRank } from "@/types";
import { ExerciseVideoModal } from "./ExerciseVideoModal";

interface ActiveWorkoutModalProps {
  userProfile?: Profile | null;
}

export function ActiveWorkoutModal({ userProfile }: ActiveWorkoutModalProps = {}) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.workoutUi);
  const [isPending, startTransition] = useTransition();
  const [isMicroPill, setIsMicroPill] = useState(false);

  // Local inputs for current set
  const [inputWeight, setInputWeight] = useState(15.0);
  const [inputReps, setInputReps] = useState(10);
  const [inputRpe, setInputRpe] = useState(8);
  const [showInstructions, setShowInstructions] = useState(false);
  const [showSkipConfirmModal, setShowSkipConfirmModal] = useState(false);
  const [showAbandonConfirmModal, setShowAbandonConfirmModal] = useState(false);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [completedDebriefData, setCompletedDebriefData] = useState<{
    caloriesBurned: number;
    grossCalories?: number;
    tonnageKg: number;
    totalXp: number;
    breakdown?: {
      exerciseName: string;
      setsCount: number;
      tonnageKg: number;
      caloriesBurned: number;
      grossCaloriesBurned?: number;
    }[];
  } | null>(null);

  const [skipsCountInput, setSkipsCountInput] = useState(100);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [volumeCapNotice, setVolumeCapNotice] = useState<string | null>(null);
  const [todaySkippingStatus, setTodaySkippingStatus] = useState<{
    alreadyCompleted: boolean;
    count: number;
    source: "workout" | "quest" | "none";
  }>({ alreadyCompleted: false, count: 0, source: "none" });

  useEffect(() => {
    let isMounted = true;
    getTodaySkippingStatusAction()
      .then((res) => {
        if (isMounted && res) {
          setTodaySkippingStatus(res);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  const currentExercise = session.exercises[session.currentExerciseIndex];
  const currentSet = currentExercise?.sets[session.currentSetIndex];

  const hunterRank = (userProfile?.rank || session.playerRank || "Recruit") as HunterRank;
  const maxAllowedSets = getMaxSetsForRank(hunterRank);
  const repCeiling = getRepCeilingForRankAndSets(hunterRank, currentExercise?.sets.length || 3);

  // Default inventory for plate solver
  const defaultInv: EquipmentInventory = {
    id: "default",
    user_id: "user",
    has_bench: true,
    bench_positions: [],
    dumbbell_handle_weight_kg: 2.0,
    plate_5kg_count: 8,
    plate_2_5kg_count: 4,
    plate_2kg_count: 4,
    plate_1_25kg_count: 8,
    plate_1kg_count: 4,
    custom_plates: [],
    updated_at: new Date().toISOString(),
  };

  const savedEquipment = useAppSelector((state) => state.workoutUi.equipment);
  const activeInventory = savedEquipment || defaultInv;

  const currentEquipProfile = resolveExerciseEquipmentProfile(
    currentExercise?.definition || {},
    inputWeight,
    activeInventory
  );
  const dynamicPlates = currentEquipProfile.plateSolverResult || calculateDumbbellPlates(inputWeight, activeInventory, true);

  // Flattened sets for accurate calorie calculation
  const allPerformedSets = session.exercises.flatMap((ex) =>
    ex.sets.map((s) => ({
      weightKg: s.weightKg,
      reps: s.reps,
      exerciseName: ex.definition.name,
      targetMuscle: ex.definition.target_muscle,
    }))
  );

  const accurateCal = calculateAccurateWorkoutCalories({
    durationSeconds: elapsedSeconds,
    heightCm: userProfile?.height_cm || session.playerHeightCm || 175,
    weightKg: userProfile?.weight_kg || session.playerWeightKg || 70,
    playerLevel: userProfile?.current_level || session.playerLevel || 1,
    playerRank: (userProfile?.rank || session.playerRank || "Recruit") as HunterRank,
    sets: allPerformedSets,
    skippingCount: session.skippingCompleted,
  });

  // Sync inputs with current set target when set changes
  useEffect(() => {
    if (currentSet) {
      const isFreeHand = currentEquipProfile.isFreeHand || currentEquipProfile.isSkippingRope;
      setInputWeight(isFreeHand ? 0 : currentSet.weightKg);
      setInputReps(currentSet.reps);
      setInputRpe(currentSet.rpe || 8);
    }
  }, [session.currentExerciseIndex, session.currentSetIndex, currentSet]);

  // Hydration Surge Sync during workout
  const [activeSurgeTimestamp, setActiveSurgeTimestamp] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("sd_last_hydration_surge_at");
      if (stored && Date.now() - new Date(stored).getTime() < 5 * 60 * 1000) {
        return stored;
      }
    }
    return null;
  });
  const [surgeRemainingSecs, setSurgeRemainingSecs] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const checkSurge = () => {
      const stored = localStorage.getItem("sd_last_hydration_surge_at");
      if (stored) {
        const diffMs = Date.now() - new Date(stored).getTime();
        const rem = Math.max(0, Math.floor((5 * 60 * 1000 - diffMs) / 1000));
        setSurgeRemainingSecs(rem);
        if (rem > 0) {
          setActiveSurgeTimestamp(stored);
        } else {
          setActiveSurgeTimestamp(null);
        }
      } else {
        setSurgeRemainingSecs(0);
        setActiveSurgeTimestamp(null);
      }
    };

    checkSurge();
    const interval = setInterval(checkSurge, 1000);

    const handleSurge = (e: any) => {
      const ts = e.detail?.timestamp || new Date().toISOString();
      setActiveSurgeTimestamp(ts);
      setSurgeRemainingSecs(300);
      triggerHaptic("success");
    };

    window.addEventListener("hydrationSurgeTriggered", handleSurge);
    return () => {
      clearInterval(interval);
      window.removeEventListener("hydrationSurgeTriggered", handleSurge);
    };
  }, []);

  // Elapsed workout time clock
  useEffect(() => {
    if (!session.isActive || session.status === "completed") return;
    const interval = setInterval(() => {
      if (session.startedAtTimestamp) {
        setElapsedSeconds(Math.floor((Date.now() - session.startedAtTimestamp) / 1000));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [session.isActive, session.status, session.startedAtTimestamp]);

  const surgeActiveRef = useRef(surgeRemainingSecs > 0);
  surgeActiveRef.current = surgeRemainingSecs > 0;

  const restSecondsRef = useRef(session.restTimerSeconds);
  restSecondsRef.current = session.restTimerSeconds;

  const setupSecondsRef = useRef(session.setupTimerSeconds);
  setupSecondsRef.current = session.setupTimerSeconds;

  const handleCloseVideoModal = () => {
    setIsVideoModalOpen(false);
    // If setup timer has less than 15s remaining, grant safety grace buffer so lifter isn't rushed
    if (session.status === "setup" && session.setupTimerSeconds < 15) {
      dispatch(adjustSetupTimer(15 - session.setupTimerSeconds));
    }
  };

  // Rest countdown ticker & sound alert (boosted by 2x if cellular hydration surge active; pauses during video)
  useEffect(() => {
    if (!session.restTimerActive || isVideoModalOpen) return;
    const interval = setInterval(() => {
      if (restSecondsRef.current === 1) {
        playTimerCompleteSound();
        triggerHaptic("heavy");
      }
      dispatch(tickTimer({ isHydrationSurge: surgeActiveRef.current }));
    }, 1000);
    return () => clearInterval(interval);
  }, [session.restTimerActive, isVideoModalOpen, dispatch]);

  // Setup countdown ticker & continuous biological cooldown while awaiting workout start (pauses during video)
  useEffect(() => {
    if (session.status !== "setup" || isVideoModalOpen) return;
    const interval = setInterval(() => {
      if (setupSecondsRef.current === 1) {
        playTimerCompleteSound();
        triggerHaptic("medium");
      }
      dispatch(tickSetupTimer({ isHydrationSurge: surgeActiveRef.current }));
    }, 1000);
    return () => clearInterval(interval);
  }, [session.status, isVideoModalOpen, dispatch]);

  // Active lifting set live fatigue increment ticker (matches capacity, weight, reps & level)
  useEffect(() => {
    if (!session.isActive || session.status !== "lifting" || session.restTimerActive) return;
    const interval = setInterval(() => {
      dispatch(tickLiftingSet({ isHydrationSurge: surgeActiveRef.current }));
    }, 1000);
    return () => clearInterval(interval);
  }, [session.isActive, session.status, session.restTimerActive, dispatch]);

  // Sync skipping target to input
  useEffect(() => {
    if (session.skippingTarget) {
      setSkipsCountInput(session.skippingTarget);
    }
  }, [session.skippingTarget]);

  // Cross-device persistence to Supabase (ZERO localStorage)
  useEffect(() => {
    if (session.isActive && session.status !== "completed") {
      saveActiveSessionAction({
        ...session,
        type: "workout",
        mental_fatigue: session.currentMentalFatigue,
        physical_fatigue: session.currentPhysicalFatigue,
      }).catch(() => {});
    } else if (session.status === "completed") {
      clearActiveSessionAction().catch(() => {});
    }
  }, [session]);

  if (!session.isActive && !completedDebriefData) return null;

  const elapsedMins = Math.floor(elapsedSeconds / 60);
  const elapsedSecsRem = elapsedSeconds % 60;
  const elapsedDisplay = `${String(elapsedMins).padStart(2, "0")}:${String(elapsedSecsRem).padStart(2, "0")}`;

  // ---------------------------------------------------------------------------
  // MINIMIZED FLOATING PIP MANA CAPSULE (Permits Browsing Dashboard / Other Tabs)
  // ---------------------------------------------------------------------------
  if (session.isActive && session.isMinimized) {
    if (isMicroPill) {
      return (
        <div
          style={{ position: "fixed" }}
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[9999] w-[90%] sm:w-[92%] max-w-sm solo-notification-modal is-floating rounded-full py-1 px-2.5 sm:px-3 shadow-2xl flex items-center justify-between gap-2 text-white animate-in slide-in-from-bottom-3 font-hud border border-cyan-400/60 bg-[#070b14]/95 backdrop-blur-md cursor-pointer hover:border-cyan-300 transition-all select-none"
          onClick={() => {
            triggerHaptic("light");
            setIsMicroPill(false);
          }}
          title="Tap to expand controls"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-5 h-5 rounded-full bg-cyan-950 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-[0_0_8px_#00e5ff] shrink-0">
              <Dumbbell className="w-2.5 h-2.5 animate-pulse" />
            </div>
            <span className="text-[10px] font-solo font-bold text-cyan-400 uppercase truncate max-w-[100px] sm:max-w-[150px]">
              {session.isSingleExercise ? "SOLO" : session.title}
            </span>
            <span className="text-[9.5px] font-mono text-cyan-300 bg-cyan-950/60 px-1.5 py-0.2 rounded border border-cyan-500/40 shrink-0">
              ⏱ {elapsedDisplay}
            </span>
            <span className="text-[9px] font-mono text-slate-400 hidden xs:inline shrink-0">
              P:{Math.round(session.currentPhysicalFatigue)}%
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic("medium");
                dispatch(maximizeSession());
              }}
              className="p-1 rounded-full bg-cyan-500/20 hover:bg-cyan-500/40 text-cyan-300 text-[9px] font-solo flex items-center gap-0.5 px-2 transition border border-cyan-500/30"
              title="Resume Full Workout"
            >
              <Maximize2 className="w-2.5 h-2.5" />
              <span className="text-[9px]">UI</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic("light");
                setIsMicroPill(false);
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
        className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[9999] w-[92%] sm:w-[95%] max-w-lg solo-notification-modal is-floating rounded-xl p-2.5 sm:p-3 shadow-2xl flex items-center justify-between gap-2.5 text-white animate-in slide-in-from-bottom-3 font-hud"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-cyan-950/80 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-[0_0_10px_#00e5ff] shrink-0">
            <Dumbbell className="w-4 h-4 animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-solo font-bold text-cyan-400 tracking-wider uppercase truncate">
                {session.isSingleExercise ? "SOLO TRIAL ACTIVE" : session.title}
              </span>
              <span className="text-[9px] font-mono text-cyan-300/80 bg-cyan-950/50 px-1.5 py-0.5 rounded border border-cyan-500/30 shrink-0">
                ⏱ {elapsedDisplay}
              </span>
            </div>
            <div className="text-[11px] font-mono text-slate-300 truncate">
              {currentExercise?.definition.name || "Workout in progress"} • Set {session.currentSetIndex + 1}/{currentExercise?.sets.length || 0} • ~{accurateCal.activeCaloriesBurned} kcal (Active)
            </div>
            {/* Live Dual Fatigue Telemetry */}
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span className={`text-[9.5px] font-mono px-1 rounded ${
                session.currentPhysicalFatigue >= 85
                  ? "text-red-300 bg-red-950/80 border border-red-500 animate-pulse"
                  : session.currentPhysicalFatigue >= 60
                  ? "text-amber-300 bg-amber-950/60 border border-amber-500/30"
                  : "text-cyan-300 bg-cyan-950/50 border border-cyan-500/30"
              }`}>
                PHY: {Math.round(session.currentPhysicalFatigue)}%
              </span>
              <span className="text-[9.5px] font-mono px-1 rounded text-cyan-300 bg-cyan-950/50 border border-cyan-500/30">
                MNT: {Math.round(session.currentMentalFatigue)}%
              </span>
              {surgeRemainingSecs > 0 && (
                <span className="text-[9.5px] font-mono text-cyan-300 bg-cyan-950/80 border border-cyan-400/60 px-1 rounded flex items-center gap-0.5 animate-pulse">
                  <span>💧</span>
                  <span>SURGE {Math.floor(surgeRemainingSecs / 60)}:{String(surgeRemainingSecs % 60).padStart(2, "0")}</span>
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
              setIsMicroPill(true);
            }}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700/80 hover:border-cyan-400 text-slate-400 hover:text-cyan-300 transition"
            title="Collapse to Micro-Pill (Free up bottom screen)"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              dispatch(maximizeSession());
            }}
            className="solo-btn py-1.5 px-3 text-[10px] font-solo flex items-center gap-1 shadow-[0_0_10px_rgba(0,229,255,0.4)]"
          >
            <Maximize2 className="w-3.5 h-3.5 text-cyan-300" />
            <span>RESUME UI ▲</span>
          </button>
        </div>
      </div>
    );
  }

  const handleSetComplete = () => {
    triggerHaptic("success");
    playSetCompleteSound();

    const isLastSetOfSingle =
      session.isSingleExercise &&
      session.currentSetIndex + 1 >= (currentExercise?.sets.length || 0);

    dispatch(
      completeActiveSet({
        actualWeightKg: Number(inputWeight),
        actualReps: Number(inputReps),
        rpe: Number(inputRpe),
      })
    );

    if (isLastSetOfSingle) {
      handleFinishWorkout(0);
    }
  };

  const handleConfirmSkipExercise = () => {
    setShowSkipConfirmModal(false);
    triggerHaptic("warning");
    if (session.isSingleExercise) {
      clearActiveSessionAction().catch(() => {});
      dispatch(abandonSession());
      return;
    }
    dispatch(skipExerciseWithPenalty());
  };

  const handleEmergencyAbandon = async () => {
    setShowAbandonConfirmModal(false);
    triggerHaptic("heavy");

    // If lifting sets were performed, biological fatigue STAYS on the hunter's body!
    if (session.completedSetsCount > 0 || session.currentPhysicalFatigue > session.initialPhysicalFatigue) {
      await syncFatigueOnSessionAbandonAction(
        session.currentPhysicalFatigue,
        session.currentMentalFatigue
      ).catch(() => {});
    } else {
      await clearActiveSessionAction().catch(() => {});
    }

    dispatch(abandonSession());
    router.refresh();
  };

  const handleFinishWorkout = (finalSkips: number) => {
    triggerHaptic("heavy");
    playLevelUpSound();
    confetti({
      particleCount: 160,
      spread: 90,
      origin: { y: 0.6 },
    });

    const completedEarly = (Date.now() - session.startedAtTimestamp) / 60000 <= session.targetDurationMinutes;

    // Flatten all performed sets for server persistence
    const performedSets = session.exercises.flatMap((ex) =>
      ex.sets.map((s) => ({
        exercise_name: ex.definition.name,
        target_muscle: ex.definition.target_muscle,
        set_number: s.setNumber,
        weight_kg: s.weightKg,
        reps: s.reps,
        rpe: s.rpe,
        bench_angle: s.benchAngle || null,
        plate_breakdown: s.plateBreakdown || null,
        completed: s.completed,
      }))
    );

    startTransition(async () => {
      const effectiveWeight = userProfile?.weight_kg || session.playerWeightKg || 70;
      const res = await finishWorkoutAction({
        splitDay: session.dayName as DayOfWeek,
        title: session.title,
        targetMuscles: session.targetMuscles,
        durationMinutes: Math.max(1, elapsedMins),
        targetDurationMinutes: session.targetDurationMinutes,
        completedEarly,
        skippingTarget: session.isSingleExercise ? 0 : session.skippingTarget,
        skippingCompleted: session.isSingleExercise ? 0 : finalSkips,
        skippedCount: session.skippedCount,
        caloriesBurned: accurateCal.activeCaloriesBurned,
        isExtraWorkout: session.isExtraWorkout,
        extraWorkoutMultiplier: session.extraWorkoutMultiplier,
        isSingleExercise: session.isSingleExercise,
        notes: `[DURATION:${elapsedSeconds}s] [KCAL_ACTIVE:${accurateCal.activeCaloriesBurned}] [KCAL_GROSS:${accurateCal.grossCaloriesBurned}] [BW_USED:${effectiveWeight}] [AVG_MET:${accurateCal.averageMet}]`,
        sets: performedSets,
        finalPhysicalFatigue: session.currentPhysicalFatigue,
        finalMentalFatigue: session.currentMentalFatigue,
      });

      if (session.isSingleExercise) {
        window.dispatchEvent(
          new CustomEvent("workoutCompleted", {
            detail: {
              session: res?.session,
              isSingleExercise: true,
              exerciseName: session.exercises[0]?.definition.name,
              caloriesBurned: accurateCal.activeCaloriesBurned,
              tonnageKg: accurateCal.tonnageMovedKg,
              xp: res?.rpgRewards?.xpGained || 25,
            },
          })
        );
        dispatch(endSession());
        await clearActiveSessionAction().catch(() => {});
        router.refresh();
        return;
      }

      setCompletedDebriefData({
        caloriesBurned: accurateCal.activeCaloriesBurned,
        grossCalories: accurateCal.grossCaloriesBurned,
        tonnageKg: accurateCal.tonnageMovedKg,
        totalXp: res?.rpgRewards?.xpGained || 85,
        breakdown: accurateCal.exerciseBreakdown,
      });

      window.dispatchEvent(
        new CustomEvent("workoutCompleted", {
          detail: {
            session: res?.session,
            isSingleExercise: false,
          },
        })
      );

      dispatch(endSession());
      router.refresh();
    });
  };

  // ---------------------------------------------------------------------------
  // SCREEN: POST-WORKOUT HUNTER DEBRIEF MODAL (Solo Leveling Notification Popup)
  // ---------------------------------------------------------------------------
  if (completedDebriefData) {
    return (
      <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/95 backdrop-blur-2xl animate-in zoom-in-95 duration-200">
        <div className="w-full max-w-md solo-notification-modal rounded-xl p-6 sm:p-7 space-y-4 text-center shadow-2xl text-white relative">
          <div className="w-14 h-14 rounded-xl bg-cyan-950/80 border border-cyan-400 flex items-center justify-center mx-auto text-cyan-300 shadow-[0_0_15px_#00e5ff]">
            <Trophy className="w-7 h-7 fill-current" />
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-solo font-bold text-cyan-300 uppercase tracking-widest block mana-text-glow">
              [ NOTIFICATION // DIRECTIVE CONQUERED ]
            </span>
            <h2 className="text-xl font-bold text-white tracking-wider font-solo white-text-glow">
              HUNTER SESSION DEBRIEF
            </h2>
            <p className="text-xs text-slate-300 font-hud">
              Biomechanical work logged and persisted to cloud.
            </p>
          </div>

          {/* Telemetry Stats Grid */}
          <div className="grid grid-cols-3 gap-2 font-mono text-center">
            <div className="p-3 rounded-xl bg-[#070b14] border border-cyan-500/30 space-y-0.5">
              <span className="text-[9px] text-slate-400 uppercase block font-hud">ACTIVE KCAL</span>
              <span className="text-base font-black text-white">
                {completedDebriefData.caloriesBurned}
              </span>
              <span className="text-[9px] text-slate-400 block font-hud">
                {completedDebriefData.grossCalories ? `${completedDebriefData.grossCalories} gross` : "kcal"}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#070b14] border border-cyan-500/30 space-y-0.5">
              <span className="text-[9px] text-slate-400 uppercase block font-hud">TONNAGE MOVED</span>
              <span className="text-base font-black text-cyan-400">
                {completedDebriefData.tonnageKg}
              </span>
              <span className="text-[9px] text-slate-400 block font-hud">kg</span>
            </div>
            <div className="p-3 rounded-xl bg-[#070b14] border border-cyan-500/30 space-y-0.5">
              <span className="text-[9px] text-slate-400 uppercase block font-hud">XP HARVESTED</span>
              <span className="text-base font-black text-cyan-300">
                +{completedDebriefData.totalXp}
              </span>
              <span className="text-[9px] text-slate-400 block font-hud">XP</span>
            </div>
          </div>

          {/* Individual Movement Calorie & Tonnage Breakdown */}
          {completedDebriefData.breakdown && completedDebriefData.breakdown.length > 0 && (
            <div className="space-y-1.5 text-left pt-1 font-hud">
              <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
                <span className="uppercase tracking-wider font-bold">MOVEMENTS WORKLOAD BREAKDOWN</span>
                <span>{completedDebriefData.breakdown.length} Movements</span>
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {completedDebriefData.breakdown.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2 rounded-lg bg-[#070b14] border border-cyan-500/20 flex items-center justify-between text-xs font-mono"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-white font-bold block truncate">{item.exerciseName}</span>
                      <span className="text-[10px] text-slate-400">
                        {item.setsCount} sets • {item.tonnageKg} kg moved
                      </span>
                    </div>
                    <span className="text-cyan-400 font-bold text-xs shrink-0 pl-2">
                      +{item.caloriesBurned} kcal
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-[9px] text-slate-500 font-hud text-center italic">
            *Calorie estimates calculated using 2024 Adult Compendium of Physical Activities MET classifications.
          </p>

          <button
            type="button"
            onClick={() => {
              setCompletedDebriefData(null);
              router.refresh();
            }}
            className="w-full solo-btn py-3 text-xs font-solo"
          >
            RETURN TO COMMAND HUB ◆
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 1. SCREEN: EQUIPMENT SETUP & TRANSITION MODE
  // ---------------------------------------------------------------------------
  if (session.status === "setup" && currentExercise) {
    const isBellyPhase = currentExercise.phase === "belly";
    const benchAngle = currentExercise.definition.bench_angle || "Flat";
    const setupMins = Math.floor(session.setupTimerSeconds / 60);
    const setupSecs = session.setupTimerSeconds % 60;
    const setupDisplay = `${String(setupMins).padStart(2, "0")}:${String(setupSecs).padStart(2, "0")}`;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in duration-200 overflow-y-auto">
        <div className="w-full max-w-lg hunter-panel rounded-3xl border border-cyan-500/50 p-6 sm:p-8 shadow-2xl relative space-y-5 my-auto">
          {/* Top Bar with Phase Badge, Live Fatigue Dock, Minimize & Emergency Stop */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-400 text-[10px] font-mono font-bold tracking-widest uppercase">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-cyan-400 animate-pulse" />
                {session.isSingleExercise
                  ? "SOLO TRIAL"
                  : isBellyPhase
                  ? "PHASE 2"
                  : "PHASE 1"}{" "}
                • {session.currentExerciseIndex + 1}/{session.exercises.length}
              </span>
              <ActiveFatigueDock
                initialMental={session.currentMentalFatigue}
                initialPhysical={session.currentPhysicalFatigue}
              />
              {surgeRemainingSecs > 0 && (
                <span className="flex items-center gap-1 text-[10px] font-mono text-cyan-300 bg-cyan-950/80 border border-cyan-400 px-2 py-0.5 rounded-full animate-pulse shadow-[0_0_8px_#00e5ff]">
                  <span>💧</span>
                  <span>SURGE {Math.floor(surgeRemainingSecs / 60)}:{String(surgeRemainingSecs % 60).padStart(2, "0")}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  dispatch(minimizeSession());
                }}
                className="px-2.5 py-1 rounded-xl bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-900/60 text-[10px] font-mono font-bold flex items-center gap-1 transition"
                title="Minimize to floating capsule"
              >
                <Minimize2 className="w-3 h-3" />
                <span>MINIMIZE ▼</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAbandonConfirmModal(true)}
                className="px-2.5 py-1 rounded-xl bg-red-950/60 border border-red-500/40 text-red-400 hover:bg-red-900/60 text-[10px] font-mono font-bold flex items-center gap-1 transition"
              >
                <OctagonAlert className="w-3 h-3" />
                <span>STOP</span>
              </button>
            </div>
          </div>

          {/* Real-time Session Duration & Calorie Meter */}
          <div className="p-2.5 rounded-xl bg-[#060a12] border border-cyan-500/30 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-slate-300">SESSION TIME: <strong className="text-cyan-400">{elapsedDisplay}</strong></span>
            </div>
            <span className="text-cyan-300 font-bold font-hud">~{accurateCal.activeCaloriesBurned} KCAL ACTIVE</span>
          </div>

          {/* Pre-Completed Movement Smart Banner (Solo Leveling System Style) */}
          {currentExercise.isPreCompleted && (
            <div className="p-3.5 rounded-xl bg-[#070b14] border border-cyan-400 space-y-2 animate-in fade-in">
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-300 font-solo">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>[ INTELLIGENT SYSTEM RECOGNITION ]</span>
              </div>
              <p className="text-xs text-slate-300 leading-snug font-hud">
                You already completed <strong>{currentExercise.definition.name}</strong> earlier today. Choose your path:
              </p>
              <div className="flex gap-2 pt-1 font-hud">
                <button
                  type="button"
                  onClick={() => dispatch(skipPreCompletedMovement())}
                  className="solo-btn-secondary flex-1 py-2 text-xs"
                >
                  CREDIT DONE (SKIP)
                </button>
                <button
                  type="button"
                  onClick={() => dispatch(redoPreCompletedMovementForBonus({ bonusMultiplier: 0.25 }))}
                  className="solo-btn flex-1 py-2 text-xs"
                >
                  RE-DO (+0.25x BONUS) ◆
                </button>
              </div>
            </div>
          )}

          {/* Exercise Title */}
          <div className="space-y-1 text-center">
            <h2 className="text-2xl font-black text-white tracking-tight mana-text-glow">
              {currentExercise.definition.name}
            </h2>
            <p className="text-xs text-cyan-400 font-mono font-semibold">
              Target: {currentExercise.definition.target_muscle}
            </p>
          </div>

          {/* 60s Setup Timer Ring */}
          <div className="flex flex-col items-center justify-center py-2">
            <div className="w-32 h-32 rounded-full border-4 border-cyan-500/40 flex flex-col items-center justify-center bg-cyan-950/20 shadow-lg shadow-cyan-950">
              <span className="text-3xl font-black font-mono tracking-tight text-white mana-text-glow">
                {setupDisplay}
              </span>
              <span className="text-[9px] text-cyan-400 font-bold uppercase tracking-widest mt-0.5">
                Setup Timer
              </span>
            </div>
            <div className="flex items-center gap-2 mt-3 flex-wrap justify-center">
              <button
                type="button"
                onClick={() => dispatch(adjustSetupTimer(30))}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-300 hover:border-slate-500 transition active:scale-95"
              >
                +30s More
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  setIsVideoModalOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-950 via-blue-950 to-slate-900 border border-cyan-400 text-cyan-300 text-[11px] font-mono font-bold hover:border-cyan-300 hover:shadow-[0_0_12px_rgba(0,229,255,0.35)] transition flex items-center gap-1.5 active:scale-95 shadow-sm"
              >
                <Play className="w-3.5 h-3.5 text-cyan-400 fill-cyan-400 shrink-0" />
                <span>SEE VISUALLY / VIDEO DEMO</span>
              </button>
            </div>
          </div>

          {/* Physical Equipment Guidance Card */}
          <div className="rounded-2xl bg-slate-900/90 border border-cyan-500/30 p-4 space-y-3 font-hud shadow-[0_0_15px_rgba(0,229,255,0.08)]">
            <div className="flex items-center justify-between text-xs font-bold text-cyan-400 uppercase tracking-wider font-mono flex-wrap gap-2">
              <span className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                EQUIPMENT SETUP DIRECTIVE
              </span>
              <span className="text-[10px] text-cyan-300 font-mono px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-500/40">
                {currentEquipProfile.displayName}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-mono block">Setup &amp; Bench</span>
                <span className="text-sm font-black text-amber-400">{currentEquipProfile.setupInstructions}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-mono block">Resistance / Load</span>
                <span className="text-sm font-black text-cyan-400">
                  {currentEquipProfile.isFreeHand
                    ? "Bodyweight (0 kg)"
                    : currentEquipProfile.isSkippingRope
                    ? "Cadence (0 kg)"
                    : `${currentSet?.weightKg || inputWeight || 15} kg`}
                </span>
              </div>
            </div>

            {/* Plate Solver Recipe if plate-loaded, or Free-Hand Directive */}
            {currentEquipProfile.isFreeHand ? (
              <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-[11px] font-mono text-cyan-200 flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold flex items-center gap-1.5 font-hud">
                  <Zap className="w-4 h-4 text-cyan-400" />
                  FREE-HAND CALISTHENICS
                </span>
                <span className="text-[10px] text-cyan-300/80">Zero Plates Required • Mind-Muscle Tempo</span>
              </div>
            ) : currentEquipProfile.isSkippingRope ? (
              <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-[11px] font-mono text-cyan-200 flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold flex items-center gap-1.5 font-hud">
                  <Zap className="w-4 h-4 text-cyan-400" />
                  SPEED SKIPPING ROPE
                </span>
                <span className="text-[10px] text-cyan-300/80">Target: 100+ Cadence Revolutions</span>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] font-mono text-slate-300">
                <span className="text-cyan-400 font-bold block mb-1">{currentEquipProfile.displayName} Recipe:</span>
                <span>{dynamicPlates.summaryString}</span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("heavy");
                dispatch(confirmStartExercise());
              }}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-cyan-600 via-blue-600 to-cyan-500 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-sm uppercase tracking-wider shadow-xl shadow-cyan-950/60 transition flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>START WORKOUT // I AM READY</span>
            </button>

            <div className="flex items-center justify-between text-xs text-slate-400 px-1">
              <button
                type="button"
                onClick={() => setShowInstructions(!showInstructions)}
                className="hover:text-cyan-400 flex items-center gap-1 font-mono"
              >
                <Info className="w-3.5 h-3.5" />
                <span>{showInstructions ? "Hide Technique Guide" : "View Technique Guide"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSkipConfirmModal(true)}
                className="text-red-400/80 hover:text-red-300 flex items-center gap-1 font-mono text-[11px]"
              >
                <span>Skip Exercise (-15 XP Penalty)</span>
              </button>
            </div>
          </div>

          {/* Form instructions toggle */}
          {showInstructions && (
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-2 text-slate-300 animate-in fade-in">
              <span className="font-bold text-white block">Technique & Breathing Cues:</span>
              <ul className="list-disc pl-5 space-y-1 text-slate-400">
                {currentExercise.definition.instructions.slice(0, 3).map((ins, idx) => (
                  <li key={idx}>{ins}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Skip Confirmation Modal */}
        {showSkipConfirmModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-sm rounded-3xl bg-slate-950 border border-red-500/50 p-6 space-y-4 text-center shadow-2xl">
              <AlertTriangle className="w-10 h-10 text-red-400 mx-auto animate-bounce" />
              <h3 className="text-base font-black text-white uppercase tracking-wider">
                THE SYSTEM WARNS YOU
              </h3>
              <p className="text-xs text-slate-300">
                Skipping this exercise will incur an immediate penalty of <span className="text-red-400 font-bold">-15 XP</span> and <span className="text-red-400 font-bold">-0.10 Discipline</span>.
              </p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSkipConfirmModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300"
                >
                  KEEP LIFTING
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSkipExercise}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white shadow-lg shadow-red-950"
                >
                  CONFIRM SKIP
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Emergency Stop Confirmation Modal */}
        {showAbandonConfirmModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-sm rounded-3xl bg-slate-950 border border-red-500/60 p-6 space-y-4 text-center shadow-2xl">
              <OctagonAlert className="w-10 h-10 text-red-400 mx-auto animate-pulse" />
              <h3 className="text-base font-black text-white uppercase tracking-wider">
                EMERGENCY STOP PROTOCOL
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {session.phase === "skipping"
                  ? "Your core lifting sets are already completed and will be preserved! You can return directly to the Skipping Challenge later."
                  : "Stopping now will reset today's session progress, allowing you to start freshly from the beginning later."}
              </p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAbandonConfirmModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300"
                >
                  RESUME WORKOUT
                </button>
                <button
                  type="button"
                  onClick={handleEmergencyAbandon}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white shadow-lg shadow-red-950"
                >
                  STOP SESSION
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Visual Movement Form Video Modal */}
        <ExerciseVideoModal
          isOpen={isVideoModalOpen}
          onClose={handleCloseVideoModal}
          exerciseName={currentExercise.definition.name}
          exerciseId={currentExercise.definition.id}
          targetMuscle={currentExercise.definition.target_muscle}
          benchAngle={currentExercise.definition.bench_angle}
          instructions={currentExercise.definition.instructions}
          formCues={currentExercise.definition.form_cues}
          isSetupMode={session.status === "setup"}
          setupSecondsRemaining={session.setupTimerSeconds}
        />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. SCREEN: RESTING BETWEEN SETS OF SAME EXERCISE
  // ---------------------------------------------------------------------------
  if (session.status === "resting") {
    const minutes = Math.floor(session.restTimerSeconds / 60);
    const seconds = session.restTimerSeconds % 60;
    const timeDisplay = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-200">
        <div className="w-full max-w-md hunter-panel rounded-3xl border border-cyan-500/40 p-6 text-center shadow-2xl relative overflow-hidden space-y-5">
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs font-mono text-cyan-400">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 font-bold">
                <Clock className="w-4 h-4 animate-spin text-cyan-400" />
                REST PROTOCOL
              </span>
              <ActiveFatigueDock
                initialMental={session.currentMentalFatigue}
                initialPhysical={session.currentPhysicalFatigue}
              />
              {surgeRemainingSecs > 0 && (
                <span className="flex items-center gap-1 text-[10px] font-mono text-cyan-300 bg-cyan-950/80 border border-cyan-400 px-2 py-0.5 rounded-full animate-pulse shadow-[0_0_8px_#00e5ff]">
                  <span>💧</span>
                  <span>SURGE {Math.floor(surgeRemainingSecs / 60)}:{String(surgeRemainingSecs % 60).padStart(2, "0")}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  dispatch(minimizeSession());
                }}
                className="px-2 py-0.5 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 text-[10px] hover:bg-cyan-900/60 transition flex items-center gap-1"
                title="Minimize to floating capsule"
              >
                <Minimize2 className="w-3 h-3" />
                <span>MINIMIZE ▼</span>
              </button>
              <span>NEXT: SET {session.currentSetIndex + 1} OF {currentExercise?.sets.length}</span>
            </div>
          </div>

          <div className="my-4">
            <div className="w-40 h-40 mx-auto rounded-full border-4 border-cyan-500/40 flex flex-col items-center justify-center bg-cyan-950/20 shadow-lg shadow-cyan-950">
              <span className="text-4xl font-black font-mono tracking-tight text-white mana-text-glow">
                {timeDisplay}
              </span>
              <span className="text-[10px] text-cyan-400 font-bold uppercase tracking-widest mt-1">
                Replenishing ATP
              </span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 text-xs flex items-center justify-between font-mono">
            <span className="text-slate-400">Total Elapsed: {elapsedDisplay}</span>
            <span className="text-orange-400 font-bold">
              ~{accurateCal.totalCaloriesBurned} kcal Expelled
            </span>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => {
                triggerHaptic("light");
                dispatch(adjustTimer(30));
              }}
              className="flex-1 py-3 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-300 hover:border-slate-600 transition"
            >
              +30 SECONDS
            </button>
            <button
              onClick={() => {
                triggerHaptic("medium");
                dispatch(skipTimer());
              }}
              className="flex-1 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 text-xs font-black text-white hover:from-cyan-500 hover:to-blue-500 transition shadow-lg shadow-cyan-950/50"
            >
              RESUME SET
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              setIsVideoModalOpen(true);
            }}
            className="w-full mt-2 py-2 rounded-xl bg-gradient-to-r from-cyan-950/90 via-blue-950/90 to-slate-900 border border-cyan-500/40 text-cyan-300 text-xs font-mono font-bold hover:border-cyan-400 hover:shadow-[0_0_12px_rgba(0,229,255,0.25)] transition flex items-center justify-center gap-1.5 active:scale-95"
          >
            <Play className="w-3.5 h-3.5 text-cyan-400 fill-cyan-400 shrink-0" />
            <span>SEE VISUALLY / VIDEO DEMO</span>
          </button>
        </div>
        {/* Visual Movement Form Video Modal */}
        {currentExercise && (
          <ExerciseVideoModal
            isOpen={isVideoModalOpen}
            onClose={handleCloseVideoModal}
            exerciseName={currentExercise.definition.name}
            exerciseId={currentExercise.definition.id}
            targetMuscle={currentExercise.definition.target_muscle}
            benchAngle={currentExercise.definition.bench_angle}
            instructions={currentExercise.definition.instructions}
            formCues={currentExercise.definition.form_cues}
            isSetupMode={false}
          />
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. SCREEN: PHASE 3 COMPULSORY SKIPPING CHALLENGE (Solo Leveling System Trial)
  // ---------------------------------------------------------------------------
  if (session.status === "skipping") {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in duration-200">
        <div className="w-full max-w-md solo-notification-modal rounded-xl p-6 sm:p-7 shadow-2xl relative space-y-5 text-center text-white">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-cyan-950/80 border border-cyan-400 text-cyan-300 text-[10px] font-solo font-bold tracking-widest uppercase">
                <Zap className="w-3.5 h-3.5 text-cyan-400" />
                [ PHASE 3: COMPULSORY SKIPPING PROTOCOL ]
              </div>
              <ActiveFatigueDock
                initialMental={session.currentMentalFatigue}
                initialPhysical={session.currentPhysicalFatigue}
              />
              {surgeRemainingSecs > 0 && (
                <span className="flex items-center gap-1 text-[10px] font-mono text-cyan-300 bg-cyan-950/80 border border-cyan-400 px-2 py-0.5 rounded-full animate-pulse shadow-[0_0_8px_#00e5ff]">
                  <span>💧</span>
                  <span>SURGE {Math.floor(surgeRemainingSecs / 60)}:{String(surgeRemainingSecs % 60).padStart(2, "0")}</span>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                dispatch(minimizeSession());
              }}
              className="px-2 py-0.5 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 text-[10px] font-mono hover:bg-cyan-900/60 transition flex items-center gap-1 shrink-0"
              title="Minimize to floating capsule"
            >
              <Minimize2 className="w-3 h-3" />
              <span>MINIMIZE ▼</span>
            </button>
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-bold text-white tracking-wider font-solo white-text-glow">
              FINAL SYSTEM TRIAL
            </h2>
            <p className="text-xs text-slate-300 font-hud">
              Target: {session.skippingTarget} Skips (+Agility &amp; Endurance Yield)
            </p>
          </div>

          {todaySkippingStatus.alreadyCompleted ? (
            <div className="space-y-4">
              {/* Cleared Banner */}
              <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-left space-y-1 shadow-[0_0_15px_rgba(16,185,129,0.2)]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300 font-solo uppercase">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>COMPULSORY PROTOCOL ALREADY SATISFIED TODAY ◆</span>
                  </div>
                  <span className="text-[9.5px] font-mono px-2 py-0.5 rounded bg-emerald-900/80 border border-emerald-400/50 text-white font-bold">
                    CLEARED
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 font-hud">
                  {todaySkippingStatus.source === "quest"
                    ? "100 skips verified via Quest Board earlier today. Compulsory workout requirement is satisfied."
                    : `${todaySkippingStatus.count} skips already logged in earlier workout session today.`}
                </p>
              </div>

              {/* Primary: Quick finish with satisfied 100 skips */}
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  triggerHaptic("heavy");
                  dispatch(logSkips(Math.max(100, todaySkippingStatus.count)));
                  dispatch(finishSkippingPhase());
                  handleFinishWorkout(Math.max(100, todaySkippingStatus.count));
                }}
                className="w-full solo-btn py-3.5 text-xs font-solo"
              >
                <Trophy className="w-4 h-4 fill-current" />
                <span>{isPending ? "SYSTEM LOGGING SESSION..." : "✓ COMPLETE WORKOUT (APPLY TODAY'S 100 SKIPS)"}</span>
              </button>

              {/* Secondary: Overtime Limit Break option */}
              <div className="p-3.5 rounded-xl bg-[#070b14] border border-cyan-500/25 space-y-2.5 font-hud text-center">
                <div className="flex items-center justify-center gap-1.5 text-[10.5px] font-mono text-cyan-300 font-bold uppercase">
                  <Zap className="w-3.5 h-3.5 text-cyan-400 fill-cyan-400" />
                  <span>OVERTIME LIMIT BREAK: BONUS CONDITIONING</span>
                </div>
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSkipsCountInput(Math.max(10, skipsCountInput - 10))}
                    className="w-9 h-9 rounded-lg bg-slate-900 border border-cyan-500/40 text-white font-bold text-sm font-mono"
                  >
                    -10
                  </button>
                  <span className="text-2xl font-black font-mono text-cyan-400">
                    +{skipsCountInput} Skips
                  </span>
                  <button
                    type="button"
                    onClick={() => setSkipsCountInput(skipsCountInput + 10)}
                    className="w-9 h-9 rounded-lg bg-slate-900 border border-cyan-500/40 text-white font-bold text-sm font-mono"
                  >
                    +10
                  </button>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    triggerHaptic("heavy");
                    const totalSkips = Math.max(100, todaySkippingStatus.count) + skipsCountInput;
                    dispatch(logSkips(totalSkips));
                    dispatch(finishSkippingPhase());
                    handleFinishWorkout(totalSkips);
                  }}
                  className="w-full py-2.5 rounded-xl bg-cyan-950/80 hover:bg-cyan-900/80 border border-cyan-400 text-cyan-300 font-mono text-[11px] font-bold transition flex items-center justify-center gap-1.5 shadow-[0_0_12px_rgba(0,229,255,0.25)]"
                >
                  <Zap className="w-3.5 h-3.5 text-cyan-400 fill-cyan-400" />
                  <span>LOG OVERTIME (+{skipsCountInput} EXTRA REPS)</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Stepper / Input */}
              <div className="p-5 rounded-xl bg-[#070b14] border border-cyan-500/30 space-y-3 font-hud">
                <span className="text-[11px] text-slate-400 uppercase font-mono block">
                  Skips Conquered
                </span>
                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => setSkipsCountInput(Math.max(0, skipsCountInput - 10))}
                    className="w-12 h-12 rounded-xl bg-slate-900 border border-cyan-500/40 text-white font-bold text-lg hover:border-cyan-300 flex items-center justify-center font-mono"
                  >
                    -10
                  </button>
                  <span className="text-4xl font-black font-mono text-cyan-400 mana-text-glow">
                    {skipsCountInput}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSkipsCountInput(skipsCountInput + 10)}
                    className="w-12 h-12 rounded-xl bg-slate-900 border border-cyan-500/40 text-white font-bold text-lg hover:border-cyan-300 flex items-center justify-center font-mono"
                  >
                    +10
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  dispatch(logSkips(skipsCountInput));
                  dispatch(finishSkippingPhase());
                  handleFinishWorkout(skipsCountInput);
                }}
                className="w-full solo-btn py-3 text-xs font-solo"
              >
                <Trophy className="w-4 h-4 fill-current" />
                <span>{isPending ? "SYSTEM LOGGING SESSION..." : "CLAIM VICTORY & HARVEST XP ◆"}</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. SCREEN: ACTIVE LIFTING SET MODE
  // ---------------------------------------------------------------------------
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in duration-200 overflow-y-auto">
      <div className="w-full max-w-lg hunter-panel rounded-3xl border border-cyan-500/50 p-5 sm:p-7 shadow-2xl relative space-y-5 my-auto">
        {/* Header HUD */}
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 gap-2 flex-wrap">
          <div className="min-w-0">
            <span className="text-[10px] font-mono text-cyan-400 font-bold uppercase tracking-widest block truncate">
              {session.isSingleExercise
                ? "FOCUSED TRIAL"
                : currentExercise?.phase === "belly"
                ? "PHASE 2: DAILY BELLY"
                : "PHASE 1: CORE SPLIT"}{" "}
              • {session.dayName}
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-black text-white tracking-tight truncate">
                {currentExercise?.definition.name}
              </h2>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  setIsVideoModalOpen(true);
                }}
                className="px-2 py-0.5 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-black transition text-[10px] font-mono font-bold flex items-center gap-1 shadow-sm"
                title="See visual execution guide"
              >
                <span>🎬</span>
                <span>VIDEO DEMO</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            <ActiveFatigueDock
              initialMental={session.currentMentalFatigue}
              initialPhysical={session.currentPhysicalFatigue}
            />
            {surgeRemainingSecs > 0 && (
              <span className="flex items-center gap-1 text-[9px] sm:text-[10px] font-mono text-cyan-300 bg-cyan-950/80 border border-cyan-400 px-1.5 sm:px-2 py-0.5 rounded-full animate-pulse shadow-[0_0_8px_#00e5ff]">
                <span>💧</span>
                <span>SURGE {Math.floor(surgeRemainingSecs / 60)}:{String(surgeRemainingSecs % 60).padStart(2, "0")}</span>
              </span>
            )}
            <div className="text-right font-mono mr-1">
              <span className="text-[9px] text-slate-400 block font-hud">TIME • ACTIVE KCAL</span>
              <span className="text-xs font-bold text-cyan-400">{elapsedDisplay} • ~{accurateCal.activeCaloriesBurned}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                dispatch(minimizeSession());
              }}
              className="p-1.5 rounded-xl bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-900/60 transition"
              title="Minimize to floating capsule"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowAbandonConfirmModal(true)}
              className="p-1.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-400 hover:bg-red-900/60 transition"
              title="Emergency stop"
            >
              <OctagonAlert className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Set Progress Checklist */}
        <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>SET PROGRESSION</span>
            <div className="flex items-center gap-2">
              <span className="text-cyan-400 font-bold">
                SET {session.currentSetIndex + 1} OF {currentExercise?.sets.length}
              </span>
              {currentExercise && currentExercise.sets.length < maxAllowedSets && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("medium");
                    dispatch(addSetToCurrentExercise());
                  }}
                  className="px-2 py-0.5 rounded-md bg-cyan-950 border border-cyan-400 text-cyan-300 text-[10px] font-mono font-bold hover:bg-cyan-500 hover:text-black transition flex items-center gap-1 shadow-sm shadow-cyan-950"
                  title={`Add extra set (Max ${maxAllowedSets} for ${hunterRank})`}
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>ADD SET</span>
                </button>
              )}
            </div>
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {currentExercise?.sets.map((s, idx) => (
              <div
                key={idx}
                className={`flex-1 min-w-[28px] py-1.5 rounded-lg text-center font-mono text-[10px] font-bold border transition ${
                  s.completed
                    ? "bg-cyan-950/80 border-cyan-500 text-cyan-300"
                    : idx === session.currentSetIndex
                    ? "bg-cyan-500/20 border-cyan-400 text-white animate-pulse"
                    : "bg-slate-950 border-slate-800 text-slate-600"
                }`}
              >
                {s.completed ? "✓" : `S${idx + 1}`}
              </div>
            ))}
          </div>
        </div>

        {volumeCapNotice && (
          <div className="p-2.5 rounded-xl bg-cyan-950/90 border border-cyan-400 text-cyan-300 text-xs font-mono font-bold animate-in fade-in flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span>{volumeCapNotice}</span>
          </div>
        )}

        {/* Set Controls (Weight & Reps Steppers) */}
        <div className="grid grid-cols-2 gap-3">
          {/* Weight Stepper or Bodyweight Indicator */}
          {currentEquipProfile.isFreeHand ? (
            <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2 font-hud flex flex-col justify-between">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block">
                Resistance Mode
              </span>
              <div className="flex items-center justify-center py-1">
                <span className="text-xs sm:text-sm font-black font-mono text-cyan-300 px-2.5 py-1.5 rounded-xl bg-cyan-950/80 border border-cyan-500/40 shadow-sm">
                  100% BODYWEIGHT
                </span>
              </div>
            </div>
          ) : currentEquipProfile.isSkippingRope ? (
            <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2 font-hud flex flex-col justify-between">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block">
                Agility Mode
              </span>
              <div className="flex items-center justify-center py-1">
                <span className="text-xs sm:text-sm font-black font-mono text-cyan-300 px-2.5 py-1.5 rounded-xl bg-cyan-950/80 border border-cyan-500/40 shadow-sm">
                  SPEED ROPE CADENCE
                </span>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2 font-hud">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block truncate">
                {currentEquipProfile.equipmentType === "leg_developer"
                  ? "Horn Load (kg)"
                  : currentEquipProfile.equipmentType?.includes("barbell")
                  ? "Barbell Load (kg)"
                  : "Weight / Hand (kg)"}
              </span>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setInputWeight(Math.max(0, inputWeight - 1.0))}
                  className="w-8 h-8 rounded-xl bg-slate-800 text-white font-bold flex items-center justify-center hover:bg-slate-700 transition"
                >
                  -
                </button>
                <span className="text-2xl font-black font-mono text-white min-w-16">
                  {inputWeight}
                </span>
                <button
                  type="button"
                  onClick={() => setInputWeight(inputWeight + 1.0)}
                  className="w-8 h-8 rounded-xl bg-slate-800 text-white font-bold flex items-center justify-center hover:bg-slate-700 transition"
                >
                  +
                </button>
              </div>
            </div>
          )}

          {/* Reps Stepper with Rank Ceilings */}
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
            <div className="flex items-center justify-center gap-1">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block">
                Reps Count
              </span>
              {repCeiling.isRestricted && (
                <span className="text-[9px] font-mono font-bold text-cyan-400">
                  (Cap: {repCeiling.maxReps})
                </span>
              )}
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setInputReps(Math.max(1, inputReps - 1))}
                className="w-8 h-8 rounded-xl bg-slate-800 text-white font-bold flex items-center justify-center hover:bg-slate-700"
              >
                -
              </button>
              <span className="text-2xl font-black font-mono text-cyan-400 min-w-16">
                {inputReps}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (inputReps < repCeiling.maxReps) {
                    setInputReps(inputReps + 1);
                  } else {
                    triggerHaptic("heavy");
                    setVolumeCapNotice(`[SAFE REP CAP]: ${repCeiling.maxReps} reps max for ${hunterRank} at ${currentExercise?.sets.length || 3} sets.`);
                    setTimeout(() => setVolumeCapNotice(null), 3500);
                  }
                }}
                disabled={inputReps >= repCeiling.maxReps}
                className="w-8 h-8 rounded-xl bg-slate-800 text-white font-bold flex items-center justify-center hover:bg-slate-700 disabled:opacity-30"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* Live Plate Recipe Display or Equipment Directive */}
        {currentEquipProfile.isFreeHand ? (
          <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/30 text-[11px] font-mono text-slate-300 flex items-center justify-between flex-wrap gap-2 font-hud shadow-sm">
            <span className="text-cyan-400 font-bold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-cyan-400" />
              FREE-HAND CALISTHENICS
            </span>
            <span className="text-slate-400 text-[10px]">Zero Plates Required • Focus on Mind-Muscle Tempo</span>
          </div>
        ) : currentEquipProfile.isSkippingRope ? (
          <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/30 text-[11px] font-mono text-slate-300 flex items-center justify-between flex-wrap gap-2 font-hud shadow-sm">
            <span className="text-cyan-400 font-bold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-cyan-400" />
              SPEED SKIPPING ROPE
            </span>
            <span className="text-slate-400 text-[10px]">Cadence Target: 100+ Clean Revolutions</span>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-400 flex items-center justify-between flex-wrap gap-2 font-hud">
            <span className="text-slate-400 font-bold">{currentEquipProfile.displayName}:</span>
            <span className="text-slate-200">{dynamicPlates.summaryString}</span>
          </div>
        )}

        {/* Action: Log Set Completed */}
        <button
          type="button"
          onClick={handleSetComplete}
          className="w-full py-4 rounded-2xl bg-gradient-to-r from-cyan-600 via-blue-600 to-cyan-500 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-sm uppercase tracking-wider shadow-xl shadow-cyan-950 transition flex items-center justify-center gap-2"
        >
          <Check className="w-5 h-5" />
          <span>
            {session.currentSetIndex + 1 === currentExercise?.sets.length
              ? session.isSingleExercise
                ? "COMPLETE SOLO TRIAL"
                : "COMPLETE FINAL SET & ADVANCE"
              : `LOG SET ${session.currentSetIndex + 1} COMPLETE`}
          </span>
        </button>

        {/* Bottom Options */}
        <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
          <button
            type="button"
            onClick={() => setShowInstructions(!showInstructions)}
            className="hover:text-cyan-400 flex items-center gap-1 font-mono text-[11px]"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Form Guidance</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSkipConfirmModal(true)}
            className="text-red-400/80 hover:text-red-300 font-mono text-[11px]"
          >
            Skip Exercise (-15 XP Penalty)
          </button>
        </div>

        {/* Skip Confirmation Modal */}
        {showSkipConfirmModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-sm rounded-3xl bg-slate-950 border border-red-500/50 p-6 space-y-4 text-center shadow-2xl">
              <AlertTriangle className="w-10 h-10 text-red-400 mx-auto animate-bounce" />
              <h3 className="text-base font-black text-white uppercase tracking-wider">
                THE SYSTEM WARNS YOU
              </h3>
              <p className="text-xs text-slate-300">
                Skipping this exercise will incur an immediate penalty of <span className="text-red-400 font-bold">-15 XP</span> and <span className="text-red-400 font-bold">-0.10 Discipline</span>.
              </p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSkipConfirmModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300"
                >
                  KEEP LIFTING
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSkipExercise}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white shadow-lg shadow-red-950"
                >
                  CONFIRM SKIP
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Emergency Stop Confirmation Modal */}
        {showAbandonConfirmModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-sm rounded-3xl bg-slate-950 border border-red-500/60 p-6 space-y-4 text-center shadow-2xl">
              <OctagonAlert className="w-10 h-10 text-red-400 mx-auto animate-pulse" />
              <h3 className="text-base font-black text-white uppercase tracking-wider">
                EMERGENCY STOP PROTOCOL
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {session.phase === "skipping"
                  ? "Your core lifting sets are already completed and will be preserved! You can return directly to the Skipping Challenge later."
                  : "Stopping now will reset today's session progress, allowing you to start freshly from the beginning later."}
              </p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAbandonConfirmModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300"
                >
                  RESUME WORKOUT
                </button>
                <button
                  type="button"
                  onClick={handleEmergencyAbandon}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white shadow-lg shadow-red-950"
                >
                  STOP SESSION
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Visual Video Demo Modal */}
        {isVideoModalOpen && currentExercise && (
          <ExerciseVideoModal
            isOpen={isVideoModalOpen}
            onClose={handleCloseVideoModal}
            exerciseName={currentExercise.definition.name}
            exerciseId={currentExercise.definition.id}
            targetMuscle={currentExercise.definition.target_muscle}
            benchAngle={currentExercise.definition.bench_angle}
            instructions={currentExercise.definition.instructions}
            formCues={currentExercise.definition.form_cues}
          />
        )}
      </div>
    </div>
  );
}
