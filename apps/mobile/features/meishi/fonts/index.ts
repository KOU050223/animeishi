import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  isMeishiCustomFontFamily,
  resolveMeishiFontWeight,
  type MeishiFontFamily,
  type MeishiFontWeightKey,
} from "@animeishi/shared";
import type {
  MeishiDocument,
  MeishiRenderContext,
} from "@mobile/features/meishi/types";
import {
  collectDocumentFontRequests,
  documentFontRequestsKey,
} from "./documentFonts";
import { meishiFontLoader } from "./loader";
import type { MeishiResolvedTextFontStyle } from "./types";

const subscribeFontStore = (listener: () => void) =>
  meishiFontLoader.subscribe(listener);
const getFontStoreSnapshot = () => meishiFontLoader.getSnapshot();

/**
 * 単一要素が使う書体をオンデマンドで読み込み、現在の読み込み状態に応じた
 * fontFamily / fontWeight を返す。読み込み完了前はシステムフォントを返す。
 */
export function useMeishiFontStyle(
  family: MeishiFontFamily,
  weight: MeishiFontWeightKey,
  text?: string,
): MeishiResolvedTextFontStyle {
  useSyncExternalStore(
    subscribeFontStore,
    getFontStoreSnapshot,
    getFontStoreSnapshot,
  );

  useEffect(() => {
    if (!isMeishiCustomFontFamily(family)) return;
    const resolvedWeight = resolveMeishiFontWeight(family, weight);
    void meishiFontLoader.load({ family, weight: resolvedWeight, text });
  }, [family, weight, text]);

  return meishiFontLoader.resolveStyle(family, weight);
}

/**
 * 書体選択一覧用のフック。表示時にプラットフォーム方針に応じた先読みを行い、
 * 各書体チップに適用するスタイルとダウンロード中判定を返す。
 */
export function useMeishiFontPicker() {
  useSyncExternalStore(
    subscribeFontStore,
    getFontStoreSnapshot,
    getFontStoreSnapshot,
  );

  useEffect(() => {
    meishiFontLoader.prefetchPickerFonts();
  }, []);

  return {
    resolveOptionStyle(family: MeishiFontFamily): MeishiResolvedTextFontStyle {
      const normalStyle = meishiFontLoader.resolveStyle(family, "normal");
      if (normalStyle.fontFamily || !isMeishiCustomFontFamily(family)) {
        return normalStyle;
      }
      // ネイティブで太字のみ読み込み済みの書体も、一覧で追加通信なしに実書体表示する。
      const boldStyle = meishiFontLoader.resolveStyle(family, "bold");
      return boldStyle.fontFamily ? boldStyle : normalStyle;
    },
    isOptionLoading(
      family: MeishiFontFamily,
      weight: MeishiFontWeightKey = "normal",
    ): boolean {
      if (!isMeishiCustomFontFamily(family)) return false;
      return (
        meishiFontLoader.isLoading(
          family,
          resolveMeishiFontWeight(family, weight),
        ) || meishiFontLoader.isLoading(family, 400)
      );
    },
    requestFont(
      family: MeishiFontFamily,
      weight: MeishiFontWeightKey = "normal",
    ): void {
      if (!isMeishiCustomFontFamily(family)) return;
      void meishiFontLoader.load({
        family,
        weight: resolveMeishiFontWeight(family, weight),
      });
    },
  };
}

/**
 * 共有・印刷・公開スナップショット書き出し用に、名刺ドキュメントが使う
 * すべての書体の読み込み完了を待つ。カスタム書体が無ければ同期で ready=true になる。
 */
export function useMeishiDocumentFonts(
  document: MeishiDocument,
  context?: MeishiRenderContext,
): { ready: boolean; fontEmbedCss: string | undefined } {
  const requests = useMemo(
    () => collectDocumentFontRequests(document, context),
    [document, context],
  );
  const requestsKey = documentFontRequestsKey(requests);

  const [settled, setSettled] = useState<{
    key: string;
    fontEmbedCss: string | undefined;
  } | null>(null);

  useEffect(() => {
    if (requests.length === 0) return;
    let cancelled = false;
    void meishiFontLoader
      .prepareDocumentFontsForExport(requests)
      .then((fontEmbedCss) => {
        if (!cancelled) {
          setSettled({ key: requestsKey, fontEmbedCss });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSettled({ key: requestsKey, fontEmbedCss: undefined });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [requests, requestsKey]);

  if (requests.length === 0) {
    return { ready: true, fontEmbedCss: undefined };
  }
  if (settled?.key === requestsKey) {
    return { ready: true, fontEmbedCss: settled.fontEmbedCss };
  }
  return { ready: false, fontEmbedCss: undefined };
}

export function prepareMeishiDocumentFontsForExport(
  document: MeishiDocument,
  context?: MeishiRenderContext,
): Promise<string | undefined> {
  const requests = collectDocumentFontRequests(document, context);
  return meishiFontLoader.prepareDocumentFontsForExport(requests);
}
