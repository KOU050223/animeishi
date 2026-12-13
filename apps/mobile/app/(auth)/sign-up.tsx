import { useLocalSearchParams } from "expo-router";
import {
  SignUpScreen,
  type SignUpScreenParams,
} from "@mobile/features/auth/screens/SignUpScreen";

export default function SignUpRoute() {
  const params = useLocalSearchParams<SignUpScreenParams>();
  return <SignUpScreen params={params} />;
}
