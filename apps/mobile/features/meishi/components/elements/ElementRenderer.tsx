import { Image, Text, View } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { useTranslation } from "react-i18next";
import Svg, { Circle, Rect } from "react-native-svg";
import QRCode from "react-native-qrcode-svg";
import {
  collageCellImages,
  resolveImageUri,
  type OnImageLoadEnd,
} from "@mobile/features/meishi/renderableImages";
import { achievementBadgeLabel } from "@mobile/features/achievements/definitions";
import { imageContentPosition } from "@mobile/features/meishi/imageFocus";
import { analysisBadgeLines } from "@mobile/features/meishi/analysisBadge";
import { useMeishiFontStyle } from "@mobile/features/meishi/fonts";
import type {
  AchievementBadgeElement,
  AnalysisBadgeElement,
  AnimeCollageElement,
  AnimeCountBadgeElement,
  ImageElement,
  MeishiElement,
  MeishiRenderContext,
  QrElement,
  ShapeElement,
  TextElement,
} from "@mobile/features/meishi/types";

function resolveTextValue(
  el: TextElement,
  ctx: MeishiRenderContext,
): string | null {
  const fallback = ctx.hideUnsetFields ? null : el.text;
  switch (el.source) {
    case "username":
      return ctx.profile.username ?? fallback;
    case "bio":
      return ctx.profile.bio ?? fallback;
    case "favoriteQuote":
      return ctx.profile.favoriteQuote ?? fallback;
    case "custom":
    default:
      return el.text;
  }
}

function resolveQrData(el: QrElement, ctx: MeishiRenderContext): string {
  if (el.source === "profile") {
    return ctx.profile.profileUrl ?? "";
  }
  return el.data;
}

function TextRender({
  el,
  ctx,
  boxWidth,
  boxHeight,
  renderScale,
}: {
  el: TextElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
}) {
  const value = resolveTextValue(el, ctx);
  const fontStyle = useMeishiFontStyle(
    el.fontFamily,
    el.fontWeight,
    value ?? undefined,
  );
  if (value === null) return null;
  return (
    <View
      style={{
        width: boxWidth,
        height: boxHeight,
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          fontSize: el.fontSize * renderScale,
          fontFamily: fontStyle.fontFamily,
          fontWeight: fontStyle.fontWeight,
          fontStyle: el.fontStyle,
          color: el.color,
          textAlign: el.align,
        }}
        numberOfLines={4}
      >
        {value}
      </Text>
    </View>
  );
}

function ImageRender({
  el,
  ctx,
  boxWidth,
  boxHeight,
  renderScale,
  onImageLoadEnd,
}: {
  el: ImageElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
  onImageLoadEnd?: OnImageLoadEnd | undefined;
}) {
  const { t } = useTranslation();
  const uri = resolveImageUri(el, ctx);
  const borderRadius =
    el.shape === "circle"
      ? Math.min(boxWidth, boxHeight) / 2
      : el.shape === "rounded"
        ? 12 * renderScale
        : 0;

  if (!uri) {
    if (ctx.hideUnsetFields) return null;
    return (
      <View
        style={{
          width: boxWidth,
          height: boxHeight,
          borderRadius,
          backgroundColor: "#e2e8f0",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: "#94a3b8", fontSize: 10 }}>{t("画像")}</Text>
      </View>
    );
  }

  return (
    <View
      style={{
        width: boxWidth,
        height: boxHeight,
        borderRadius,
        overflow: "hidden",
      }}
    >
      <ExpoImage
        source={{ uri }}
        style={{ width: "100%", height: "100%" }}
        // web の既定 draggable=true だと、エディタで画像要素を動かすドラッグに
        // ブラウザのネイティブ画像ドラッグが割り込みジェスチャが切れる（issue #327）。
        draggable={false}
        contentFit={el.objectFit}
        contentPosition={imageContentPosition(el.focus)}
        {...(onImageLoadEnd !== undefined ? { onLoadEnd: onImageLoadEnd } : {})}
      />
    </View>
  );
}

