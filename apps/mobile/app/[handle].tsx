import { useLocalSearchParams } from "expo-router";
import { validateHandle } from "@animeishi/shared";
import {
  PublicProfileScreen,
  type PublicProfileScreenParams,
} from "@mobile/features/users/screens/PublicProfileScreen";

export default function HandleProfileRoute() {
  const params = useLocalSearchParams<PublicProfileScreenParams>();
  const handle = typeof params.handle === "string" ? params.handle : "";
  if (!validateHandle(handle).ok) {
    return <PublicProfileScreen params={{ uid: "" }} />;
  }
  return <PublicProfileScreen params={{ handle }} />;
}
