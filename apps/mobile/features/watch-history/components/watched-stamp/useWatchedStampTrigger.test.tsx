import { renderHook } from "@testing-library/react-native";
import type { SaveFeedbackState } from "@mobile/features/watch-history/useWorkStatus";
import type { WatchState } from "@mobile/features/watch-history/watchStatusLabels";
import { useWatchedStampTrigger } from "./useWatchedStampTrigger";

type Props = {
  currentState: WatchState | null;
  feedback: SaveFeedbackState | null;
};

const renderTrigger = (initialProps: Props) =>
  renderHook<ReturnType<typeof useWatchedStampTrigger>, Props>(
    ({ currentState, feedback }) =>
      useWatchedStampTrigger({ currentState, feedback }),
    { initialProps },
  );

describe("useWatchedStampTrigger", () => {
  it("視聴済を選んだ保存が成功したときだけ回数を進める", async () => {
    const { result, rerender } = await renderTrigger({
      currentState: "WATCHING",
      feedback: null,
    });

    result.current.markStatusSelection("WATCHED", "WATCHING");
    await rerender({ currentState: "WATCHED", feedback: "saving" });
    expect(result.current.trigger).toBe(0);

    await rerender({ currentState: "WATCHED", feedback: "saved" });
    expect(result.current.trigger).toBe(1);
  });

  it("選択を伴わず視聴済の保存成功になっても回数を進めない", async () => {
    const { result, rerender } = await renderTrigger({
      currentState: "WATCHING",
      feedback: null,
    });

    await rerender({ currentState: "WATCHED", feedback: "saving" });
    await rerender({ currentState: "WATCHED", feedback: "saved" });

    expect(result.current.trigger).toBe(0);
  });

  it("視聴済以外を選んだ保存成功では回数を進めない", async () => {
    const { result, rerender } = await renderTrigger({
      currentState: "WATCHED",
      feedback: null,
    });

    result.current.markStatusSelection("WATCHING", "WATCHED");
    await rerender({ currentState: "WATCHING", feedback: "saving" });
    await rerender({ currentState: "WATCHING", feedback: "saved" });

    expect(result.current.trigger).toBe(0);
  });

  it("保存失敗では回数を進めず、次の視聴済保存では再度進める", async () => {
    const { result, rerender } = await renderTrigger({
      currentState: "WATCHING",
      feedback: null,
    });

    result.current.markStatusSelection("WATCHED", "WATCHING");
    await rerender({ currentState: "WATCHED", feedback: "saving" });
    await rerender({ currentState: "WATCHING", feedback: "error" });
    expect(result.current.trigger).toBe(0);

    result.current.markStatusSelection("WATCHED", "WATCHING");
    await rerender({ currentState: "WATCHED", feedback: "saving" });
    await rerender({ currentState: "WATCHED", feedback: "saved" });
    expect(result.current.trigger).toBe(1);
  });

  it("選ぶ前から視聴済なら視聴済の保存成功でも回数を進めない", async () => {
    const { result, rerender } = await renderTrigger({
      currentState: "WATCHED",
      feedback: null,
    });

    result.current.markStatusSelection("WATCHED", "WATCHED");
    await rerender({ currentState: "WATCHED", feedback: "saving" });
    await rerender({ currentState: "WATCHED", feedback: "saved" });

    expect(result.current.trigger).toBe(0);
  });

  it("最初から saved の状態を引き継いでも再生しない", async () => {
    const { result } = await renderTrigger({
      currentState: "WATCHED",
      feedback: "saved",
    });

    expect(result.current.trigger).toBe(0);
  });
});
