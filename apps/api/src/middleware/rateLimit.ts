import { createMiddleware } from "hono/factory";

export type UserRateLimitBindings = {
  REPORT_RATE_LIMITER?: RateLimit;
  FEEDBACK_RATE_LIMITER?: RateLimit;
  FRIEND_REQUEST_RATE_LIMITER?: RateLimit;
  LIKE_RATE_LIMITER?: RateLimit;
};

export type UserRateLimiterName = keyof UserRateLimitBindings;

// wrangler.toml の [[ratelimits]] simple.period と一致させる。
export const USER_RATE_LIMIT_PERIOD_SECONDS: Record<
  UserRateLimiterName,
  number
> = {
  REPORT_RATE_LIMITER: 60,
  FEEDBACK_RATE_LIMITER: 60,
  FRIEND_REQUEST_RATE_LIMITER: 60,
  LIKE_RATE_LIMITER: 60,
};

export const userRateLimit = (name: UserRateLimiterName) =>
  createMiddleware<{
    Bindings: UserRateLimitBindings;
    Variables: { clerkUserId: string };
  }>(async (c, next) => {
    const limiter = c.env[name];
    if (!limiter) {
      await next();
      return;
    }
    const result = await limiter
      .limit({ key: c.var.clerkUserId })
      .catch(() => undefined);
    if (result === undefined) {
      console.warn(
        JSON.stringify({
          level: "warn",
          event: "rate_limiter_unavailable",
          limiter: name,
        }),
      );
      await next();
      return;
    }
    if (!result.success) {
      c.header("Retry-After", String(USER_RATE_LIMIT_PERIOD_SECONDS[name]));
      return c.json(
        {
          error: "Too many requests",
          code: "rate_limited",
        },
        429,
      );
    }
    await next();
  });
