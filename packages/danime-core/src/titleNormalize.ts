export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[〜～]/g, "~")
    .replace(/[・･]/g, "")
    .replace(/[\s　]+/g, "")
    .trim();
}

const DANIME_WRAPPER_RE =
  /^(tvアニメ(?:ーション)?|webアニメ|アニメーション|アニメ|劇場版|映画|ova|oad|実写)[\s　]*[「『](.+?)[」』](.*)$/is;

const DANIME_KEEP_PREFIX_RE = /^(劇場版|映画|ova|oad)$/i;

/**
 * dアニメ形式の冠+「」包みタイトルをアンラップする。
 * `TVアニメ「てっぺんっ!!!」` → `てっぺんっ!!!`、
 * `劇場版「SHIROBAKO」` → `劇場版 SHIROBAKO`（Annict 側も劇場版冠が付くため残す）。
 * 包み形式でなければそのまま返す。
 */
export function unwrapDanimeTitle(title: string): string {
  const m = title.match(DANIME_WRAPPER_RE);
  if (m) {
    const [, kind = "", inner = "", rest = ""] = m;
    const kept = DANIME_KEEP_PREFIX_RE.test(kind) ? `${kind} ` : "";
    const tail = rest.trim();
    return `${kept}${inner}${tail ? ` ${tail}` : ""}`.trim();
  }
  const plain = title.match(/^[「『](.+?)[」』]$/);
  return plain?.[1] ? plain[1].trim() : title;
}

const GENERIC_SEARCH_TITLES = new Set([
  "tvアニメ",
  "tvアニメーション",
  "webアニメ",
  "アニメーション",
  "アニメ",
  "劇場版",
  "映画",
  "ova",
  "oad",
  "実写",
  "新作",
  "番外編",
]);

/**
 * 検索語として不適格（空・一般名詞のみ）かどうか。
 * 「K」のような 1 文字作品も実在するため長さでは制限しない
 * （1 文字クエリの部分一致はノイズが多いが、スコアリングで弾かれる）。
 */
export function isGenericSearchTitle(title: string): boolean {
  const n = normalizeTitle(title);
  return !n || GENERIC_SEARCH_TITLES.has(n);
}

/**
 * 全角英数（Ａ-Ｚａ-ｚ０-９）だけ半角に直す。記号（！等）は触らない。
 * Annict の title_cont は DB の LIKE 部分一致で正規化されないため、
 * 数字の全半角違い（ユーフォニアム３ ↔ 3）でヒットしない場合の再検索語に使う。
 */
export function toHalfWidthAlnum(title: string): string {
  return title.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
}

/** 半角数字だけ全角に直す（toHalfWidthAlnum の逆方向の揺れ用）。 */
export function toFullWidthDigits(title: string): string {
  return title.replace(/[0-9]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + 0xfee0),
  );
}

/**
 * リトライ検索用にタイトルを単純化する。
 * Annict の searchWorks(titles:) は「Annict 側タイトルが入力を含む」部分一致なので、
 * dアニメ側の方が長い場合（サブタイトル・括弧書き・期数表記の差）は短く切って再検索する。
 * 誤爆しても後段のスコアリングで弾かれるため、切り詰めはやや強めでよい。
 */
