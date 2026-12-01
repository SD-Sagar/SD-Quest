import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { PlayerRepository } from "@/server/repositories/player.repository";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { endpoint, keys, timezone } = body || {};
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return NextResponse.json({ error: "Invalid push subscription payload" }, { status: 400 });
    }

    const userAgent = req.headers.get("user-agent") || null;

    // 1. Attempt saving to dedicated push_subscriptions table
    const { error: subError } = await supabase
      .from("push_subscriptions")
      .upsert(
        {
          user_id: user.id,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          user_agent: userAgent,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,endpoint" }
      );

    // 2. Resilient mirror inside active_session_state so subscriptions persist even before manual SQL migration
    const profile = await PlayerRepository.getProfile(user.id);
    const sessionState = ((profile?.active_session_state as any) || {});
    const existingList = Array.isArray(sessionState.push_subscriptions)
      ? sessionState.push_subscriptions
      : [];
    const filtered = existingList.filter((s: any) => s.endpoint !== endpoint);
    filtered.push({ endpoint, p256dh: keys.p256dh, auth: keys.auth, user_agent: userAgent });

    await PlayerRepository.updateProfile(user.id, {
      ...(timezone ? { user_timezone: timezone } : {}),
      active_session_state: {
        ...sessionState,
        ...(timezone ? { user_timezone: timezone } : {}),
        push_subscriptions: filtered.slice(-5),
      },
    });

    return NextResponse.json({
      success: true,
      tablePersisted: !subError,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Subscription error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const endpoint = body?.endpoint;

    if (endpoint) {
      await supabase
        .from("push_subscriptions")
        .delete()
        .eq("user_id", user.id)
        .eq("endpoint", endpoint);
    }

    const profile = await PlayerRepository.getProfile(user.id);
    const sessionState = ((profile?.active_session_state as any) || {});
    if (Array.isArray(sessionState.push_subscriptions) && endpoint) {
      sessionState.push_subscriptions = sessionState.push_subscriptions.filter(
        (s: any) => s.endpoint !== endpoint
      );
      await PlayerRepository.updateProfile(user.id, {
        active_session_state: sessionState,
      });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Unsubscribe error" }, { status: 500 });
  }
}
