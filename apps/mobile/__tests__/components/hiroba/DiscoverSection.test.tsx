import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DiscoverSection } from "@mobile/components/hiroba/DiscoverSection";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";

jest.mock("@mobile/lib/dialog", () => ({
  alert: jest.fn(),
  confirm: jest.fn(),
}));

const mockPush = jest.fn();
let mockParams: { target?: string } = {};
const mockSetParams = jest.fn((p: Record<string, string>) => {
  mockParams = { ...mockParams, ...p };
});
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: mockPush, setParams: mockSetParams }),
}));

jest.mock("@mobile/components/anime-list/WorkThumbnail", () => ({
  WorkThumbnail: () => null,
}));

jest.mock("@mobile/features/meishi/components/MeishiCard", () => ({
  MeishiCard: () => null,
}));

jest.mock("@mobile/components/ui/bottom-sheet", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    BottomSheet: (props: { visible: boolean; children: React.ReactNode }) =>
      props.visible ? React.createElement(View, null, props.children) : null,
  };
});

type Item = {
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
  thumbnails: {
    annictWorkId: number;
    title: string;
    hostedImageUrl: string;
  }[];
};

function publicItem(id: number, over: Partial<Item> = {}): Item {
  return {
    id,
    title: `公開リスト${id}`,
    description: null,
    createdAt: "2024-01-01T00:00:00.000Z",
    owner: { userId: "other-user", username: "other", profileImageUrl: null },
    itemCount: 3,
    likeCount: id * 10,
    likedByMe: false,
    thumbnails: [
      {
        annictWorkId: 1,
        title: "作品1",
        hostedImageUrl: "https://example.com/1.png",
      },
      {
        annictWorkId: 2,
        title: "作品2",
        hostedImageUrl: "https://example.com/2.png",
      },
    ],
    ...over,
  };
}

let mockItems: Item[] = [];
let mockTotalCount = 1;
let mockLoading = false;
let mockError = false;
let mockHasNextPage = false;
const mockFetchNextPage = jest.fn();
const mockRefetch = jest.fn(async () => ({}));
const mockToggleMutate = jest.fn();
const mockReportSubmit = jest.fn();

jest.mock("@mobile/features/work-lists/useWorkLists", () => ({
  usePublicWorkLists: () => ({
    data: {
      pages: [
        { items: mockItems, nextCursor: null, totalCount: mockTotalCount },
      ],
    },
    isLoading: mockLoading,
    isError: mockError,
    hasNextPage: mockHasNextPage,
    isFetchingNextPage: false,
    fetchNextPage: mockFetchNextPage,
    refetch: mockRefetch,
  }),
  useToggleWorkListLike: () => ({ mutate: mockToggleMutate }),
}));

jest.mock("@mobile/features/work-lists/useReportWorkListFlow", () => ({
  useReportWorkListFlow: () => ({
    submit: mockReportSubmit,
    isPending: false,
  }),
}));

const mockTierItems = [
  {
    kind: "season" as const,
    id: 21,
    title: "公開Tier表21",
    description: null,
    season: "2026-autumn",
    annictWorkId: null,
    workTitle: null,
    createdAt: "2024-01-03T00:00:00.000Z",
    owner: { userId: "tier-user", username: "ハル", profileImageUrl: null },
    itemCount: 5,
    likeCount: 42,
    likedByMe: false,
    thumbnails: [],
  },
];

const mockUserItems = [
  {
    id: "u-yuki",
    username: "ゆき",
    profileImageUrl: null,
    bio: "日常系が好き",
    favoriteQuote: null,
    meishiSnapshotUrl: null,
    genres: [],
    likeCount: 18,
    likedByMe: false,
    createdAt: "2024-01-02T00:00:00.000Z",
  },
];

let mockAllExtraEnabled = false;

const emptyLoadedList = () => ({
  data: { pages: [{ items: [], nextCursor: null, totalCount: 0 }] },
  isLoading: false,
  isError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: jest.fn(),
  refetch: jest.fn(async () => ({})),
});

jest.mock("@mobile/features/tier-lists/usePublicTierLists", () => ({
  usePublicTierLists: () =>
    mockAllExtraEnabled
      ? {
          data: {
            pages: [{ items: mockTierItems, nextCursor: null, totalCount: 30 }],
          },
          isLoading: false,
          isError: false,
          hasNextPage: false,
          isFetchingNextPage: false,
          fetchNextPage: jest.fn(),
          refetch: jest.fn(async () => ({})),
        }
      : emptyLoadedList(),
  useToggleTierListLike: () => ({ mutate: jest.fn() }),
}));

jest.mock("@mobile/features/tier-lists/useReportTierListFlow", () => ({
  useReportTierListFlow: () => ({ submit: jest.fn(), isPending: false }),
}));

