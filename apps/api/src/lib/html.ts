import { html as honoHtml, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";

export { raw };
export type { HtmlEscapedString };

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

type HtmlValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | HtmlEscapedString
  | readonly HtmlValue[];

/**
 * hono/html の html を同期値専用に絞ったタグ。hono 側の型は Promise の
 * 補間を許すため戻り値が Promise との union になるが、ここでは値の型から
 * Promise（と raw のコールバック用の関数型）を外しているので常に同期的に
 * 解決し、HtmlEscapedString が返る。
 */
export const html = honoHtml as (
  strings: TemplateStringsArray,
  ...values: HtmlValue[]
) => HtmlEscapedString;

export function joinHtml(
  fragments: readonly HtmlEscapedString[],
  separator: string,
): HtmlEscapedString {
  return raw(fragments.join(separator));
}
