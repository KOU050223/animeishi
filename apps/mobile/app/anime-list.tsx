import { Redirect } from "expo-router";

export default function AnimeListRedirect() {
  return <Redirect href="/(tabs)/library?section=anime" />;
}