jest.mock("@mobile/features/users/usePublicUsers", () => ({
  usePublicUsers: () =>
    mockAllExtraEnabled
      ? {
          data: {
            pages: [{ items: mockUserItems, nextCursor: null, totalCount: 50 }],
          },
          isLoading: false,
          isError: false,
          hasNextPage: false,
          isFetchingNextPage: false,
          fetchNextPage: jest.fn(),
          refetch: jest.fn(async () => ({})),
        }
      : emptyLoadedList(),
  useToggleUserLike: () => ({ mutate: jest.fn() }),
}));

jest.mock("@mobile/features/users/useReportUserFlow", () => ({
  useReportUserFlow: () => ({ submit: jest.fn(), isPending: false }),
}));

beforeEach(() => {
  resetAuth();
  jest.clearAllMocks();
  loggedInUser();
  mockParams = {};
  mockItems = [publicItem(1)];
  mockTotalCount = 1;
  mockAllExtraEnabled = false;
  mockLoading = false;
  mockError = false;
  mockHasNextPage = false;
});

describe("DiscoverSection", () => {
  it("対象切り替えの 4 つのチップを出す", async () => {
    await render(<DiscoverSection />);
    expect(screen.getByTestId("hiroba-discover-target-all")).toBeTruthy();
    expect(
      screen.getByTestId("hiroba-discover-target-work-lists"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("hiroba-discover-target-tier-lists"),
    ).toBeTruthy();
    expect(screen.getByTestId("hiroba-discover-target-users")).toBeTruthy();
  });

  it("初期表示はすべてフィードで、チップ押下で各フィードに切り替わる", async () => {
    const { rerender } = await render(<DiscoverSection />);
    expect(screen.getByTestId("hiroba-discover-all")).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId("hiroba-discover-target-work-lists"),
    );
    expect(mockSetParams).toHaveBeenCalledWith({ target: "work-lists" });
    await rerender(<DiscoverSection />);
    expect(screen.getByTestId("hiroba-discover-work-lists")).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId("hiroba-discover-target-tier-lists"),
    );
    expect(mockSetParams).toHaveBeenCalledWith({ target: "tier-lists" });
    await rerender(<DiscoverSection />);
    expect(screen.getByTestId("hiroba-discover-tier-lists")).toBeTruthy();
    expect(screen.queryByTestId("hiroba-discover-work-lists")).toBeNull();

    await fireEvent.press(screen.getByTestId("hiroba-discover-target-users"));
    expect(mockSetParams).toHaveBeenCalledWith({ target: "users" });
    await rerender(<DiscoverSection />);
    expect(screen.getByTestId("hiroba-discover-users")).toBeTruthy();
    expect(screen.queryByTestId("hiroba-discover-tier-lists")).toBeNull();
  });

  it("?target=users で名刺フィードを開く（issue #533 の導線）", async () => {
    mockParams = { target: "users" };
    await render(<DiscoverSection />);

    expect(screen.getByTestId("hiroba-discover-users")).toBeTruthy();
    expect(screen.queryByTestId("hiroba-discover-work-lists")).toBeNull();
  });

  it("未知の target 値は無視してすべてフィードを開く", async () => {
    mockParams = { target: "unknown" };
    await render(<DiscoverSection />);

    expect(screen.getByTestId("hiroba-discover-all")).toBeTruthy();
  });

  it("すべてフィードでは 3 種の公開投稿を混在表示し、合計件数を出す", async () => {
    mockAllExtraEnabled = true;
    mockTotalCount = 48;
    mockItems = [publicItem(1, { likeCount: 31 })];
    await render(<DiscoverSection />);

    expect(screen.getByTestId("hiroba-discover-count")).toHaveTextContent(
      "128 件",
    );
    expect(screen.getByTestId("public-tier-list-season-21")).toBeTruthy();
    expect(screen.getByTestId("public-work-list-1")).toBeTruthy();
    expect(screen.getByTestId("public-user-u-yuki")).toBeTruthy();
    expect(screen.getByText("ゆきの名刺")).toBeTruthy();
  });

  it("件数表示に「公開中」を付けず「n 件」と出し、ソートメニューで並び順を切り替えられる", async () => {
    mockParams = { target: "work-lists" };
    mockTotalCount = 128;
    await render(<DiscoverSection />);

    expect(screen.getByTestId("hiroba-discover-count")).toHaveTextContent(
      "128 件",
    );
    expect(screen.queryByText(/公開中/)).toBeNull();

    await fireEvent.press(screen.getByTestId("hiroba-discover-sort-button"));
    expect(screen.getByTestId("hiroba-discover-sort-likes")).toBeTruthy();
    expect(screen.getByTestId("hiroba-discover-sort-new")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("hiroba-discover-sort-new"));
    expect(screen.getByTestId("hiroba-discover-sort-button")).toHaveTextContent(
      "新着順",
    );
  });

  it("公開リストのカードにタイトル・種別と所有者・いいね数を出す", async () => {
    mockParams = { target: "work-lists" };
    mockItems = [publicItem(5, { likeCount: 42 })];
    await render(<DiscoverSection />);

    expect(screen.getByTestId("public-work-list-5")).toBeTruthy();
    expect(screen.getByText("公開リスト5")).toBeTruthy();
    expect(screen.getByText("作品リスト · other")).toBeTruthy();
    expect(screen.getByText("42")).toBeTruthy();
  });

  it("カードを押すと公開リストの詳細画面へ遷移する", async () => {
    mockParams = { target: "work-lists" };
    await render(<DiscoverSection />);
    await fireEvent.press(screen.getByTestId("public-work-list-open-1"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/public-work-list",
      params: { id: "1" },
    });
  });

  it("いいねボタンで like ミューテーションを呼ぶ", async () => {
    mockParams = { target: "work-lists" };
    await render(<DiscoverSection />);
    await fireEvent.press(screen.getByTestId("work-list-like-1"));
    expect(mockToggleMutate).toHaveBeenCalledWith(
      { id: 1, like: true },
      expect.anything(),
    );
  });

  it("いいね済みは unlike を呼ぶ", async () => {
    mockParams = { target: "work-lists" };
    mockItems = [publicItem(1, { likedByMe: true })];
    await render(<DiscoverSection />);
    await fireEvent.press(screen.getByTestId("work-list-like-1"));
    expect(mockToggleMutate).toHaveBeenCalledWith(
      { id: 1, like: false },
      expect.anything(),
    );
  });

  it("自分のリストはいいねボタンが無効で通報も出ない", async () => {
    mockParams = { target: "work-lists" };
    mockItems = [
      publicItem(1, {
        owner: { userId: "user_test", username: "me", profileImageUrl: null },
      }),
    ];
    await render(<DiscoverSection />);

    const like = screen.getByTestId("work-list-like-1");
    expect(like.props.accessibilityState?.disabled).toBe(true);
    expect(screen.queryByTestId("work-list-report-1")).toBeNull();
  });

  it("末尾到達で次ページを取る", async () => {
    mockParams = { target: "work-lists" };
    mockHasNextPage = true;
    await render(<DiscoverSection />);
    const list = screen.getByTestId("hiroba-discover-list");
    await act(() => fireEvent(list, "onEndReached"));
    expect(mockFetchNextPage).toHaveBeenCalled();
  });

  it("読み込み中はカードを出さない", async () => {
    mockParams = { target: "work-lists" };
    mockLoading = true;
    await render(<DiscoverSection />);
    expect(screen.queryByTestId("public-work-list-1")).toBeNull();
  });

  it("初回取得のエラー時は再読み込みボタンを出し、押すと refetch する", async () => {
    mockParams = { target: "work-lists" };
    mockItems = [];
    mockError = true;
    await render(<DiscoverSection />);
    await fireEvent.press(screen.getByTestId("hiroba-discover-retry"));
    expect(mockRefetch).toHaveBeenCalled();
  });

  it("読み込み済みの一覧があるとき追加取得の失敗では一覧を残す", async () => {
    mockParams = { target: "work-lists" };
    mockError = true;
    await render(<DiscoverSection />);
    expect(screen.getByTestId("public-work-list-1")).toBeTruthy();
    expect(screen.queryByTestId("hiroba-discover-retry")).toBeNull();
  });

  it("通報ボタンで理由選択シートを開き、選択で通報フローに渡す", async () => {
    mockParams = { target: "work-lists" };
    await render(<DiscoverSection />);
    await fireEvent.press(screen.getByTestId("work-list-report-1"));

    expect(screen.getByText("この作品リストを通報")).toBeTruthy();
    await fireEvent.press(
      screen.getByTestId("work-list-report-reason-スパム・宣伝"),
    );

    expect(mockReportSubmit).toHaveBeenCalledWith({
      id: 1,
      ownerUserId: "other-user",
      ownerUsername: "other",
      reason: "スパム・宣伝",
    });
    expect(screen.queryByText("この作品リストを通報")).toBeNull();
  });

  it("いいね失敗はサーバーの文言をアラートに出す", async () => {
    mockParams = { target: "work-lists" };
    mockToggleMutate.mockImplementation((input, options) => {
      options?.onError?.(
        new ApiRequestError(429, "いいねは1時間に10回までです"),
      );
    });
    await render(<DiscoverSection />);
    await fireEvent.press(screen.getByTestId("work-list-like-1"));

    expect(alert).toHaveBeenCalledWith(
      "いいねできませんでした",
      "いいねは1時間に10回までです",
      { okLabel: "OK" },
    );
  });
});
