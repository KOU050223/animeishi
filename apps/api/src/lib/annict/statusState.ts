export const ANNICT_STATUS_STATES = [
  "WATCHING",
  "WATCHED",
  "ON_HOLD",
  "STOP_WATCHING",
  "WANNA_WATCH",
] as const;

export type AnnictStatusState = (typeof ANNICT_STATUS_STATES)[number];

export const ANNICT_ALL_STATUS_STATES = [
  "NO_STATE",
  ...ANNICT_STATUS_STATES,
] as const;

const PERSISTABLE = new Set<string>(ANNICT_STATUS_STATES);

export function isPersistableState(
  state: string | null | undefined,
): state is AnnictStatusState {
  return state != null && PERSISTABLE.has(state);
}
