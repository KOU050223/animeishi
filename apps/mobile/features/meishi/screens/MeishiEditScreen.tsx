import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { EditorCanvas } from "@mobile/features/meishi/components/EditorCanvas";
import { AddElementSheet } from "@mobile/features/meishi/components/AddElementSheet";
import { AnimeImagePicker } from "@mobile/features/meishi/components/AnimeImagePicker";
import { PropertyPanel } from "@mobile/features/meishi/components/PropertyPanel";
import { TemplatePicker } from "@mobile/features/meishi/components/TemplatePicker";
import { TextEditSheet } from "@mobile/features/meishi/components/TextEditSheet";
import { MEISHI_MAX_CARDS } from "@animeishi/shared";
import { BackButton } from "@mobile/components/ui";
import { alert, confirm } from "@mobile/lib/dialog";
import { haptics } from "@mobile/lib/haptics";
import { trackEvent } from "@mobile/lib/events";
import { makeDefaultElement, newId } from "@mobile/features/meishi/defaults";
import {
  getFittedCanvasWidth,
  getInspectorHeight,
} from "@mobile/features/meishi/inspectorLayout";
import { buildMeishiAnimeContext } from "@mobile/features/meishi/animeContext";
import { buildWorkImageUrl } from "@mobile/lib/workImageUrl";
import {
  getTemplate,
  MEISHI_TEMPLATES,
} from "@mobile/features/meishi/templates";
import { useMeishiDocument } from "@mobile/features/meishi/useMeishiDocument";
import type {
  SaveDocumentResult,
  UseMeishiDocument,
} from "@mobile/features/meishi/useMeishiDocument";
import type { ServerMeishiCard } from "@mobile/features/meishi/sync";
import { useMeishiImageShare } from "@mobile/features/meishi/imageShare";
import { useMeishiPrintExport } from "@mobile/features/meishi/printExport";
import { usePublicMeishiSnapshot } from "@mobile/features/meishi/publicSnapshot/usePublicMeishiSnapshot";
import { loadMeishiLibrary } from "@mobile/features/meishi/storage";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import { useAnalysis } from "@mobile/features/analysis/useAnalysis";
import { toMeishiAnalysis } from "@mobile/features/meishi/analysisBadge";
import { useFavoriteIdsQuery } from "@mobile/features/favorites/useFavorites";
import {
  pickMeishiImage,
  useMeishiAssetUpload,
} from "@mobile/features/meishi/useMeishiAssetUpload";
import { useProfile } from "@mobile/features/me/useProfile";
import { useWatchHistoryIndex } from "@mobile/features/watch-history/useWatchHistory";
import { useThemeColors } from "@mobile/lib/theme";
import type { ThemeColors } from "@mobile/lib/theme";
import type {
  MeishiElement,
  MeishiElementType,
  MeishiRenderContext,
} from "@mobile/features/meishi/types";

export type MeishiEditScreenParams = { id?: string; create?: string };

function documentTarget(params: MeishiEditScreenParams) {
  if (params.create === "1") return { fresh: true } as const;
  if (params.id) return { cardId: params.id };
  return undefined;
}

function useMeishiRenderContext() {
  const { data: profile } = useProfile();
  const { data: favorites } = useFavoriteIdsQuery();
  const { data: watchHistory } = useWatchHistoryIndex();
  const { data: achievements } = useAchievements();
  const { data: analysis } = useAnalysis();
  const context: MeishiRenderContext = {
    profile: {
      username: profile?.username,
      bio: profile?.bio,
      favoriteQuote: profile?.favoriteQuote,
      profileImageUrl: profile?.profileImageUrl,
      profileUrl: buildProfileUrl(profile?.id),
    },
    ...buildMeishiAnimeContext({
      favorites: favorites?.annictWorkIds.map((id) => ({
        hostedImageUrl: buildWorkImageUrl(id),
      })),
      watchHistory: watchHistory?.items.map((item) => ({
        hostedImageUrl: buildWorkImageUrl(item.annictWorkId),
        state: item.state,
      })),
    }),
    achievements: achievements?.achievements,
    analysis: toMeishiAnalysis(analysis?.analysis),
  };
  return { context };
}

function useSaveFeedback() {
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const show = (message: string) => {
    setVisible(true);
    AccessibilityInfo.announceForAccessibility(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setVisible(false), 4000);
  };
  return { visible, show };
}

