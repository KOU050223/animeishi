import { useLocalSearchParams } from "expo-router";
import { PublicWorkListScreen } from "@mobile/features/work-lists/screens/PublicWorkListScreen";

export default function SharedWorkListRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <PublicWorkListScreen params={token !== undefined ? { token } : {}} />;
}
