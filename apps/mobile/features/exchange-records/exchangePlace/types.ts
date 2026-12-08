type ResolvePlaceResult =
  | { kind: "ok"; name: string }
  | { kind: "denied" }
  | { kind: "unavailable" };

export type ResolvePlaceName = () => Promise<ResolvePlaceResult>;
