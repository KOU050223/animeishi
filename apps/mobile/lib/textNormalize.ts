export function hiraganaToKana(hiragana: string): string {
  return hiragana.replace(/[\u3041-\u3096]/g, (match) =>
    String.fromCharCode(match.charCodeAt(0) + 0x60),
  );
}

export function kanaToHiragana(kana: string): string {
  return kana.replace(/[\u30A1-\u30F6]/g, (match) =>
    String.fromCharCode(match.charCodeAt(0) - 0x60),
  );
}
