import type { TextStyle } from "react-native";
import type {
  MeishiCustomFontFamily,
  MeishiFontFamily,
  MeishiFontWeight,
  MeishiFontWeightKey,
} from "@animeishi/shared";

export interface MeishiFontRequest {
  family: MeishiCustomFontFamily;
  weight: MeishiFontWeight;
  text?: string | undefined;
}

export interface MeishiResolvedTextFontStyle {
  fontFamily: string | undefined;
  fontWeight: TextStyle["fontWeight"];
}

export interface MeishiFontPlatformLoader {
  isLoaded(family: MeishiCustomFontFamily, weight: MeishiFontWeight): boolean;
  isLoading(family: MeishiCustomFontFamily, weight: MeishiFontWeight): boolean;
  load(request: MeishiFontRequest): Promise<boolean>;
  resolveStyle(
    family: MeishiFontFamily,
    weight: MeishiFontWeightKey,
  ): MeishiResolvedTextFontStyle;
  prefetchPickerFonts(): void;
  prepareDocumentFontsForExport(
    requests: readonly MeishiFontRequest[],
  ): Promise<string | undefined>;
  subscribe(listener: () => void): () => void;
  getSnapshot(): number;
  resetForTest(): void;
}
