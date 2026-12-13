export const DANIME_IMPORT_PROTECTED_STATES = [
  "WATCHED",
  "ON_HOLD",
  "STOP_WATCHING",
] as const;

export type DanimeImportAction =
  /** 登録を進めてよい（未登録・視聴予定からの前進・視聴中→視聴済など）。 */
  | "apply"
  /** 既に同じステータスが登録されている（再登録する意味がない）。 */
  | "same_state"
  /** 視聴済・一時停止・断念なので取り込みでは変更しない。 */
  | "protected_state"
  /** 現在のステータスが不明（履歴未取得）。降格し得るため保留する。 */
  | "current_state_unknown";

function couldDemoteProtectedState(targetState: string): boolean {
  return targetState === "WATCHING";
}

/**
 * @param targetState 取り込みで登録しようとしているステータス
 * @param currentState 現在の Annict ステータス。未登録は null、
 *   未取得・不明（クライアントの履歴クエリ失敗など）は undefined。
 */
export function decideDanimeImport(
  targetState: string,
  currentState: string | null | undefined,
): DanimeImportAction {
  if (currentState === undefined) {
    return couldDemoteProtectedState(targetState)
      ? "current_state_unknown"
      : "apply";
  }
  if (currentState === targetState) return "same_state";
  if (currentState !== null && isDanimeImportProtectedState(currentState)) {
    return "protected_state";
  }
  return "apply";
}

export function isDanimeImportProtectedState(state: string): boolean {
  return (DANIME_IMPORT_PROTECTED_STATES as readonly string[]).includes(state);
}
