import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import PublicWorkListScreen from "@mobile/app/public-work-list";
import SharedPublicWorkListScreen from "@mobile/app/share/work-lists/[token]";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: { id?: string; token?: string } = {};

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
    push: mockPush,
    back: mockBack,
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: jest.fn(),
  confirm: jest.fn(),
}));

jest.mock("@mobile/components/anime-list/WorkThumbnail", () => ({
  WorkThumbnail: () => null,
}));

jest.mock("@mobile/components/ui/bottom-sheet", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    BottomSheet: (props: { visible: boolean; children: React.ReactNode }) =>
      props.visible ? React.createElement(View, null, props.children) : null,
  };
});

type Detail = {
  id: number;
  title: string;
  description: string | null;
  createdAt: string;
  owner: {
    userId: string;
    username: string;
    profileImageUrl: string | null;
  };
  itemCount: number;
  likeCount: number;
  likedByMe: boolean;
  items: {
    annictWorkId: number;
    position: number;
    title: string;
    hostedImageUrl: string;
  }[];
};

function detail(over: Partial<Detail> = {}): Detail {
  return {
    id: 3,
    title: "みんなのおすすめ",
    description: "説明文",
    createdAt: "2024-01-01T00:00:00.000Z",
    owner: { userId: "other-user", username: "other", profileImageUrl: null },
    itemCount: 2,
    likeCount: 12,
    likedByMe: false,
    items: [
      { annictWorkId: 10, position: 0, title: "作品甲", hostedImageUrl: "" },
      { annictWorkId: 20, position: 1, title: "作品乙", hostedImageUrl: "" },
    ],
    ...over,
  };
}

let mockData: Detail | undefined;
let mockLoading = false;
let mockError = false;
let mockSharedData: Omit<Detail, "id" | "likeCount" | "likedByMe"> | undefined;
let mockSharedError = false;
const mockToggleMutate = jest.fn();
const mockReportSubmit = jest.fn();

jest.mock("@mobile/features/work-lists/useWorkLists", () => ({
  usePublicWorkList: () => ({
    data: mockData,
    isLoading: mockLoading,
    isError: mockError,
  }),
  useSharedWorkList: () => ({
    data: mockSharedData,
    isLoading: false,
    isError: mockSharedError,
    error: null,
  }),
  useToggleWorkListLike: () => ({
    mutate: mockToggleMutate,
    isPending: false,
  }),
}));

jest.mock("@mobile/features/work-lists/useReportWorkListFlow", () => ({
  useReportWorkListFlow: () => ({
    submit: mockReportSubmit,
    isPending: false,
  }),
}));

beforeEach(() => {
  resetAuth();
  jest.clearAllMocks();
  loggedInUser();
  mockParams = { id: "3" };
  mockData = detail();
  mockLoading = false;
  mockError = false;
  mockSharedData = undefined;
  mockSharedError = false;
});

describe("PublicWorkListScreen", () => {
  it("タイトル・所有者・登録作品を position 順で出す", async () => {
    await render(<PublicWorkListScreen />);

    expect(screen.getAllByText("みんなのおすすめ").length).toBeGreaterThan(0);
    expect(screen.getByText("説明文")).toBeTruthy();
    expect(screen.getByText("other")).toBeTruthy();
    expect(screen.getByTestId("public-work-list-item-10")).toBeTruthy();
    expect(screen.getByText("作品甲")).toBeTruthy();
    expect(screen.getByText("作品乙")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
  });

  it("所有者名でプロフィール画面へ遷移する", async () => {
    await render(<PublicWorkListScreen />);
    await fireEvent.press(screen.getByTestId("public-work-list-owner"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[uid]",
      params: { uid: "other-user" },
    });
  });

  it("いいねボタンで like ミューテーションを呼ぶ", async () => {
    await render(<PublicWorkListScreen />);
    await fireEvent.press(screen.getByTestId("public-work-list-like"));
    expect(mockToggleMutate).toHaveBeenCalledWith(
      { id: 3, like: true },
      expect.anything(),
    );
  });

  it("いいね失敗はサーバーの文言をアラートに出し、いいね表示は変わらない", async () => {
    mockToggleMutate.mockImplementation((input, options) => {
      options?.onError?.(
        new ApiRequestError(429, "いいねは1時間に10回までです"),
      );
    });
    await render(<PublicWorkListScreen />);
    await fireEvent.press(screen.getByTestId("public-work-list-like"));

    expect(alert).toHaveBeenCalledWith(
      "いいねできませんでした",
      "いいねは1時間に10回までです",
      { okLabel: "OK" },
    );
    expect(screen.getByText("12")).toBeTruthy();
  });

  it("自分のリストはいいねが無効で通報ボタンも出ない", async () => {
    mockData = detail({
      owner: { userId: "user_test", username: "me", profileImageUrl: null },
    });
    await render(<PublicWorkListScreen />);

    const like = screen.getByTestId("public-work-list-like");
    expect(like.props.accessibilityState?.disabled).toBe(true);
    expect(screen.queryByTestId("public-work-list-report")).toBeNull();
  });

  it("通報ボタンで理由選択シートを開き、選択で通報フローに渡す", async () => {
    await render(<PublicWorkListScreen />);
    await fireEvent.press(screen.getByTestId("public-work-list-report"));
    await fireEvent.press(screen.getByTestId("work-list-report-reason-その他"));

    expect(mockReportSubmit).toHaveBeenCalledWith({
      id: 3,
      ownerUserId: "other-user",
      ownerUsername: "other",
      reason: "その他",
    });
  });

  it("見えないリストは「表示できません」を出す", async () => {
    mockData = undefined;
    mockError = true;
    await render(<PublicWorkListScreen />);
    expect(screen.getByTestId("public-work-list-not-found")).toBeTruthy();
  });

  it("id パラメータが無効でも「表示できません」を出す", async () => {
    mockParams = { id: "abc" };
    mockData = undefined;
    await render(<PublicWorkListScreen />);
    expect(screen.getByTestId("public-work-list-not-found")).toBeTruthy();
  });
});

describe("共有リンク（/share/work-lists/:token）から開く", () => {
  beforeEach(() => {
    mockParams = { token: "tok-1" };
    mockData = undefined;
    const {
      id: _id,
      likeCount: _likeCount,
      likedByMe: _likedByMe,
      ...rest
    } = detail();
    mockSharedData = { ...rest, owner: { ...rest.owner, username: "other" } };
  });

  it("共有された内容を出し、いいね・通報・プロフィールへの遷移は出さない", async () => {
    await render(<SharedPublicWorkListScreen />);

    expect(screen.getByText("作品甲")).toBeTruthy();
    expect(screen.getByText("other")).toBeTruthy();
    expect(screen.queryByTestId("public-work-list-like")).toBeNull();
    expect(screen.queryByTestId("public-work-list-report")).toBeNull();
    await fireEvent.press(screen.getByTestId("public-work-list-owner"));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("サインインしていなくても表示する", async () => {
    resetAuth();
    await render(<SharedPublicWorkListScreen />);
    expect(screen.getByText("作品甲")).toBeTruthy();
  });

  it("無効なトークンは「表示できません」を出す", async () => {
    mockSharedData = undefined;
    mockSharedError = true;
    await render(<SharedPublicWorkListScreen />);
    expect(screen.getByTestId("public-work-list-not-found")).toBeTruthy();
  });
});
