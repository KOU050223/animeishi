// 名刺用フォント 14 書体（22 TTF + 14 SIL OFL ライセンス）を Google Fonts から
// 取得して R2（AVATARS バケットの fonts/ 配下）へアップロードするスクリプト（issue #1004）。
//
// 使い方:
//   node scripts/upload-meishi-fonts.ts [--env production|preview | --local] [--dry-run] [--only <id,...>]
//
// 通常はルートから Taskfile 経由で実行する:
//   pnpm task fonts:upload:prod
//   pnpm task fonts:upload:preview
//   pnpm task fonts:upload:local

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MEISHI_CUSTOM_FONT_DEFINITIONS,
  googleFontsCssUrl,
  meishiFontFileName,
  meishiFontLicenseFileName,
  meishiFontR2Key,
  type MeishiCustomFontDefinition,
  type MeishiFontWeight,
} from "../../../packages/shared/src/meishiFonts.ts";

const GOOGLE_FONTS_TTF_USER_AGENT = "Mozilla/5.0";

export type R2TargetEnv = "production" | "preview" | "local";

export interface UploadFontsOptions {
  target: R2TargetEnv;
  dryRun: boolean;
  only: string[] | null;
  help: boolean;
}

export function parseArgs(argv: string[]): UploadFontsOptions {
  let target: R2TargetEnv = "production";
  let dryRun = false;
  let only: string[] | null = null;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      help = true;
    } else if (arg === "--local") {
      target = "local";
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--env") {
      const value = argv[++i];
      if (value !== "production" && value !== "preview") {
        throw new Error(
          `不明な --env: ${String(value)}（production|preview のみ）`,
        );
      }
      target = value;
    } else if (arg.startsWith("--env=")) {
      const value = arg.slice("--env=".length);
      if (value !== "production" && value !== "preview") {
        throw new Error(`不明な --env: ${value}（production|preview のみ）`);
      }
      target = value;
    } else if (arg === "--only") {
      const value = argv[++i];
      if (!value) throw new Error("--only には書体 ID を指定してください");
      only = value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--only=")) {
      only = arg
        .slice("--only=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      throw new Error(`不明なオプション: ${arg}`);
    }
  }

  return { target, dryRun, only, help };
}

export function resolveR2Target(target: R2TargetEnv): {
  bucket: string;
  wranglerFlags: string[];
} {
  switch (target) {
    case "local":
      return { bucket: "animeishi-avatars-local", wranglerFlags: ["--local"] };
    case "preview":
      return {
        bucket: "animeishi-avatars-preview",
        wranglerFlags: ["--remote", "--env", "preview"],
      };
    case "production":
      return {
        bucket: "animeishi-avatars",
        wranglerFlags: ["--remote", "--env", "production"],
      };
  }
}

/**
 * Google Fonts CSS2 の応答から各 weight に対応する .ttf URL を取り出す。
 */
export function parseGoogleFontsTtfUrls(
  css: string,
): Map<MeishiFontWeight, string> {
  const result = new Map<MeishiFontWeight, string>();
  const faceRegex = /@font-face\s*\{([^}]+)\}/g;
  for (const match of css.matchAll(faceRegex)) {
    const block = match[1] ?? "";
    const weightMatch = /font-weight:\s*(\d+)/.exec(block);
    const urlMatch = /url\((https:\/\/[^)]+\.ttf)\)/.exec(block);
    if (!weightMatch || !urlMatch) continue;
    const weight = Number(weightMatch[1]);
    if (weight === 400 || weight === 600 || weight === 700) {
      result.set(weight, urlMatch[1]);
    }
  }
  return result;
}

/** TrueType / OpenType の先頭 4 バイト署名を検査する。 */
export function isValidFontBinary(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  const isTtf =
    bytes[0] === 0x00 &&
    bytes[1] === 0x01 &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x00;
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  return isTtf || tag === "OTTO" || tag === "true";
}

export function oflLicenseUrl(def: MeishiCustomFontDefinition): string {
  return `https://raw.githubusercontent.com/google/fonts/main/ofl/${def.googleFontsOflDir}/OFL.txt`;
}

function printHelp(): void {
  console.log(`名刺用フォント 14 書体（22 TTF + 14 OFL.txt）を R2 へ配置します。

使い方:
  node scripts/upload-meishi-fonts.ts [--env production|preview | --local] [--dry-run] [--only <id,...>]

オプション:
  --env production|preview  送信先の Cloudflare 環境（既定: production）
  --local                   ローカルの wrangler R2 へ配置
  --dry-run                 取得と検証だけ行い、R2 へは書き込まない
  --only <id,...>           指定した書体 ID のみ処理（カンマ区切り）
  -h, --help                このヘルプを表示`);
}

