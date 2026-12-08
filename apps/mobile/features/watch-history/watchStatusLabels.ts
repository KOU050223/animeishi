export const WATCH_STATUS_LABELS = {
  WATCHING: "視聴中",
  WATCHED: "視聴済",
  ON_HOLD: "一時停止",
  STOP_WATCHING: "断念",
  WANNA_WATCH: "視聴予定",
} as const;

export type WatchState = keyof typeof WATCH_STATUS_LABELS;
