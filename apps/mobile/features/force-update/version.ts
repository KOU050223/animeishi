const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parseVersion(version: string): [number, number, number] | null {
  const m = SEMVER.exec(version.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * 今の版が最低版を下回っていれば true。どちらかが semver として読めないときは
 * 判定できないので false にする（誤って全員を止めない）。
 */
export function isUpdateRequired(
  appVersion: string,
  minAppVersion: string | null,
): boolean {
  if (minAppVersion == null) return false;
  const current = parseVersion(appVersion);
  const min = parseVersion(minAppVersion);
  if (!current || !min) return false;
  for (let i = 0; i < 3; i++) {
    const c = current[i] ?? 0;
    const m = min[i] ?? 0;
    if (c !== m) return c < m;
  }
  return false;
}
