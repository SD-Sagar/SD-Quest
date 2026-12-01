import * as webpush from "web-push";

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string | null;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function hasVapidConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY
  );
}

function configureVapid() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:alerts@sd-quest.app";

  if (!publicKey || !privateKey) {
    throw new Error("VAPID keys are not configured in environment variables.");
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
}

/**
 * Dispatches a Web Push notification to all stored device subscriptions for a user,
 * automatically cleaning up stale/revoked endpoints (HTTP 404/410).
 */
export async function sendWebPushToDevices(params: {
  supabaseClient: any;
  userId: string;
  subscriptions: StoredPushSubscription[];
  payload: PushNotificationPayload;
}): Promise<{ sentCount: number; failedCount: number; expiredEndpoints: string[] }> {
  if (!hasVapidConfig() || params.subscriptions.length === 0) {
    return { sentCount: 0, failedCount: 0, expiredEndpoints: [] };
  }

  configureVapid();

  const body = JSON.stringify({
    title: params.payload.title,
    body: params.payload.body,
    url: params.payload.url || "/",
    tag: params.payload.tag || "sd-quest-alert",
    icon: "/icons/icon-192x192.png",
    badge: "/icons/icon-72x72.png",
  });

  let sentCount = 0;
  let failedCount = 0;
  const expiredEndpoints: string[] = [];

  await Promise.all(
    params.subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          body
        );
        sentCount += 1;
      } catch (err: any) {
        failedCount += 1;
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.length > 0) {
    try {
      await params.supabaseClient
        .from("push_subscriptions")
        .delete()
        .eq("user_id", params.userId)
        .in("endpoint", expiredEndpoints);
    } catch {
      // Non-fatal if push_subscriptions table not migrated yet
    }
  }

  return { sentCount, failedCount, expiredEndpoints };
}
