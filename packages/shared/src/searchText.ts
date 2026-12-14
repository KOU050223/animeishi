// カタカナ（ァ〜ヶ）とひらがな（ぁ〜ゖ）は code point が 0x60 ずれている。
// ヷ〜ヺ・ヿ はひらがなに対応する文字がないので変換しない。
const KATAKANA = /[ァ-ヶ]/g;
const HIRAGANA = /[ぁ-ゖ]/g;
const KANA_OFFSET = 0x60;

// ASCII の表示可能文字（! 〜 ~）と全角形（！ 〜 ～）も 0xfee0 ずれている。
const PRINTABLE_ASCII = /[!-~]/g;
const ASCII_TO_FULLWIDTH_OFFSET = 0xfee0;

export function katakanaToHiragana(text: string): string {
  return text.replace(KATAKANA, (ch) => String.fromCharCode(ch.charCodeAt(0) - KANA_OFFSET));
}

export function hiraganaToKatakana(text: string): string {
  return text.replace(HIRAGANA, (ch) => String.fromCharCode(ch.charCodeAt(0) + KANA_OFFSET));
}

export function asciiToFullwidth(text: string): string {
  return text.replace(PRINTABLE_ASCII, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + ASCII_TO_FULLWIDTH_OFFSET),
  );
}

/**
 * 検索語・作品名を表記揺れを無視して比べるための形にそろえる。
 * 全角英数字・半角カナは NFKC で半角英数字・全角カナに、カタカナはひらがなに、
 * 英字は小文字にし、連続する空白を 1 つにまとめる。
 */
export function normalizeSearchText(text: string): string {
  return katakanaToHiragana(text.normalize("NFKC")).toLowerCase().replace(/\s+/g, " ").trim();
}
