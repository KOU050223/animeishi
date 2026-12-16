import type { TFunction } from "i18next";

export type LandingFaqItem = { question: string; answer: string };

// FAQPage の構造化データはページに見えている文言と一致させる必要があるため、
// 画面と JSON-LD の両方がここから文言を取る。
export function landingFaq(t: TFunction): LandingFaqItem[] {
  return [
    {
      question: t("アニ名刺は無料で使えますか？"),
      answer: t("はい。アカウントの作成も名刺づくりも無料で使えます。"),
    },
    {
      question: t("Annict とは何が違いますか？"),
      answer: t(
        "Annict はアニメの視聴記録サービスです。アニ名刺は、その視聴記録を名刺や Tier 表にして、人に見せたり交換したりするためのアプリです。Annict と連携すると、見た作品や視聴中の作品が名刺に反映されます。",
      ),
    },
    {
      question: t("dアニメストアの視聴履歴を取り込めますか？"),
      answer: t(
        "はい。dアニメストアで見た作品の履歴を取り込んで、Annict の視聴記録にまとめて反映できます。",
      ),
    },
    {
      question: t("名刺はどうやって交換しますか？"),
      answer: t(
        "相手の QR コードを読み取るだけで交換できます。交換した相手はフレンドとして登録されます。",
      ),
    },
  ];
}
