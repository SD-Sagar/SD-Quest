import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { PlayerRepository } from "@/server/repositories/player.repository";
import { hasVapidConfig, sendWebPushToDevices, StoredPushSubscription } from "@/lib/push-server";

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasVapidConfig()) {
      return NextResponse.json({
        success: false,
        vapidConfigured: false,
        message: "VAPID server keys not configured; fallback to local Service Worker notification.",
      });
    }

    let subscriptions: StoredPushSubscription[] = [];
    const { data: tableSubs, error: tableErr } = await supabase
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth, user_agent")
      .eq("user_id", user.id);

    if (!tableErr && tableSubs && tableSubs.length > 0) {
      subscriptions = tableSubs;
    } else {
      const profile = await PlayerRepository.getProfile(user.id);
      const fallback = (profile?.active_session_state as any)?.push_subscriptions;
      if (Array.isArray(fallback)) {
        subscriptions = fallback;
      }
    }

    if (subscriptions.length === 0) {
      return NextResponse.json({
        success: false,
        vapidConfigured: true,
        noSubscriptions: true,
        message: "No registered mobile push endpoint found for this device yet.",
      });
    }

    const res = await sendWebPushToDevices({
      supabaseClient: supabase,
      userId: user.id,
      subscriptions,
      payload: {
        title: "SD-Quest // System Link Active",
        body: "Background mobile push notifications are armed and synchronized across your devices.",
        url: "/",
        tag: "sd-quest-test",
      },
    });

    return NextResponse.json({
      success: res.sentCount > 0,
      vapidConfigured: true,
      sentCount: res.sentCount,
      failedCount: res.failedCount,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Test push failed" }, { status: 500 });
  }
}
