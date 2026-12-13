/** 対応付けの入力となる dアニメ側の 1 話。視聴済みの話だけを渡す。 */
export type DanimeEpisodeInput = {
  partId: string;
  /** 話数表記（「第1話」「#1」等）。 */
  label: string;
  /** サブタイトル（dアニメ側は先頭 40 字程度で切れることがある）。 */
  subtitle: string;
};

export type DanimeAnnictEpisode = {
  annictEpisodeId: number;
  nodeId: string;
  number: number | null;
  numberText: string | null;
  sortNumber: number;
  title: string | null;
};

export type DanimeEpisodeUnresolvedReason =
  /** 合併話。単一の Annict 話に確定できない。 */
  | "merged"
  /** 確定先の Annict 話が同じ作品内の先の話と重複した。 */
  | "duplicate"
  /** 方式間で候補が食い違い、2 方式以上の一致が取れなかった。 */
  | "disagreement"
  /** 方式が複数の一意でない候補を出し、確定に使えなかった。 */
  | "ambiguous"
  /** Annict 側に話一覧が無い。 */
  | "no_annict_episodes"
  /** どの方式も一意の候補を出せなかった。 */
  | "no_evidence";

export type DanimeEpisodeMatchResult = {
  /** 確定した話（Annict 話 ID ごとに重複排除済み、入力順）。 */
  matched: {
    partId: string;
    annictEpisodeId: number;
    episodeNodeId: string;
  }[];
  /** 確定しなかった話とその理由（書き込まない）。 */
  unresolved: { partId: string; reason: DanimeEpisodeUnresolvedReason }[];
};

const FULLWIDTH_DIGIT_RE = /[０-９]/g;

function halfWidthDigits(s: string): string {
  return s.replace(FULLWIDTH_DIGIT_RE, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xfee0),
  );
}

const KANJI_DIGIT: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

function kanjiToNumber(s: string): number | null {
  if (!/^[零一二三四五六七八九十百]+$/.test(s)) return null;
  let total = 0;
  let section = 0;
  for (const ch of s) {
    if (ch === "十") {
      section = (section || 1) * 10;
      total += section;
      section = 0;
    } else if (ch === "百") {
      section = (section || 1) * 100;
      total += section;
      section = 0;
    } else {
      section += KANJI_DIGIT[ch] ?? 0;
    }
  }
  return total + section;
}

function toNumber(token: string): number | null {
  if (/^\d+(?:\.\d+)?$/.test(token)) {
    const n = Number(token);
    return Number.isFinite(n) ? n : null;
  }
  return kanjiToNumber(token);
}

const NUMBER_TOKEN_RE = /\d+(?:\.\d+)?|[一二三四五六七八九十百]+/g;

/**
 * 数字を複数含む表記（合併話「第1話～第4話」、話数跨ぎ等）は単一話に
 * 確定できないため null（merged=true）。数字の無い表記（「本編」「OVA」等）は
 * merged=false の null として、他方式の根拠だけで確定可否を判断する。
 */
export function parseDanimeEpisodeNumber(label: string): {
  number: number | null;
  merged: boolean;
} {
  const tokens = halfWidthDigits(label).match(NUMBER_TOKEN_RE) ?? [];
  if (tokens.length === 0) return { number: null, merged: false };
  if (tokens.length > 1) return { number: null, merged: true };
  return { number: toNumber(tokens[0]!), merged: false };
}

function annictEpisodeNumber(ep: DanimeAnnictEpisode): number | null {
  if (ep.number != null) return ep.number;
  if (!ep.numberText) return null;
  const tokens = halfWidthDigits(ep.numberText).match(/\d+(?:\.\d+)?/g) ?? [];
  return tokens.length === 1 ? Number(tokens[0]) : null;
}

export function normalizeEpisodeTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, "");
}

const PREFIX_MATCH_MIN_LEN = 20;

