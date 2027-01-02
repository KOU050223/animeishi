import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import MeishichoRoute from "@mobile/app/(tabs)/meishicho/index";

const mockPush = jest.fn();

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 96,
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("@mobile/features/friends/components/FriendsSection", () => ({
  FriendsSection: ({
    header,
    openRequestsWhenReceived,
  }: {
    header: React.ReactNode;
    openRequestsWhenReceived?: boolean;
  }) => {
    const { Text, View } = require("react-native");
    return (
      <View>
        {header}
        <Text>
          {openRequestsWhenReceived ? "申請を開いた一覧" : "申請を畳んだ一覧"}
        </Text>
      </View>
    );
  },
}));

beforeEach(() => {
  mockPush.mockClear();
});

it("上に QR を見せる・読み取る、その下に申請を開いたフレンド一覧を出す", async () => {
  await render(<MeishichoRoute />);

  expect(screen.getByTestId("meishicho-show-qr-button")).toBeTruthy();
  expect(screen.getByText("申請を開いた一覧")).toBeTruthy();
});

it("QR を見せる・読み取るボタンから QR 交換画面を開く", async () => {
  await render(<MeishichoRoute />);

  await fireEvent.press(screen.getByTestId("meishicho-show-qr-button"));
  expect(mockPush).toHaveBeenCalledWith("/qr-exchange?mode=generate");

  await fireEvent.press(screen.getByTestId("meishicho-scan-qr-button"));
  expect(mockPush).toHaveBeenCalledWith("/qr-exchange?mode=scan");
});
