import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { FriendsSection } from "@mobile/features/friends/components/FriendsSection";
import { ApiRequestError } from "@mobile/lib/apiError";

const mockRemoveMutateAsync = jest.fn();
const mockPush = jest.fn();
const mockAlert = jest.fn();
let mockFriendsLoading = false;
let mockFriendsError = false;
const mockConfirm = jest.fn(
  (
    _title: string,
    _message: string,
    onConfirm: () => void,
    _options?: unknown,
  ) => onConfirm(),
);

type MockRequestItem = {
  id: number;
  userId: string;
  username: string;
  bio: string | null;
  favoriteQuote: string | null;
  profileImageUrl: string | null;
};

let mockRequestsData: {
  received: MockRequestItem[];
  sent: MockRequestItem[];
} = { received: [], sent: [] };

let mockParams: { requests?: string; openedAt?: string } = {};
let mockFocusCallback: (() => void) | undefined;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: (...args: unknown[]) => mockPush(...args) }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    mockFocusCallback = cb;
  },
}));

jest.mock("react-native-gesture-handler", () => {
  const chain: Record<string, unknown> = {};
  for (const name of [
    "runOnJS",
    "onUpdate",
    "onStart",
    "onEnd",
    "onFinalize",
    "onTouchesDown",
    "onTouchesMove",
    "onTouchesUp",
    "simultaneousWithExternalGesture",
    "enabled",
    "minDistance",
    "minPointers",
    "maxPointers",
    "activeOffsetX",
    "activeOffsetY",
  ]) {
    chain[name] = () => chain;
  }
  const gesture = () => chain;
  return {
    Gesture: {
      Pan: gesture,
      Pinch: gesture,
      Tap: gesture,
      Exclusive: gesture,
      Simultaneous: gesture,
    },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  };
});

// createdAt を UTC 0 時ちょうどにすると西側のタイムゾーンではローカル日付が
// 前日になりテストが落ちる（issue #893）。UTC+14（Kiritimati）でも同日になる
// UTC 08:00 以上 10:00 未満の範囲に置く。
const mockFriend = {
  friendId: "friend_1",
  createdAt: "2026-11-10T09:00:00.000Z",
  source: "qr" as "qr" | "request" | null,
  username: "友達A",
  bio: null,
  favoriteQuote: null,
  profileImageUrl: null,
  meishiSnapshotUrl: null,
};

let mockFriendsData: (typeof mockFriend)[] = [mockFriend];
const mockFriendsRefetch = jest.fn();
const mockRequestsRefetch = jest.fn();

jest.mock("@mobile/features/friends/useFriends", () => ({
  useFriends: () => ({
    data: mockFriendsData,
    isLoading: mockFriendsLoading,
    isError: mockFriendsError,
    refetch: mockFriendsRefetch,
  }),
  useRemoveFriend: () => ({
    mutateAsync: (...args: unknown[]) => mockRemoveMutateAsync(...args),
  }),
}));

jest.mock("@mobile/features/friend-requests/useFriendRequests", () => ({
  useFriendRequests: () => ({
    data: mockRequestsData,
    refetch: mockRequestsRefetch,
  }),
}));

let mockExchangeRecordsData: { friendId: string; eventName: string | null }[] =
  [];
jest.mock("@mobile/features/exchange-records/useExchangeRecords", () => ({
  useExchangeRecords: () => ({
    data: mockExchangeRecordsData,
    refetch: jest.fn(),
  }),
}));

let mockUnreadThanksCount = 0;
const mockThanksRefetch = jest.fn();
jest.mock("@mobile/features/friend-thanks/useFriendThanks", () => ({
  useUnreadThanksCount: () => mockUnreadThanksCount,
  useFriendThanks: () => ({ refetch: mockThanksRefetch }),
}));

jest.mock("@mobile/lib/dialog", () => ({
  confirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    options?: unknown,
  ) => mockConfirm(title, message, onConfirm, options),
  alert: (...args: unknown[]) => mockAlert(...args),
}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockRemoveMutateAsync.mockReset();
  mockFriendsLoading = false;
  mockFriendsError = false;
  mockRequestsData = { received: [], sent: [] };
  mockFriendsData = [mockFriend];
  mockExchangeRecordsData = [];
  mockUnreadThanksCount = 0;
  mockFocusCallback = undefined;
  mockRemoveMutateAsync.mockResolvedValue(null);
});

