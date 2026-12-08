import type { DanimeAnnictWork } from "./types";
import { mapWithConcurrency } from "./concurrency";
import {
  isGenericSearchTitle,
  prepareTitle,
  seasonSignature,
  simplifyTitle,
  signatureSimilarity,
  toFullWidthDigits,
  toHalfWidthAlnum,
  unwrapDanimeTitle,
} from "./titleNormalize";
import type { TitleSignature } from "./titleNormalize";

export type DanimeMatchInput = {
  danimeWorkId: string;
  title: string;
  targetState: "WATCHED" | "WATCHING";
};

export type DanimeMatchStatus = "exact" | "candidates" | "none" | "pending";

export type DanimeMatchResult = DanimeMatchInput & {
  status: DanimeMatchStatus;
  work: DanimeAnnictWork | null;
  candidates: DanimeAnnictWork[];
};

export type DanimeSearchPhase = "localPass" | "firstPass" | "secondPass";

export interface DanimeSearchContext {
  phase: DanimeSearchPhase;
}

/**
 * Annict 作品検索の抽象化。タイトル群（OR 部分一致）を受け取り、
 * ヒットした Annict 作品候補を返す。実装側でページング方針・認証・
 * 通信先（API プロキシ / Annict 直叩き / D1 キャッシュ）を持つ。
 *
 * 検索自体を行えなかった（サブリクエスト予算切れ等）場合は null を返す。
 * null を返した入力は pending 扱いになり、未検索のまま none に
 * 確定しない（issue #219）。
 */
export type AnnictSearcher = (
  titles: string[],
  context?: DanimeSearchContext,
) => Promise<DanimeAnnictWork[] | null>;

const SEARCH_CHUNK_SIZE = 10;

const LOCAL_SEARCH_CHUNK_SIZE = 30;

const CANDIDATE_THRESHOLD = 0.5;

const MAX_CANDIDATES = 10;

const MAX_SECOND_PASS_SEARCHES = 50;

const SEARCH_CONCURRENCY = 6;

export type DanimeMatchStats = {
  /** ローカル照合（localSearch 注入時）の検索リクエスト数。 */
  localPassSearches: number;
  /** 第 1 パス（union 検索）の Annict リクエスト数。 */
  firstPassSearches: number;
  /** 第 2 パス（単発再検索）の Annict リクエスト数。 */
  secondPassSearches: number;
  /** 検索計画を完走できず pending になった件数。 */
  pending: number;
  /** マッチング全体の経過時間（ms）。 */
  elapsedMs: number;
};

export type DanimeMatchOutput = {
  results: DanimeMatchResult[];
  stats: DanimeMatchStats;
};

type ClassifyOptions = {
  registeredWorkIds?: ReadonlySet<number> | undefined;
  seasonRefTitle?: string;
};

type PreparedCandidate = {
  work: DanimeAnnictWork;
  titleSig: TitleSignature;
  fieldSigs: TitleSignature[];
};

function prepareCandidate(work: DanimeAnnictWork): PreparedCandidate {
  const titleSig = prepareTitle(work.title);
  const fieldSigs = [titleSig];
  for (const t of [work.titleKana, work.titleEn]) {
    if (t) fieldSigs.push(prepareTitle(t));
  }
  return { work, titleSig, fieldSigs };
}

function classifyPreparedWork(
  input: DanimeMatchInput,
  inputSig: TitleSignature,
  pool: readonly PreparedCandidate[],
  options: ClassifyOptions,
): DanimeMatchResult {
  const { registeredWorkIds, seasonRefTitle } = options;
  const inputSeason = seasonRefTitle
    ? seasonSignature(seasonRefTitle)
    : inputSig.season;
  const scored = pool
    .map((c) => ({
      work: c.work,
      titleSig: c.titleSig,
      score: Math.max(
        ...c.fieldSigs.map((s) => signatureSimilarity(inputSig, s)),
      ),
    }))
    .filter((s) => s.score >= CANDIDATE_THRESHOLD)
    .filter(
      (s) =>
        inputSeason === null ||
        !registeredWorkIds?.has(s.work.annictWorkId) ||
        s.titleSig.season === null ||
        s.titleSig.season === inputSeason,
    )
    .sort((a, b) => b.score - a.score);

  const exacts = scored.filter(
    (s) =>
      s.titleSig.normalized === inputSig.normalized &&
      (inputSeason === null || s.titleSig.season === inputSeason),
  );

  const only = exacts[0];
  if (exacts.length === 1 && only) {
    return { ...input, status: "exact", work: only.work, candidates: [] };
  }
  if (scored.length > 0) {
    return {
      ...input,
      status: "candidates",
      work: null,
      candidates: scored.slice(0, MAX_CANDIDATES).map((s) => s.work),
    };
  }
  return { ...input, status: "none", work: null, candidates: [] };
}

