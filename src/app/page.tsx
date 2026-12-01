import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { PlayerRepository } from "@/server/repositories/player.repository";
import { WorkoutRepository } from "@/server/repositories/workout.repository";
import { QuestRepository } from "@/server/repositories/quest.repository";
import { HydrationRepository } from "@/server/repositories/hydration.repository";
import { ActivityRepository } from "@/server/repositories/activity.repository";
import { NutritionRepository } from "@/server/repositories/nutrition.repository";
import { TodayDashboardView } from "@/components/dashboard/TodayDashboardView";
import { resolveServerLocalContext } from "@/lib/server-date";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // 1. Fetch Profile & Resolve Local Timezone Date
  const { todayStr: todayDateStr, dayName } = await resolveServerLocalContext();
  let profile = await PlayerRepository.getProfile(user.id);
  if (!profile) {
    redirect("/character-creation");
  }

  // Self-heal streak immediately if user already completed main + 1 other challenge today
  if (profile.last_streak_date !== todayDateStr) {
    try {
      const check = await PlayerRepository.autoSecureStreakIfQualified(user.id, todayDateStr);
      if (check.streakSecured) {
        profile = {
          ...profile,
          last_streak_date: todayDateStr,
          current_streak: check.currentStreak,
          longest_streak: Math.max(profile.longest_streak || 0, check.currentStreak),
        };
      }
    } catch {
      // non-fatal
    }
  }

  // 2. Fetch Attributes
  let attributes = await PlayerRepository.getAttributes(user.id);
  if (!attributes) {
    attributes = {
      id: "fallback",
      user_id: user.id,
      strength: 1,
      endurance: 1,
      intelligence: 1,
      discipline: 1,
      mentality: 1,
      agility: 1,
      vitality: 1,
      highest_strength: 1,
      highest_endurance: 1,
      highest_intelligence: 1,
      highest_discipline: 1,
      highest_mentality: 1,
      highest_agility: 1,
      highest_vitality: 1,
      updated_at: new Date().toISOString(),
    };
  }

  // 3. Fetch User Data in parallel using resolved local todayDateStr
  const [
    equipment,
    exerciseCatalog,
    quests,
    hydrationLogs,
    activity,
    nutritionLogs,
    nutritionTargets,
    completedWorkouts,
  ] = await Promise.all([
    WorkoutRepository.getEquipment(user.id),
    WorkoutRepository.getExerciseCatalog(),
    QuestRepository.getQuests(user.id),
    HydrationRepository.getLogsForDate(user.id, todayDateStr),
    ActivityRepository.getActivityForDate(user.id, todayDateStr),
    NutritionRepository.getLogsForDate(user.id, todayDateStr),
    NutritionRepository.getTargets(user.id),
    WorkoutRepository.getTodaysCompletedWorkouts(user.id),
  ]);

  return (
    <TodayDashboardView
      profile={profile}
      attributes={attributes}
      equipment={equipment}
      exerciseCatalog={exerciseCatalog}
      quests={quests}
      hydrationLogs={hydrationLogs}
      activity={activity}
      nutritionLogs={nutritionLogs}
      nutritionTargets={nutritionTargets}
      todayDateStr={todayDateStr}
      dayName={dayName}
      completedWorkouts={completedWorkouts}
    />
  );
}
