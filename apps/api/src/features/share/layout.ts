import {
  GUEST_CTA_SOURCE_PARAM,
  type GuestCtaSource,
} from "@animeishi/observability";
import { colors } from "@animeishi/shared";
import { html, raw, type HtmlEscapedString } from "@api/lib/html";

const BASE_CSS = `
    :root {
      --bg: ${colors.light.backgroundMuted}; --surface: ${colors.light.surface}; --surface-muted: ${colors.light.surfaceMuted};
      --border: ${colors.light.border}; --text: ${colors.light.text}; --text-secondary: ${colors.light.textSecondary};
      --text-muted: ${colors.light.textMuted}; --primary: ${colors.light.primary}; --primary-text: ${colors.light.primaryText};
      --primary-soft: ${colors.light.primarySoft}; --primary-border: ${colors.light.primaryBorder};
      --poster-fallback: ${colors.light.tierCardFallback};
      --shadow: 0 1px 2px rgba(15, 23, 42, 0.06), 0 4px 16px rgba(15, 23, 42, 0.06);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: ${colors.dark.backgroundMuted}; --surface: ${colors.dark.surface}; --surface-muted: ${colors.dark.surfaceMuted};
        --border: ${colors.dark.border}; --text: ${colors.dark.text}; --text-secondary: ${colors.dark.textSecondary};
        --text-muted: ${colors.dark.textMuted}; --primary: ${colors.dark.primary}; --primary-text: ${colors.dark.primaryText};
        --primary-soft: ${colors.dark.primarySoft}; --primary-border: ${colors.dark.primaryBorder};
        --poster-fallback: ${colors.dark.tierCardFallback};
        --shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
      }
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--text); line-height: 1.5;
      font-family: system-ui, -apple-system, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif;
      -webkit-font-smoothing: antialiased; }
    .container { width: 100%; max-width: var(--page-width, 760px); margin: 0 auto; padding: 0 16px; }
    .hero { background: linear-gradient(135deg, ${colors.light.primary} 0%, #7c3aed 100%); color: ${colors.light.onPrimary}; padding: 20px 0 28px; }
    .brand { margin: 0 0 20px; font-size: 0.8rem; font-weight: 700; letter-spacing: 0.12em; opacity: 0.9; }
    .kind { display: inline-block; margin: 0 0 8px; padding: 2px 10px; border-radius: 999px;
      background: rgba(255, 255, 255, 0.18); font-size: 0.75rem; font-weight: 600; }
    h1 { margin: 0; font-size: 1.6rem; line-height: 1.3; overflow-wrap: anywhere; }
    .owner { margin: 6px 0 0; color: rgba(255, 255, 255, 0.85); font-size: 0.9rem; }
    .description { margin: 12px 0 0; color: rgba(255, 255, 255, 0.95); white-space: pre-wrap; overflow-wrap: anywhere; }
    .stats { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
    .stats li { padding: 4px 12px; border-radius: 10px; background: rgba(255, 255, 255, 0.14); font-size: 0.8rem; }
    .stats strong { font-size: 1rem; margin-right: 2px; }
    main.container { padding-top: 24px; padding-bottom: 8px; }
    .empty { padding: 32px 16px; text-align: center; color: var(--text-muted); background: var(--surface);
      border: 1px dashed var(--border); border-radius: 14px; }
    .work-image { display: block; object-fit: cover; background: var(--poster-fallback); }
    .site-footer.container { padding-top: 24px; padding-bottom: 40px; text-align: center; color: var(--text-muted); font-size: 0.8rem; }
    .site-footer strong { color: var(--primary-text); }
    /* 下部固定の登録 CTA（issue #217）。本文末尾を隠さないよう body に高さ分の余白を取る。 */
    body.has-cta { padding-bottom: calc(88px + env(safe-area-inset-bottom)); }
    .guest-cta { position: fixed; left: 0; right: 0; bottom: 0; z-index: 10;
      padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
      background: var(--surface); border-top: 1px solid var(--border); box-shadow: var(--shadow); }
    .guest-cta a { display: block; max-width: 480px; margin: 0 auto; padding: 14px 16px; border-radius: 12px;
      background: var(--primary); color: ${colors.light.onPrimary}; text-align: center; font-weight: 700; text-decoration: none; }
`;

