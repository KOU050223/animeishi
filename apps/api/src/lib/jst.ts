export const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function jstDayRange(d: Date): { start: Date; end: Date } {
  const shifted = new Date(d.getTime() + JST_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  const start = new Date(shifted.getTime() - JST_OFFSET_MS);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}
