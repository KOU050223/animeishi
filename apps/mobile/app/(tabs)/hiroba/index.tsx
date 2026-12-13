import { useLocalSearchParams } from "expo-router";
import {
  HirobaScreen,
  type HirobaScreenParams,
} from "@mobile/features/hiroba/screens/HirobaScreen";

export default function HirobaRoute() {
  const params = useLocalSearchParams<HirobaScreenParams>();
  return <HirobaScreen params={params} />;
}
