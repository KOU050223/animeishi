const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parse(version: string): number[] | null {
  const m = SEMVER.exec(version.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * min/max（どちらも含む）の範囲に版が入るか。範囲が無ければ常に true。
 * 範囲があるのに版が読めないときは、対象を絞ったお知らせなので出さない。
 */
export function isVersionInRange(
  appVersion: string | undefined,
  min: string | null,
  max: string | null,
): boolean {
  if (min == null && max == null) return true;
  const v = appVersion ? parse(appVersion) : null;
  if (!v) return false;
  const lo = min != null ? parse(min) : null;
  const hi = max != null ? parse(max) : null;
  if (lo && compare(v, lo) < 0) return false;
  if (hi && compare(v, hi) > 0) return false;
  return true;
}
