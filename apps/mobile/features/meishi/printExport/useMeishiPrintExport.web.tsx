import { useRef, useState } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { MeishiPrintSnapshot } from "@mobile/features/meishi/components/MeishiPrintSnapshot";
import { prepareMeishiDocumentFontsForExport } from "@mobile/features/meishi/fonts";
import { alert } from "@mobile/lib/dialog";
import {
  captureTierListImageFile,
  downloadImageFile,
} from "@mobile/features/tier-lists/share/image";
import { resolveMeishiDocument } from "../templates";
import { runMeishiPrintExport } from "./capture";
import type { UseMeishiPrintExport } from "./types";

export const useMeishiPrintExport: UseMeishiPrintExport = ({
  document,
  context,
}) => {
  const { t } = useTranslation();
  const [isExporting, setIsExporting] = useState(false);
  const [snapshotRequested, setSnapshotRequested] = useState(false);
  const frontRef = useRef<ViewInstance>(null);
  const backRef = useRef<ViewInstance>(null);
  const snapshotReadyRef = useRef<(() => void) | null>(null);

  const doc = resolveMeishiDocument(document);
  const profileUrl = context.profile.profileUrl;

  const exportPrintImages = async () => {
    if (!profileUrl) {
      alert(
        t("印刷用データを書き出せません"),
        t("プロフィールの読み込み後にもう一度お試しください。"),
        { okLabel: "OK" },
      );
      return;
    }
    setIsExporting(true);
    await runMeishiPrintExport({
      frontRef,
      backRef,
      mountSnapshot: () => setSnapshotRequested(true),
      snapshotReadyRef,
      deliver: async (front, back) => {
        const fontEmbedCSS = await prepareMeishiDocumentFontsForExport(
          doc,
          context,
        );
        const frontFile = await captureTierListImageFile(front, {
          title: "meishi-front",
          backgroundColor: "#ffffff",
          pixelRatio: 1,
          fontEmbedCSS,
        });
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await -- 上記のとおり意図して逐次にしている
        const backFile = await captureTierListImageFile(back, {
          title: "meishi-back",
          backgroundColor: "#ffffff",
          pixelRatio: 1,
        });
        downloadImageFile(frontFile);
        downloadImageFile(backFile);
      },
      failureTitle: t("印刷用データの書き出しに失敗しました"),
      failureMessage: t("時間をおいて再度お試しください。"),
    });
    setSnapshotRequested(false);
    setIsExporting(false);
    snapshotReadyRef.current = null;
  };

  const snapshotElement = snapshotRequested ? (
    <View style={styles.snapshotOffscreen}>
      <MeishiPrintSnapshot
        frontRef={frontRef}
        backRef={backRef}
        document={doc}
        context={context}
        onReady={() => snapshotReadyRef.current?.()}
      />
    </View>
  ) : null;

  return { exportPrintImages, isExporting, snapshotElement };
};

const styles = StyleSheet.create({
  snapshotOffscreen: { position: "absolute", left: -3000, top: 0 },
});
