import {
  ScrollViewStyleReset,
  useServerDocumentContext,
} from "expo-router/html";
import { isValidElement, type PropsWithChildren } from "react";
import { smartAppBanner } from "@mobile/lib/featureFlags/smartAppBanner";

const ORIGIN = "https://animeishi.uomi.dev";
const DESCRIPTION =
  "アニメの視聴記録がそのまま名刺に。好きな作品や推しを共有して、アニメ好きとつながろう。";

export default function Html({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } =
    useServerDocumentContext();
  // generateMetadata がルート固有の <title> を返すページ（シーズンページ等）では
  // 共通タイトルと二重にならないようフォールバックを省く。
  const hasMetadataTitle =
    Array.isArray(headNodes) &&
    headNodes.some((node) => isValidElement(node) && node.type === "title");

  return (
    <html lang="ja" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />
        {hasMetadataTitle ? null : <title>アニ名刺</title>}
        <ScrollViewStyleReset />
        <meta name="theme-color" content="#4F46E5" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="アニ名刺" />
        {smartAppBanner ? (
          <meta name="apple-itunes-app" content="app-id=6841388254" />
        ) : null}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            // JSON.stringify は "<" をエスケープしないため、"</script>" で
            // script 要素を抜けられないよう \u003c に置き換える。
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "@id": `${ORIGIN}/#website`,
                  name: "アニ名刺",
                  alternateName: "Animeishi",
                  url: `${ORIGIN}/`,
                  inLanguage: "ja",
                  description: DESCRIPTION,
                  publisher: { "@id": `${ORIGIN}/#organization` },
                },
                {
                  "@type": "Organization",
                  "@id": `${ORIGIN}/#organization`,
                  name: "アニ名刺",
                  alternateName: "Animeishi",
                  url: `${ORIGIN}/`,
                  logo: `${ORIGIN}/icons/icon-512.png`,
                  email: "support@uomi.dev",
                },
                {
                  "@type": "WebApplication",
                  name: "アニ名刺",
                  alternateName: "Animeishi",
                  url: `${ORIGIN}/`,
                  description: DESCRIPTION,
                  applicationCategory: "EntertainmentApplication",
                  operatingSystem: "Web",
                  inLanguage: "ja",
                  offers: {
                    "@type": "Offer",
                    price: "0",
                    priceCurrency: "JPY",
                  },
                  publisher: { "@id": `${ORIGIN}/#organization` },
                },
              ],
            }).replace(/</g, "\\u003c"),
          }}
        />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        <noscript>
          <p>アニ名刺は、アニメの視聴記録がそのまま名刺になるアプリです。</p>
          <ul>
            <li>
              <a href="/welcome">アニ名刺について</a>
            </li>
            <li>
              <a href="/privacy">プライバシーポリシー</a>
            </li>
            <li>
              <a href="/terms">利用規約</a>
            </li>
            <li>
              <a href="/support">サポート</a>
            </li>
          </ul>
        </noscript>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
