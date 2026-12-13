#!/usr/bin/env node
// パスエイリアスの接頭辞を一括で置き換える。import / require / jest.mock / vi.mock の
// 文字列リテラル（"…"・'…'・`…`）の先頭にある `<from>/` だけを `<to>/` にする。
//
//   node scripts/codemods/rename-path-alias.mjs <dir> <from> <to>
//   例: node scripts/codemods/rename-path-alias.mjs apps/api @ @api
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dir, from, to] = process.argv.slice(2);
if (!dir || !from || !to) {
  console.error("usage: rename-path-alias.mjs <dir> <from> <to>");
  process.exit(1);
}

const SKIP_DIRS = new Set(["node_modules", "ios", "android", "dist", ".expo", ".wrangler"]);
const EXTENSIONS = /\.(?:[cm]?[jt]sx?)$/;
const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pattern = new RegExp(`(["'\`])${escaped}/`, "g");

let files = 0;
let replacements = 0;
function walk(path) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full);
      continue;
    }
    if (!EXTENSIONS.test(name)) continue;
    const source = readFileSync(full, "utf8");
    let count = 0;
    const next = source.replace(pattern, (_, quote) => {
      count++;
      return `${quote}${to}/`;
    });
    if (count > 0) {
      writeFileSync(full, next);
      files++;
      replacements += count;
    }
  }
}
walk(dir);
console.log(`${dir}: ${replacements} replacements in ${files} files`);
