import { Redirect } from "expo-router";

export default function QrRedirect() {
  return <Redirect href="/(tabs)/social?section=qr" />;
}
