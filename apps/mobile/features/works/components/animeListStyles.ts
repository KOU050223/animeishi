import { useMemo } from "react";
import { StyleSheet, useColorScheme } from "react-native";
import { GRID_GAP } from "@mobile/components/anime-list/animeListUtils";

const CARD_PADDING = 10;
const POSTER_WIDTH = 68;
const POSTER_HEIGHT = 92;

export type AnimeListPalette = {
  accent: string;
  title: string;
  subtitle: string;
  searchBg: string;
  searchBorder: string;
  searchText: string;
  searchIcon: string;
  clearButtonBg: string;
  clearIcon: string;
  chipBg: string;
  chipBorder: string;
  chipActiveBg: string;
  chipActiveBorder: string;
  chipText: string;
  chipTextActive: string;
  chipDisabledBg: string;
  chipDisabledBorder: string;
  chipTextDisabled: string;
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  cardTitle: string;
  cardSubtitle: string;
  skeleton: string;
  seasonChipText: string;
  genreChipBg: string;
  genreChipText: string;
  favoriteBg: string;
  favoriteBorder: string;
  favoriteActiveBg: string;
  favoriteActiveBorder: string;
  favoriteIcon: string;
  favoriteIconActive: string;
  iconBoxBg: string;
  iconBoxBorder: string;
  errorBoxBg: string;
  errorBoxBorder: string;
  errorIcon: string;
  stateIcon: string;
  primaryButtonBg: string;
  primaryButtonText: string;
};

const lightPalette: AnimeListPalette = {
  accent: "#7c2d12",
  title: "#0f172a",
  subtitle: "#64748b",
  searchBg: "#ffffff",
  searchBorder: "#e2e8f0",
  searchText: "#0f172a",
  searchIcon: "#64748b",
  clearButtonBg: "#f1f5f9",
  clearIcon: "#475569",
  chipBg: "#ffffff",
  chipBorder: "#dbe4ee",
  chipActiveBg: "#0f172a",
  chipActiveBorder: "#0f172a",
  chipText: "#64748b",
  chipTextActive: "#ffffff",
  chipDisabledBg: "#f1f5f9",
  chipDisabledBorder: "#e2e8f0",
  chipTextDisabled: "#cbd5e1",
  cardBg: "#ffffff",
  cardBorder: "#e2e8f0",
  cardShadow: "0px 8px 18px rgba(15, 23, 42, 0.05)",
  cardTitle: "#0f172a",
  cardSubtitle: "#64748b",
  skeleton: "#e2e8f0",
  seasonChipText: "#92400e",
  genreChipBg: "#f1f5f9",
  genreChipText: "#475569",
  favoriteBg: "#f8fafc",
  favoriteBorder: "#e2e8f0",
  favoriteActiveBg: "#fff1f2",
  favoriteActiveBorder: "#fecdd3",
  favoriteIcon: "#64748b",
  favoriteIconActive: "#e11d48",
  iconBoxBg: "#ffffff",
  iconBoxBorder: "#e2e8f0",
  errorBoxBg: "#fff1f2",
  errorBoxBorder: "#fecdd3",
  errorIcon: "#b42318",
  stateIcon: "#475569",
  primaryButtonBg: "#0f172a",
  primaryButtonText: "#ffffff",
};

const darkPalette: AnimeListPalette = {
  accent: "#fdba74",
  title: "#f5f5f4",
  subtitle: "#a8a29e",
  searchBg: "#292524",
  searchBorder: "#57534e",
  searchText: "#f5f5f4",
  searchIcon: "#a8a29e",
  clearButtonBg: "#44403c",
  clearIcon: "#d6d3d1",
  chipBg: "#292524",
  chipBorder: "#57534e",
  chipActiveBg: "#e7e5e4",
  chipActiveBorder: "#e7e5e4",
  chipText: "#a8a29e",
  chipTextActive: "#1c1917",
  chipDisabledBg: "#1c1917",
  chipDisabledBorder: "#44403c",
  chipTextDisabled: "#57534e",
  cardBg: "#1c1917",
  cardBorder: "#44403c",
  cardShadow: "0px 8px 18px rgba(0, 0, 0, 0.05)",
  cardTitle: "#f5f5f4",
  cardSubtitle: "#a8a29e",
  skeleton: "#44403c",
  seasonChipText: "#fbbf24",
  genreChipBg: "#292524",
  genreChipText: "#d6d3d1",
  favoriteBg: "#292524",
  favoriteBorder: "#57534e",
  favoriteActiveBg: "#4c0519",
  favoriteActiveBorder: "#9f1239",
  favoriteIcon: "#a8a29e",
  favoriteIconActive: "#fb7185",
  iconBoxBg: "#1c1917",
  iconBoxBorder: "#44403c",
  errorBoxBg: "#4c0519",
  errorBoxBorder: "#9f1239",
  errorIcon: "#f87171",
  stateIcon: "#a8a29e",
  primaryButtonBg: "#e7e5e4",
  primaryButtonText: "#1c1917",
};

