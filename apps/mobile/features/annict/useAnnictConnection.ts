export type UseAnnictConnection = {
  isConnected: boolean;
  isLoading: boolean;
  refetch: () => void;
};

export function useAnnictConnection(): UseAnnictConnection {
  throw new Error(
    "useAnnictConnection: プラットフォーム実装が解決されていません（.native / .web）",
  );
}
