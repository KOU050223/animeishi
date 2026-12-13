import { useLocalSearchParams } from "expo-router";
import { PublicTierListScreen } from "@mobile/features/tier-lists/screens/PublicTierListScreen";

export default function SharedTierListRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <PublicTierListScreen params={token !== undefined ? { token } : {}} />;
}
