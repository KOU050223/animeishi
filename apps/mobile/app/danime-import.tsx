import { Redirect } from "expo-router";

export default function DanimeImportFallback() {
  return <Redirect href="/(tabs)/library?section=history" />;
}
