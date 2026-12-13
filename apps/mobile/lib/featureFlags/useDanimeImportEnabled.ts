import { useRemoteFeatureFlag } from "@mobile/lib/analytics";
import { featureFlags } from "@mobile/lib/featureFlags";

export const DANIME_IMPORT_KILL_SWITCH = "danime_import_kill_switch";

export function useDanimeImportEnabled(): boolean {
  const killSwitch = useRemoteFeatureFlag(DANIME_IMPORT_KILL_SWITCH);
  return featureFlags.danimeImport && killSwitch !== true;
}
