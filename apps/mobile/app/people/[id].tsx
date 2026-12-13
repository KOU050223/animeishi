import { useLocalSearchParams } from "expo-router";
import { CreditWorksScreen } from "@mobile/features/credits/screens/CreditWorksScreen";

export default function PersonWorksRoute() {
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  const annictId = Number(id);
  return (
    <CreditWorksScreen
      kind="person"
      annictId={
        Number.isSafeInteger(annictId) && annictId > 0 ? annictId : null
      }
      name={name ? name : null}
    />
  );
}
