import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { StyleSheet, Text, View, type ViewInstance } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { MeishiRenderer } from "./MeishiRenderer";
import { useMeishiDocumentFonts } from "@mobile/features/meishi/fonts";
import { countRenderableImages } from "@mobile/features/meishi/renderableImages";
import {
  getCoverRect,
  getPrintLayout,
  type PrintLayout,
} from "@mobile/features/meishi/printExport/printLayout";
import type {
  MeishiDocument,
  MeishiRenderContext,
} from "@mobile/features/meishi/types";

export type MeishiPrintSnapshotProps = {
  document: MeishiDocument;
  context: MeishiRenderContext;
  frontRef: RefObject<ViewInstance | null>;
  backRef: RefObject<ViewInstance | null>;
  onReady?: () => void;
};

export function MeishiPrintSnapshot({
  document,
  context,
  frontRef,
  backRef,
  onReady,
}: MeishiPrintSnapshotProps) {
  const layout: PrintLayout = getPrintLayout();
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

  const cover = getCoverRect(
    { width: layout.widthPx, height: layout.heightPx },
    document.canvas.aspectRatio,
  );
  const profileUrl = context.profile.profileUrl;

  return (
    <View>
      <View
        ref={frontRef}
        collapsable={false}
        style={[
          styles.face,
          { width: layout.widthPx, height: layout.heightPx },
        ]}
      >
        <View
          style={{
            position: "absolute",
            left: cover.x,
            top: cover.y,
            width: cover.width,
            height: cover.height,
          }}
        >
          <MeishiRenderer
            document={document}
            context={context}
            borderRadius={0}
            onImageLoadEnd={markImageSettled}
          />
        </View>
      </View>
      <View
        ref={backRef}
        collapsable={false}
        style={[
          styles.face,
          styles.back,
          { width: layout.widthPx, height: layout.heightPx },
        ]}
      >
        {profileUrl ? (
          <>
            <QRCode value={profileUrl} size={layout.backQrPx} />
            <Text style={styles.urlText}>{profileUrl}</Text>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  face: {
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },
  back: {
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
  },
  urlText: {
    color: "#4b5563",
    fontSize: 24,
  },
});
