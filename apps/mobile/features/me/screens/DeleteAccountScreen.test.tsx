import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import DeleteAccountScreen from "@mobile/app/delete-account";
import type { MeishiLibrary } from "@mobile/features/meishi/types";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockDeleteAccount = jest.fn();
const mockAlert = jest.fn();
const mockAnnictTokenRemove = jest.fn(async () => {});
const mockLoadMeishiLibrary = jest.fn(
  async (): Promise<MeishiLibrary | null> => null,
);
const mockClearMeishiDocument = jest.fn(async () => {});
const mockRefetchSummary = jest.fn();
let mockCanGoBack = true;
let mockSummary: {
  data: unknown;
  isLoading: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: any) => {
      const { Text } = require("react-native");
      return (
        <>
          {options?.headerLeft ? options.headerLeft({}) : null}
          {options?.title ? <Text>{options.title}</Text> : null}
        </>
      );
    },
  },
  useRouter: () => ({
    canGoBack: () => mockCanGoBack,
    back: mockBack,
    replace: mockReplace,
  }),
}));

jest.mock("@mobile/features/me/useProfile", () => ({
  useDeletionSummary: () => mockSummary,
  useDeleteAccount: () => ({
    mutateAsync: mockDeleteAccount,
    isPending: false,
  }),
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: (...args: unknown[]) => mockAlert(...args),
}));

jest.mock("@mobile/lib/annictToken/storage", () => ({
  annictTokenStorage: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => {}),
    remove: () => mockAnnictTokenRemove(),
  },
}));

jest.mock("@mobile/features/meishi/storage", () => ({
  loadMeishiLibrary: () => mockLoadMeishiLibrary(),
  clearMeishiDocument: () => mockClearMeishiDocument(),
}));

const SUMMARY_DATA = {
  watchHistories: 12,
  favorites: 3,
  friends: 2,
  tierLists: 1,
  workLists: 0,
};

beforeEach(() => {
  jest.clearAllMocks();
  resetAuth();
  loggedInUser();
  mockCanGoBack = true;
  mockDeleteAccount.mockResolvedValue(null);
  mockSummary = {
    data: SUMMARY_DATA,
    isLoading: false,
    isError: false,
    refetch: mockRefetchSummary,
  };
});

async function advanceToConfirm() {
  await fireEvent.press(screen.getByLabelText("スキップ"));
  await fireEvent.press(screen.getByLabelText("次へ"));
  await screen.findByText("最終確認");
}