function ShapeRender({
  el,
  boxWidth,
  boxHeight,
  renderScale,
}: {
  el: ShapeElement;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
}) {
  const strokeWidth = el.strokeWidth * renderScale;
  if (el.shape === "circle") {
    return (
      <Svg width={boxWidth} height={boxHeight}>
        <Circle
          cx={boxWidth / 2}
          cy={boxHeight / 2}
          r={Math.min(boxWidth, boxHeight) / 2 - strokeWidth / 2}
          fill={el.fill}
          stroke={el.stroke}
          strokeWidth={strokeWidth}
        />
      </Svg>
    );
  }
  return (
    <Svg width={boxWidth} height={boxHeight}>
      <Rect
        x={strokeWidth / 2}
        y={strokeWidth / 2}
        width={boxWidth - strokeWidth}
        height={boxHeight - strokeWidth}
        rx={el.cornerRadius * renderScale}
        ry={el.cornerRadius * renderScale}
        fill={el.fill}
        stroke={el.stroke}
        strokeWidth={strokeWidth}
      />
    </Svg>
  );
}

function QrRender({
  el,
  ctx,
  boxWidth,
  boxHeight,
  renderScale,
}: {
  el: QrElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
}) {
  const size = Math.min(boxWidth, boxHeight);
  const padding = 4 * renderScale;
  const data = resolveQrData(el, ctx);
  return (
    <View
      style={{
        width: boxWidth,
        height: boxHeight,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: el.bgColor,
      }}
    >
      {data ? (
        <QRCode
          value={data}
          size={Math.max(1, size - padding)}
          color={el.fgColor}
          backgroundColor={el.bgColor}
        />
      ) : (
        <Text style={{ color: "#94a3b8", fontSize: 10 }}>QR</Text>
      )}
    </View>
  );
}

