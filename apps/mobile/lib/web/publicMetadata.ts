import type { Metadata } from "expo-router/server";

const ORIGIN = "https://animeishi.uomi.dev";

export function publicMetadata(
  path: string,
  socialTitle: string,
  description: string,
): Metadata {
  const url = `${ORIGIN}${path}`;
  return {
    description,
    alternates: { canonical: url },
    openGraph: {
      title: socialTitle,
      description,
      type: "website",
      url,
      siteName: "アニ名刺",
      locale: "ja_JP",
      images: {
        url: `${ORIGIN}/ogp.png`,
        width: 1200,
        height: 630,
        alt: "アニ名刺 — 好きの記録が、あなたの名刺になる。",
      },
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: `${ORIGIN}/ogp.png`,
    },
  };
}
