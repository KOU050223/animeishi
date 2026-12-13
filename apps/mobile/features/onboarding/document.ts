import { newId } from "@mobile/features/meishi/defaults";
import type { MeishiTemplate } from "@mobile/features/meishi/templates";
import type {
  AnimeCollageElement,
  MeishiDocument,
} from "@mobile/features/meishi/types";

function favoritesCollageElement(): AnimeCollageElement {
  return {
    id: newId(),
    type: "animeCollage",
    transform: { x: 0.05, y: 0.76, width: 0.55, height: 0.2, rotation: 0 },
    cols: 3,
    rows: 1,
    sortBy: "recent",
    limit: 3,
    gap: 0.01,
    listSource: "favorites",
  };
}

export function buildOnboardingDocument(
  template: MeishiTemplate,
): MeishiDocument {
  const doc = template.build();
  return {
    ...doc,
    elements: [...doc.elements, favoritesCollageElement()],
  };
}