/**
 * 検索プールから 1 作品ぶんのマッチング結果を作る。
 * candidate の title / titleKana / titleEn の最大スコアで評価する。
 * registeredWorkIds が渡された場合、入力が期数を明示しているのに
 * 「登録済みかつ別シーズンと判明している」候補は除外する（再登録対象に
 * ならないため候補に出しても選ばれないノイズになる）。候補側の期数が
 * 不明（無印・ローマ数字以外の表記等）なときは別シーズンと確定できない
 * ので残す。
 */
export function classifyWork(
  input: DanimeMatchInput,
  pool: DanimeAnnictWork[],
  options: ClassifyOptions = {},
): DanimeMatchResult {
  return classifyPreparedWork(
    input,
    prepareTitle(input.title),
    pool.map(prepareCandidate),
    options,
  );
}

function moviePrefixVariant(title: string): string | null {
  const m = title.match(/^(劇場版|映画)(.*)$/);
  if (!m?.[2]) return null;
  const alt = m[1] === "映画" ? "劇場版" : "映画";
  return `${alt}${m[2]}`;
}

function alnumVariantQueries(title: string): string[] {
  return [toHalfWidthAlnum(title), toFullWidthDigits(title)].filter(
    (q) => q !== title && q && !isGenericSearchTitle(q),
  );
}

function secondPassQueries(title: string): string[] {
  const simplified = simplifyTitle(title);
  const movieVariant = moviePrefixVariant(title);
  return [
    title,
    ...alnumVariantQueries(title),
    ...(movieVariant ? [movieVariant] : []),
    simplified,
    toHalfWidthAlnum(simplified),
  ]
    .filter((q) => q && !isGenericSearchTitle(q))
    .filter((q, i, arr) => arr.indexOf(q) === i);
}

/**
 * dアニメ抽出作品群を Annict 作品へマッチングする。
 * 返す配列は入力順を維持する。
 *
 * options.localSearch を渡すと、Annict 検索の前にローカルキャッシュ
 * （API 側は D1 の annict_works）で照合する。exact に確定したタイトルは
 * searcher に送らないため、リクエストあたりの Annict 往復が減る
 * （issue #219: Workers のサブリクエスト上限 50 への対策）。
 * ローカルの候補は Annict 側の候補プールにも合流させる。
 */
