import React from "react";
import { render, screen, waitFor } from "@testing-library/react-native";
import SsoCallbackScreen from "@mobile/app/(auth)/sso-callback.web";
import { getAuthMock, resetAuth } from "@mobile/test-utils/auth";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

let mockPasskey = false;
jest.mock("@mobile/lib/featureFlags", () => ({
  get featureFlags() {
    return {
      googleSignIn: true,
      passkey: mockPasskey,
    };
  },
}));

function simulateOAuthResult(result: "signin" | "signup") {
  getAuthMock().handleRedirectCallback.mockImplementation(
    async (
      params: {
        signInFallbackRedirectUrl: string;
        signUpFallbackRedirectUrl: string;
        signUpForceRedirectUrl?: string;
      },
      customNavigate?: (to: string) => Promise<unknown>,
    ) => {
      const to =
        result === "signup"
          ? (params.signUpForceRedirectUrl ?? params.signUpFallbackRedirectUrl)
          : params.signInFallbackRedirectUrl;
      await customNavigate?.(to);
    },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  resetAuth();
  mockPasskey = false;
  Object.defineProperty(window, "location", {
    value: { origin: "http://localhost" },
    writable: true,
    configurable: true,
  });
});

describe("SsoCallbackScreen（Web）", () => {
  it("フラグ有効で新規登録が完了するとパスキー促進ルートへ遷移する（issue #332）", async () => {
    mockPasskey = true;
    simulateOAuthResult("signup");

    await render(<SsoCallbackScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/passkey-prompt");
    });
  });

  it("フラグ有効でも既存ユーザーのサインイン完了はホームへ遷移する", async () => {
    mockPasskey = true;
    simulateOAuthResult("signin");

    await render(<SsoCallbackScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
  });

  it("フラグ無効では新規登録完了はオンボーディングへ遷移する（issue #412）", async () => {
    simulateOAuthResult("signup");

    await render(<SsoCallbackScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/onboarding?fresh=1");
    });
  });

  it("コールバック処理が失敗したらエラー表示に切り替わる", async () => {
    getAuthMock().handleRedirectCallback.mockRejectedValueOnce(
      new Error("oauth error"),
    );

    await render(<SsoCallbackScreen />);

    await waitFor(() => {
      expect(screen.getByTestId("sso-callback-error")).toBeTruthy();
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
