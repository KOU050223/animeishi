import { Redirect } from "expo-router";

export default function FriendsRedirect() {
  return <Redirect href="/(tabs)/card?section=friends&requests=open" />;
}