export function simplifyTitle(title: string): string {
  let t = title;
  t = t.replace(
    /[ 　](第?[0-9０-９]+期|シーズン ?[0-9０-９]+|season ?[0-9０-９]+|[0-9０-９]+(st|nd|rd|th) ?(?:シーズン|season))$/i,
    "",
  );
  const cut = t.search(/[(（【「『〈<]/);
  if (cut > 0) t = t.slice(0, cut);
  return t.trim();
}

/**
 * スコアリング用にタイトル情報を前計算したシグネチャ。
 * タイトル 1 つにつき 1 回だけ計算して持ち回る。
 */
export type TitleSignature = {
  /** normalizeTitle 済みの比較用文字列（完全一致・包含判定に使う）。 */
  normalized: string;
  /** normalized の文字バイグラム多重集合。 */
  bigrams: Map<string, number>;
  /** バイグラムの総数（normalized.length - 1）。Dice 係数の分母に使う。 */
  bigramTotal: number;
  meta: Set<string>;
  /** 期数推定。seasonSignature と同じ規則。 */
  season: number | null;
};

const ROMAN_SEASON_SUFFIX: Record<string, number> = {
  ii: 2,
  iii: 3,
  iv: 4,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  xi: 11,
  xii: 12,
};

function seasonSignatureOfNormalized(n: string): number | null {
  const m =
    n.match(/(?:season|シーズン)([0-9]+)/) ??
    n.match(/([0-9]+)(?:st|nd|rd|th)?(?:season|シーズン)/) ??
    n.match(/([0-9]+)期/) ??
    n.match(/(?:^|[^0-9])([0-9]{1,2})$/);
  if (m) return Number(m[1]);
  const roman = n.match(/([ivx]+)$/)?.[1];
  return roman ? (ROMAN_SEASON_SUFFIX[roman] ?? null) : null;
}

/**
 * タイトルからシーズン番号を推定する（例: 「X 第2期」→ 2、「ユーフォニアム3」→ 3）。
 * シーズンものの別期を識別するために使う。推定できなければ null。
 */
export function seasonSignature(title: string): number | null {
  return seasonSignatureOfNormalized(normalizeTitle(title));
}

const EDITION_TOKEN_RULES: [RegExp, string][] = [
  [/劇場|映画/, "movie"],
  [/(?:^|[^a-z])(?:ova|oad)(?:[^a-z]|$)/, "ova"],
  [/番外編/, "extra"],
  [/特別編|総集編|再編集/, "compilation"],
  [/完結編/, "final"],
  [/新作/, "new"],
  [/スペシャル/, "special"],
];

const EDITION_DIFF_PENALTY = 0.15;

export function prepareTitle(title: string): TitleSignature {
  const normalized = normalizeTitle(title);
  const normalizedWithSpaces = title.normalize("NFKC").toLowerCase();
  const meta = new Set<string>();
  for (const [re, key] of EDITION_TOKEN_RULES) {
    if (re.test(normalized) || re.test(normalizedWithSpaces)) meta.add(key);
  }
  const bigrams = new Map<string, number>();
  for (let i = 0; i < normalized.length - 1; i++) {
    const g = normalized.slice(i, i + 2);
    bigrams.set(g, (bigrams.get(g) ?? 0) + 1);
  }
  return {
    normalized,
    bigrams,
    bigramTotal: Math.max(0, normalized.length - 1),
    meta,
    season: seasonSignatureOfNormalized(normalized),
  };
}

function signatureBigramDice(a: TitleSignature, b: TitleSignature): number {
  if (a.bigramTotal === 0 || b.bigramTotal === 0) return 0;
  const [small, large] = a.bigrams.size <= b.bigrams.size ? [a, b] : [b, a];
  let overlap = 0;
  for (const [gram, count] of small.bigrams) {
    overlap += Math.min(count, large.bigrams.get(gram) ?? 0);
  }
  return (2 * overlap) / (a.bigramTotal + b.bigramTotal);
}

function signatureEditionDiff(a: TitleSignature, b: TitleSignature): number {
  let diff = 0;
  for (const t of a.meta) if (!b.meta.has(t)) diff++;
  for (const t of b.meta) if (!a.meta.has(t)) diff++;
  if (a.season !== null && b.season !== null && a.season !== b.season) {
    diff++;
  }
  return diff;
}

/** 包含関係にあるタイトル同士の類似度の下限。これ未満は包含もしない弱い一致。 */
export const CONTAINMENT_SIMILARITY_FLOOR = 0.6;

/**
 * 前計算済みシグネチャ同士の類似度（0〜1）。titleSimilarity と同じ規則。
 * matchDanimeWorks のように同一タイトルを多数の相手と比較するときは
 * titleSimilarity を直接呼ばず prepareTitle + signatureSimilarity を使う。
 */
export function signatureSimilarity(
  input: TitleSignature,
  candidate: TitleSignature,
): number {
  const a = input.normalized;
  const b = candidate.normalized;
  if (!a || !b) return 0;
  if (a === b) return 1;

  let base: number;
  if (a.includes(b) || b.includes(a)) {
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    base = CONTAINMENT_SIMILARITY_FLOOR + 0.3 * (short.length / long.length);
  } else {
    base = signatureBigramDice(input, candidate) * 0.5;
  }

  const diff = signatureEditionDiff(input, candidate);
  return diff > 0 ? Math.max(0, base - EDITION_DIFF_PENALTY * diff) : base;
}

/**
 * 入力タイトルと候補タイトルの類似度（0〜1）。
 * 正規化一致=1、包含関係=長さ比率に応じた 0.6〜0.9、それ以外は bigram Dice の半分
 * （包含未満の部分一致は弱い証拠として低めに抑える）。
 * さらに劇場版・期数・番外編等のメタ差分ごとに減点し、
 * 本編と別エディションが同スコアで並ばないようにする。
 */
export function titleSimilarity(input: string, candidate: string): number {
  return signatureSimilarity(prepareTitle(input), prepareTitle(candidate));
}
