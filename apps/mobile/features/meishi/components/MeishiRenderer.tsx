import { useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { BackgroundLayer } from "./BackgroundLayer";
import { ElementRenderer } from "./elements/ElementRenderer";
import type { OnImageLoadEnd } from "@mobile/features/meishi/renderableImages";
import { MEISHI_DESIGN_WIDTH } from "@mobile/features/meishi/defaults";
import type {
  MeishiDocument,
  MeishiRenderContext,
} from "@mobile/features/meishi/types";

export type MeishiRendererProps = {
  document: MeishiDocument;
  context: MeishiRenderContext;
  borderRadius?: number;
  onImageLoadEnd?: OnImageLoadEnd | undefined;
};

export function MeishiRenderer({
  document,
  context,
  borderRadius = 16,
  onImageLoadEnd,
}: MeishiRendererProps) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const { width } = e.nativeEvent.layout;
    const height = width / document.canvas.aspectRatio;
    setSize({ width, height });
  };

  return (
    <View
      onLayout={onLayout}
      style={{
        width: "100%",
        aspectRatio: document.canvas.aspectRatio,
        borderRadius,
        overflow: "hidden",
      }}
    >
      <BackgroundLayer
        style={document.canvas.background}
        borderRadius={borderRadius}
      />
      {size
        ? document.elements.map((el) => {
            const w = el.transform.width * size.width;
            const h = el.transform.height * size.height;
            const x = el.transform.x * size.width;
            const y = el.transform.y * size.height;
            const renderScale = size.width / MEISHI_DESIGN_WIDTH;
            return (
              <View
                key={el.id}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  width: w,
                  height: h,
                  transform: [{ rotate: `${el.transform.rotation}deg` }],
                }}
              >
                <ElementRenderer
                  element={el}
                  ctx={context}
                  boxWidth={w}
                  boxHeight={h}
                  renderScale={renderScale}
                  onImageLoadEnd={onImageLoadEnd}
                />
              </View>
            );
          })
        : null}
    </View>
  );
}
