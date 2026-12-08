export type ShareAchievementMessage = (
  message: string,
) => Promise<"shared" | "copied" | "blocked">;
