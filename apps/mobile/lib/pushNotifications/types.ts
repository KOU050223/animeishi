export type PushPermission = "granted" | "denied" | "undetermined";

export type PushDeviceToken = {
  token: string;
  platform: "ios" | "android";
};

export type PushNotificationsPlatform = {
  /** false の環境（Web）では通知の設定項目を出さない。 */
  readonly isSupported: boolean;
  getPermission(): Promise<PushPermission>;
  /** OS の許可ダイアログを出す。iOS では一度しか出せない。 */
  requestPermission(): Promise<PushPermission>;
  /** 許可済みのときだけ Expo Push Token を返す。 */
  getDeviceToken(): Promise<PushDeviceToken | null>;
  openSystemSettings(): Promise<void>;
  /**
   * 通知をタップしてアプリを開いたときに、通知の data.path を渡す。
   * 通知から起動したときも、購読の直後に 1 回呼ぶ。返り値で購読をやめる。
   */
  subscribeToOpenedPath(listener: (path: string) => void): () => void;
};
