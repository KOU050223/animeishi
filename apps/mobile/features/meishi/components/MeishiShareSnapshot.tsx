import { forwardRef, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View, type ViewInstance } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { MeishiRenderer } from "./MeishiRenderer";
import { useMeishiDocumentFonts } from "@mobile/features/meishi/fonts";
import { countRenderableImages } from "@mobile/features/meishi/renderableImages";
import { useThemeColors, type ThemeColors } from "@mobile/lib/theme";
import type {
  MeishiDocument,
  MeishiRenderContext,
} from "@mobile/features/meishi/types";

const SNAPSHOT_WIDTH = 640;

export type MeishiShareSnapshotProps = {
  document: MeishiDocument;
  context: MeishiRenderContext;
  includeFooter?: boolean;
  onReady?: () => void;
};

export const MeishiShareSnapshot = forwardRef<
  ViewInstance,
  MeishiShareSnapshotProps
>(function MeishiShareSnapshot(
  { document, context, onReady, includeFooter = true },
  ref,
) {
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const imageCount = countRenderableImages(document, context);
  const { ready: fontsReady } = useMeishiDocumentFonts(document, context);
  const [settledImages, setSettledImages] = useState(0);
  const firedRef = useRef(false);
  const imagesReady = settledImages >= imageCount;

  const markImageSettled = () => {
    setSettledImages((count) => count + 1);
  };

  useEffect(() => {
    if (imagesReady && fontsReady && !firedRef.current) {
      firedRef.current = true;
      onReady?.();
    }
  }, [imagesReady, fontsReady, onReady]);

  const profileUrl = context.profile.profileUrl;

  return (
    // Android で view-shot が失敗しないよう collapsable={false} は必須
    <View ref={ref} collapsable={false} style={styles.root}>
      <MeishiRenderer
        document={document}
        context={context}
        borderRadius={12}
        onImageLoadEnd={markImageSettled}
      />
      {includeFooter && profileUrl ? (
        <View style={styles.footer}>
          {/* QR は読み取り精度のため常に白い面に描画する */}
          <View style={styles.qrBox}>
            <QRCode value={profileUrl} size={72} />
          </View>
          <Text style={styles.urlText} numberOfLines={1}>
            {profileUrl}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      width: SNAPSHOT_WIDTH,
      backgroundColor: colors.background,
      padding: 16,
      gap: 12,
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    qrBox: {
      backgroundColor: "#ffffff",
      padding: 6,
      borderRadius: 8,
    },
    urlText: {
      flex: 1,
      color: colors.textMuted,
      fontSize: 14,
    },
  });
}
