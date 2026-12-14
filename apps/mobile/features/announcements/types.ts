export type Announcement = {
  id: number;
  titleJa: string;
  bodyJa: string;
  titleEn: string | null;
  bodyEn: string | null;
  linkUrl: string | null;
  startsAt: string;
};

export type SeenAnnouncementIds =
  /** この端末で初めてお知らせを取る（記録が無い） */
  | { status: "none" }
  /** 読み出しに失敗した */
  | { status: "unreadable" }
  | { status: "loaded"; ids: ReadonlySet<number> };
