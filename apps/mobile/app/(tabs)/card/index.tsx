import { useLocalSearchParams } from "expo-router";
import { MeishiTabScreen } from "@mobile/features/meishi/screens/MeishiTabScreen";

export default function CardRoute() {
  const params = useLocalSearchParams<{ section?: string }>();
  return <MeishiTabScreen params={params} />;
}
