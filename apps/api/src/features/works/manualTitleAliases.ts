/**
 * 手で足すタイトルの別名（略称・俗称）。Annict の twitterHashtag はローマ字のものが
 * 多く「ダンまち」のような日本語の略称が取れないため、ここで補う（issue #791）。
 * 変えたら D1 への反映が要る（docs/development/title-aliases.md）。
 */
export const MANUAL_TITLE_ALIASES: readonly {
  alias: string;
  annictWorkIds: readonly number[];
}[] = [
  { alias: "ダンまち", annictWorkIds: [4247, 5752, 6964, 7906, 10107, 11504] },
  { alias: "転スラ", annictWorkIds: [5789, 6617, 7411, 10176, 14066] },
  { alias: "このすば", annictWorkIds: [4547, 4902, 8781, 15704] },
  { alias: "リゼロ", annictWorkIds: [4636, 6582, 7541, 10627, 13894] },
  { alias: "俺ガイル", annictWorkIds: [2255, 4244, 6584] },
  { alias: "はがない", annictWorkIds: [1997, 1998] },
  { alias: "とらドラ", annictWorkIds: [1432] },
  { alias: "まどマギ", annictWorkIds: [2108] },
  { alias: "ぼざろ", annictWorkIds: [8128, 15388] },
  {
    alias: "ヒロアカ",
    annictWorkIds: [4616, 5083, 5642, 6282, 7419, 9123, 10634],
  },
  { alias: "鬼滅", annictWorkIds: [6089, 7969, 9328, 10924] },
  { alias: "あの花", annictWorkIds: [43] },
  { alias: "俺妹", annictWorkIds: [338, 339] },
  { alias: "よう実", annictWorkIds: [5322, 9385, 9413, 13846, 17821] },
  { alias: "青ブタ", annictWorkIds: [5792] },
  { alias: "SAO", annictWorkIds: [1166, 4093, 5550, 6587, 7234] },
  { alias: "エヴァ", annictWorkIds: [954] },
  { alias: "ハガレン", annictWorkIds: [1745, 1744] },
  { alias: "ごちうさ", annictWorkIds: [3994, 4452, 6267] },
  { alias: "よりもい", annictWorkIds: [5592] },
  { alias: "わたモテ", annictWorkIds: [2479] },
  { alias: "ガルパン", annictWorkIds: [424] },
  { alias: "着せ恋", annictWorkIds: [8365, 10087] },
  { alias: "陰実", annictWorkIds: [8138, 10542] },
  { alias: "防振り", annictWorkIds: [6399, 7407] },
  { alias: "リコリコ", annictWorkIds: [9250] },
  { alias: "ノゲノラ", annictWorkIds: [3989] },
  { alias: "冴えカノ", annictWorkIds: [4266, 4725] },
  { alias: "ありふれ", annictWorkIds: [5627, 6989, 10078] },
  { alias: "スパファミ", annictWorkIds: [9060, 9720, 10253, 13180, 18368] },
  {
    alias: "進撃",
    annictWorkIds: [997, 4924, 5350, 6498, 6779, 8451, 9514, 10428],
  },
];
