import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthVariables } from "@api/middleware/auth";
import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import {
  deletePushToken,
  getNotificationSettings,
  registerPushToken,
  updateNotificationSettings,
} from "./repository";
import {
  deletePushTokenRoute,
  getNotificationSettingsRoute,
  registerPushTokenRoute,
  updateNotificationSettingsRoute,
} from "./schema";

function getDb(c: Context) {
  return createDb((c.env as { DB: D1Database }).DB);
}

const pushTokensApp = createOpenApiApp<AuthVariables>();
pushTokensApp.use("*", requireAuth);
const pushTokensRoute = pushTokensApp
  .openapi(registerPushTokenRoute, async (c) => {
    await registerPushToken(getDb(c), c.var.clerkUserId, c.req.valid("json"));
    return c.json({ success: true as const }, 200);
  })
  .openapi(deletePushTokenRoute, async (c) => {
    await deletePushToken(
      getDb(c),
      c.var.clerkUserId,
      c.req.valid("json").token,
    );
    return c.json({ success: true as const }, 200);
  });

const settingsApp = createOpenApiApp<AuthVariables>();
settingsApp.use("*", requireAuth);
const notificationSettingsRoute = settingsApp
  .openapi(getNotificationSettingsRoute, async (c) => {
    return c.json(
      await getNotificationSettings(getDb(c), c.var.clerkUserId),
      200,
    );
  })
  .openapi(updateNotificationSettingsRoute, async (c) => {
    const patch = c.req.valid("json");
    const next = await updateNotificationSettings(getDb(c), c.var.clerkUserId, {
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.friendActivity !== undefined
        ? { friendActivity: patch.friendActivity }
        : {}),
      ...(patch.friendRequests !== undefined
        ? { friendRequests: patch.friendRequests }
        : {}),
    });
    return c.json(next, 200);
  });

export { notificationSettingsRoute, pushTokensRoute };
