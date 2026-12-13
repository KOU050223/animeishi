import { WATCH_STATES } from "@api/db/schema";
import type { WatchHistoryWithWork } from "../watch-history/repository";
import { sanitizeTitle } from "./service";

const MAX_EVIDENCE_WORKS = 3;
const TOP_FACTS = 3;
const POPULAR_WATCHERS = 1000;
const NICHE_WATCHERS = 100;

type AnalysisReportFact = { label: string; value: string };

type AnalysisEvidenceWork = {
  annictWorkId: number;
  title: string;
  state: (typeof WATCH_STATES)[number];
};

export type AnalysisSection = {
  key: string;
  title: string;
  insight: string;
  facts: AnalysisReportFact[];
  evidenceWorks: AnalysisEvidenceWork[];
};

export type AnalysisSectionDraft = Omit<AnalysisSection, "insight"> & {
  fallbackInsight: string;
};

function percent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 100);
}

function toEvidenceWork(row: WatchHistoryWithWork): AnalysisEvidenceWork {
  return {
    annictWorkId: row.annictWorkId,
    title: sanitizeTitle(row.title),
    state: row.state,
  };
}

export function buildSectionDrafts(
  history: WatchHistoryWithWork[],
): AnalysisSectionDraft[] {
  const started = history.filter((w) => w.state !== "WANNA_WATCH");
  const drafts = [
    buildGenreSection(started, history.length),
    buildSeasonSection(started, history.length),
    buildCompletionSection(history),
    buildPopularitySection(started, history.length),
  ];
  return drafts.filter((d): d is AnalysisSectionDraft => d !== null);
}

export function attachInsights(
  drafts: AnalysisSectionDraft[],
  insights: Record<string, string>,
  maxInsightChars: number,
): AnalysisSection[] {
  return drafts.map((d) => {
    const raw = insights[d.key];
    const insight = typeof raw === "string" ? raw.trim() : "";
    return {
      key: d.key,
      title: d.title,
      facts: d.facts,
      evidenceWorks: d.evidenceWorks,
      insight: insight ? insight.slice(0, maxInsightChars) : d.fallbackInsight,
    };
  });
}

function buildGenreSection(
  started: WatchHistoryWithWork[],
  totalCount: number,
): AnalysisSectionDraft | null {
  const covered = started.filter((w) => w.genres != null);
  const counts = new Map<string, number>();
  for (const w of covered) {
    for (const g of w.genres ?? []) {
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
  }
  const top = [...counts.entries()]
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, TOP_FACTS);
  const topGenre = top[0];
  if (!topGenre || covered.length === 0) return null;
  const evidence = covered
    .filter((w) => w.genres?.includes(topGenre[0]))
    .slice(0, MAX_EVIDENCE_WORKS)
    .map(toEvidenceWork);
  return {
    key: "genres",
    title: "よく見るジャンル",
    facts: [
      {
        label: "集計対象",
        value: `視聴を始めた ${started.length} 件のうち、ジャンル情報のある ${covered.length} 件（全履歴 ${totalCount} 件）`,
      },
      ...top.map(([name, count]) => ({
        label: name,
        value: `${count} 件（${percent(count, covered.length)}%）`,
      })),
    ],
    evidenceWorks: evidence,
    fallbackInsight:
      `最も多いジャンルは「${topGenre[0]}」で、ジャンル情報のある ` +
      `${covered.length} 件中 ${topGenre[1]} 件` +
      `（${percent(topGenre[1], covered.length)}%）に付いています。`,
  };
}

