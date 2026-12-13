import { StyleSheet } from "react-native";
import { useThemeColors, type ThemeColors } from "@mobile/lib/theme";

const CARD_WIDTH = 60;
const CARD_IMAGE_HEIGHT = Math.round((CARD_WIDTH * 3) / 2);
const CARD_LABEL_HEIGHT = 26;
const CARD_HEIGHT = CARD_IMAGE_HEIGHT + CARD_LABEL_HEIGHT;

export function useTierListStyles() {
  const colors = useThemeColors();
  let styles = stylesCache.get(colors);
  if (!styles) {
    styles = createStyles(colors);
    stylesCache.set(colors, styles);
  }
  return styles;
}

const stylesCache = new WeakMap<ThemeColors, ReturnType<typeof createStyles>>();

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 8,
      gap: 8,
    },
    headerTop: { flexDirection: "row", alignItems: "center" },
    backButton: { marginLeft: -8 },
    headerTitle: { color: colors.text, fontSize: 20, fontWeight: "700" },
    headerHint: { color: colors.textMuted, fontSize: 12 },
    headerActions: { flexDirection: "row", gap: 8, alignItems: "center" },
    saveButton: {
      backgroundColor: colors.primary,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 8,
    },
    shareButton: {
      backgroundColor: "#7c3aed",
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 8,
    },
    saveButtonDisabled: { opacity: 0.5 },
    saveButtonText: { color: colors.onPrimary, fontWeight: "600" },

    boardViewport: { flex: 1 },
    board: { paddingHorizontal: 16, gap: 2 },
    tierRow: { flexDirection: "row", minHeight: CARD_HEIGHT + 8 },
    tierLabelCell: {
      width: 76,
      alignItems: "center",
      justifyContent: "center",
      padding: 4,
    },
    tierLabelText: {
      fontWeight: "700",
      fontSize: 13,
      textAlign: "center",
    },
    tierDropArea: {
      flex: 1,
      backgroundColor: colors.tierDropArea,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      padding: 4,
      gap: 4,
    },
    tierDropAreaActive: { backgroundColor: colors.tierDropAreaActive },
    tierAddButton: {
      minHeight: 40,
      marginTop: 4,
      borderRadius: 6,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center",
      justifyContent: "center",
    },
    tierAddButtonDisabled: { opacity: 0.5 },
    tierAddButtonText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "600",
    },

    trayHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: 8,
    },
    trayHeader: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "600",
    },
    trayAddButton: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    trayAddButtonDisabled: { opacity: 0.5 },
    trayAddButtonText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "600",
    },
    tray: {
      marginHorizontal: 16,
      marginBottom: 24,
      backgroundColor: colors.tierDropArea,
      borderRadius: 8,
      padding: 8,
      minHeight: CARD_HEIGHT + 16,
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 4,
    },
    trayActive: { backgroundColor: colors.tierDropAreaActive },
    trayEmpty: { color: colors.textSecondary, fontSize: 12, padding: 8 },

    card: {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      borderRadius: 4,
      overflow: "hidden",
      backgroundColor: colors.tierCard,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    cardImage: { width: "100%", height: CARD_IMAGE_HEIGHT },
    cardImageFallback: {
      width: "100%",
      height: CARD_IMAGE_HEIGHT,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.tierCardFallback,
    },
    cardImageFallbackText: { color: colors.textSecondary, fontSize: 20 },
    cardImageFallbackLabel: {
      color: colors.textSecondary,
      fontSize: 9,
      marginTop: 2,
    },
    cardLabel: {
      height: CARD_LABEL_HEIGHT,
      paddingHorizontal: 2,
      paddingTop: 2,
      backgroundColor: colors.tierCardLabel,
    },
    cardLabelText: {
      color: colors.text,
      fontSize: 8,
      lineHeight: 10,
      textAlign: "center",
    },
    cardDragging: { opacity: 0.9, zIndex: 100 },

    // ドラッグ中のカードを含む層（行・盤面・トレイ）を最前面に持ち上げる。
    // カード自身の zIndex は同じ DropZone 内の兄弟にしか効かず、後に描画される
    // 下段の行や未分類トレイの下に潜ってしまう。特に Web では全 View が
    // zIndex:0 の stacking context を持つため、祖先ごと持ち上げる必要がある。
    draggingFront: { zIndex: 100 },

    cardMenuContent: {
      paddingHorizontal: 8,
      paddingTop: 4,
      paddingBottom: 20,
    },
    cardMenuTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
      textAlign: "center",
      paddingHorizontal: 16,
      paddingBottom: 8,
    },
    cardMenuItem: {
      borderRadius: 10,
      paddingHorizontal: 16,
      paddingVertical: 13,
    },
    cardMenuItemText: {
      color: colors.text,
      fontSize: 16,
      textAlign: "center",
    },
    cardMenuCancel: {
      marginTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      borderRadius: 0,
    },

    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    centeredText: {
      color: colors.textMuted,
      fontSize: 14,
      textAlign: "center",
    },

    snapshotOffscreen: { position: "absolute", left: -2000, top: 0 },
  });
}
