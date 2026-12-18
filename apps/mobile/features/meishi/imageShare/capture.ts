import type { MutableRefObject, RefObject } from "react";
import type { ViewInstance } from "react-native";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { shareTierListImage } from "@mobile/features/tier-lists/share";

const SNAPSHOT_WAIT_MAX_MS = 15_000;

export type MeishiImageShareFlowInput = {
  snapshotRef: RefObject<ViewInstance | null>;
  prepare?: {
    mountSnapshot: () => void;
    snapshotReadyRef: MutableRefObject<(() => void) | null>;
  };
  prepareFontEmbedCss?: () => Promise<string | undefined>;
  dialogTitle: string;
  backgroundColor: string;
  failureTitle: string;
  failureMessage: string;
};

/**
 * 名刺の画像化→共有の実行部（issue #425）。フック本体から切り離した
 * プレーンな async 関数に置くのは、React Compiler がコンパイル対象外の
 * コードだけを解釈できる構文（try/finally・try 内の throw）にするため。
 * 失敗時は共通のアラートを出して解決する（throw は外に出さない）。
 */
export async function runMeishiImageShare(
  input: MeishiImageShareFlowInput,
): Promise<void> {
  trackEvent("meishi_share");
  try {
    if (input.prepare) {
      const { mountSnapshot, snapshotReadyRef } = input.prepare;
      const snapshotReady = new Promise<void>((resolve) => {
        snapshotReadyRef.current = resolve;
      });
      mountSnapshot();
      await Promise.race([
        snapshotReady,
        new Promise((resolve) => setTimeout(resolve, SNAPSHOT_WAIT_MAX_MS)),
      ]);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    if (!input.snapshotRef.current) {
      throw new Error("スナップショットの描画に失敗しました");
    }
    const fontEmbedCSS = input.prepareFontEmbedCss
      ? await input.prepareFontEmbedCss()
      : undefined;
    await shareTierListImage(input.snapshotRef, {
      dialogTitle: input.dialogTitle,
      backgroundColor: input.backgroundColor,
      fontEmbedCSS,
    });
  } catch {
    alert(input.failureTitle, input.failureMessage, { okLabel: "OK" });
  }
}
