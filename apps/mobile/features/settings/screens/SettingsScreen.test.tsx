import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import SettingsRoute from "@mobile/app/settings";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockSignOut = jest.fn();
let mockCanGoBack = true;

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    canGoBack: () => mockCanGoBack,
    replace: jest.fn(),
  }),
}));

jest.mock("@mobile/features/auth/useSignOut", () => ({
  useSignOut: () => mockSignOut,
}));

jest.mock("@mobile/lib/featureFlags/useDanimeImportEnabled", () => ({
  useDanimeImportEnabled: () => true,
}));

jest.mock("@mobile/features/import/useDanimeImport", () => ({
  useDanimeEpisodeJob: () => ({ data: null }),
}));

jest.mock("@mobile/features/annict/components/AnnictConnectionCard", () => ({
  AnnictConnectionCard: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, null, "Annict連携カード");
  },
}));

jest.mock("@mobile/features/me/components/DeleteAccountSection", () => ({
  DeleteAccountSection: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, null, "アカウント削除");
  },
}));

jest.mock("@mobile/features/me/components/PasskeySection", () => ({
  PasskeySection: () => null,
}));

jest.mock("@mobile/components/profile/MalAttribution", () => ({
  MalAttribution: () => null,
}));

jest.mock("@mobile/features/me/components/AppVersionFooter", () => ({
  AppVersionFooter: () => null,
}));

jest.mock("@mobile/components/ui/grouped-list", () => ({
  GroupedList: ({
    sections,
  }: {
    sections: {
      rows: {
        label: string;
        onPress: () => void;
        testID?: string;
      }[];
    }[];
  }) => {
    const ActualReact = require("react");
    const { Text, TouchableOpacity, View } = require("react-native");
    return ActualReact.createElement(
      View,
      null,
      sections.flatMap((section) =>
        section.rows.map((row) =>
          ActualReact.createElement(
            TouchableOpacity,
            { key: row.label, onPress: row.onPress, testID: row.testID },
            ActualReact.createElement(Text, null, row.label),
          ),
        ),
      ),
    );
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
});

describe("SettingsScreen", () => {
  it("設定項目と Annict 連携を表示する", async () => {
    await render(<SettingsRoute />);

    expect(screen.getByText("Annict連携カード")).toBeTruthy();
    expect(screen.getByText("通知設定")).toBeTruthy();
    expect(screen.getByText("ブロック中のユーザー")).toBeTruthy();
    expect(screen.getByText("フィードバック・不具合報告")).toBeTruthy();
    expect(screen.getByText("機能一覧・更新情報")).toBeTruthy();
    expect(screen.getByText("アカウント削除")).toBeTruthy();
  });

  it("サインアウトできる", async () => {
    await render(<SettingsRoute />);

    await fireEvent.press(screen.getByTestId("sign-out-button"));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it("ブロック中のユーザー画面へ遷移する", async () => {
    await render(<SettingsRoute />);

    await fireEvent.press(screen.getByTestId("settings-blocked-users-link"));
    expect(mockPush).toHaveBeenCalledWith("/blocked-users");
  });
});
