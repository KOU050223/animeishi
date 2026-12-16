import { Redirect, useLocalSearchParams } from "expo-router";

export default function SocialRedirect() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  if (section === "qr") return <Redirect href="/qr-exchange" />;
  if (section === "friends") {
    return <Redirect href="/friends?requests=open" />;
  }
  if (section === "activity") return <Redirect href="/" />;
  return <Redirect href="/(tabs)/card" />;
}