describe("FriendsSection", () => {
  it("初回取得中は一覧のスケルトンを表示する", async () => {
    mockFriendsLoading = true;
    await render(<FriendsSection />);

    expect(screen.getByTestId("list-loading-skeleton")).toBeTruthy();
  });

  it("再取得に失敗しても取得済みのフレンドを表示する", async () => {
    mockFriendsError = true;
    await render(<FriendsSection />);

    expect(screen.getByTestId("friend-card-friend_1")).toBeTruthy();
  });
  it("QR で交換した相手には交換日と「QRで交換」を表示する", async () => {
    await render(<FriendsSection />);

    expect(screen.getByText(/2026年11月10日にQRで交換/)).toBeTruthy();
  });
  it("申請経由で交換した相手には「申請で交換」を表示する", async () => {
    mockFriendsData = [{ ...mockFriend, source: "request" }];
    await render(<FriendsSection />);

    expect(screen.getByText(/2026年11月10日に申請で交換/)).toBeTruthy();
  });
  it("交換経路が不明な相手には交換日だけを表示する", async () => {
    mockFriendsData = [{ ...mockFriend, source: null }];
    await render(<FriendsSection />);

    expect(screen.getByText(/^2026年11月10日に交換$/)).toBeTruthy();
  });
  it("削除ボタンを押すと確認ダイアログ経由で remove が呼ばれる", async () => {
    await render(<FriendsSection />);
    await fireEvent.press(screen.getByLabelText("友達Aをフレンドから削除"));

    expect(mockRemoveMutateAsync).toHaveBeenCalledWith("friend_1");
  });

  it("削除に失敗したらダイアログで通知する", async () => {
    mockRemoveMutateAsync.mockRejectedValue(
      new ApiRequestError(500, "フレンド削除に失敗しました"),
    );
    await render(<FriendsSection />);
    await fireEvent.press(screen.getByLabelText("友達Aをフレンドから削除"));

    await waitFor(() =>
      expect(mockAlert).toHaveBeenCalledWith(
        "フレンドを削除できませんでした",
        "フレンドの削除に失敗しました",
        expect.objectContaining({ okLabel: "OK" }),
      ),
    );
  });

  it("フレンド行をタップすると相手のプロフィールへ進む", async () => {
    await render(<FriendsSection />);
    await fireEvent.press(screen.getByTestId("friend-item-friend_1"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[uid]",
      params: { uid: "friend_1" },
    });
  });

  it("送った申請があると「送ったフレンド申請」に出し、タップで相手のプロフィールへ進む", async () => {
    mockRequestsData = {
      received: [],
      sent: [
        {
          id: 5,
          userId: "addressee_1",
          username: "申請先C",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
    };
    await render(<FriendsSection />);
    await fireEvent.press(screen.getByTestId("friend-requests-toggle"));

    expect(screen.getByText("送ったフレンド申請")).toBeTruthy();
    expect(screen.getByText("フレンド申請中")).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId("sent-friend-request-item-addressee_1"),
    );

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[uid]",
      params: { uid: "addressee_1" },
    });
  });

  it("届いた申請と送った申請が両方あると両方のグループを出す", async () => {
    mockRequestsData = {
      received: [
        {
          id: 3,
          userId: "requester_1",
          username: "申請者B",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
      sent: [
        {
          id: 5,
          userId: "addressee_1",
          username: "申請先C",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
    };
    await render(<FriendsSection />);
    await fireEvent.press(screen.getByTestId("friend-requests-toggle"));

    expect(screen.getByText("届いたフレンド申請")).toBeTruthy();
    expect(screen.getByText("送ったフレンド申請")).toBeTruthy();
  });

  it("届いた申請があると一覧の先頭に出し、タップで相手のプロフィールへ進む", async () => {
    mockRequestsData = {
      received: [
        {
          id: 3,
          userId: "requester_1",
          username: "申請者B",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
      sent: [],
    };
    await render(<FriendsSection />);
    await fireEvent.press(screen.getByTestId("friend-requests-toggle"));

    const row = screen.getByTestId("friend-request-item-requester_1");
    await fireEvent.press(row);

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[uid]",
      params: { uid: "requester_1" },
    });
  });

  it("届いた申請は見出しの赤い件数に畳み、タップすると開く", async () => {
    mockRequestsData = {
      received: [
        {
          id: 3,
          userId: "requester_1",
          username: "申請者B",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
      sent: [],
    };
    await render(<FriendsSection />);

    expect(screen.getByText("フレンド 1 人")).toBeTruthy();
    expect(screen.queryByText("届いたフレンド申請")).toBeNull();

    await fireEvent.press(screen.getByTestId("friend-requests-toggle"));
    expect(screen.getByText("届いたフレンド申請")).toBeTruthy();
  });

  it("名刺帳タブでは、届いた申請があれば最初から開き、畳むこともできる", async () => {
    mockRequestsData = {
      received: [
        {
          id: 3,
          userId: "requester_1",
          username: "申請者B",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
      sent: [],
    };
    await render(<FriendsSection openRequestsWhenReceived />);

    expect(screen.getByText("届いたフレンド申請")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("friend-requests-toggle"));
    expect(screen.queryByText("届いたフレンド申請")).toBeNull();
  });

  it("一覧の上に渡したものを出す", async () => {
    const { Text } = require("react-native");
    await render(<FriendsSection header={<Text>上の部品</Text>} />);

    expect(screen.getByText("上の部品")).toBeTruthy();
  });

  it("申請が無ければ申請一覧は出さない", async () => {
    await render(<FriendsSection />);

    expect(screen.queryByText("届いたフレンド申請")).toBeNull();
  });

  it("API エラー以外の失敗では技術メッセージを出さず固定文言に寄せる", async () => {
    mockRemoveMutateAsync.mockRejectedValue(
      new Error("Network request failed"),
    );
    await render(<FriendsSection />);
    await fireEvent.press(screen.getByLabelText("友達Aをフレンドから削除"));

    await waitFor(() =>
      expect(mockAlert).toHaveBeenCalledWith(
        "フレンドを削除できませんでした",
        "フレンドの削除に失敗しました",
        expect.objectContaining({ okLabel: "OK" }),
      ),
    );
  });

  it("記録にイベント名があると絞り込みチップが出て、そのイベントの相手だけに絞れる（issue #661）", async () => {
    mockFriendsData = [
      mockFriend,
      { ...mockFriend, friendId: "user_friend002", username: "友達B" },
    ];
    mockExchangeRecordsData = [
      { friendId: "friend_1", eventName: "コミックマーケット" },
      { friendId: "user_friend002", eventName: null },
    ];
    await render(<FriendsSection />);

    expect(screen.getByLabelText("コミックマーケット")).toBeTruthy();
    expect(screen.getByLabelText("すべて")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("コミックマーケット"));
    expect(screen.queryByLabelText("友達Aをフレンドから削除")).toBeTruthy();
    expect(screen.queryByLabelText("友達Bをフレンドから削除")).toBeNull();

    await fireEvent.press(screen.getByLabelText("コミックマーケット"));
    expect(screen.queryByLabelText("友達Bをフレンドから削除")).toBeTruthy();
  });

  it("届いたお礼の未読があると上部に「新しいお礼が N 件」を出し、押すと届いたお礼一覧へ進む（issue #694）", async () => {
    mockUnreadThanksCount = 2;
    await render(<FriendsSection />);

    const banner = screen.getByTestId("unread-thanks-banner");
    expect(screen.getByText("新しいお礼が 2 件")).toBeTruthy();
    await fireEvent.press(banner);
    expect(mockPush).toHaveBeenCalledWith("/thanks");
  });

  it("届いたお礼の未読が 0 なら未読の 1 行は出さない（issue #694）", async () => {
    await render(<FriendsSection />);

    expect(screen.queryByTestId("unread-thanks-banner")).toBeNull();
  });

  it("プル更新とフォーカス復帰で届いたお礼を再取得する（issue #694）", async () => {
    await render(<FriendsSection />);

    // RNTL 14 では UNSAFE_getByType が無いため、onRefresh を持つ
    // ホスト要素（RefreshControl）を探して発火させる
    // （ActivityFeedSection.test.tsx と同じ手法）。
    const refreshControl = screen.container.queryAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props?.onRefresh === "function",
    )[0];
    await act(async () => {
      refreshControl?.props.onRefresh();
    });
    expect(mockThanksRefetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      mockFocusCallback?.();
    });
    expect(mockThanksRefetch).toHaveBeenCalledTimes(2);
  });
});

describe("通知からの遷移", () => {
  it("requests=open では申請確認を開いた状態で表示する", async () => {
    mockParams = { requests: "open" };
    mockRequestsData = {
      received: [
        {
          id: 1,
          userId: "user_requester",
          username: "申請者",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
      sent: [],
    };
    await render(<FriendsSection />);

    expect(
      screen.getByTestId("friend-request-item-user_requester"),
    ).toBeTruthy();
  });

  it("畳んだあと新しい通知の openedAt で開き直す", async () => {
    mockParams = { requests: "open", openedAt: "1" };
    mockRequestsData = {
      received: [
        {
          id: 1,
          userId: "user_requester",
          username: "申請者",
          bio: null,
          favoriteQuote: null,
          profileImageUrl: null,
        },
      ],
      sent: [],
    };
    const view = await render(<FriendsSection />);

    await fireEvent.press(screen.getByTestId("friend-requests-toggle"));
    expect(
      screen.queryByTestId("friend-request-item-user_requester"),
    ).toBeNull();

    mockParams = { requests: "open", openedAt: "2" };
    await act(async () => {
      await view.rerender(<FriendsSection />);
    });

    expect(
      screen.getByTestId("friend-request-item-user_requester"),
    ).toBeTruthy();
  });

  it("画面に戻るたびにフレンドと申請を取り直す（名刺帳タブはマウントされたまま戻る）", async () => {
    await render(<FriendsSection />);
    mockFriendsRefetch.mockClear();
    mockRequestsRefetch.mockClear();

    await act(async () => {
      mockFocusCallback?.();
    });

    expect(mockFriendsRefetch).toHaveBeenCalledTimes(1);
    expect(mockRequestsRefetch).toHaveBeenCalledTimes(1);
  });
});
