import type { MutableRefObject, RefObject } from "react";
import type { ViewInstance } from "react-native";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";

const SNAPSHOT_WAIT_MAX_MS = 15_000;

export type MeishiPrintExportFlowInput = {
  frontRef: RefObject<ViewInstance | null>;
  backRef: RefObject<ViewInstance | null>;
  mountSnapshot: () => void;
  snapshotReadyRef: MutableRefObject<(() => void) | null>;
  deliver: (
    frontRef: RefObject<ViewInstance | null>,
    backRef: RefObject<ViewInstance | null>,
  ) => Promise<void>;
  failureTitle: string;
  failureMessage: string;
};

/**
 * 印刷用書き出し（issue #665）の実行部。スナップショットのマウントと
 * 画像読み込み待ちは共通にし、撮った PNG の受け渡しだけをプラットフォーム
 * 実装へ委ねる。フック本体から切り離したプレーンな async 関数に置くのは、
 * React Compiler がコンパイル対象外のコードだけを解釈できる構文
 * （try/finally・try 内の throw）にするため（imageShare/capture.ts と同じ）。
 * 失敗時は共通のアラートを出して解決する（throw は外に出さない）。
 */
export async function runMeishiPrintExport(
  input: MeishiPrintExportFlowInput,
): Promise<void> {
  trackEvent("meishi_print_export");
  try {
    const snapshotReady = new Promise<void>((resolve) => {
      input.snapshotReadyRef.current = resolve;
    });
    input.mountSnapshot();
    await Promise.race([
      snapshotReady,
      new Promise((resolve) => setTimeout(resolve, SNAPSHOT_WAIT_MAX_MS)),
    ]);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (!input.frontRef.current || !input.backRef.current) {
      throw new Error("スナップショットの描画に失敗しました");
    }
    await input.deliver(input.frontRef, input.backRef);
  } catch {
    alert(input.failureTitle, input.failureMessage, { okLabel: "OK" });
  }
}