export type SharePageInput = {
  title: string;
  metaDescription?: string | undefined;
  canonicalUrl?: string | undefined;
  ogImage?: string | undefined;
  kind: string;
  heading: string;
  ownerLine?: string | undefined;
  description?: string | null | undefined;
  statsHtml?: HtmlEscapedString | undefined;
  bodyHtml: HtmlEscapedString;
  pageCss?: HtmlEscapedString | undefined;
  width?: "narrow" | "wide" | undefined;
  guestCta?: { source: GuestCtaSource; label: string } | undefined;
};

export function guestCtaHref(
  canonicalUrl: string,
  source: GuestCtaSource,
): string {
  const url = new URL("/sign-up", canonicalUrl);
  url.searchParams.set(GUEST_CTA_SOURCE_PARAM, source);
  return url.toString();
}

export function renderSharePage(input: SharePageInput): string {
  const ctaHtml =
    input.guestCta && input.canonicalUrl
      ? html`<div class="guest-cta"><a href="${guestCtaHref(input.canonicalUrl, input.guestCta.source)}" data-source="${input.guestCta.source}">${input.guestCta.label}</a></div>`
      : "";

  return html`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <!-- ダーク閲覧時にスクロールバー等の UI クロームも追従させる -->
  <meta name="color-scheme" content="light dark" />
  <title>${input.title}</title>
  <meta property="og:site_name" content="Animeishi" />
  <meta property="og:locale" content="ja_JP" />${
    input.metaDescription
      ? html`
  <meta name="description" content="${input.metaDescription}" />
  <meta property="og:title" content="${input.title}" />
  <meta property="og:description" content="${input.metaDescription}" />
  <meta property="og:type" content="website" />`
      : ""
  }${
    input.canonicalUrl
      ? html`
  <meta property="og:url" content="${input.canonicalUrl}" />
  <link rel="canonical" href="${input.canonicalUrl}" />
  <link rel="icon" href="${new URL(input.canonicalUrl).origin}/favicon.ico" />`
      : ""
  }${
    input.ogImage
      ? html`
  <meta property="og:image" content="${input.ogImage}" />
  <meta name="twitter:image" content="${input.ogImage}" />`
      : ""
  }${
    input.metaDescription
      ? html`
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${input.title}" />
  <meta name="twitter:description" content="${input.metaDescription}" />`
      : ""
  }
  <style>${raw(BASE_CSS)}${input.width === "wide" ? "    :root { --page-width: 960px; }\n" : ""}${input.pageCss ?? ""}  </style>
</head>
<body${input.guestCta && input.canonicalUrl ? raw(' class="has-cta"') : ""}>
  <header class="hero">
    <div class="container">
      <p class="brand">ANIMEISHI</p>
      <p class="kind">${input.kind}</p>
      <h1>${input.heading}</h1>
      ${input.ownerLine ? html`<p class="owner">${input.ownerLine}</p>` : ""}
      ${input.description ? html`<p class="description">${input.description}</p>` : ""}
      ${input.statsHtml}
    </div>
  </header>
  <main class="container">
  ${input.bodyHtml}
  </main>
  <footer class="site-footer container">
    <p><strong>Animeishi</strong> で共有されたページです</p>
  </footer>
  ${ctaHtml}
</body>
</html>`.toString();
}

export function statsHtml(
  stats: { label: string; value: number }[],
): HtmlEscapedString {
  if (stats.length === 0) return html``;
  return html`<ul class="stats">${stats.map(
    (s) => html`<li><strong>${s.value}</strong> ${s.label}</li>`,
  )}</ul>`;
}
