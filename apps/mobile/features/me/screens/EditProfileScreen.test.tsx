import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import EditProfileRoute from "@mobile/app/profile-edit";

const mockMutateProfile = jest.fn();
const mockPush = jest.fn();
const mockRefetchProfile = jest.fn();
let mockProfileState: {
  data:
    | {
        id: string;
        username: string;
        handle: string;
        bio: string;
        favoriteQuote: string;
        profileImageUrl: string | null;
        basicVisibility: "public" | "friends";
      }
    | undefined;
  isLoading: boolean;
  isError: boolean;
} = {
  data: {
    id: "user_1",
    username: "テストユーザー",
    handle: "test_user",
    bio: "自己紹介",
    favoriteQuote: "セリフ",
    profileImageUrl: null,
    basicVisibility: "public",
  },
  isLoading: false,
  isError: false,
};

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: (effect: () => void) => {
    const ActualReact = require("react");
    ActualReact.useEffect(effect, [effect]);
  },
}));

jest.mock("@mobile/features/me/useProfile", () => ({
  useProfile: () => ({
    ...mockProfileState,
    refetch: mockRefetchProfile,
  }),
  useUpdateProfile: () => ({
    isPending: false,
    mutate: mockMutateProfile,
  }),
}));

jest.mock("@mobile/features/me/useProfileAvatar", () => ({
  useProfileAvatarUpload: () => ({ isPending: false, mutate: jest.fn() }),
}));

jest.mock("@mobile/features/me/usePublicSettings", () => ({
  usePublicSettings: () => ({
    profileVisibility: "public",
    pendingKey: null,
    toggle: jest.fn(async () => {}),
  }),
}));

jest.mock("@mobile/features/social-links/socialLinks", () => ({
  useSocialLinks: () => ({ data: { items: [] } }),
}));

jest.mock("@mobile/features/me/components/PublicSettingsSection", () => ({
  PublicSettingsSection: ({
    items,
  }: {
    items: { key: string; onPress?: () => void }[];
  }) => {
    const ActualReact = require("react");
    const { Text, TouchableOpacity, View } = require("react-native");
    return ActualReact.createElement(
      View,
      null,
      ActualReact.createElement(Text, null, "公開設定"),
      items
        .filter((item) => item.onPress)
        .map((item) =>
          ActualReact.createElement(
            TouchableOpacity,
            {
              key: item.key,
              onPress: item.onPress,
              testID: "profile-social-links-button",
            },
            ActualReact.createElement(Text, null, item.key),
          ),
        ),
    );
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockProfileState = {
    data: {
      id: "user_1",
      username: "テストユーザー",
      handle: "test_user",
      bio: "自己紹介",
      favoriteQuote: "セリフ",
      profileImageUrl: null,
      basicVisibility: "public",
    },
    isLoading: false,
    isError: false,
  };
  mockMutateProfile.mockImplementation((_input, options) => {
    options?.onSuccess?.();
  });
});

describe("EditProfileScreen", () => {
  it("プロフィール入力と公開設定を表示する", async () => {
    await render(<EditProfileRoute />);

    expect(screen.getByTestId("profile-username-input").props.value).toBe(
      "テストユーザー",
    );
    expect(screen.getByTestId("profile-handle-input").props.value).toBe(
      "test_user",
    );
    expect(screen.getByText("公開設定")).toBeTruthy();
  });

  it("保存するとプロフィール更新 mutation を呼ぶ", async () => {
    await render(<EditProfileRoute />);

    await fireEvent.changeText(
      screen.getByTestId("profile-username-input"),
      "新しい名前",
    );
    await fireEvent.changeText(
      screen.getByTestId("profile-handle-input"),
      "New_Handle",
    );
    await fireEvent.press(screen.getByTestId("profile-save-button"));

    expect(mockMutateProfile).toHaveBeenCalledWith(
      {
        username: "新しい名前",
        handle: "new_handle",
        bio: "自己紹介",
        favoriteQuote: "セリフ",
      },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
  });

  it("SNSリンク編集へ遷移する", async () => {
    await render(<EditProfileRoute />);

    await fireEvent.press(screen.getByTestId("profile-social-links-button"));
    expect(mockPush).toHaveBeenCalledWith("/social-links");
  });

  it("初回取得に失敗したときは再試行ボタンから再取得できる", async () => {
    mockProfileState = { data: undefined, isLoading: false, isError: true };
    await render(<EditProfileRoute />);

    expect(screen.getByText("プロフィールの取得に失敗しました")).toBeTruthy();
    mockRefetchProfile.mockClear();
    await fireEvent.press(screen.getByTestId("edit-profile-retry-button"));
    expect(mockRefetchProfile).toHaveBeenCalledTimes(1);
  });
});
