import { TermsScreen } from "@mobile/features/legal/screens/TermsScreen";
import { publicMetadata } from "@mobile/lib/web/publicMetadata";

export function generateMetadata() {
  return publicMetadata(
    "/terms",
    "利用規約 - アニ名刺",
    "アニ名刺の利用規約。",
  );
}

export default function TermsRoute() {
  return <TermsScreen />;
}
