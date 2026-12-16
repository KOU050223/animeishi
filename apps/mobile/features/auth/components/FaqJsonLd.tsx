import type { LandingFaqItem } from "./landingFaq";

// 構造化データは Web の検索エンジン向けなので、ネイティブでは何も描画しない。
export function FaqJsonLd(_props: { items: LandingFaqItem[] }) {
  return null;
}
