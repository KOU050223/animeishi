// 影の正本。className では shadow-floating / shadow-raised で使う。
// 色は dark で変えるため --color-shadow-<name>（themeColors.ts の shadowFloating など）を参照する。
// Tailwind は --shadow-* の値をクラスへ展開するので、色ごと値に書くと dark で上書きできない。
export const shadow = {
  // タブバー・名刺カードなど、コンテンツの上に浮いている面
  floating: "0 6px 20px",
  // セグメントの選択中の項目など、周りより一段持ち上げた面
  raised: "0 1px 3px",
} as const;
