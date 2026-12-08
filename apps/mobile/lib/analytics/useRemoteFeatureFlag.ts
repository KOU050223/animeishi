import { useEffect, useState } from "react";
import { subscribeFeatureFlag } from "./client";

export function useRemoteFeatureFlag(
  key: string,
): boolean | string | undefined {
  const [value, setValue] = useState<boolean | string | undefined>(undefined);
  useEffect(() => subscribeFeatureFlag(key, setValue), [key]);
  return value;
}
