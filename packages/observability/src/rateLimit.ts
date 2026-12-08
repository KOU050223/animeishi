export const EVENT_RATE_LIMIT = {
  windowMs: 60_000,
  maxPerWindow: 10,
} as const;

export class EventRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  constructor(
    private readonly maxPerWindow: number = EVENT_RATE_LIMIT.maxPerWindow,
    private readonly windowMs: number = EVENT_RATE_LIMIT.windowMs,
  ) {}

  shouldAllow(name: string, now: number = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const recent = (this.timestamps.get(name) ?? []).filter((t) => t > cutoff);
    if (recent.length >= this.maxPerWindow) {
      this.timestamps.set(name, recent);
      return false;
    }
    recent.push(now);
    this.timestamps.set(name, recent);
    return true;
  }

  reset(): void {
    this.timestamps.clear();
  }
}