function titleMatches(danimeTitle: string, annictTitle: string): boolean {
  const a = normalizeEpisodeTitle(danimeTitle);
  const b = normalizeEpisodeTitle(annictTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= PREFIX_MATCH_MIN_LEN && long.startsWith(short);
}

const PART_ID_EPISODE_DIGITS = 3;

function partIdPosition(partId: string): number | null {
  const digits = partId.replace(/\D/g, "");
  if (!digits) return null;
  const pos = Number(digits.slice(-PART_ID_EPISODE_DIGITS));
  return Number.isSafeInteger(pos) && pos > 0 ? pos : null;
}

type EpisodeVote =
  | { kind: "unique"; annictEpisodeId: number }
  | { kind: "ambiguous" }
  | { kind: "none" };

function uniqueCandidate(ids: number[]): EpisodeVote {
  if (ids.length === 1) return { kind: "unique", annictEpisodeId: ids[0]! };
  if (ids.length > 1) return { kind: "ambiguous" };
  return { kind: "none" };
}

function isAnnictMergedEpisode(ep: DanimeAnnictEpisode | undefined): boolean {
  return (
    ep !== undefined && parseDanimeEpisodeNumber(ep.numberText ?? "").merged
  );
}

/**
 * 視聴済みの dアニメ話一覧を Annict 話一覧へ対応付ける。
 *
 * 戻り値の matched は「2 方式以上が同じ Annict 話 ID を指した」確定分だけで、
 * 同じ Annict 話に複数の dアニメ話が寄った場合は先の 1 件だけ残す。
 * 確定しなかった話は書き込まない（手動選択 UI は初版では持たない）。
 */
export function matchDanimeWorkEpisodes(
  danimeEpisodes: DanimeEpisodeInput[],
  annictEpisodes: DanimeAnnictEpisode[],
): DanimeEpisodeMatchResult {
  const sorted = [...annictEpisodes].sort(
    (a, b) => a.sortNumber - b.sortNumber,
  );
  const matched: DanimeEpisodeMatchResult["matched"] = [];
  const unresolved: DanimeEpisodeMatchResult["unresolved"] = [];
  const usedAnnictIds = new Set<number>();

  for (const ep of danimeEpisodes) {
    const parsed = parseDanimeEpisodeNumber(ep.label);

    const pos = partIdPosition(ep.partId);
    const byPosition: EpisodeVote =
      pos !== null && pos <= sorted.length
        ? {
            kind: "unique",
            annictEpisodeId: sorted[pos - 1]!.annictEpisodeId,
          }
        : { kind: "none" };

    const byEpisodeNumber: EpisodeVote =
      parsed.number === null
        ? { kind: "none" }
        : uniqueCandidate(
            sorted
              .filter((e) => annictEpisodeNumber(e) === parsed.number)
              .map((e) => e.annictEpisodeId),
          );

    const bySubtitle: EpisodeVote = ep.subtitle
      ? uniqueCandidate(
          sorted
            .filter(
              (e) => e.title != null && titleMatches(ep.subtitle, e.title),
            )
            .map((e) => e.annictEpisodeId),
        )
      : { kind: "none" };

    const candidates = [byPosition, byEpisodeNumber, bySubtitle];
    const votes = candidates
      .filter(
        (v): v is { kind: "unique"; annictEpisodeId: number } =>
          v.kind === "unique",
      )
      .map((v) => v.annictEpisodeId);
    const counts = new Map<number, number>();
    for (const id of votes) counts.set(id, (counts.get(id) ?? 0) + 1);
    const decided = [...counts.entries()].find(([, n]) => n >= 2)?.[0];

    if (sorted.length === 0) {
      unresolved.push({ partId: ep.partId, reason: "no_annict_episodes" });
      continue;
    }
    if (parsed.merged) {
      const decidedEp =
        decided === undefined
          ? undefined
          : sorted.find((e) => e.annictEpisodeId === decided);
      if (!isAnnictMergedEpisode(decidedEp)) {
        unresolved.push({ partId: ep.partId, reason: "merged" });
        continue;
      }
    }
    if (decided === undefined) {
      const ambiguous = candidates.some((v) => v.kind === "ambiguous");
      const reason: DanimeEpisodeUnresolvedReason =
        votes.length >= 2
          ? "disagreement"
          : ambiguous
            ? "ambiguous"
            : "no_evidence";
      unresolved.push({ partId: ep.partId, reason });
      continue;
    }
    if (usedAnnictIds.has(decided)) {
      unresolved.push({ partId: ep.partId, reason: "duplicate" });
      continue;
    }
    const annictEp = sorted.find((e) => e.annictEpisodeId === decided);
    if (!annictEp) {
      unresolved.push({ partId: ep.partId, reason: "no_evidence" });
      continue;
    }
    usedAnnictIds.add(decided);
    matched.push({
      partId: ep.partId,
      annictEpisodeId: decided,
      episodeNodeId: annictEp.nodeId,
    });
  }

  return { matched, unresolved };
}
