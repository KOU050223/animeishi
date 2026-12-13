import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { alert, confirm } from "@mobile/lib/dialog";
import { useAuthenticatedImageSource } from "@mobile/lib/authenticatedImage";
import {
  useCreateExchangeRecord,
  useExchangeRecordsForFriend,
  useUpdateExchangeRecord,
  useDeleteExchangeRecord,
  type ExchangeRecordItem,
  type ExchangeRecordUpdate,
} from "@mobile/features/exchange-records/useExchangeRecords";
import { ExchangeRecordSheet } from "./ExchangeRecordSheet";

function formatMetAt(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(language, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function RecordSnapshotImage({ url, testID }: { url: string; testID: string }) {
  const source = useAuthenticatedImageSource(url);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  if (!source || failed) return null;
  return (
    <Image
      source={source}
      contentFit="cover"
      testID={testID}
      style={[
        styles.snapshot,
        aspectRatio ? { aspectRatio } : styles.snapshotLoading,
      ]}
      onLoad={(event) =>
        setAspectRatio(event.source.width / event.source.height)
      }
      onError={() => setFailed(true)}
    />
  );
}

export function ExchangeRecordSection({ uid }: { uid: string }) {
  const { t, i18n } = useTranslation();
  const records = useExchangeRecordsForFriend(uid);
  const create = useCreateExchangeRecord();
  const update = useUpdateExchangeRecord();
  const remove = useDeleteExchangeRecord();
  const [editing, setEditing] = useState<ExchangeRecordItem | null>(null);
  const [adding, setAdding] = useState(false);

  function onSubmitEdit(input: ExchangeRecordUpdate) {
    if (!editing) return;
    update.mutate(
      { recordId: editing.id, update: input },
      {
        onSuccess: () => setEditing(null),
        onError: () =>
          alert(
            t("交換記録を保存できませんでした"),
            t("交換記録の保存に失敗しました"),
            { okLabel: "OK" },
          ),
      },
    );
  }

  function onSubmitCreate(input: ExchangeRecordUpdate) {
    create.mutate(
      { friendId: uid, record: input },
      {
        onSuccess: () => setAdding(false),
        onError: () =>
          alert(
            t("交換記録を追加できませんでした"),
            t("交換記録の追加に失敗しました"),
            { okLabel: "OK" },
          ),
      },
    );
  }

  function confirmDelete(record: ExchangeRecordItem) {
    confirm(
      t("この記録を削除"),
      t("この交換記録を削除しますか？"),
      () => {
        void remove
          .mutateAsync(record.id)
          .catch(() =>
            alert(
              t("交換記録を削除できませんでした"),
              t("交換記録の削除に失敗しました"),
              { okLabel: "OK" },
            ),
          );
      },
      {
        confirmLabel: t("削除"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  }

  const list = records.data ?? [];
  if (records.isError) {
    return (
      <View className="mt-6 w-full self-start" testID="exchange-record-section">
        <Text className="text-sm font-semibold text-secondary">
          {t("出会いの記録")}
        </Text>
        <Text className="text-xs text-danger mt-1">
          {t("交換記録の取得に失敗しました")}
        </Text>
        <TouchableOpacity
          onPress={() => void records.refetch()}
          accessibilityRole="button"
          accessibilityLabel={t("交換記録を再読み込み")}
          className="mt-2 self-start rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5"
        >
          <Text className="text-xs text-secondary">{t("再試行")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View className="mt-6 w-full self-start" testID="exchange-record-section">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-sm font-semibold text-secondary">
          {t("出会いの記録")}
        </Text>
        <TouchableOpacity
          onPress={() => setAdding(true)}
          accessibilityRole="button"
          accessibilityLabel={t("会った記録を追加")}
          testID="exchange-record-add"
        >
          <Text className="text-xs font-medium text-primary-text">
            {t("+ 会った記録を追加")}
          </Text>
        </TouchableOpacity>
      </View>
      <Text className="text-xs text-muted mt-0.5">
        {t("自分の名刺帳にだけ残る記録です")}
      </Text>
      {list.map((record) => {
        const met = formatMetAt(record.metAt, i18n.language);
        const details = [record.placeName, record.eventName]
          .filter(Boolean)
          .join(" / ");
        return (
          <View
            key={record.id}
            className="mt-2 w-full rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-3"
            testID={`exchange-record-item-${record.id}`}
          >
            <TouchableOpacity
              onPress={() => setEditing(record)}
              accessibilityRole="button"
              accessibilityLabel={t("交換記録を編集")}
            >
              <Text className="text-sm text-secondary">{met}</Text>
              <Text className="text-xs text-muted mt-0.5">
                {details || t("場所・イベントを追加する")}
              </Text>
            </TouchableOpacity>
            {record.cardSnapshotUrl ? (
              <View className="mt-2">
                <RecordSnapshotImage
                  url={record.cardSnapshotUrl}
                  testID={`exchange-record-snapshot-${record.id}`}
                />
              </View>
            ) : null}
            <TouchableOpacity
              onPress={() => confirmDelete(record)}
              accessibilityRole="button"
              accessibilityLabel={t("この記録を削除")}
              className="mt-2 self-start"
            >
              <Text className="text-xs text-danger">{t("削除")}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
      {editing ? (
        <ExchangeRecordSheet
          visible
          initialPlaceName={editing.placeName}
          initialEventName={editing.eventName}
          saving={update.isPending}
          onClose={() => setEditing(null)}
          onSubmit={onSubmitEdit}
        />
      ) : null}
      {adding ? (
        <ExchangeRecordSheet
          visible
          initialPlaceName={null}
          initialEventName={null}
          saving={create.isPending}
          onClose={() => setAdding(false)}
          onSubmit={onSubmitCreate}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  snapshot: {
    width: "100%",
    borderRadius: 8,
    overflow: "hidden",
  },
  snapshotLoading: { height: 0 },
});
