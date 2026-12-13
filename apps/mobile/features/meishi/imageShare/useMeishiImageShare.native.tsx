import { useRef, useState } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { MeishiShareSnapshot } from "@mobile/features/meishi/components/MeishiShareSnapshot";
import { useThemeColors } from "@mobile/lib/theme";
import { resolveMeishiDocument } from "../templates";
import { runMeishiImageShare } from "./capture";
import type { UseMeishiImageShare } from "./types";

export const useMeishiImageShare: UseMeishiImageShare = ({
  document,
  context,
}) => {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [isSharing, setIsSharing] = useState(false);
  const [snapshotRequested, setSnapshotRequested] = useState(false);
  const snapshotRef = useRef<ViewInstance>(null);
  const snapshotReadyRef = useRef<(() => void) | null>(null);

  const doc = resolveMeishiDocument(document);

  const shareImage = async () => {
    setIsSharing(true);
    await runMeishiImageShare({
      snapshotRef,
      prepare: {
        mountSnapshot: () => setSnapshotRequested(true),
        snapshotReadyRef,
      },
      dialogTitle: t("名刺"),
      backgroundColor: colors.background,
      failureTitle: t("画像の共有に失敗しました"),
      failureMessage: t("時間をおいて再度お試しください。"),
    });
    setSnapshotRequested(false);
    setIsSharing(false);
    snapshotReadyRef.current = null;
  };

  const snapshotElement = snapshotRequested ? (
    <View style={styles.snapshotOffscreen}>
      <MeishiShareSnapshot
        ref={snapshotRef}
        document={doc}
        context={context}
        onReady={() => snapshotReadyRef.current?.()}
      />
    </View>
  ) : null;

  return { shareImage, isSharing, snapshotElement };
};

const styles = StyleSheet.create({
  snapshotOffscreen: { position: "absolute", left: -2000, top: 0 },
});