export async function matchDanimeWorks(
  searcher: AnnictSearcher,
  items: DanimeMatchInput[],
  registeredWorkIds?: Iterable<number>,
  options: { localSearch?: AnnictSearcher } = {},
): Promise<DanimeMatchOutput> {
  const startedAt = Date.now();
  const stats: DanimeMatchStats = {
    localPassSearches: 0,
    firstPassSearches: 0,
    secondPassSearches: 0,
    pending: 0,
    elapsedMs: 0,
  };

  const unique = new Map<string, DanimeMatchInput>();
  for (const item of items) {
    if (!unique.has(item.danimeWorkId)) unique.set(item.danimeWorkId, item);
  }
  const inputs = [...unique.values()];
  const registered = registeredWorkIds ? new Set(registeredWorkIds) : undefined;

  const matchInputs = inputs.map((i) => ({
    ...i,
    title: unwrapDanimeTitle(i.title) || i.title,
  }));

  const results = new Map<string, DanimeMatchResult>();
  const originalTitle = new Map(inputs.map((i) => [i.danimeWorkId, i.title]));
  const inputSigs = new Map(
    matchInputs.map((i) => [i.danimeWorkId, prepareTitle(i.title)]),
  );
  const pendingWorkIds = new Set<string>();

  const chunkInputs = (
    targets: DanimeMatchInput[],
    size: number,
  ): DanimeMatchInput[][] => {
    const chunks: DanimeMatchInput[][] = [];
    for (let i = 0; i < targets.length; i += size) {
      const chunk = targets.slice(i, i + size).filter((w) => {
        const t = w.title.trim();
        return t && !isGenericSearchTitle(t);
      });
      if (chunk.length > 0) chunks.push(chunk);
    }
    return chunks;
  };
  const titlesOf = (chunk: DanimeMatchInput[]) =>
    chunk.map((w) => w.title.trim());

  const basePool: PreparedCandidate[] = [];
  const basePoolIds = new Set<number>();
  const addToPool = (works: DanimeAnnictWork[]) => {
    for (const w of works) {
      if (basePoolIds.has(w.annictWorkId)) continue;
      basePoolIds.add(w.annictWorkId);
      basePool.push(prepareCandidate(w));
    }
  };

  let unresolved = matchInputs;
  if (options.localSearch) {
    const localSearch = options.localSearch;
    const found = (
      await mapWithConcurrency(
        chunkInputs(matchInputs, LOCAL_SEARCH_CHUNK_SIZE),
        SEARCH_CONCURRENCY,
        async (chunk) => {
          const res = await localSearch(titlesOf(chunk), {
            phase: "localPass",
          });
          if (res === null) return [];
          stats.localPassSearches++;
          return res;
        },
      )
    ).flat();
    addToPool(found);
    unresolved = [];
    for (const input of matchInputs) {
      const classified = classifyPreparedWork(
        input,
        inputSigs.get(input.danimeWorkId)!,
        basePool,
        { registeredWorkIds: registered },
      );
      if (classified.status === "exact") {
        results.set(input.danimeWorkId, {
          ...classified,
          title: originalTitle.get(input.danimeWorkId)!,
        });
      } else {
        unresolved.push(input);
      }
    }
  }

  const firstPassPool = (
    await mapWithConcurrency(
      chunkInputs(unresolved, SEARCH_CHUNK_SIZE),
      SEARCH_CONCURRENCY,
      async (chunk) => {
        const res = await searcher(titlesOf(chunk), { phase: "firstPass" });
        if (res === null) {
          for (const input of chunk) pendingWorkIds.add(input.danimeWorkId);
          return [];
        }
        stats.firstPassSearches++;
        return res;
      },
    )
  ).flat();
  addToPool(firstPassPool);

  for (const input of unresolved) {
    const classified = classifyPreparedWork(
      input,
      inputSigs.get(input.danimeWorkId)!,
      basePool,
      { registeredWorkIds: registered },
    );
    results.set(input.danimeWorkId, {
      ...classified,
      title: originalTitle.get(input.danimeWorkId)!,
    });
  }

  const retryTargets = unresolved.filter(
    (i) =>
      results.get(i.danimeWorkId)?.status !== "exact" &&
      !pendingWorkIds.has(i.danimeWorkId),
  );
  let secondPassSearches = 0;
  let searchSkipped = false;
  const markPendingRest = (fromIndex: number) => {
    for (const rest of retryTargets.slice(fromIndex)) {
      if (results.get(rest.danimeWorkId)?.status !== "exact") {
        pendingWorkIds.add(rest.danimeWorkId);
      }
    }
  };
  for (let i = 0; i < retryTargets.length; i += SEARCH_CONCURRENCY) {
    if (secondPassSearches >= MAX_SECOND_PASS_SEARCHES || searchSkipped) {
      markPendingRest(i);
      break;
    }
    await mapWithConcurrency(
      retryTargets.slice(i, i + SEARCH_CONCURRENCY),
      SEARCH_CONCURRENCY,
      async (input) => {
        const status = results.get(input.danimeWorkId)?.status;
        const queries =
          status === "candidates"
            ? alnumVariantQueries(input.title)
            : secondPassQueries(input.title);
        for (const q of queries) {
          if (secondPassSearches >= MAX_SECOND_PASS_SEARCHES || searchSkipped) {
            pendingWorkIds.add(input.danimeWorkId);
            break;
          }
          secondPassSearches++;
          const found = await searcher([q], { phase: "secondPass" });
          if (found === null) {
            secondPassSearches--;
            searchSkipped = true;
            pendingWorkIds.add(input.danimeWorkId);
            break;
          }
          if (found.length === 0) continue;
          const extra: PreparedCandidate[] = [];
          const seen = new Set<number>();
          for (const w of found) {
            if (basePoolIds.has(w.annictWorkId) || seen.has(w.annictWorkId)) {
              continue;
            }
            seen.add(w.annictWorkId);
            extra.push(prepareCandidate(w));
          }
          const classified = classifyPreparedWork(
            { ...input, title: q },
            prepareTitle(q),
            extra.length > 0 ? [...basePool, ...extra] : basePool,
            {
              registeredWorkIds: registered,
              seasonRefTitle: input.title,
            },
          );
          if (classified.status === "none") continue;
          results.set(input.danimeWorkId, {
            ...classified,
            title: originalTitle.get(input.danimeWorkId)!,
          });
          break;
        }
      },
    );
  }

  stats.secondPassSearches = secondPassSearches;
  const finalResults = items.map((i) => {
    if (pendingWorkIds.has(i.danimeWorkId)) {
      return { ...i, status: "pending" as const, work: null, candidates: [] };
    }
    return results.get(i.danimeWorkId)!;
  });
  stats.pending = finalResults.filter((r) => r.status === "pending").length;
  stats.elapsedMs = Date.now() - startedAt;
  return { results: finalResults, stats };
}
