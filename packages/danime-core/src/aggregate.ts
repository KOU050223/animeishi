import type { DanimeExtractedLists } from "./types";

export type DanimeMatchWorkInput = {
  danimeWorkId: string;
  title: string;
  targetState: "WATCHED" | "WATCHING";
};

function normalize(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[・･\s　]/g, "");
}

export function toMatchWorks(
  lists: DanimeExtractedLists,
): DanimeMatchWorkInput[] {
  const byKey = new Map<string, DanimeMatchWorkInput>();
  const completedTitles = new Set(
    lists.completed.map((w) => normalize(w.title)).filter(Boolean),
  );

  for (const w of lists.completed) {
    if (!w.title.trim()) continue;
    byKey.set(w.workId, {
      danimeWorkId: w.workId,
      title: w.title,
      targetState: "WATCHED",
    });
  }
  for (const w of lists.history) {
    if (!w.title.trim()) continue;
    if (byKey.has(w.workId)) continue;
    if (completedTitles.has(normalize(w.title))) continue;
    byKey.set(w.workId, {
      danimeWorkId: w.workId,
      title: w.title,
      targetState: "WATCHING",
    });
  }
  return [...byKey.values()];
}
