import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import en from "./locales/en/translation.json";
import filterEn from "./locales/en/animeListFilterTranslation.json";

const APP_ROOT = fileURLToPath(new URL("../..", import.meta.url));

const EXCLUDED_DIRS = new Set([
  "__mocks__",
  "__tests__",
  "e2e",
  "test-utils",
  "node_modules",
  "dist",
  "coverage",
]);
const SOURCE_FILE = /\.tsx?$/;
const TEST_FILE = /\.(unit\.)?test\.tsx?$/;
const TYPE_DECLARATION = /\.d\.ts$/;

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRS.has(entry.name))
        files.push(...collectSourceFiles(full));
    } else if (
      SOURCE_FILE.test(entry.name) &&
      !TEST_FILE.test(entry.name) &&
      !TYPE_DECLARATION.test(entry.name)
    ) {
      files.push(full);
    }
  }
  return files;
}

function isTranslationCall(node: ts.Node): node is ts.CallExpression {
  if (!ts.isCallExpression(node) || node.arguments.length === 0) return false;
  const callee = node.expression;
  if (ts.isIdentifier(callee)) return callee.text === "t";
  return (
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === "t" &&
    ts.isIdentifier(callee.expression) &&
    (callee.expression.text === "i18n" || callee.expression.text === "i18next")
  );
}

function collectStringLiterals(node: ts.Node, out: Set<string>): void {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    out.add(node.text);
    return;
  }
  if (ts.isConditionalExpression(node)) {
    collectStringLiterals(node.whenTrue, out);
    collectStringLiterals(node.whenFalse, out);
    return;
  }
  if (ts.isPropertyAssignment(node)) {
    collectStringLiterals(node.initializer, out);
    return;
  }
  ts.forEachChild(node, (child) => collectStringLiterals(child, out));
}

const enKeys = new Set([...Object.keys(en), ...Object.keys(filterEn)]);
const PLURAL_SUFFIXES = ["_one", "_other"];
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function hasCountOption(node: ts.CallExpression): boolean {
  return node.arguments
    .slice(1)
    .some(
      (arg) =>
        ts.isObjectLiteralExpression(arg) &&
        arg.properties.some(
          (prop) =>
            (ts.isPropertyAssignment(prop) ||
              ts.isShorthandPropertyAssignment(prop)) &&
            ts.isIdentifier(prop.name) &&
            prop.name.text === "count",
        ),
    );
}

interface KeyUse {
  locations: string[];
  hasNonCountCall: boolean;
}

function isTranslated(key: string, use: KeyUse): boolean {
  return (
    enKeys.has(key) ||
    (!use.hasNonCountCall && PLURAL_SUFFIXES.every((s) => enKeys.has(key + s)))
  );
}

const requiredKeys = new Map<string, KeyUse>();
const allLiterals = new Set<string>();

for (const file of collectSourceFiles(APP_ROOT)) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const visit = (node: ts.Node): void => {
    if (isTranslationCall(node)) {
      const literals = new Set<string>();
      collectStringLiterals(node.arguments[0]!, literals);
      const location = `${path.relative(APP_ROOT, file)}:${
        source.getLineAndCharacterOfPosition(node.getStart()).line + 1
      }`;
      for (const key of literals) {
        const use = requiredKeys.get(key) ?? {
          locations: [],
          hasNonCountCall: false,
        };
        use.locations.push(location);
        if (!hasCountOption(node)) use.hasNonCountCall = true;
        requiredKeys.set(key, use);
      }
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      allLiterals.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

describe("ソースの t() キーと en 翻訳の差分（issue #739）", () => {
  it("ソースからキーが抽出できている（探索が壊れても空成功しない）", () => {
    expect(requiredKeys.size).toBeGreaterThan(100);
  });

  it("t() に直接渡されるリテラルキーはすべて en に英訳がある", () => {
    const missing = [...requiredKeys]
      .filter(([key, use]) => !isTranslated(key, use))
      .map(
        ([key, use]) => `${JSON.stringify(key)} @ ${use.locations.join(", ")}`,
      )
      .sort();
    expect(missing).toEqual([]);
  });

  it("使われていない en キーを警告で一覧する（削除はしない）", () => {
    const usedKeys = new Set([...requiredKeys.keys(), ...allLiterals]);
    const unused = [...enKeys]
      .filter((key) => {
        if (usedKeys.has(key)) return false;
        const base = key.replace(PLURAL_SUFFIX, "");
        return base === key || !usedKeys.has(base);
      })
      .sort();
    if (unused.length > 0) {
      console.warn(
        `[i18n] ソース中にリテラルとして現れない en キーが ${unused.length} 件あります` +
          `（実行時データ由来・削除忘れの可能性）:\n${unused
            .map((key) => `  ${JSON.stringify(key)}`)
            .join("\n")}`,
      );
    }
  });
});
