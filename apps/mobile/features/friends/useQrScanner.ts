import { useCallback, useEffect, useRef, useState } from "react";
import { useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import {
  parseQrPayload,
  type MiniMeishi,
} from "@mobile/features/friends/qrParser";

type QrScanResult = {
  userId: string;
  qrToken?: string | undefined;
  offlineToken?: string | undefined;
  miniMeishi?: MiniMeishi | undefined;
  raw: string;
};

export type UseQrScannerOptions = {
  onScanned?: (result: QrScanResult) => void;
};

export type UseQrScanner = {
  permission: ReturnType<typeof useCameraPermissions>[0];
  requestPermission: ReturnType<typeof useCameraPermissions>[1];
  scanned: boolean;
  handleBarcodeScanned: (result: BarcodeScanningResult) => void;
  reset: () => void;
};

export function useQrScanner(options: UseQrScannerOptions = {}): UseQrScanner {
  const { onScanned } = options;
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);

  const onScannedRef = useRef(onScanned);
  useEffect(() => {
    onScannedRef.current = onScanned;
  });
  const scannedRef = useRef(false);

  const handleBarcodeScanned = useCallback((result: BarcodeScanningResult) => {
    // 既にスキャン済みなら無視（同一フレームで複数回発火するため）。
    if (scannedRef.current) return;

    const payload = parseQrPayload(result.data);
    if (!payload) return;

    scannedRef.current = true;
    setScanned(true);
    onScannedRef.current?.({ ...payload, raw: result.data });
  }, []);

  const reset = () => {
    scannedRef.current = false;
    setScanned(false);
  };

  return {
    permission,
    requestPermission,
    scanned,
    handleBarcodeScanned,
    reset,
  };
}
