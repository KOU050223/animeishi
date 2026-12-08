import { Redirect } from "expo-router";

export default function WatchHistoryRedirect() {
  return <Redirect href="/(tabs)/library?section=history" />;
}