function buildSeasonSection(
  started: WatchHistoryWithWork[],
  totalCount: number,
): AnalysisSectionDraft | null {
  const covered = started.filter((w) => w.seasonYear != null);
  const counts = new Map<number, number>();
  for (const w of covered) {
    const year = w.seasonYear as number;
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  const top = [...counts.entries()]
    .toSorted((a, b) => b[1] - a[1] || b[0] - a[0])
    .slice(0, TOP_FACTS);
  const topYear = top[0];
  if (!topYear || covered.length === 0) return null;
  const evidence = covered
    .filter((w) => w.seasonYear === topYear[0])
    .slice(0, MAX_EVIDENCE_WORKS)
    .map(toEvidenceWork);
  return {
    key: "seasons",
    title: "よく見る時期",
    facts: [
      {
        label: "集計対象",
        value: `視聴を始めた ${started.length} 件のうち、放送年が分かる ${covered.length} 件（全履歴 ${totalCount} 件）`,
      },
      ...top.map(([year, count]) => ({
        label: `${year} 年`,
        value: `${count} 件（${percent(count, covered.length)}%）`,
      })),
    ],
    evidenceWorks: evidence,
    fallbackInsight:
      `放送年が分かる作品では ${topYear[0]} 年の作品が最も多く、` +
      `${covered.length} 件中 ${topYear[1]} 件` +
      `（${percent(topYear[1], covered.length)}%）です。`,
  };
}

function buildCompletionSection(
  history: WatchHistoryWithWork[],
): AnalysisSectionDraft {
  const count = (state: (typeof WATCH_STATES)[number]) =>
    history.filter((w) => w.state === state).length;
  const watched = count("WATCHED");
  const watching = count("WATCHING");
  const onHold = count("ON_HOLD");
  const stopWatching = count("STOP_WATCHING");
  const wannaWatch = count("WANNA_WATCH");
  const startedCount = history.length - wannaWatch;
  const dropped = history.filter(
    (w) => w.state === "STOP_WATCHING" || w.state === "ON_HOLD",
  );
  const evidenceSource =
    dropped.length > 0 ? dropped : history.filter((w) => w.state === "WATCHED");
  return {
    key: "completion",
    title: "完走・断念の傾向",
    facts: [
      {
        label: "視聴済",
        value: `${watched} 件（開始した作品の ${percent(watched, startedCount)}%）`,
      },
      { label: "視聴中", value: `${watching} 件` },
      { label: "一時停止", value: `${onHold} 件` },
      {
        label: "断念",
        value: `${stopWatching} 件（開始した作品の ${percent(stopWatching, startedCount)}%）`,
      },
      { label: "視聴予定", value: `${wannaWatch} 件` },
    ],
    evidenceWorks: evidenceSource
      .slice(0, MAX_EVIDENCE_WORKS)
      .map(toEvidenceWork),
    fallbackInsight:
      startedCount > 0
        ? `視聴を始めた ${startedCount} 件のうち ${watched} 件` +
          `（${percent(watched, startedCount)}%）を視聴済にしています。` +
          `断念は ${stopWatching} 件です。`
        : `視聴予定の作品が ${wannaWatch} 件あり、まだ視聴を始めた作品はありません。`,
  };
}

function buildPopularitySection(
  started: WatchHistoryWithWork[],
  totalCount: number,
): AnalysisSectionDraft | null {
  const covered = started.filter((w) => w.watchersCount != null);
  if (covered.length === 0) return null;
  const counts = covered
    .map((w) => w.watchersCount as number)
    .toSorted((a, b) => a - b);
  const mid = Math.floor(counts.length / 2);
  const median =
    counts.length % 2 === 1
      ? counts[mid]!
      : Math.round((counts[mid - 1]! + counts[mid]!) / 2);
  const popular = covered.filter(
    (w) => (w.watchersCount ?? 0) >= POPULAR_WATCHERS,
  ).length;
  const niche = covered.filter(
    (w) => (w.watchersCount ?? 0) < NICHE_WATCHERS,
  ).length;
  const midRange = covered.length - popular - niche;
  const evidence = [...covered]
    .toSorted((a, b) => (a.watchersCount ?? 0) - (b.watchersCount ?? 0))
    .slice(0, MAX_EVIDENCE_WORKS)
    .map(toEvidenceWork);
  return {
    key: "popularity",
    title: "作品の人気度",
    facts: [
      {
        label: "集計対象",
        value: `視聴を始めた ${started.length} 件のうち、視聴者数の情報がある ${covered.length} 件（全履歴 ${totalCount} 件）`,
      },
      { label: "視聴者数の中央値", value: `約 ${median} 人` },
      {
        label: `視聴者 ${POPULAR_WATCHERS} 人以上`,
        value: `${popular} 件`,
      },
      {
        label: `視聴者 ${NICHE_WATCHERS}〜${POPULAR_WATCHERS - 1} 人`,
        value: `${midRange} 件`,
      },
      { label: `視聴者 ${NICHE_WATCHERS} 人未満`, value: `${niche} 件` },
    ],
    evidenceWorks: evidence,
    fallbackInsight:
      `視聴者数の中央値は約 ${median} 人です。` +
      `視聴者 ${POPULAR_WATCHERS} 人以上の人気作は ` +
      `${popular} 件、${NICHE_WATCHERS} 人未満のニッチな作品は ` +
      `${niche} 件あります。`,
  };
}
