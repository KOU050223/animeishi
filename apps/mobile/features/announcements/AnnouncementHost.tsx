import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useForceUpdateRequired } from "@mobile/features/force-update";
import { localizeAnnouncement } from "./selection";
import type { Announcement } from "./types";
import { useAnnouncementQueue } from "./useAnnouncementQueue";

export function AnnouncementHost() {
  const { current, dismiss } = useAnnouncementQueue();
  const forceUpdateRequired = useForceUpdateRequired();
  if (!current || forceUpdateRequired) return null;
  return (
    <AnnouncementModal
      key={current.id}
      announcement={current}
      onClose={dismiss}
    />
  );
}

function AnnouncementModal({
  announcement,
  onClose,
}: {
  announcement: Announcement;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { title, body } = localizeAnnouncement(announcement, i18n.language);
  const { linkUrl } = announcement;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View
          className="max-h-[80%] w-full max-w-sm rounded-2xl bg-white p-6 dark:bg-slate-800"
          accessibilityViewIsModal
          testID="announcement-modal"
        >
          <Text className="text-xs font-semibold text-primary-text">
            {t("お知らせ")}
          </Text>
          <Text className="mt-1 text-lg font-bold text-foreground">
            {title}
          </Text>
          <ScrollView className="mt-3">
            <Text selectable className="text-sm leading-6 text-secondary">
              {body}
            </Text>
          </ScrollView>
          {linkUrl ? (
            <Pressable
              onPress={() => {
                void Linking.openURL(linkUrl);
                onClose();
              }}
              className="mt-4 items-center rounded-lg bg-indigo-600 px-4 py-2.5"
              accessibilityRole="link"
              accessibilityLabel={t("詳しく見る")}
              testID="announcement-open-link"
            >
              <Text className="text-sm font-semibold text-white">
                {t("詳しく見る")}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={onClose}
            className="mt-2 items-center rounded-lg px-4 py-2.5"
            accessibilityRole="button"
            accessibilityLabel={t("閉じる")}
            testID="announcement-close"
          >
            <Text className="text-sm font-semibold text-secondary">
              {t("閉じる")}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
