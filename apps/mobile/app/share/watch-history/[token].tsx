import { useLocalSearchParams } from "expo-router";
import { SharedWatchHistoryScreen } from "@mobile/features/watch-history/screens/SharedWatchHistoryScreen";

export default function SharedWatchHistoryRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <SharedWatchHistoryScreen token={token ? token : null} />;
}
