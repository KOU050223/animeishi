import { normalizeSearchText } from "@animeishi/shared";
import { MANUAL_TITLE_ALIASES } from "./manualTitleAliases";

/** Annict の twitterHashtag（先頭の # の有無は作品による）を別名にする。 */
export function hashtagToAlias(hashtag: string | null): string | null {
  const alias = hashtag?.trim().replace(/^#/, "").trim();
  return alias ? alias : null;
}

const sqlString = (value: string) => `'${value.replaceAll("'", "''")}'`;

/**
 * MANUAL_TITLE_ALIASES を D1 に反映するマイグレーションの本文。手で足す別名を
 * 全件入れ直すので、辞書から消した別名も消える。
 */
export function manualTitleAliasesMigrationSql(): string {
  const values = MANUAL_TITLE_ALIASES.flatMap(({ alias, annictWorkIds }) =>
    annictWorkIds.map(
      (id) =>
        `(${id}, ${sqlString(alias)}, ${sqlString(normalizeSearchText(alias))}, 'manual')`,
    ),
  );
  return [
    "-- manual title aliases: src/features/works/manualTitleAliases.ts から生成",
    "DELETE FROM `work_title_aliases` WHERE `source` = 'manual';",
    "--> statement-breakpoint",
    "INSERT INTO `work_title_aliases` (`annict_work_id`, `alias`, `normalized_alias`, `source`) VALUES",
    `${values.join(",\n")};`,
    "",
  ].join("\n");
}
