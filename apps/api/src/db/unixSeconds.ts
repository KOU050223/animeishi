/**
 * Drizzle の integer({ mode: "timestamp" }) 列は unix 秒で保存する。
 * 生 SQL でその列と比べる値を作るときに使う。
 */
export function toUnixSeconds(date: Date = new Date()): number {
  return Math.floor(date.getTime() / 1000);
}
