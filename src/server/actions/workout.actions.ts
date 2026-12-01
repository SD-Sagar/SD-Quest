"use server";

import { createClient } from "@/lib/supabase/server";
import { WorkoutRepository } from "@/server/repositories/workout.repository";
import { PlayerRepository } from "@/server/repositories/player.repository";
import { WorkoutSession, WorkoutSetLog, EquipmentInventory, DayOfWeek } from "@/types";
import {
  getEmergencyPushupTarget,
  calculateRetrospectiveFatigue,
  calculateDynamicFatigueRecovery,
} from "@/lib/calculations/fatigue";
import { extractLocalDateFromTimestamp } from "@/lib/date";
import { resolveServerLocalContext } from "@/lib/server-date";
import { revalidatePath } from "next/cache";

export async function finishWorkoutAction(params: {
  splitDay: WorkoutSession["split_day"];
  title: string;
  targetMuscles: string;
  durationMinutes: number;
  targetDurationMinutes?: number;
  completedEarly?: boolean;
  skippingTarget: number;
  skippingCompleted: number;
  skippedCount?: number;
  caloriesBurned?: number;
  isExtraWorkout?: boolean;
  extraWorkoutMultiplier?: number;
  isSingleExercise?: boolean;
  notes?: string;
  sets: Omit<WorkoutSetLog, "id" | "session_id" | "user_id" | "created_at">[];
  finalPhysicalFatigue?: number;
  finalMentalFatigue?: number;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  const result = await WorkoutRepository.saveCompletedWorkout({
    userId: user.id,
    ...params,
  });

  revalidatePath("/");
  revalidatePath("/gym");
  revalidatePath("/quests");
  revalidatePath("/calendar");
  revalidatePath("/body");
  return result;
}

export async function getTodaysWorkoutsAction(): Promise<WorkoutSession[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return [];
  return await WorkoutRepository.getTodaysCompletedWorkouts(user.id);
}

export async function updateEquipmentAction(equipmentData: Partial<EquipmentInventory>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  const updated = await WorkoutRepository.upsertEquipment(user.id, equipmentData);
  revalidatePath("/");
  revalidatePath("/gym");
  return updated;
}

export async function getTodaySkippingStatusAction(): Promise<{
  alreadyCompleted: boolean;
  count: number;
  source: "workout" | "quest" | "none";
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { alreadyCompleted: false, count: 0, source: "none" };

  const { todayStr, timeZone, startUtcIso, endUtcIso } = await resolveServerLocalContext();

  try {
    // 1. Check if a workout completed today already cleared >= 100 skips
    const { data: workouts } = await supabase
      .from("workout_sessions")
      .select("skipping_completed, completed_at")
      .eq("user_id", user.id)
      .eq("status", "completed")
      .gte("completed_at", startUtcIso)
      .lte("completed_at", endUtcIso)
      .gte("skipping_completed", 100);

    if (workouts && workouts.length > 0) {
      const totalSkips = workouts.reduce((sum, w) => sum + (w.skipping_completed || 0), 0);
      return { alreadyCompleted: true, count: totalSkips, source: "workout" };
    }

    // 2. Check if the daily skipping quest was completed today on the quest board
    const { data: quests } = await supabase
      .from("quests")
      .select("id, title, status, last_completed_date, completed_at")
      .eq("user_id", user.id)
      .eq("status", "completed")
      .ilike("title", "%skip%");

    const completedTodayQuest = quests?.find((q) => {
      const doneDate =
        q.last_completed_date || extractLocalDateFromTimestamp(q.completed_at, timeZone);
      return doneDate === todayStr;
    });

    if (completedTodayQuest) {
      return { alreadyCompleted: true, count: 100, source: "quest" };
    }
  } catch (err) {
    console.warn("Failed to check today skipping status:", err);
  }

  return { alreadyCompleted: false, count: 0, source: "none" };
}

export async function logEmergencyPushupsAction(params: {
  completedMinutesAgo?: number;
  notes?: string;
}): Promise<{
  success: boolean;
  reps: number;
  xpAwarded: number;
  effectivePhysicalDelta: number;
  decayedAmount: number;
  session: any;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  // 1. Fetch player profile & attributes
  const profile = await PlayerRepository.getProfile(user.id);
  const attrs = await PlayerRepository.getAttributes(user.id);
  const level = Math.max(1, profile?.current_level || 1);
  const targetReps = getEmergencyPushupTarget(level); // 100 base, +5 reps every 5 levels, capped at 200

  // 2. Determine today's day of week & local UTC bounds
  const { todayStr, dayName: todayName, startUtcIso, endUtcIso } = await resolveServerLocalContext();

  // Check if today's split is already completed
  const { data: existingSessions } = await supabase
    .from("workout_sessions")
    .select("id, split_day, title, notes")
    .eq("user_id", user.id)
    .eq("status", "completed")
    .gte("completed_at", startUtcIso)
    .lte("completed_at", endUtcIso);

  const isAlreadyDone = existingSessions?.some(
    (s) =>
      s.split_day === todayName &&
      !s.title?.toLowerCase().startsWith("solo trial") &&
      !s.notes?.includes("[SOLO_TRIAL]") &&
      !s.notes?.includes("[SINGLE_EXERCISE]")
  );

  if (isAlreadyDone) {
    throw new Error("Today's workout split is already completed and locked.");
  }

  // 3. Physical resistance & Biological Fatigue Calculation
  const endurance = Number(attrs?.endurance || 10);
  const vitality = Number(attrs?.vitality || 10);
  const physicalResistance = Math.max(
    0.35,
    1 / (1 + (endurance + vitality) * 0.006 + (level - 1) * 0.005)
  );

  // Baseline: 100 pushups = ~25% physical fatigue at level 1, mitigated by endurance
  const rawPhysicalDelta = (targetReps / 100) * 25.0 * physicalResistance;

  // Recovery rates for biological decay
  const recoveryRates = calculateDynamicFatigueRecovery({
    hunterLevel: level,
    vitality,
    endurance,
    mentality: Number(attrs?.mentality || 10),
    discipline: Number(attrs?.discipline || 10),
  });

  const minutesAgo = Math.max(0, Number(params.completedMinutesAgo) || 0);
  const retroResult = calculateRetrospectiveFatigue({
    rawDelta: rawPhysicalDelta,
    minutesAgo,
    recoveryRatePerSec: recoveryRates.physicalRatePerSec,
  });

  const currentPhys = Number(profile?.physical_fatigue || 0);
  const newPhysicalFatigue = Math.min(
    100,
    Math.max(0, Number((currentPhys + retroResult.effectiveDelta).toFixed(2)))
  );

  // 4. Calorie and volume telemetry
  const userWeight = Number(profile?.weight_kg || 70);
  const caloriesBurned = Math.round(targetReps * 0.45);
  const durationMinutes = Math.max(5, Math.round(targetReps / 10));
  const pushupLoadKg = Math.round(userWeight * 0.65);
  const totalTonnageKg = Math.round(targetReps * pushupLoadKg);

  // 5. Save completed workout session into workout_sessions
  const sessionNotes = `[EMERGENCY_PUSHUPS] [CALISTHENICS_PROTOCOL] Target: ${targetReps} reps • Completed: ${minutesAgo}m ago (Decayed: -${retroResult.decayedAmount}%) ${
    params.notes ? `• ${params.notes}` : ""
  }`.trim();

  const insertPayload = {
    user_id: user.id,
    split_day: todayName,
    title: `Emergency Protocol: ${targetReps} Push-Ups`,
    target_muscles: "Chest, Triceps, Anterior Deltoids, Core",
    duration_minutes: durationMinutes,
    total_tonnage_kg: totalTonnageKg,
    skipping_target: 0,
    skipping_completed: 0,
    calories_burned: caloriesBurned,
    status: "completed",
    notes: sessionNotes,
    started_at: new Date(Date.now() - (minutesAgo + durationMinutes) * 60000).toISOString(),
    completed_at: new Date(Date.now() - minutesAgo * 60000).toISOString(),
  };

  const { data: session, error: sessionErr } = await supabase
    .from("workout_sessions")
    .insert(insertPayload)
    .select()
    .single();

  if (sessionErr || !session) {
    throw new Error(`Failed to log emergency pushups session: ${sessionErr?.message}`);
  }

  // 6. Insert set logs (5 sets of pushups) so body heatmap for chest/triceps lights up
  const repsPerSet = Math.round(targetReps / 5);
  const setLogs = [1, 2, 3, 4, 5].map((setNum) => ({
    session_id: session.id,
    user_id: user.id,
    exercise_name: "Standard Strict Push-Up",
    target_muscle: "Chest",
    set_number: setNum,
    weight_kg: pushupLoadKg,
    reps: setNum === 5 ? targetReps - repsPerSet * 4 : repsPerSet,
    rpe: 8,
    completed: true,
  }));

  await supabase.from("workout_set_logs").insert(setLogs);

  // 7. Update profile physical fatigue
  await supabase
    .from("profiles")
    .update({
      physical_fatigue: newPhysicalFatigue,
      last_fatigue_update_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);

  // 8. Grant XP and Attributes & auto-evaluate streak qualification
  const baseXp = 250;
  const xpReward = await PlayerRepository.grantXpAndAttributes({
    userId: user.id,
    xpDelta: baseXp,
    attrDeltas: {
      strength: 0.40,
      endurance: 0.35,
      discipline: 0.35,
      vitality: 0.20,
    },
    sourceType: "workout",
    sourceId: session.id,
    notes: `Emergency Protocol: ${targetReps} Push-Ups cleared (${caloriesBurned} kcal • ${totalTonnageKg}kg volume)`,
  });

  try {
    await PlayerRepository.autoSecureStreakIfQualified(user.id, todayStr);
  } catch {
    // non-fatal
  }

  revalidatePath("/");
  revalidatePath("/gym");
  revalidatePath("/quests");
  revalidatePath("/calendar");
  revalidatePath("/body");

  return {
    success: true,
    reps: targetReps,
    xpAwarded: xpReward.xpDelta,
    effectivePhysicalDelta: retroResult.effectiveDelta,
    decayedAmount: retroResult.decayedAmount,
    session,
  };
}

