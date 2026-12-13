import { useEffect, useState } from "react";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  FlatList,
  StyleSheet,
} from "react-native";
import { useFriendWatchStories } from "@mobile/features/feed/useFriendWatchStories";
import type { FriendWatchStory } from "@mobile/features/feed/useFriendWatchStories";
import {
  isFriendUnread,
  loadStorySeenMap,
  markStorySeen,
} from "@mobile/features/feed/friendStorySeen";
import type { StorySeenMap } from "@mobile/features/feed/friendStorySeen";
import { useThemeColors } from "@mobile/lib/theme";
import { FriendStoryViewer } from "@mobile/features/feed/components/FriendStoryViewer";
import { useRefetchOnRefocus } from "@mobile/lib/useRefetchOnRefocus";

export function FriendStoryRail() {
  const { userId } = useAuth();
  const { data, refetch } = useFriendWatchStories();
  const [seenMap, setSeenMap] = useState<StorySeenMap>({});
  const [viewing, setViewing] = useState<FriendWatchStory | null>(null);
  useRefetchOnRefocus(() => {
    void refetch();
  });

  useEffect(() => {
    if (!userId) return;
    void loadStorySeenMap(userId).then(setSeenMap);
  }, [userId]);

  const friends = data?.friends ?? [];
  if (friends.length === 0) return null;

  const openFriend = (friend: FriendWatchStory) => {
    setViewing(friend);
    if (!userId) return;
    const latestId = Math.max(...friend.items.map((item) => item.id));
    void markStorySeen(userId, friend.actor.userId, latestId).then(setSeenMap);
  };

  return (
    <View className="mt-3" testID="friend-story-rail">
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-3 px-1"
        data={friends}
        keyExtractor={(friend) => friend.actor.userId}
        extraData={seenMap}
        renderItem={({ item: friend }) => (
          <StoryRing
            friend={friend}
            unread={isFriendUnread(friend, seenMap)}
            onPress={() => openFriend(friend)}
          />
        )}
      />
      {viewing && (
        <FriendStoryViewer friend={viewing} onClose={() => setViewing(null)} />
      )}
    </View>
  );
}

function StoryRing({
  friend,
  unread,
  onPress,
}: {
  friend: FriendWatchStory;
  unread: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      className="w-16 items-center"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("{{username}}の視聴ストーリー", {
        username: friend.actor.username,
      })}
      testID={`story-ring-${unread ? "unread" : "read"}-${friend.actor.userId}`}
    >
      <View
        style={[
          styles.ring,
          { borderColor: unread ? colors.primaryBorder : colors.border },
        ]}
      >
        {friend.actor.profileImageUrl ? (
          <Image
            source={{ uri: friend.actor.profileImageUrl }}
            style={styles.avatar}
            className="bg-slate-200 dark:bg-slate-700"
            resizeMode="cover"
          />
        ) : (
          <View
            style={styles.avatar}
            className="items-center justify-center bg-indigo-100 dark:bg-indigo-900"
          >
            <Text className="font-semibold text-indigo-700 dark:text-indigo-300">
              {friend.actor.username.charAt(0)}
            </Text>
          </View>
        )}
      </View>
      <Text className="mt-1 text-xs text-muted" numberOfLines={1}>
        {friend.actor.username}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  ring: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
});
