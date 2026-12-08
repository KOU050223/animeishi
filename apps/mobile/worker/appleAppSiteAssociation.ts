// Universal Links と webcredentials（パスキー）の対象を Apple へ示す AASA。
// appID は <Team ID>.<Bundle ID>。対象パスはアプリ側に受け皿のある
// ルートだけに絞る（issue #220）。/share/* は共有トークンからアプリ内の
// 画面へ解決する受け皿がないため対象外。
export const appleAppSiteAssociation = {
  applinks: {
    details: [
      {
        appIDs: ["NTDS7PZMDX.dev.uomi.animeishi"],
        components: [
          { "/": "/", comment: "ホーム" },
          { "/": "/welcome", comment: "紹介ページ" },
          { "/": "/sign-in", comment: "サインイン" },
          { "/": "/sign-up", comment: "サインアップ" },
          { "/": "/forgot-password", comment: "パスワード再設定" },
          { "/": "/privacy", comment: "プライバシーポリシー" },
          { "/": "/terms", comment: "利用規約" },
          { "/": "/support", comment: "サポート" },
          { "/": "/hiroba", comment: "ひろば" },
          { "/": "/library", comment: "ライブラリ" },
          { "/": "/profile", comment: "プロフィール" },
          { "/": "/social", comment: "ソーシャル" },
          { "/": "/watch-history", comment: "視聴履歴" },
          { "/": "/anime-list", comment: "アニメ一覧" },
          { "/": "/favorites", comment: "お気に入り" },
          { "/": "/friends", comment: "フレンド" },
          { "/": "/qr", comment: "名刺交換 QR" },
          { "/": "/achievements", comment: "実績" },
          { "/": "/analysis", comment: "視聴傾向分析" },
          { "/": "/changelog", comment: "更新情報" },
          { "/": "/meishi", comment: "名刺一覧" },
          { "/": "/meishi/*", comment: "名刺の表示・編集" },
          { "/": "/tier-lists", comment: "Tier 表一覧" },
          { "/": "/work-lists", comment: "作品リスト一覧" },
          { "/": "/work/*", comment: "作品ページ" },
          { "/": "/user/*", comment: "公開プロフィール（名刺 URL）" },
        ],
      },
    ],
  },
  webcredentials: {
    apps: ["NTDS7PZMDX.dev.uomi.animeishi"],
  },
} as const;
