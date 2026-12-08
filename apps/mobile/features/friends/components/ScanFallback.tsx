import type { ReactElement } from "react";

type ScanFallbackReason = "denied" | "error";

export type ScanFallbackProps = {
  reason: ScanFallbackReason;
  onRetry?: () => void;
};

export function ScanFallback(_props: ScanFallbackProps): ReactElement {
  throw new Error("ScanFallback: プラットフォーム実装が解決されていません");
}
