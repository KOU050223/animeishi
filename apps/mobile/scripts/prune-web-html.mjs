import { access, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_DIST = path.resolve(import.meta.dirname, "../dist");
const ORIGIN = "https://animeishi.uomi.dev";

export const STATIC_PUBLIC_HTML = new Set([
  "index.html",
  "welcome.html",
  "privacy.html",
  "terms.html",
  "support.html",
]);

const STATIC_SITEMAP_PATHS = ["/welcome", "/privacy", "/terms", "/support"];
const SEASON_HTML_RE = /^season\/(\d{4})-(winter|spring|summer|autumn)\.html$/;
const SEASON_ORDER = { winter: 0, spring: 1, summer: 2, autumn: 3 };

function toPosixRelative(distDir, fullPath) {
  return path.relative(distDir, fullPath).split(path.sep).join("/");
}

export function extractSeasonFromHtmlPath(relativePath) {
  const match = SEASON_HTML_RE.exec(relativePath);
  if (!match) return null;
  return `${match[1]}-${match[2]}`;
}

export function isKeptWebHtml(relativePath) {
  return (
    STATIC_PUBLIC_HTML.has(relativePath) ||
    extractSeasonFromHtmlPath(relativePath) !== null
  );
}

export function sortSeasonSlugsDesc(slugs) {
  return [...slugs].sort((a, b) => {
    const [yearA, keyA] = a.split("-");
    const [yearB, keyB] = b.split("-");
    const yearDiff = Number(yearB) - Number(yearA);
    if (yearDiff !== 0) return yearDiff;
    return (SEASON_ORDER[keyB] ?? 0) - (SEASON_ORDER[keyA] ?? 0);
  });
}

export function buildSitemapXml(seasonSlugs) {
  const paths = [
    ...STATIC_SITEMAP_PATHS,
    ...sortSeasonSlugsDesc(seasonSlugs).map((slug) => `/season/${slug}`),
  ];
  const entries = paths
    .map((p) => `  <url><loc>${ORIGIN}${p}</loc></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

export async function finalizeWebDist(distDir = DEFAULT_DIST) {
  const seasonSlugs = [];

  async function prune(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await prune(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".html")) {
        const relativePath = toPosixRelative(distDir, fullPath);
        if (!isKeptWebHtml(relativePath)) {
          await unlink(fullPath);
          continue;
        }
        const season = extractSeasonFromHtmlPath(relativePath);
        if (season) seasonSlugs.push(season);
      }
    }
  }

  await prune(distDir);

  // 動的ルートテンプレート用のダミー loader があれば削除する
  await unlink(path.join(distDir, "_expo/loaders/season/[season]")).catch(
    (error) => {
      if (error?.code !== "ENOENT") throw error;
    },
  );

  await Promise.all(
    [...STATIC_PUBLIC_HTML].map((file) => access(path.join(distDir, file))),
  );
  if (seasonSlugs.length === 0) {
    throw new Error(
      "ビルド時に生成されたシーズンページ（season/<year>-<season>.html）が dist に見つかりません。",
    );
  }

  const sitemapXml = buildSitemapXml(seasonSlugs);
  await writeFile(path.join(distDir, "sitemap.xml"), sitemapXml, "utf8");
  return { seasonSlugs: sortSeasonSlugsDesc(seasonSlugs) };
}

const invokedAs =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedAs) {
  await finalizeWebDist();
}
