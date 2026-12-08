import type { AnnictFunnelSurface } from "@animeishi/observability";

export type AnnictConnectResult =
  | { status: "success" }
  | { status: "cancelled" }
  | { status: "error"; reason: string };

export type AnnictConnectOptions = {
  surface?: AnnictFunnelSurface;
};

export type UseAnnictConnect = {
  connect: (options?: AnnictConnectOptions) => Promise<AnnictConnectResult>;
  disconnect: () => Promise<void>;
  isConnecting: boolean;
};

export function useAnnictConnect(): UseAnnictConnect {
  throw new Error(
    "useAnnictConnect: プラットフォーム実装が解決されていません（.native / .web）",
  );
}
