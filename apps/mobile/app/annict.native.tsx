import { useEffect } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";

const RETURN_PATH = "/(tabs)/library?section=anime";

export default function AnnictCallbackScreen() {
  const router = useRouter();

  useEffect(() => {
    router.replace(RETURN_PATH);
  }, [router]);

  return <View className="flex-1 bg-white dark:bg-slate-900" />;
}
