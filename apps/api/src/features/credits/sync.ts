import type { DrizzleDb } from "@api/db/client";
import {
  currentAnnictSeason,
  fetchAnnictWorkCreditsPage,
} from "@api/lib/annict/client";
import type {
  AnnictCastCredit,
  AnnictStaffCredit,
  AnnictWorkCredits,
} from "@api/lib/annict/client";
import {
  isUnchangedCachedWork,
  worksRepository,
} from "@api/features/works/repository";
import { creditsRepository, type CreditReplacement } from "./repository";

/**
 * 1 ページの作品数。D1 無料枠の書き込み（10 万行/日）を他の処理に残すため、
 * 1 作品あたり約 25 行 × 索引で 2 倍、1 日 48 回 × 2 巡回で 1 日 5 万行弱に収める。
 */
const CREDIT_WORKS_PER_PAGE = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

type Sweep = {
  key: string;
  seasons?: string[];
  /** 巡回し終えてから最初に戻るまでの間隔 */
  restartAfterMs: number;
};

const SEASON_ORDER = ["winter", "spring", "summer", "autumn"] as const;

export function nextAnnictSeason(season: string): string {
  const [yearText, name] = season.split("-");
  const index = SEASON_ORDER.indexOf(name as (typeof SEASON_ORDER)[number]);
  const year = Number(yearText);
  return index === SEASON_ORDER.length - 1
    ? `${year + 1}-${SEASON_ORDER[0]}`
    : `${year}-${SEASON_ORDER[index + 1]}`;
}

/**
 * 取り直しの頻度は Annict の開発者向けヘルプの目安に合わせる
 * （放送中・放送前は 1 日 1 回、それ以外は月 1 回）。
 * 季節の巡回はキーに季節を含め、季節が変わったら新しいカーソルで始める。
 */
function creditSweeps(now: Date): Sweep[] {
  const current = currentAnnictSeason(now);
  const next = nextAnnictSeason(current);
  return [
    {
      key: `season:${current}`,
      seasons: [current, next],
      restartAfterMs: DAY_MS,
    },
    { key: "all", restartAfterMs: 30 * DAY_MS },
  ];
}

function staffKey(s: AnnictStaffCredit): string {
  return JSON.stringify([
    s.annictStaffId,
    s.resourceKind,
    s.resourceAnnictId,
    s.name,
    s.roleText,
    s.sortNumber,
  ]);
}

function castKey(c: AnnictCastCredit): string {
  return JSON.stringify([
    c.annictCastId,
    c.personAnnictId,
    c.personName,
    c.characterName,
    c.sortNumber,
  ]);
}

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((key) => set.has(key));
}

/**
 * 作品を annict_works に入れ（一覧で題名・画像を出すため）、クレジットは
 * 変わった作品だけ入れ直す。取り直しで同じ内容を書かないのは D1 の書き込み枠のため。
 */
async function persistWorkCredits(
  db: DrizzleDb,
  entries: AnnictWorkCredits[],
  now: Date = new Date(),
): Promise<number> {
  const valid = entries.filter((e) => e.work.title.trim() !== "");
  if (valid.length === 0) return 0;
  const ids = valid.map((e) => e.work.annictWorkId);
  const repo = worksRepository(db);

  const cached = new Map(
    (await repo.getAnnictWorksByIds(ids)).map((w) => [w.annictWorkId, w]),
  );
  const workRows = valid
    .map(({ work }) => ({
      annictWorkId: work.annictWorkId,
      nodeId: work.nodeId,
      malAnimeId: work.malAnimeId,
      title: work.title,
      titleKana: work.titleKana,
      titleEn: work.titleEn,
      seasonName: work.seasonName,
      seasonYear: work.seasonYear,
      imageUrl: work.imageUrl,
      watchersCount: work.watchersCount,
      updatedAt: now,
    }))
    .filter((row) => !isUnchangedCachedWork(row, cached.get(row.annictWorkId)));
  await repo.upsertAnnictWorks(workRows);

  const credits = creditsRepository(db);
  const existing = await credits.getCredits(ids);
  const replacements: CreditReplacement[] = [];
  for (const { work, staffs, casts } of valid) {
    const id = work.annictWorkId;
    const staffChanged = !sameSet(
      existing.staffs.filter((r) => r.annictWorkId === id).map(staffKey),
      staffs.map(staffKey),
    );
    const castChanged = !sameSet(
      existing.casts.filter((r) => r.annictWorkId === id).map(castKey),
      casts.map(castKey),
    );
    if (staffChanged || castChanged) {
      replacements.push({
        annictWorkId: id,
        staffs: staffChanged ? staffs : null,
        casts: castChanged ? casts : null,
      });
    }
  }
  await credits.replaceCredits(replacements);
  return replacements.length;
}

/**
 * Annict の作品を巡回してクレジットを貯める（issue #551）。巡回ごとに 1 ページ
 * 進めるので、1 回の Cron で Annict に送るのは巡回の数（2 件）まで。
 * 全作品の初回取り込みは数週間かけて進む。
 */
export async function syncAnnictCredits(
  db: DrizzleDb,
  accessToken: string,
  options: {
    now?: Date;
    fetchImpl?: typeof fetch;
    worksPerPage?: number;
  } = {},
): Promise<number> {
  const now = options.now ?? new Date();
  const credits = creditsRepository(db);
  let changed = 0;
  for (const sweep of creditSweeps(now)) {
    const state = await credits.getSweep(sweep.key);
    if (
      state?.completedAt &&
      now.getTime() - state.completedAt.getTime() < sweep.restartAfterMs
    ) {
      continue;
    }
    const after = state?.completedAt ? null : (state?.cursor ?? null);
    const page = await fetchAnnictWorkCreditsPage(
      accessToken,
      {
        ...(sweep.seasons ? { seasons: sweep.seasons } : {}),
        after,
        first: options.worksPerPage ?? CREDIT_WORKS_PER_PAGE,
      },
      options.fetchImpl,
    );
    try {
      changed += await persistWorkCredits(db, page.works, now);
    } catch (err) {
      // 不正な 1 作品でページ全体が書けないとき、カーソルを止めると巡回が
      // 永久にそのページで詰まる。ページを飛ばし、次の巡回で取り直す
      console.error(
        JSON.stringify({
          level: "warn",
          event: "annict_credits_persist_failed",
          sweep: sweep.key,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
    const next = {
      cursor: page.hasNextPage ? page.endCursor : null,
      completedAt: page.hasNextPage ? null : now,
      updatedAt: now,
    };
    await credits.saveSweep(sweep.key, next);
  }
  return changed;
}