function putR2Object(params: {
  apiDir: string;
  bucket: string;
  wranglerFlags: string[];
  r2Key: string;
  filePath: string;
  contentType: string;
}): void {
  const args = [
    "wrangler",
    "r2",
    "object",
    "put",
    `${params.bucket}/${params.r2Key}`,
    "--file",
    params.filePath,
    "--content-type",
    params.contentType,
    ...params.wranglerFlags,
  ];
  const res = spawnSync("pnpm", args, {
    cwd: params.apiDir,
    stdio: "inherit",
  });
  if (res.status !== 0) {
    throw new Error(
      `wrangler r2 object put に失敗しました: ${params.r2Key} (exit ${res.status ?? "unknown"})`,
    );
  }
}

async function fetchOrThrow(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${url})`);
  }
  return res;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const definitions = opts.only
    ? MEISHI_CUSTOM_FONT_DEFINITIONS.filter((d) => opts.only!.includes(d.id))
    : [...MEISHI_CUSTOM_FONT_DEFINITIONS];

  if (opts.only && definitions.length !== opts.only.length) {
    const known = new Set(definitions.map((d) => d.id));
    const unknown = opts.only.filter((id) => !known.has(id as never));
    throw new Error(`未知の書体 ID: ${unknown.join(", ")}`);
  }

  const { bucket, wranglerFlags } = resolveR2Target(opts.target);
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const apiDir = resolve(scriptDir, "..");
  const workDir = mkdtempSync(join(tmpdir(), "animeishi-fonts-"));

  console.log(
    `対象: ${definitions.length} 書体 / バケット: ${bucket} (${opts.target})${opts.dryRun ? " [dry-run]" : ""}`,
  );

  let uploadedCount = 0;
  try {
    for (const def of definitions) {
      const cssUrl = googleFontsCssUrl(def.id);
      const cssRes = await fetchOrThrow(cssUrl, {
        headers: { "User-Agent": GOOGLE_FONTS_TTF_USER_AGENT },
      });
      const css = await cssRes.text();
      const ttfUrls = parseGoogleFontsTtfUrls(css);

      for (const weight of def.weights) {
        const ttfUrl = ttfUrls.get(weight);
        if (!ttfUrl) {
          throw new Error(
            `${def.label} (weight ${weight}) の TTF URL が取得できませんでした`,
          );
        }
        const fileName = meishiFontFileName(def.id, weight);
        const r2Key = meishiFontR2Key(fileName);
        const fontRes = await fetchOrThrow(ttfUrl);
        const bytes = new Uint8Array(await fontRes.arrayBuffer());
        if (!isValidFontBinary(bytes)) {
          throw new Error(`不正なフォントバイナリです: ${fileName}`);
        }
        const localPath = join(workDir, fileName);
        writeFileSync(localPath, bytes);
        const mb = (bytes.byteLength / (1024 * 1024)).toFixed(2);
        console.log(`  [TTF] ${r2Key} (${mb} MB)`);
        if (!opts.dryRun) {
          putR2Object({
            apiDir,
            bucket,
            wranglerFlags,
            r2Key,
            filePath: localPath,
            contentType: "font/ttf",
          });
        }
        uploadedCount += 1;
      }

      const licenseFileName = meishiFontLicenseFileName(def.id);
      const licenseR2Key = meishiFontR2Key(licenseFileName);
      const oflRes = await fetchOrThrow(oflLicenseUrl(def));
      const oflText = await oflRes.text();
      if (!oflText.includes("SIL OPEN FONT LICENSE")) {
        throw new Error(`OFL ライセンス文の検証に失敗しました: ${def.label}`);
      }
      const licensePath = join(workDir, licenseFileName);
      writeFileSync(licensePath, oflText, "utf8");
      console.log(`  [OFL] ${licenseR2Key}`);
      if (!opts.dryRun) {
        putR2Object({
          apiDir,
          bucket,
          wranglerFlags,
          r2Key: licenseR2Key,
          filePath: licensePath,
          contentType: "text/plain; charset=utf-8",
        });
      }
      uploadedCount += 1;
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }

  console.log(
    opts.dryRun
      ? `完了（dry-run）: ${uploadedCount} ファイルを検証しました。`
      : `完了: ${uploadedCount} ファイルを ${bucket} へ配置しました。`,
  );
}

const invokedAs =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedAs) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
