export type ProximityLevel = "far" | "near" | "close" | "touch";

export const TOUCH_THRESHOLD_METERS = 0.1;

export function proximityLevel(meters: number | null): ProximityLevel {
  if (meters == null) return "far";
  if (meters <= TOUCH_THRESHOLD_METERS) return "touch";
  if (meters <= 0.2) return "close";
  if (meters <= 0.5) return "near";
  return "far";
}

export type HapticCue = "light" | "medium" | "strong" | "none";

export const HAPTIC_PULSE_INTERVAL_MS = 250;

const LEVEL_RANK: Record<ProximityLevel, number> = {
  far: 0,
  near: 1,
  close: 2,
  touch: 3,
};

export type ProximityHaptics = {
  next: (meters: number | null, now: number) => HapticCue;
};

export function createProximityHaptics(): ProximityHaptics {
  let touchFired = false;
  let lastPulseAt = -Infinity;
  let lastCueRank = 0;
  return {
    next(meters, now) {
      const level = proximityLevel(meters);
      if (level === "touch") {
        if (touchFired) return "none";
        touchFired = true;
        lastCueRank = LEVEL_RANK.touch;
        return "strong";
      }
      touchFired = false;
      const cue =
        level === "close" ? "medium" : level === "near" ? "light" : null;
      if (cue == null) return "none";
      const escalated = LEVEL_RANK[level] > lastCueRank;
      if (!escalated && now - lastPulseAt < HAPTIC_PULSE_INTERVAL_MS) {
        return "none";
      }
      lastPulseAt = now;
      lastCueRank = LEVEL_RANK[level];
      return cue;
    },
  };
}
