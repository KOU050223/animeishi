import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { MeishiCompletionCard } from "@mobile/features/meishi/components/MeishiCompletionCard";
import type { MeishiCompletion } from "@mobile/features/meishi/useMeishiCompletion";

let mockCompletion: MeishiCompletion;
const mockReload = jest.fn();
const mockPush = jest.fn();

jest.mock("@mobile/features/meishi/useMeishiCompletion", () => ({
  useMeishiCompletion: () => mockCompletion,
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const ActualReact = require("react");
    ActualReact.useEffect(effect, [effect]);
  },
}));

function completion(
  missing: MeishiCompletion["missing"],
  overrides: Partial<MeishiCompletion> = {},
): MeishiCompletion {
  return {
    missing,
    isComplete: missing.length === 0,
    isLoading: false,
    isError: false,
    document: null,
    reload: mockReload,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCompletion = completion([
    "avatar",
    "displayName",
    "favorites",
    "template",
  ]);
});

describe("MeishiCompletionCard", () => {
  it("未達の残り項目数を 1 行カードで表示する", async () => {
    mockCompletion = completion(["displayName", "favorites"]);
    await render(<MeishiCompletionCard />);
    expect(screen.getByText("名刺の完成まであと 2 項目")).toBeTruthy();
  });

  it("残り 1 項目のときも残り件数を表示する", async () => {
    mockCompletion = completion(["template"]);
    await render(<MeishiCompletionCard />);
    expect(screen.getByText("名刺の完成まであと 1 項目")).toBeTruthy();
  });

  it("カードをタップするとシートが開き、未達項目から該当画面へ遷移する", async () => {
    await render(<MeishiCompletionCard />);

    await fireEvent.press(screen.getByTestId("meishi-completion-card"));
    await fireEvent.press(screen.getByTestId("meishi-completion-step-avatar"));
    expect(mockPush).toHaveBeenCalledWith("/profile-edit");

    await fireEvent.press(screen.getByTestId("meishi-completion-card"));
    await fireEvent.press(
      screen.getByTestId("meishi-completion-step-favorites"),
    );
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/library?section=anime");

    await fireEvent.press(screen.getByTestId("meishi-completion-card"));
    await fireEvent.press(
      screen.getByTestId("meishi-completion-step-template"),
    );
    expect(mockPush).toHaveBeenCalledWith("/meishi/edit");
  });

  it("達成済みの項目はシート内で完了表示となりタップ導線を出さない", async () => {
    mockCompletion = completion(["template"]);
    await render(<MeishiCompletionCard />);

    await fireEvent.press(screen.getByTestId("meishi-completion-card"));

    for (const step of ["avatar", "displayName", "favorites"]) {
      expect(
        screen.getByTestId(`meishi-completion-step-done-${step}`),
      ).toBeTruthy();
      expect(screen.queryByTestId(`meishi-completion-step-${step}`)).toBeNull();
    }
    expect(
      screen.queryByTestId("meishi-completion-step-done-template"),
    ).toBeNull();
    expect(screen.getByTestId("meishi-completion-step-template")).toBeTruthy();
  });

  it("4 点すべて満たしたらカードを出さない", async () => {
    mockCompletion = completion([]);
    await render(<MeishiCompletionCard />);
    expect(screen.queryByTestId("meishi-completion-card")).toBeNull();
  });

  it("判定データの読み込み中はカードを出さない", async () => {
    mockCompletion = completion(["avatar"], { isLoading: true });
    await render(<MeishiCompletionCard />);
    expect(screen.queryByTestId("meishi-completion-card")).toBeNull();
  });

  it("プロフィール・推しの取得失敗時は未達と誤判定せずカードを出さない", async () => {
    mockCompletion = completion(["avatar", "displayName", "favorites"], {
      isError: true,
    });
    await render(<MeishiCompletionCard />);
    expect(screen.queryByTestId("meishi-completion-card")).toBeNull();
  });
});
