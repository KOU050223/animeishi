// 手で足す別名の辞書を D1 に反映する SQL を出力する（docs/development/title-aliases.md）。
import { manualTitleAliasesMigrationSql } from "../src/features/works/titleAliases";

process.stdout.write(manualTitleAliasesMigrationSql());
