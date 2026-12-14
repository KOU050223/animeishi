import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import { NotificationSettingsScreen } from "./NotificationSettingsScreen";
import { forgetRegisteredDevice } from "../pushTokenRegistration";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true }),
}));

const permissions = Notifications.getPermissionsAsync as jest.Mock;
const fetchMock = jest.fn(async (input: RequestInfo, init?: RequestInit) => {
  const method =
    (input instanceof Request ? input.method : init?.method) ?? "GET";
  if (method === "PUT") {
    return Response.json({
      enabled: true,
      friendActivity: false,
      friendRequests: true,
    });
  }
  return Response.json({
    enabled: true,
    friendActivity: true,
    friendRequests: true,
  });
});

function renderScreen() {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NotificationSettingsScreen />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  resetAuth();
  loggedInUser({ userId: "user_a" }).getToken = async () => "jwt";
  fetchMock.mockClear();
  forgetRegisteredDevice();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe("NotificationSettingsScreen", () => {
  it("種類ごとの切り替えを保存する", async () => {
    permissions.mockResolvedValue({ granted: true, canAskAgain: true });
    await renderScreen();

    const toggle = await screen.findByTestId(
      "notification-setting-friend-activity",
    );
    expect(toggle.props.value).toBe(true);
    await fireEvent(toggle, "valueChange", false);

    await waitFor(() =>
      expect(
        screen.getByTestId("notification-setting-friend-activity").props.value,
      ).toBe(false),
    );
    const put = fetchMock.mock.calls.find(([input, init]) => {
      const method = input instanceof Request ? input.method : init?.method;
      return method === "PUT";
    });
    expect(put).toBeDefined();
    // 許可済みの端末は画面を開いた時点で登録される（OS の設定から許可して戻った場合）。
    const tokenPut = fetchMock.mock.calls.find(([input]) =>
      String(input instanceof Request ? input.url : input).includes(
        "/me/push-tokens",
      ),
    );
    expect(tokenPut).toBeDefined();
    expect(screen.queryByTestId("notification-permission-banner")).toBeNull();
  });

  it("端末で通知が拒否されていれば設定を開く案内を出す", async () => {
    permissions.mockResolvedValue({ granted: false, canAskAgain: false });
    await renderScreen();

    expect(
      await screen.findByTestId("notification-permission-banner"),
    ).toBeTruthy();
    expect(screen.getByText("設定を開く")).toBeTruthy();
  });
});
