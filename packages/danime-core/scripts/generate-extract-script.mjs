import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..");
const srcPath = resolve(pkgRoot, "src/extractRunner.ts");
const outPath = resolve(pkgRoot, "src/extractRunner.generated.ts");

/**
 * @param {string} source
 * @returns {string}
 */
export function compileExtractRunner(source) {
  const transpiled = ts.transpileModule(source, {
    fileName: "extractRunner.ts",
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2017,
      module: ts.ModuleKind.ESNext,
      removeComments: true,
    },
  });
  if (transpiled.diagnostics && transpiled.diagnostics.length > 0) {
    const messages = transpiled.diagnostics.map((d) =>
      ts.flattenDiagnosticMessageText(d.messageText, "\n"),
    );
    throw new Error(
      `extractRunner.ts のコンパイルに失敗:\n${messages.join("\n")}`,
    );
  }
  return transpiled.outputText.replace(/^export\s+/, "").trim();
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const source = readFileSync(srcPath, "utf8");
  const runnerJs = compileExtractRunner(source);
  const content = [
    "// Generated from src/extractRunner.ts by scripts/generate-extract-script.mjs.",
    `export const DANIME_EXTRACT_RUNNER_JS = ${JSON.stringify(runnerJs)};`,
    "",
  ].join("\n");
  writeFileSync(outPath, content, "utf8");
}
