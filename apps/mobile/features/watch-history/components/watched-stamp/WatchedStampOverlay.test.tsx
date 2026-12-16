import { act, render, screen } from "@testing-library/react-native";
import * as Reanimated from "react-native-reanimated";
import { stampImpact } from "./stampImpact";
import { WatchedStampOverlay } from "./WatchedStampOverlay";

jest.mock("./stampImpact", () => ({ stampImpact: jest.fn() }));

const stampImpactMock = jest.mocked(stampImpact);

describe("WatchedStampOverlay", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("接地のタイミングで触覚フィードバックを鳴らし、0.6 秒で消える", async () => {
    const onDone = jest.fn();
    await render(<WatchedStampOverlay testID="stamp" onDone={onDone} />);

    expect(screen.getByTestId("stamp")).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(89));
    expect(stampImpactMock).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(stampImpactMock).toHaveBeenCalledTimes(1);

    await act(async () => jest.advanceTimersByTime(509));
    expect(screen.getByTestId("stamp")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.queryByTestId("stamp")).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("通常時は 0.6 秒のタイミングアニメーションを使う", async () => {
    const withTiming = jest.spyOn(Reanimated, "withTiming");

    await render(<WatchedStampOverlay testID="stamp" />);

    expect(withTiming).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ duration: 600 }),
    );
  });

  it("reduce motion 設定時はアニメーションせず静止表示する", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    const withTiming = jest.spyOn(Reanimated, "withTiming");

    await render(<WatchedStampOverlay testID="stamp" />);

    expect(withTiming).not.toHaveBeenCalled();
    expect(stampImpactMock).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(0));
    expect(stampImpactMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("stamp")).toBeTruthy();
  });
});
