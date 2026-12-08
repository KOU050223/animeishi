const MM_PER_INCH = 25.4;

export const PRINT_CARD_WIDTH_MM = 91;
export const PRINT_CARD_HEIGHT_MM = 55;

export const PRINT_BLEED_MM = 3;

const PRINT_DPI = 300;

const PRINT_BACK_QR_MM = 30;

export function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm / MM_PER_INCH) * dpi);
}

export type PrintLayout = {
  widthPx: number;
  heightPx: number;
  bleedPx: number;
  cardWidthPx: number;
  cardHeightPx: number;
  backQrPx: number;
  dpi: number;
};

export function getPrintLayout(dpi: number = PRINT_DPI): PrintLayout {
  const bleedPx = mmToPx(PRINT_BLEED_MM, dpi);
  return {
    widthPx: mmToPx(PRINT_CARD_WIDTH_MM + PRINT_BLEED_MM * 2, dpi),
    heightPx: mmToPx(PRINT_CARD_HEIGHT_MM + PRINT_BLEED_MM * 2, dpi),
    bleedPx,
    cardWidthPx: mmToPx(PRINT_CARD_WIDTH_MM, dpi),
    cardHeightPx: mmToPx(PRINT_CARD_HEIGHT_MM, dpi),
    backQrPx: mmToPx(PRINT_BACK_QR_MM, dpi),
    dpi,
  };
}

export type CoverRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function getCoverRect(
  area: { width: number; height: number },
  aspectRatio: number,
): CoverRect {
  if (aspectRatio >= area.width / area.height) {
    const width = area.height * aspectRatio;
    return { x: (area.width - width) / 2, y: 0, width, height: area.height };
  }
  const height = area.width / aspectRatio;
  return { x: 0, y: (area.height - height) / 2, width: area.width, height };
}