export function MeishiEditScreen({
  params,
}: {
  params: MeishiEditScreenParams;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const { height: windowHeight } = useWindowDimensions();
  const { context } = useMeishiRenderContext();
  const editor = useMeishiDocument(documentTarget(params));
  const { doc, loaded, setDocFromTemplate, addElement, updateElement } = editor;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addSheet, setAddSheet] = useState(false);
  const {
    animePickerTarget,
    setAnimePickerTarget,
    pickUploadImage,
    pickAnimeImage,
  } = useMeishiImageElements({ addElement, updateElement, setSelectedId });
  // 追加シートの退場中に AnimeImagePicker（Modal）を出すと iOS で表示が
  // 競合して画面が操作不能になるため、シートが閉じ切ってから開く。
  const animePickerPending = useRef(false);
  const [textSheet, setTextSheet] = useState(false);
  const [templatePicker, setTemplatePicker] = useState(false);
  const [initialTemplateShown, setInitialTemplateShown] = useState(false);
  const saveFeedback = useSaveFeedback();

  if (loaded && !doc && !initialTemplateShown) {
    setInitialTemplateShown(true);
    setTemplatePicker(true);
  }

  const {
    shareImage: shareMeishiImage,
    snapshotElement: meishiSnapshotElement,
  } = useMeishiImageShare({ document: doc, context });
  const { publish: publishSnapshot, snapshotElement: publicSnapshotElement } =
    usePublicMeishiSnapshot(doc, context);
  const {
    exportPrintImages,
    isExporting: isPrintExporting,
    snapshotElement: printSnapshotElement,
  } = useMeishiPrintExport({ document: doc, context });

  const selected = doc?.elements.find((e) => e.id === selectedId) ?? null;
  const inspectorHeight = getInspectorHeight(windowHeight);

  if (!loaded) {
    return (
      <SafeAreaView
        style={[styles.center, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator color={colors.primaryText} />
      </SafeAreaView>
    );
  }

  const handleTemplatePick = (id: string) => {
    const template = getTemplate(id);
    if (!template) return;
    setDocFromTemplate(template.build());
    setTemplatePicker(false);
    setSelectedId(null);
  };

  const handleAddElement = async (type: MeishiElementType) => {
    setAddSheet(false);
    if (type === "image") {
      await pickUploadImage("new");
      return;
    }
    const el = makeDefaultElement(type);
    addElement(el);
    setSelectedId(el.id);
  };

  const handleAddAvatar = () => {
    setAddSheet(false);
    const base = makeDefaultElement("image");
    if (base.type !== "image") return;
    const el: MeishiElement = {
      ...base,
      source: "avatar",
      shape: "circle",
      uri: "",
    };
    addElement(el);
    setSelectedId(el.id);
  };

  const finishSaveSuccess = (savedId: string | null) => {
    void loadMeishiLibrary()
      .then((library) => {
        if (savedId && savedId === library?.defaultCardId)
          return publishSnapshot();
      })
      .catch((error: unknown) =>
        console.warn("Public meishi snapshot upload failed", error),
      );
    haptics.success();
    saveFeedback.show(t("名刺を保存しました"));
  };

  const showLimitAlert = () => {
    haptics.warning();
    alert(
      t("名刺を保存できませんでした"),
      t("名刺は最大 {{max}} 枚まで作成できます", { max: MEISHI_MAX_CARDS }),
      { okLabel: "OK" },
    );
  };

  const showTooLargeAlert = () => {
    haptics.warning();
    alert(
      t("名刺を保存できませんでした"),
      t("名刺のデータサイズが大きすぎます"),
      { okLabel: "OK" },
    );
  };

  const promptConflictDialog = (
    conflictCardId: string,
    serverCard: ServerMeishiCard | null,
  ) => {
    haptics.warning();
    const message = serverCard
      ? t(
          "別の端末で保存された内容と競合しています。この端末の内容で上書きしますか？",
        )
      : t(
          "この名刺は別の端末で削除されています。この端末の内容で保存し直しますか？",
        );
    confirm(
      t("名刺が別の端末で更新されています"),
      message,
      () => {
        void editor
          .overwriteAfterConflict(conflictCardId, serverCard)
          .then((outcome) => {
            if (outcome.status === "conflict") {
              promptConflictDialog(conflictCardId, outcome.serverCard);
            } else if (outcome.status === "limit_exceeded") {
              showLimitAlert();
            } else if (outcome.status === "too_large") {
              showTooLargeAlert();
            } else {
              finishSaveSuccess(conflictCardId);
            }
          })
          .catch(() => {
            haptics.warning();
            alert(
              t("名刺を保存できませんでした"),
              t("処理に失敗しました。もう一度お試しください"),
              { okLabel: "OK" },
            );
          });
      },
      {
        confirmLabel: t("上書きする"),
        cancelLabel: t("最新を読み込む"),
        onCancel: () => {
          void editor
            .loadServerVersionAfterConflict(conflictCardId, serverCard)
            .then(() => {
              setSelectedId(null);
              if (serverCard) {
                alert(
                  t("最新の名刺を読み込みました"),
                  t("サーバに保存されている最新の内容に置き換えました"),
                  { okLabel: "OK" },
                );
              } else {
                handleBack();
              }
            });
        },
      },
    );
  };

  const onSave = async () => {
    trackEvent("meishi_save");
    let saveResult: SaveDocumentResult;
    try {
      saveResult = await editor.saveDocument();
    } catch {
      haptics.warning();
      alert(
        t("名刺を保存できませんでした"),
        t("処理に失敗しました。もう一度お試しください"),
        {
          okLabel: "OK",
        },
      );
      return;
    }
    if (saveResult?.status === "conflict") {
      promptConflictDialog(saveResult.cardId, saveResult.serverCard);
      return;
    }
    if (saveResult?.status === "limit_exceeded") {
      showLimitAlert();
      return;
    }
    if (saveResult?.status === "too_large") {
      showTooLargeAlert();
      return;
    }
    finishSaveSuccess(saveResult?.cardId ?? null);
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/(tabs)/card");
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top", "bottom", "left", "right"]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <EditorHeader
        onBack={handleBack}
        onUndo={editor.undo}
        onRedo={editor.redo}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        onSave={onSave}
      />

      <EditorSubHeader
        onOpenTemplates={() => setTemplatePicker(true)}
        onExportPrint={() => void exportPrintImages()}
        printDisabled={!doc || isPrintExporting}
      />

      <View style={styles.editorBody} testID="meishi-editor-body">
        <EditorCanvasArea
          editor={editor}
          context={context}
          selectedId={selectedId}
          onSelect={setSelectedId}
          inspectorHeight={inspectorHeight}
        />

        <EditorInspector
          editor={editor}
          selected={selected}
          context={context}
          height={inspectorHeight}
          onSelect={setSelectedId}
          onOpenTextEdit={() => setTextSheet(true)}
          onOpenAddSheet={() => {
            animePickerPending.current = false;
            setAddSheet(true);
          }}
          onReplaceImage={(id, kind) => {
            if (kind === "anime") {
              setAnimePickerTarget(id);
            } else {
              void pickUploadImage(id);
            }
          }}
        />

        <AddElementSheet
          visible={addSheet}
          onClose={() => setAddSheet(false)}
          onClosed={() => {
            if (!animePickerPending.current) return;
            animePickerPending.current = false;
            setAnimePickerTarget("new");
          }}
          onPick={handleAddElement}
          onPickAvatarImage={handleAddAvatar}
          onPickAnimeImage={() => {
            animePickerPending.current = true;
            setAddSheet(false);
          }}
        />
      </View>

      {animePickerTarget !== null ? (
        <AnimeImagePicker
          visible
          onClose={() => setAnimePickerTarget(null)}
          onPick={pickAnimeImage}
        />
      ) : null}

      <TemplatePicker
        visible={templatePicker}
        title={t("テンプレートを選ぶ")}
        onClose={() => {
          setTemplatePicker(false);
          if (!doc) {
            setDocFromTemplate(MEISHI_TEMPLATES[0]!.build());
          }
        }}
        onPick={handleTemplatePick}
        warningMessage={doc ? t("現在の編集内容は上書きされます") : undefined}
      />

      <SelectedTextEditSheet
        selected={selected}
        visible={textSheet}
        onClose={() => setTextSheet(false)}
        updateElement={updateElement}
      />

      <SaveFeedback
        visible={saveFeedback.visible}
        onShare={() => void shareMeishiImage()}
      />

      {meishiSnapshotElement}
      {publicSnapshotElement}
      {printSnapshotElement}
    </SafeAreaView>
  );
}

function EditorHeader({
  onBack,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onSave,
}: {
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const styles = createStyles(colors);
  return (
    <View style={styles.header}>
      <BackButton onPress={onBack} accessibilityLabel={t("戻る")} />
      <Text style={styles.headerTitle}>{t("名刺エディタ")}</Text>
      <View style={{ flexDirection: "row", gap: 4 }}>
        <Pressable
          onPress={onUndo}
          disabled={!canUndo}
          style={[styles.headerBtn, !canUndo && { opacity: 0.3 }]}
          accessibilityRole="button"
          accessibilityLabel={t("元に戻す")}
        >
          <Text style={styles.headerBtnText}>↶</Text>
        </Pressable>
        <Pressable
          onPress={onRedo}
          disabled={!canRedo}
          style={[styles.headerBtn, !canRedo && { opacity: 0.3 }]}
          accessibilityRole="button"
          accessibilityLabel={t("やり直し")}
        >
          <Text style={styles.headerBtnText}>↷</Text>
        </Pressable>
        <Pressable
          onPress={onSave}
          style={[styles.headerBtn, styles.saveBtn]}
          accessibilityRole="button"
          accessibilityLabel={t("保存")}
        >
          <Text style={[styles.headerBtnText, { color: colors.onPrimary }]}>
            {t("保存")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function EditorSubHeader({
  onOpenTemplates,
  onExportPrint,
  printDisabled,
}: {
  onOpenTemplates: () => void;
  onExportPrint: () => void;
  printDisabled: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = createStyles(colors);
  return (
    <View style={styles.subHeader}>
      <Pressable
        onPress={onOpenTemplates}
        style={styles.subBtn}
        accessibilityRole="button"
        accessibilityLabel={t("テンプレートを選ぶ")}
      >
        <View style={styles.subBtnContent}>
          <Ionicons name="albums-outline" size={13} color={colors.text} />
          <Text style={styles.subBtnText}>{t("テンプレ")}</Text>
        </View>
      </Pressable>
      <Pressable
        onPress={() => {
          router.dismissTo("/meishi");
        }}
        style={styles.subBtn}
        accessibilityRole="button"
        accessibilityLabel={t("名刺一覧を開く")}
      >
        <View style={styles.subBtnContent}>
          <Ionicons name="layers-outline" size={13} color={colors.text} />
          <Text style={styles.subBtnText}>{t("名刺一覧")}</Text>
        </View>
      </Pressable>
      <Pressable
        onPress={onExportPrint}
        disabled={printDisabled}
        style={[styles.subBtn, printDisabled && { opacity: 0.5 }]}
        accessibilityRole="button"
        accessibilityLabel={t("印刷用に書き出す")}
        testID="meishi-print-export"
      >
        <View style={styles.subBtnContent}>
          <Ionicons name="print-outline" size={13} color={colors.text} />
          <Text style={styles.subBtnText}>{t("印刷用")}</Text>
        </View>
      </Pressable>
    </View>
  );
}

function EditorCanvasArea({
  editor,
  context,
  selectedId,
  onSelect,
  inspectorHeight,
}: {
  editor: UseMeishiDocument;
  context: MeishiRenderContext;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  inspectorHeight: number;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const { doc, beginGesture, setElementTransformLive } = editor;
  const [canvasAreaSize, setCanvasAreaSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // 名刺の外側（灰色の領域）のタップでも要素選択を解除する（issue #494）。
  // Pressable ではなく Tap ジェスチャにする: 要素側は RNGH ジェスチャで
  // RN のレスポンダを取らないため、Pressable だと要素タップでも発火して
  // 選択が即座に解除されてしまう。Tap ジェスチャなら子側のジェスチャが
  // 優先され、ドラッグ・リサイズ中は Tap が成立しないので誤解除しない。
  // GestureDetector へ渡すため参照を固定する。
  const tapCanvasBackdrop = useMemo(
    () =>
      Gesture.Tap()
        .withTestId("meishi-canvas-backdrop-tap")
        .onEnd(() => scheduleOnRN(onSelect, null)),
    [onSelect],
  );

  const gestureActiveRef = useMeishiGestureFlag();
  const onTransform = useCallback(
    (id: string, transform: MeishiElement["transform"]) => {
      if (!gestureActiveRef.current) {
        gestureActiveRef.current = true;
        beginGesture();
      }
      setElementTransformLive(id, transform);
    },
    [beginGesture, setElementTransformLive, gestureActiveRef],
  );
  const onCommit = useCallback(() => {
    gestureActiveRef.current = false;
  }, [gestureActiveRef]);

  return (
    <GestureDetector gesture={tapCanvasBackdrop}>
      <View
        testID="meishi-canvas-area"
        style={[styles.canvasArea, { paddingBottom: inspectorHeight + 12 }]}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setCanvasAreaSize((previous) =>
            previous?.width === width && previous.height === height
              ? previous
              : { width, height },
          );
        }}
      >
        {/* Tap ジェスチャはスクリーンリーダーから実行できないため、
            選択中だけアクセシブルな解除導線を置く */}
        {selectedId ? (
          <Pressable
            style={styles.visuallyHidden}
            accessibilityLabel={t("要素の選択を解除")}
            accessibilityRole="button"
            onPress={() => onSelect(null)}
          />
        ) : null}
        <View
          testID="meishi-canvas-wrapper"
          style={[
            styles.canvasWrapper,
            doc && canvasAreaSize
              ? {
                  width: getFittedCanvasWidth(
                    canvasAreaSize.width,
                    canvasAreaSize.height,
                    inspectorHeight,
                    doc.canvas.aspectRatio,
                  ),
                }
              : null,
          ]}
        >
          {doc ? (
            <EditorCanvas
              document={doc}
              context={context}
              selectedId={selectedId}
              onSelect={onSelect}
              onTransform={onTransform}
              onCommit={onCommit}
            />
          ) : (
            <View style={{ alignItems: "center", padding: 24 }}>
              <Text style={{ color: colors.textMuted }}>
                {t("テンプレートを選んでください")}
              </Text>
            </View>
          )}
        </View>
      </View>
    </GestureDetector>
  );
}

function EditorInspector({
  editor,
  selected,
  context,
  height,
  onSelect,
  onOpenTextEdit,
  onOpenAddSheet,
  onReplaceImage,
}: {
  editor: UseMeishiDocument;
  selected: MeishiElement | null;
  context: MeishiRenderContext;
  height: number;
  onSelect: (id: string | null) => void;
  onOpenTextEdit: () => void;
  onOpenAddSheet: () => void;
  onReplaceImage: (id: string, kind: "anime" | "upload") => void;
}) {
  const { t } = useTranslation();
  const styles = createStyles(useThemeColors());
  return (
    <View
      style={[selected ? styles.inspectorSlot : styles.addDockSlot, { height }]}
      pointerEvents="box-none"
    >
      {selected ? (
        <PropertyPanel
          element={selected}
          context={context}
          canvasAspectRatio={editor.doc?.canvas.aspectRatio}
          style={styles.propertyPanel}
          onChange={(patch) => editor.updateElement(selected.id, patch)}
          onOpenTextEdit={onOpenTextEdit}
          onDelete={() => {
            editor.removeElement(selected.id);
            onSelect(null);
          }}
          onDuplicate={() => {
            const nid = newId();
            editor.duplicateElement(selected.id, nid);
            onSelect(nid);
          }}
          onBringToFront={() => editor.bringToFront(selected.id)}
          onSendToBack={() => editor.sendToBack(selected.id)}
          onReplaceImage={(kind) => onReplaceImage(selected.id, kind)}
        />
      ) : (
        <View style={styles.bottomBar}>
          <Pressable
            onPress={onOpenAddSheet}
            style={styles.addBtn}
            accessibilityRole="button"
            accessibilityLabel={t("要素を追加")}
          >
            <Text style={styles.addBtnText}>{t("＋ 要素を追加")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function SelectedTextEditSheet({
  selected,
  visible,
  onClose,
  updateElement,
}: {
  selected: MeishiElement | null;
  visible: boolean;
  onClose: () => void;
  updateElement: UseMeishiDocument["updateElement"];
}) {
  if (selected?.type === "text") {
    return (
      <TextEditSheet
        visible={visible}
        initialValue={selected.text}
        onClose={onClose}
        onSubmit={(value) =>
          updateElement(selected.id, { text: value, source: "custom" })
        }
      />
    );
  }
  if (selected?.type === "qr" && selected.source === "custom") {
    return (
      <TextEditSheet
        visible={visible}
        initialValue={selected.data}
        onClose={onClose}
        onSubmit={(value) => updateElement(selected.id, { data: value })}
      />
    );
  }
  return null;
}

function SaveFeedback({
  visible,
  onShare,
}: {
  visible: boolean;
  onShare: () => void;
}) {
  const { t } = useTranslation();
  const styles = createStyles(useThemeColors());
  return (
    <View
      testID="meishi-save-feedback-layer"
      pointerEvents="box-none"
      style={styles.saveFeedbackLayer}
    >
      {visible ? (
        <View
          style={styles.saveFeedback}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.saveFeedbackText}>{t("名刺を保存しました")}</Text>
          <Pressable
            onPress={onShare}
            style={styles.saveFeedbackShareBtn}
            accessibilityRole="button"
            accessibilityLabel={t("画像で共有")}
            testID="meishi-save-share-image"
          >
            <Text style={styles.saveFeedbackShareText}>{t("画像で共有")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function useMeishiImageElements({
  addElement,
  updateElement,
  setSelectedId,
}: {
  addElement: UseMeishiDocument["addElement"];
  updateElement: UseMeishiDocument["updateElement"];
  setSelectedId: (id: string) => void;
}) {
  const { t } = useTranslation();
  const uploadMeishiAsset = useMeishiAssetUpload();
  const [animePickerTarget, setAnimePickerTarget] = useState<string | null>(
    null,
  );

  const applyImage = (
    target: string,
    uri: string,
    source: "anime" | "upload",
  ) => {
    if (target === "new") {
      const base = makeDefaultElement("image");
      if (base.type !== "image") return;
      const newEl: MeishiElement = { ...base, uri, source };
      addElement(newEl);
      setSelectedId(newEl.id);
    } else {
      updateElement(target, { uri, source });
    }
  };

  const pickUploadImage = async (target: string) => {
    try {
      const asset = await pickMeishiImage();
      if (!asset) return;
      const uploaded = await uploadMeishiAsset.mutateAsync(asset);
      applyImage(target, uploaded.url, "upload");
    } catch (error) {
      alert(
        t("画像を追加できませんでした"),
        error instanceof Error
          ? t(error.message, { defaultValue: error.message })
          : t("画像の追加に失敗しました"),
        { okLabel: "OK" },
      );
    }
  };

  const pickAnimeImage = (uri: string) => {
    const target = animePickerTarget;
    setAnimePickerTarget(null);
    if (target === null) return;
    applyImage(target, uri, "anime");
  };

  return {
    animePickerTarget,
    setAnimePickerTarget,
    pickUploadImage,
    pickAnimeImage,
  };
}

function useMeishiGestureFlag() {
  return useRef(false);
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    editorBody: {
      flex: 1,
      backgroundColor: colors.background,
      position: "relative",
    },
    canvasArea: {
      flex: 1,
      padding: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.canvasBackdrop,
    },
    visuallyHidden: {
      position: "absolute",
      top: 0,
      left: 0,
      width: 1,
      height: 1,
      opacity: 0,
    },
    canvasWrapper: {
      width: "100%",
      maxWidth: 560,
      alignSelf: "center",
      borderRadius: 12,
      boxShadow: "0px 6px 16px rgba(0, 0, 0, 0.15)",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: { fontSize: 14, fontWeight: "600", color: colors.text },
    headerBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
    },
    headerBtnText: { fontSize: 14, color: colors.text, fontWeight: "600" },
    saveBtn: { backgroundColor: colors.primary },
    subHeader: {
      flexDirection: "row",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderMuted,
    },
    subBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
      backgroundColor: colors.surfaceMuted,
    },
    subBtnContent: { flexDirection: "row", alignItems: "center", gap: 4 },
    subBtnText: { fontSize: 12, fontWeight: "600", color: colors.text },
    bottomBar: {
      padding: 12,
    },
    inspectorSlot: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.surface,
    },
    addDockSlot: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      justifyContent: "flex-end",
    },
    propertyPanel: {
      flex: 1,
    },
    addBtn: {
      paddingVertical: 14,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: "center",
    },
    addBtnText: { color: colors.onPrimary, fontWeight: "600", fontSize: 15 },
    saveFeedbackLayer: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      zIndex: 20,
      alignItems: "center",
    },
    saveFeedback: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginTop: 52,
      marginHorizontal: 16,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 8,
      backgroundColor: colors.successSoft,
      boxShadow: "0px 3px 10px rgba(0, 0, 0, 0.12)",
    },
    saveFeedbackText: {
      color: colors.successText,
      fontSize: 14,
      fontWeight: "600",
    },
    saveFeedbackShareBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.successText,
    },
    saveFeedbackShareText: {
      color: colors.successText,
      fontSize: 13,
      fontWeight: "600",
    },
  });
}
