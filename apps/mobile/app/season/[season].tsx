import { useLocalSearchParams } from "expo-router";
import {
  PublicSeasonScreen,
  type PublicSeasonScreenParams,
} from "@mobile/features/works/screens/PublicSeasonScreen";

export default function PublicSeasonRoute() {
  const params = useLocalSearchParams<PublicSeasonScreenParams>();
  return <PublicSeasonScreen params={params} />;
}
