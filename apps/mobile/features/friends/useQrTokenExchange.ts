export type UseQrTokenExchangeParams = {
  uid: string;
  qrToken: string | undefined;
  enabled: boolean;
};

export type QrTokenExchange = {
  /** 「交換しますか？」を出してよいか */
  canConfirm: boolean;
  isExchanging: boolean;
  errorMessage: string | null;
  confirm: () => void;
};

/**
 * Web では `qt` 付きの URL を開いても交換しない。Web の名刺交換は申請 → 承認
 * （docs/development/golden-routes.md の G5・G6）で、即時成立はアプリ内だけにしている。
 */
export function useQrTokenExchange(
  _params: UseQrTokenExchangeParams,
): QrTokenExchange {
  return {
    canConfirm: false,
    isExchanging: false,
    errorMessage: null,
    confirm: () => {},
  };
}