describe("DeleteAccountScreen", () => {
  it("スキップ→件数表示→最終確認→削除で後片付けしてサインアウトする", async () => {
    const auth = loggedInUser();
    await render(<DeleteAccountScreen />);

    expect(
      screen.getByText("よろしければ、退会の理由を教えてください"),
    ).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("スキップ"));

    await screen.findByText("削除されるデータ");
    expect(screen.getByText("12 件")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("次へ"));
    await screen.findByText("最終確認");
    await fireEvent.press(screen.getByLabelText("削除する"));

    await waitFor(() => {
      expect(mockDeleteAccount).toHaveBeenCalledWith(undefined);
    });
    await waitFor(() => {
      expect(mockAnnictTokenRemove).toHaveBeenCalledTimes(1);
      expect(mockClearMeishiDocument).toHaveBeenCalledTimes(1);
      expect(auth.signOut).toHaveBeenCalledTimes(1);
    });
    expect(mockAlert).not.toHaveBeenCalled();
    await act(async () => {});
  });

  it("選択した理由と自由記述を useDeleteAccount に渡して削除する", async () => {
    await render(<DeleteAccountScreen />);

    await fireEvent.press(screen.getByLabelText("使い方が分からない"));
    await fireEvent.press(screen.getByLabelText("通知が多い"));
    await fireEvent.changeText(
      screen.getByLabelText("その他の理由を入力"),
      "UI が分かりづらかった",
    );
    await fireEvent.press(screen.getByLabelText("次へ"));
    await screen.findByText("削除されるデータ");
    await fireEvent.press(screen.getByLabelText("次へ"));
    await screen.findByText("最終確認");
    expect(mockDeleteAccount).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText("削除する"));

    await waitFor(() => {
      expect(mockDeleteAccount).toHaveBeenCalledWith({
        reasons: expect.arrayContaining([
          "hard_to_use",
          "too_many_notifications",
        ]),
        freeText: "UI が分かりづらかった",
      });
    });
    await act(async () => {});
  });

  it("理由なしの削除ではフィードバックなしで削除する", async () => {
    await render(<DeleteAccountScreen />);
    await advanceToConfirm();

    await fireEvent.press(screen.getByLabelText("削除する"));

    await waitFor(() => {
      expect(mockDeleteAccount).toHaveBeenCalledWith(undefined);
    });
    await act(async () => {});
  });

  it("名刺ドキュメントがあると件数表示に名刺が含まれる", async () => {
    mockSummary = {
      data: {
        watchHistories: 0,
        favorites: 0,
        friends: 0,
        tierLists: 0,
        workLists: 0,
      },
      isLoading: false,
      isError: false,
      refetch: mockRefetchSummary,
    };
    mockLoadMeishiLibrary.mockResolvedValueOnce({
      version: 1,
      defaultCardId: "card_1",
      cards: [
        {
          id: "card_1",
          name: "名刺",
          createdAtMs: 1,
          updatedAtMs: 1,
          document: {
            version: 1,
            canvas: {
              aspectRatio: 1,
              background: { kind: "solid", color: "#fff" },
            },
            elements: [],
          },
        },
      ],
    });

    await render(<DeleteAccountScreen />);
    await fireEvent.press(screen.getByLabelText("スキップ"));

    await screen.findByText("名刺");
    expect(screen.getByText("1 件")).toBeTruthy();
  });

  it("件数の取得中は「次へ」を押せない", async () => {
    mockSummary = {
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: mockRefetchSummary,
    };

    await render(<DeleteAccountScreen />);
    await fireEvent.press(screen.getByLabelText("スキップ"));

    await screen.findByText("削除されるデータ");
    expect(screen.getByLabelText("次へ")).toBeDisabled();
  });

  it("件数取得に失敗したらエラーと再試行を出し、先へ進むと最終確認で未確認を明示する", async () => {
    mockSummary = {
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: mockRefetchSummary,
    };

    await render(<DeleteAccountScreen />);
    await fireEvent.press(screen.getByLabelText("スキップ"));

    await screen.findByText("削除対象データの取得に失敗しました");
    await fireEvent.press(screen.getByLabelText("削除対象データを再取得"));
    expect(mockRefetchSummary).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText("次へ"));
    await screen.findByText("最終確認");
    expect(
      screen.getByText("消えるデータの件数を確認できませんでした"),
    ).toBeTruthy();
  });

  it("削除 API が失敗したらダイアログで伝えサインアウトしない", async () => {
    mockDeleteAccount.mockRejectedValueOnce(
      new Error("アカウントの削除に失敗しました"),
    );
    await render(<DeleteAccountScreen />);
    await advanceToConfirm();

    await fireEvent.press(screen.getByLabelText("削除する"));

    await waitFor(() => {
      expect(mockAlert).toHaveBeenCalledWith(
        "削除に失敗しました",
        "アカウントの削除に失敗しました",
        { okLabel: "OK" },
      );
    });
    expect(mockAnnictTokenRemove).not.toHaveBeenCalled();
    await act(async () => {});
  });

  it("フロー内では戻るボタンが前のステップに戻り、先頭ではプロフィールに戻る", async () => {
    await render(<DeleteAccountScreen />);

    await fireEvent.press(screen.getByLabelText("スキップ"));
    await screen.findByText("削除されるデータ");
    await fireEvent.press(screen.getByTestId("delete-account-back-button"));
    await screen.findByText("よろしければ、退会の理由を教えてください");

    await fireEvent.press(screen.getByTestId("delete-account-back-button"));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
