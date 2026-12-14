import { useLocalSearchParams } from "expo-router";
import { SeasonBestScreen } from "@mobile/features/season-best/screens/SeasonBestScreen";

export default function SeasonBestRoute() {
  const { season } = useLocalSearchParams<{ season?: string }>();
  return <SeasonBestScreen season={season} />;
}
