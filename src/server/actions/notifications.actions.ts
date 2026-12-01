"use server";

import { createClient } from "@/lib/supabase/server";
import { PlayerRepository } from "@/server/repositories/player.repository";
import { mergeNotificationPreferences } from "@/lib/notifications";
import { NotificationPreferences } from "@/types";
import { revalidatePath } from "next/cache";

export async function saveNotificationPreferencesAction(
  prefs: Partial<NotificationPreferences>,
  userTimezone?: string
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Unauthorized");

  const profile = await PlayerRepository.getProfile(user.id);
  const existing = mergeNotificationPreferences(profile?.notification_preferences);
  const nextPrefs: NotificationPreferences = {
    ...existing,
    ...prefs,
    last_alerts: existing.last_alerts || {},
  };

  await PlayerRepository.updateProfile(user.id, {
    notification_preferences: nextPrefs,
    ...(userTimezone ? { user_timezone: userTimezone } : {}),
  });

  revalidatePath("/settings");
  revalidatePath("/");
  return { success: true, preferences: nextPrefs };
}

export async function syncHunterTimezoneAction(timezone: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !timezone) return { success: false };

  try {
    const profile = await PlayerRepository.getProfile(user.id);
    if (!profile) return { success: false };
    if (profile.user_timezone !== timezone) {
      await PlayerRepository.updateProfile(user.id, { user_timezone: timezone });
    }
    return { success: true };
  } catch {
    return { success: false };
  }
}
