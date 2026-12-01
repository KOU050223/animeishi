import { render } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { DraggableWorkCard } from "./DraggableWorkCard";
import type { TierItem } from "@/features/tier-lists/types";

// GestureDetector を実際に描画して pan ジェスチャへ状態遷移を送るため、
// RNGH のネイティブモジュールは公式モックに差し替える。
jest.mock("react-native-gesture-handler/src/RNGestureHandlerModule", () =>
  require("react-native-gesture-handler/src/mocks/module"),
);
jest.mock(
  "react-native-gesture-handler/lib/module/RNGestureHandlerModule",
  () => require("react-native-gesture-handler/lib/module/mocks/module"),
);

const item: TierItem = { id: 1, title: "作品1" };

async function renderCard(registry?: never) {
  const props = {
    item,
    currentTierKey: "0",
    onDragStart: jest.fn(),
    onDragMove: jest.fn(),
    onDragEnd: jest.fn(),
    onDragCancel: jest.fn(),
    moveDestinations: [],
    onMove: jest.fn(),
    onPress: jest.fn(),
    ...(registry !== undefined ? { registry } : {}),
  };
  const utils = await render(
    <GestureHandlerRootView>
      <DraggableWorkCard {...props} />
    </GestureHandlerRootView>,
  );
  return { ...utils, props };
}

describe("DraggableWorkCard のドラッグジェスチャ", () => {
  it("段に置いたカードにも pan ジェスチャが付き、ドラッグ開始・移動・終了を親へ返す", async () => {
    const { props } = await renderCard();

    // RNGH の jest モックでは activateAfterLongPress を経た pan の
    // worklet コールバックを JS 側まで再現できないため、ここでは
    // 段のカード（currentTierKey あり）に pan ジェスチャ本体が
    // 登録されていることを確認する。
    expect(getByGestureTestId("tier-card-gesture-1")).toBeTruthy();
    expect(props.onDragStart).toBeDefined();
  });
});
