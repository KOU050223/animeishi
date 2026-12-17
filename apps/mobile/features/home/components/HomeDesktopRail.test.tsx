import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { HomeDesktopRail } from "./HomeDesktopRail";
import type { MeishiCompletionStep } from "@mobile/features/meishi/completion";

const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, navigate: mockNavigate }),
  useFocusEffect: () => {},
}));

const mockAccept = jest.fn(() => Promise.resolve({}));
const mockDelete = jest.fn(() => Promise.resolve({}));
let mockReceived: {
  id: number;
  userId: string;
  username: string;
  bio: string | null;
  favoriteQuote: string | null;
  profileImageUrl: string | null;
  createdAt: string;
}[] = [];

jest.mock("@mobile/features/friend-requests/useFriendRequests", () => ({
  useFriendRequests: () => ({ data: { received: mockReceived, sent: [] } }),
  useAcceptFriendRequest: () => ({
    mutateAsync: mockAccept,
    isPending: false,
  }),
  useDeleteFriendRequest: () => ({
    mutateAsync: mockDelete,
    isPending: false,
  }),
}));

let mockCompletion: {
  missing: MeishiCompletionStep[];
  isComplete: boolean;
  isLoading: boolean;
  isError: boolean;
  reload: jest.Mock;
} = {
  missing: ["favorites", "template"],
  isComplete: false,
  isLoading: false,
  isError: false,
  reload: jest.fn(),
};

jest.mock("@mobile/features/meishi/useMeishiCompletion", () => ({
  useMeishiCompletion: () => mockCompletion,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockReceived = [];
  mockCompletion = {
    missing: ["favorites", "template"],
    isComplete: false,
    isLoading: false,
    isError: false,
    reload: jest.fn(),
  };
});

describe("HomeDesktopRail", () => {
  it("フレンド申請が空のときは申請カードを出さず、未完成時は「名刺を仕上げる」を出す", async () => {
    await render(<HomeDesktopRail />);

    expect(screen.queryByTestId("home-rail-friend-requests")).toBeNull();
    expect(screen.getByTestId("home-rail-meishi-completion")).toBeTruthy();
    expect(screen.getByText("あと 2 項目")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("home-rail-edit-meishi"));
    expect(mockPush).toHaveBeenCalledWith("/meishi/edit");
  });

  it("フレンド申請があるときは承認・削除ボタン付きで表示する", async () => {
    mockReceived = [
      {
        id: 10,
        userId: "u-kaede",
        username: "かえで",
        bio: "名刺を交換したい",
        favoriteQuote: null,
        profileImageUrl: null,
        createdAt: "2026-12-16T00:00:00.000Z",
      },
    ];
    await render(<HomeDesktopRail />);

    expect(screen.getByTestId("home-rail-friend-requests")).toBeTruthy();
    expect(screen.getByText("かえで")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("home-rail-accept-10"));
    expect(mockAccept).toHaveBeenCalledWith(10);

    await fireEvent.press(screen.getByTestId("home-rail-reject-10"));
    expect(mockDelete).toHaveBeenCalledWith(10);
  });

  it("名刺が完成済みのときは「名刺を共有」カードに切り替える", async () => {
    mockCompletion = {
      missing: [],
      isComplete: true,
      isLoading: false,
      isError: false,
      reload: jest.fn(),
    };
    await render(<HomeDesktopRail />);

    expect(screen.queryByTestId("home-rail-meishi-completion")).toBeNull();
    expect(screen.getByTestId("home-rail-meishi-share")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("home-rail-show-qr"));
    expect(mockPush).toHaveBeenCalledWith("/qr-exchange?mode=generate");
  });
});
