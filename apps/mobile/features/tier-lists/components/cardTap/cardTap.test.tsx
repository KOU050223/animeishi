import { act, renderHook } from "@testing-library/react-native";
import type { GestureResponderEvent } from "react-native";
import { useCardTapProps as useNativeCardTapProps } from "./cardTap.native";
import { useCardTapProps as useWebCardTapProps } from "./cardTap.web";
import type { TierItem } from "../../types";

const item: TierItem = { id: 1, title: "作品1" };

const touchEvent = (pageX: number, pageY: number) =>
  ({ nativeEvent: { pageX, pageY } }) as unknown as GestureResponderEvent;

describe("useCardTapProps (native)", () => {
  it("素早く小さい指離しはタップとして onPress を呼ぶ", async () => {
    const onPress = jest.fn();
    const { result } = await renderHook(() =>
      useNativeCardTapProps(onPress, item),
    );

    await act(async () => {
      result.current.onTouchStart?.(touchEvent(100, 200));
    });
    await act(async () => {
      result.current.onTouchEnd?.(touchEvent(103, 205));
    });

    expect(onPress).toHaveBeenCalledWith(item);
  });

  it("カードの上から盤面をスクロールしたとき（pageY が 10px 超動く）は onPress を呼ばない", async () => {
    const onPress = jest.fn();
    const { result } = await renderHook(() =>
      useNativeCardTapProps(onPress, item),
    );

    // カードの上に指を置いて、そのまま盤面ごと縦にスクロールした動き。
    // カードは指と一緒に動くためカード基準の座標では移動 0 に見えるが、
    // 画面基準では 10px を大きく超えて動いている。
    await act(async () => {
      result.current.onTouchStart?.(touchEvent(100, 500));
    });
    await act(async () => {
      result.current.onTouchEnd?.(touchEvent(100, 440));
    });

    expect(onPress).not.toHaveBeenCalled();
  });

  it("onTouchCancel で開始地点がリセットされ、後続の touchEnd だけでは開かない", async () => {
    const onPress = jest.fn();
    const { result } = await renderHook(() =>
      useNativeCardTapProps(onPress, item),
    );

    await act(async () => {
      result.current.onTouchStart?.(touchEvent(100, 200));
    });
    await act(async () => {
      result.current.onTouchCancel?.(touchEvent(100, 200));
    });
    await act(async () => {
      result.current.onTouchEnd?.(touchEvent(101, 201));
    });

    expect(onPress).not.toHaveBeenCalled();
  });

  it("onPress が無いボードでは props を返さない", async () => {
    const { result } = await renderHook(() =>
      useNativeCardTapProps(undefined, item),
    );
    expect(result.current).toEqual({});
  });
});

const mouseEvent = (clientX: number, clientY: number) =>
  ({ clientX, clientY }) as never;

describe("useCardTapProps (web)", () => {
  // web 実装は useRef を使うがフックとしての振る舞いは native と同じなので、
  // renderHook で呼び出す。
  it("小さい押し離しはクリックとして onPress を呼ぶ", async () => {
    const onPress = jest.fn();
    const { result } = await renderHook(() =>
      useWebCardTapProps(onPress, item),
    );

    await act(async () => {
      result.current.onMouseDown?.(mouseEvent(100, 200));
    });
    await act(async () => {
      result.current.onMouseUp?.(mouseEvent(102, 203));
    });

    expect(onPress).toHaveBeenCalledWith(item);
  });

  it("ドラッグ相当（10px 超動く）では onPress を呼ばない", async () => {
    const onPress = jest.fn();
    const { result } = await renderHook(() =>
      useWebCardTapProps(onPress, item),
    );

    await act(async () => {
      result.current.onMouseDown?.(mouseEvent(100, 200));
    });
    await act(async () => {
      result.current.onMouseUp?.(mouseEvent(150, 260));
    });

    expect(onPress).not.toHaveBeenCalled();
  });

  it("onPress が無いボードでは props を返さない", async () => {
    const { result } = await renderHook(() =>
      useWebCardTapProps(undefined, item),
    );
    expect(result.current).toEqual({});
  });
});