const animeListPalettes = {
  light: lightPalette,
  dark: darkPalette,
} as const;

export function useAnimeListPalette(): AnimeListPalette {
  const colorScheme = useColorScheme();
  return animeListPalettes[colorScheme === "dark" ? "dark" : "light"];
}

export function useAnimeListStyles() {
  const palette = useAnimeListPalette();
  return useMemo(() => createStyles(palette), [palette]);
}

function createStyles(p: AnimeListPalette) {
  return StyleSheet.create({
    listContent: {
      rowGap: 12,
    },
    columnWrapper: {
      gap: GRID_GAP,
      justifyContent: "flex-start",
      marginBottom: GRID_GAP,
    },
    header: {
      gap: 12,
      marginBottom: 2,
    },
    searchBar: {
      minHeight: 50,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      borderRadius: 8,
      backgroundColor: p.searchBg,
      borderWidth: 1,
      borderColor: p.searchBorder,
      paddingHorizontal: 13,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      color: p.searchText,
      fontSize: 15,
      fontWeight: "600",
      paddingVertical: 13,
    },
    clearButton: {
      width: 30,
      height: 30,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 15,
      backgroundColor: p.clearButtonBg,
    },
    toolbar: {
      gap: 10,
    },
    toolbarTop: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "space-between",
      gap: 12,
    },
    toolbarCopy: {
      flex: 1,
      minWidth: 0,
    },
    sectionLabel: {
      color: p.accent,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 0,
    },
    resultText: {
      marginTop: 2,
      color: p.title,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "900",
    },
    noteText: {
      marginTop: 2,
      color: p.subtitle,
      fontSize: 11,
      lineHeight: 15,
    },
    sortGroup: {
      flexDirection: "row",
      justifyContent: "space-between",
      width: "100%",
    },
    sortGroupWide: {
      width: 540,
    },
    sortButton: {
      width: "31.5%",
      minHeight: 36,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: p.chipBorder,
      backgroundColor: p.chipBg,
      paddingHorizontal: 10,
    },
    sortButtonActive: {
      borderColor: p.title,
      backgroundColor: p.chipBg,
    },
    sortText: {
      color: p.subtitle,
      fontSize: 12,
      fontWeight: "800",
    },
    sortTextActive: {
      color: p.title,
    },
    filterBar: {
      gap: 8,
    },
    filterRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    filterScroll: {
      flexDirection: "row",
      gap: 6,
      paddingRight: 6,
    },
    filterChip: {
      minHeight: 32,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
      borderWidth: 1,
      borderColor: p.chipBorder,
      backgroundColor: p.chipBg,
      paddingHorizontal: 12,
    },
    filterChipActive: {
      borderColor: p.chipActiveBorder,
      backgroundColor: p.chipActiveBg,
    },
    filterChipText: {
      color: p.chipText,
      fontSize: 12,
      fontWeight: "800",
    },
    filterChipTextActive: {
      color: p.chipTextActive,
    },
    filterChipDisabled: {
      backgroundColor: p.chipDisabledBg,
      borderColor: p.chipDisabledBorder,
    },
    filterChipTextDisabled: {
      color: p.chipTextDisabled,
    },
    card: {
      flexDirection: "row",
      gap: 13,
      borderRadius: 8,
      backgroundColor: p.cardBg,
      borderWidth: 1,
      borderColor: p.cardBorder,
      padding: CARD_PADDING,
      boxShadow: p.cardShadow,
    },
    posterContainer: {
      width: POSTER_WIDTH,
      height: POSTER_HEIGHT,
    },
    poster: {
      width: POSTER_WIDTH,
      height: POSTER_HEIGHT,
      borderRadius: 6,
      backgroundColor: p.skeleton,
    },
    posterPlaceholder: {
      width: POSTER_WIDTH,
      height: POSTER_HEIGHT,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      borderRadius: 6,
      borderWidth: 1,
    },
    posterPlaceholderAccent: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 4,
    },
    posterInitial: {
      fontSize: 25,
      lineHeight: 30,
      fontWeight: "900",
    },
    posterFallbackLabel: {
      marginTop: 2,
      fontSize: 8,
      fontWeight: "900",
    },
    cardContent: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      gap: 13,
    },
    cardContentPressed: {
      opacity: 0.72,
    },
    cardBody: {
      flex: 1,
      minWidth: 0,
      justifyContent: "center",
    },
    cardTitleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    cardTitle: {
      flex: 1,
      minWidth: 0,
      color: p.cardTitle,
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "900",
      letterSpacing: 0,
    },
    cardActions: {
      flexDirection: "row",
      gap: 8,
    },
    cardStatusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 2,
      minHeight: 24,
    },
    cardMeta: {
      flexShrink: 1,
      minWidth: 0,
      color: p.cardSubtitle,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "600",
    },
    genreChip: {
      maxWidth: 92,
      minHeight: 25,
      justifyContent: "center",
      borderRadius: 7,
      backgroundColor: p.genreChipBg,
      paddingHorizontal: 8,
    },
    genreText: {
      color: p.genreChipText,
      fontSize: 11,
      fontWeight: "800",
    },
    moreGenres: {
      color: p.subtitle,
      fontSize: 11,
      fontWeight: "900",
    },
    favoriteButton: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 18,
      backgroundColor: p.favoriteBg,
      borderWidth: 1,
      borderColor: p.favoriteBorder,
    },
    favoriteButtonActive: {
      backgroundColor: p.favoriteActiveBg,
      borderColor: p.favoriteActiveBorder,
    },
    skeletonContainer: {
      flexDirection: "row",
      flexWrap: "wrap",
      rowGap: 12,
      columnGap: GRID_GAP,
    },
    skeletonPoster: {
      width: 68,
      height: 92,
      borderRadius: 6,
    },
    skeletonBody: {
      flex: 1,
      minWidth: 0,
      justifyContent: "center",
      gap: 8,
    },
    skeletonLine: {
      width: "100%",
      height: 12,
      borderRadius: 6,
    },
    skeletonLineShort: {
      width: "55%",
    },
    emptyState: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 30,
      paddingVertical: 54,
    },
    stateIcon: {
      width: 56,
      height: 56,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
      backgroundColor: p.iconBoxBg,
      borderWidth: 1,
      borderColor: p.iconBoxBorder,
    },
    errorIcon: {
      backgroundColor: p.errorBoxBg,
      borderColor: p.errorBoxBorder,
    },
    stateTitle: {
      marginTop: 16,
      color: p.title,
      textAlign: "center",
      fontSize: 19,
      lineHeight: 25,
      fontWeight: "900",
    },
    stateCopy: {
      marginTop: 7,
      color: p.subtitle,
      textAlign: "center",
      fontSize: 13,
      lineHeight: 20,
      fontWeight: "600",
    },
    primaryButton: {
      marginTop: 20,
      minHeight: 46,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderRadius: 8,
      backgroundColor: p.primaryButtonBg,
      paddingHorizontal: 20,
    },
    primaryButtonText: {
      color: p.primaryButtonText,
      fontSize: 14,
      fontWeight: "900",
    },
    emptyTitle: {
      marginTop: 14,
      color: p.title,
      fontSize: 18,
      fontWeight: "900",
    },
    emptyCopy: {
      marginTop: 7,
      color: p.subtitle,
      textAlign: "center",
      fontSize: 13,
      lineHeight: 20,
      fontWeight: "600",
    },
  });
}
