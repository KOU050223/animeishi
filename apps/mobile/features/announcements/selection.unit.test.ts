import { describe, expect, it } from "vitest";
import {
  localizeAnnouncement,
  markAnnouncementSeen,
  selectUnseenAnnouncements,
} from "./selection";
import type { Announcement } from "./types";

const announcement = (id: number, extra: Partial<Announcement> = {}) => ({
  id,
  titleJa: `お知らせ${id}`,
  bodyJa: `本文${id}`,
  titleEn: null,
  bodyEn: null,
  linkUrl: null,
  startsAt: "2026-12-01T00:00:00.000Z",
  ...extra,
});

describe("selectUnseenAnnouncements", () => {
  it("初めての端末では公開中のものを出さずに既読として保存する", () => {
    const result = selectUnseenAnnouncements(
      [announcement(2), announcement(1)],
      { status: "none" },
    );
    expect(result).toEqual({ unseen: [], seenToSave: [1, 2] });
  });

  it("既読の記録がある端末では未読だけを取得順のまま返す", () => {
    const result = selectUnseenAnnouncements(
      [announcement(1), announcement(3), announcement(2)],
      { status: "loaded", ids: new Set([1]) },
    );
    expect(result.unseen.map((a) => a.id)).toEqual([3, 2]);
    expect(result.seenToSave).toBeNull();
  });

  it("既読の記録を読み出せないときは何も出さず記録も上書きしない", () => {
    expect(
      selectUnseenAnnouncements([announcement(1)], { status: "unreadable" }),
    ).toEqual({ unseen: [], seenToSave: null });
  });
});

describe("markAnnouncementSeen", () => {
  it("閉じたお知らせの ID を既読に足す", () => {
    expect(markAnnouncementSeen(new Set([3, 1]), 2)).toEqual([1, 2, 3]);
  });

  it("同じ ID を重ねて記録しない", () => {
    expect(markAnnouncementSeen([1, 2], 2)).toEqual([1, 2]);
  });

  it("記録は新しい ID から 200 件までに絞る", () => {
    const ids = Array.from({ length: 200 }, (_, i) => i + 1);
    const saved = markAnnouncementSeen(ids, 201);
    expect(saved).toHaveLength(200);
    expect(saved[0]).toBe(2);
    expect(saved.at(-1)).toBe(201);
  });
});

describe("localizeAnnouncement", () => {
  it("英語の端末では英語の題と本文を使う", () => {
    expect(
      localizeAnnouncement(
        announcement(1, { titleEn: "News", bodyEn: "Body" }),
        "en",
      ),
    ).toEqual({ title: "News", body: "Body" });
  });

  it("英語が登録されていなければ英語の端末でも日本語を出す", () => {
    expect(localizeAnnouncement(announcement(1), "en-US")).toEqual({
      title: "お知らせ1",
      body: "本文1",
    });
  });

  it("日本語の端末では英語があっても日本語を出す", () => {
    expect(
      localizeAnnouncement(
        announcement(1, { titleEn: "News", bodyEn: "Body" }),
        "ja",
      ),
    ).toEqual({ title: "お知らせ1", body: "本文1" });
  });
});