function AnimeCollageRender({
  el,
  ctx,
  boxWidth,
  boxHeight,
  renderScale,
  onImageLoadEnd,
}: {
  el: AnimeCollageElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
  onImageLoadEnd?: OnImageLoadEnd | undefined;
}) {
  const cells = collageCellImages(el, ctx);
  const gapPx = el.gap * boxWidth;
  const cellW = (boxWidth - gapPx * (el.cols - 1)) / el.cols;
  const cellH = (boxHeight - gapPx * (el.rows - 1)) / el.rows;

  return (
    <View
      style={{
        width: boxWidth,
        height: boxHeight,
        flexDirection: "row",
        flexWrap: "wrap",
        gap: gapPx,
      }}
    >
      {cells.map((uri, i) => {
        return (
          <View
            key={i}
            style={{
              width: cellW,
              height: cellH,
              backgroundColor: "#e2e8f0",
              overflow: "hidden",
              borderRadius: 4 * renderScale,
            }}
          >
            {uri ? (
              <Image
                source={{ uri }}
                style={{ width: "100%", height: "100%" }}
                resizeMode="cover"
                onLoadEnd={onImageLoadEnd}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function AnimeCountBadgeRender({
  el,
  ctx,
  boxWidth,
  boxHeight,
  renderScale,
}: {
  el: AnimeCountBadgeElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
}) {
  const count =
    el.metric === "watched"
      ? (ctx.watchedCount ?? 0)
      : (ctx.favoritesCount ?? 0);
  const label = `${el.prefix}${count}${el.suffix}`;
  const fontStyle = useMeishiFontStyle(el.fontFamily, el.fontWeight, label);
  return (
    <View
      style={{
        width: boxWidth,
        height: boxHeight,
        borderRadius: boxHeight / 2,
        backgroundColor: el.bgColor,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 8 * renderScale,
      }}
    >
      <Text
        style={{
          fontSize: el.fontSize * renderScale,
          fontWeight: fontStyle.fontWeight,
          fontFamily: fontStyle.fontFamily,
          color: el.color,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

function AchievementBadgeRender({
  el,
  ctx,
  boxWidth,
  boxHeight,
  renderScale,
}: {
  el: AchievementBadgeElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
}) {
  const { t } = useTranslation();
  const label = achievementBadgeLabel(t, el.kind, ctx.achievements ?? []);
  const fontStyle = useMeishiFontStyle(el.fontFamily, el.fontWeight, label);
  return (
    <View
      style={{
        width: boxWidth,
        height: boxHeight,
        borderRadius: boxHeight / 2,
        backgroundColor: el.bgColor,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 8 * renderScale,
      }}
    >
      <Text
        style={{
          fontSize: el.fontSize * renderScale,
          fontWeight: fontStyle.fontWeight,
          fontFamily: fontStyle.fontFamily,
          color: el.color,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

function AnalysisBadgeRender({
  el,
  ctx,
  boxWidth,
  boxHeight,
  renderScale,
}: {
  el: AnalysisBadgeElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale: number;
}) {
  const { t } = useTranslation();
  const lines = analysisBadgeLines(el.content, ctx.analysis);
  const primary =
    lines.kind === "lines" ? lines.primary : t("AI 視聴傾向（未分析）");
  const secondary = lines.kind === "lines" ? lines.secondary : null;
  const primaryFontStyle = useMeishiFontStyle(
    el.fontFamily,
    el.fontWeight,
    primary,
  );
  const secondaryFontStyle = useMeishiFontStyle(
    el.fontFamily,
    "normal",
    secondary ?? undefined,
  );
  return (
    <View
      style={{
        width: boxWidth,
        height: boxHeight,
        borderRadius: Math.min(boxHeight / 2, 16 * renderScale),
        backgroundColor: el.bgColor,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 10 * renderScale,
        gap: 2 * renderScale,
      }}
    >
      <Text
        style={{
          fontWeight: primaryFontStyle.fontWeight,
          fontFamily: primaryFontStyle.fontFamily,
          color: el.color,
          fontSize: el.fontSize * renderScale,
        }}
        numberOfLines={1}
      >
        {primary}
      </Text>
      {secondary ? (
        <Text
          style={{
            fontWeight: secondaryFontStyle.fontWeight,
            fontFamily: secondaryFontStyle.fontFamily,
            color: el.color,
            fontSize: el.fontSize * 0.75 * renderScale,
          }}
          numberOfLines={1}
        >
          {secondary}
        </Text>
      ) : null}
    </View>
  );
}

export function ElementRenderer({
  element,
  ctx,
  boxWidth,
  boxHeight,
  renderScale = 1,
  onImageLoadEnd,
}: {
  element: MeishiElement;
  ctx: MeishiRenderContext;
  boxWidth: number;
  boxHeight: number;
  renderScale?: number;
  onImageLoadEnd?: OnImageLoadEnd | undefined;
}) {
  switch (element.type) {
    case "text":
      return (
        <TextRender
          el={element}
          ctx={ctx}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
        />
      );
    case "image":
      return (
        <ImageRender
          el={element}
          ctx={ctx}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
          onImageLoadEnd={onImageLoadEnd}
        />
      );
    case "shape":
      return (
        <ShapeRender
          el={element}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
        />
      );
    case "qr":
      return (
        <QrRender
          el={element}
          ctx={ctx}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
        />
      );
    case "animeCollage":
      return (
        <AnimeCollageRender
          el={element}
          ctx={ctx}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
          onImageLoadEnd={onImageLoadEnd}
        />
      );
    case "animeCountBadge":
      return (
        <AnimeCountBadgeRender
          el={element}
          ctx={ctx}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
        />
      );
    case "achievementBadge":
      return (
        <AchievementBadgeRender
          el={element}
          ctx={ctx}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
        />
      );
    case "analysisBadge":
      return (
        <AnalysisBadgeRender
          el={element}
          ctx={ctx}
          boxWidth={boxWidth}
          boxHeight={boxHeight}
          renderScale={renderScale}
        />
      );
    default:
      return null;
  }
}
