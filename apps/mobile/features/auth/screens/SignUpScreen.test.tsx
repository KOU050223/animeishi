import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { Platform } from "react-native";
import SignUpScreen from "@/app/(auth)/sign-up";
import { resetAuth, getAuthMock, loggedInUser } from "@/test-utils/auth";
import { passkeyPromptPending } from "@/features/auth/passkeyPromptPending";
import { onboardingPending } from "@/features/onboarding";
import { trackEvent } from "@/lib/events";

const mockReplace = jest.fn();
let mockSearchParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => mockSearchParams,
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

let mockPasskey = false;
jest.mock("@/lib/featureFlags", () => ({
  get featureFlags() {
    return {
      googleSignIn: true,
      passkey: mockPasskey,
    };
  },
}));

jest.mock("@/lib/events", () => ({ trackEvent: jest.fn() }));

beforeEach(async () => {
  jest.clearAllMocks();
  mockSearchParams = {};
  resetAuth();
  mockPasskey = false;
  passkeyPromptPending.current = false;
  onboardingPending.current = false;
  Object.defineProperty(Platform, "OS", { value: "ios" });
});

describe("SignUpScreen", () => {
  it("共有ページの CTA から来たら入口付きで CTA タップを計測する", async () => {
    mockSearchParams = { from: "share_tier_list" };
    await render(<SignUpScreen />);

    expect(trackEvent).toHaveBeenCalledWith(
      "guest_cta_tap",
      { source: "share_tier_list" },
      { screen: "sign-up" },
    );
  });

  it("入口が無い・未知なら CTA タップを計測しない", async () => {
    await render(<SignUpScreen />);
    mockSearchParams = { from: "unknown" };
    await render(<SignUpScreen />);

    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("フォームが正しくレンダリングされる", async () => {
    await render(<SignUpScreen />);
    expect(screen.getByTestId("email-input")).toBeTruthy();
    expect(screen.getByTestId("username-input")).toBeTruthy();
    expect(screen.getByTestId("password-input")).toBeTruthy();
    expect(screen.getByTestId("password-confirmation-input")).toBeTruthy();
    expect(screen.getByTestId("sign-up-button")).toBeTruthy();
  });

  it("利用規約・プライバシーポリシーへのリンクを表示する", async () => {
    await render(<SignUpScreen />);

    expect(screen.getByText("利用規約")).toBeTruthy();
    expect(screen.getByText("プライバシーポリシー")).toBeTruthy();
    expect(
      screen.getByText(
        "アカウントを作成することで、以下に同意したものとみなします",
      ),
    ).toBeTruthy();
  });

  it("WebではClerk CAPTCHAのマウント先をレンダリングする", async () => {
    Object.defineProperty(Platform, "OS", { value: "web" });

    const { container } = await render(<SignUpScreen />);

    expect(
      container.queryAll((node) => node.props.id === "clerk-captcha")[0],
    ).toBeTruthy();
  });

  it("パスワードが一致しない場合にバリデーションエラーが表示される", async () => {
    const auth = getAuthMock();
    await render(<SignUpScreen />);
    await fireEvent.changeText(
      screen.getByTestId("email-input"),
      "test@example.com",
    );
    await fireEvent.changeText(
      screen.getByTestId("username-input"),
      "testuser",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "StrongPass1",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-confirmation-input"),
      "Different1",
    );
    await fireEvent.press(screen.getByTestId("sign-up-button"));

    await waitFor(() => {
      expect(screen.getByTestId("error-message")).toBeTruthy();
    });
    expect(auth.signUp.password).not.toHaveBeenCalled();
  });

  it("正しい入力でメール認証フローへ進む（メール認証必須の設定）", async () => {
    const auth = getAuthMock();
    auth.signUp.outcome = {
      status: "missing_requirements",
      unverifiedFields: ["email_address"],
      missingFields: [],
    };

    await render(<SignUpScreen />);
    await fireEvent.changeText(
      screen.getByTestId("email-input"),
      "test@example.com",
    );
    await fireEvent.changeText(
      screen.getByTestId("username-input"),
      "testuser",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "StrongPass1",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-confirmation-input"),
      "StrongPass1",
    );
    await fireEvent.press(screen.getByTestId("sign-up-button"));

    await waitFor(() => {
      expect(auth.signUp.password).toHaveBeenCalledWith({
        emailAddress: "test@example.com",
        password: "StrongPass1",
        username: "testuser",
      });
      expect(auth.signUp.verifications.sendEmailCode).toHaveBeenCalled();
      expect(screen.getByTestId("verification-code-input")).toBeTruthy();
    });
  });

  it("認証コードを送信するとサインアップが完了しオンボーディングへ遷移する", async () => {
    const auth = getAuthMock();
    auth.signUp.outcome = {
      status: "missing_requirements",
      unverifiedFields: ["email_address"],
      missingFields: [],
    };

    await render(<SignUpScreen />);
    await fireEvent.changeText(
      screen.getByTestId("email-input"),
      "test@example.com",
    );
    await fireEvent.changeText(
      screen.getByTestId("username-input"),
      "testuser",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "StrongPass1",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-confirmation-input"),
      "StrongPass1",
    );
    await fireEvent.press(screen.getByTestId("sign-up-button"));

    await waitFor(() => {
      expect(screen.getByTestId("verification-code-input")).toBeTruthy();
    });

    auth.signUp.outcome = {
      status: "complete",
      createdSessionId: "session_456",
    };
    await fireEvent.changeText(
      screen.getByTestId("verification-code-input"),
      "123456",
    );
    await fireEvent.press(screen.getByTestId("verify-button"));

    await waitFor(() => {
      expect(auth.signUp.verifications.verifyEmailCode).toHaveBeenCalledWith({
        code: "123456",
      });
      expect(auth.setActive).toHaveBeenCalledWith({ session: "session_456" });
      expect(mockReplace).toHaveBeenCalledWith("/onboarding");
    });
  });

  it("メール認証不要の設定では password() 直後にセッションを有効化してオンボーディングへ遷移する", async () => {
    const auth = getAuthMock();
    auth.signUp.outcome = {
      status: "complete",
      createdSessionId: "session_new",
    };

    await render(<SignUpScreen />);
    await fireEvent.changeText(
      screen.getByTestId("email-input"),
      "test@example.com",
    );
    await fireEvent.changeText(
      screen.getByTestId("username-input"),
      "testuser",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "StrongPass1",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-confirmation-input"),
      "StrongPass1",
    );
    await fireEvent.press(screen.getByTestId("sign-up-button"));

    await waitFor(() => {
      expect(auth.setActive).toHaveBeenCalledWith({ session: "session_new" });
      expect(mockReplace).toHaveBeenCalledWith("/onboarding");
    });
    expect(auth.signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
    expect(screen.queryByTestId("verification-code-input")).toBeNull();
  });

  it("complete でもメール認証待ちでもない場合はエラーを表示して止まる", async () => {
    const auth = getAuthMock();
    auth.signUp.outcome = {
      status: "missing_requirements",
      unverifiedFields: [],
      missingFields: ["phone_number"],
    };

    await render(<SignUpScreen />);
    await fireEvent.changeText(
      screen.getByTestId("email-input"),
      "test@example.com",
    );
    await fireEvent.changeText(
      screen.getByTestId("username-input"),
      "testuser",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "StrongPass1",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-confirmation-input"),
      "StrongPass1",
    );
    await fireEvent.press(screen.getByTestId("sign-up-button"));

    await waitFor(() => {
      expect(screen.getByTestId("error-message")).toBeTruthy();
    });
    expect(auth.signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
    expect(auth.setActive).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("session_exists エラーでは既存セッションを活性化してホームへ遷移する", async () => {
    const auth = getAuthMock();
    auth.client.signedInSessions = [{ id: "sess_existing" }];
    auth.signUp.password.mockResolvedValueOnce({
      error: {
        errors: [
          { code: "session_exists", message: "You're already signed in" },
        ],
      },
    });

    await render(<SignUpScreen />);
    await fireEvent.changeText(
      screen.getByTestId("email-input"),
      "test@example.com",
    );
    await fireEvent.changeText(
      screen.getByTestId("username-input"),
      "testuser",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "StrongPass1",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-confirmation-input"),
      "StrongPass1",
    );
    await fireEvent.press(screen.getByTestId("sign-up-button"));

    await waitFor(() => {
      expect(auth.setActive).toHaveBeenCalledWith({
        session: "sess_existing",
      });
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
    expect(screen.queryByTestId("error-message")).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("session_exists で既存セッションを取り出せない場合はサインアウトして再試行を促す", async () => {
    const auth = getAuthMock();
    auth.signUp.password.mockResolvedValueOnce({
      error: {
        errors: [
          { code: "session_exists", message: "You're already signed in" },
        ],
      },
    });

    await render(<SignUpScreen />);
    await fireEvent.changeText(
      screen.getByTestId("email-input"),
      "test@example.com",
    );
    await fireEvent.changeText(
      screen.getByTestId("username-input"),
      "testuser",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "StrongPass1",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-confirmation-input"),
      "StrongPass1",
    );
    await fireEvent.press(screen.getByTestId("sign-up-button"));

    await waitFor(() => {
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("error-message")).toBeTruthy();
    });
    expect(auth.setActive).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  describe("パスキー登録促進（issue #326）", () => {
    async function fillAndSubmit() {
      await fireEvent.changeText(
        screen.getByTestId("email-input"),
        "test@example.com",
      );
      await fireEvent.changeText(
        screen.getByTestId("username-input"),
        "testuser",
      );
      await fireEvent.changeText(
        screen.getByTestId("password-input"),
        "StrongPass1",
      );
      await fireEvent.changeText(
        screen.getByTestId("password-confirmation-input"),
        "StrongPass1",
      );
      await fireEvent.press(screen.getByTestId("sign-up-button"));
    }

    it("フラグ有効ではサインアップ完了後にパスキー促進ステップを表示し、「あとで」でオンボーディングへ", async () => {
      mockPasskey = true;
      const auth = loggedInUser();
      auth.signUp.outcome = {
        status: "complete",
        createdSessionId: "session_new",
      };

      await render(<SignUpScreen />);
      await fillAndSubmit();

      await waitFor(() => {
        expect(auth.setActive).toHaveBeenCalledWith({
          session: "session_new",
        });
        expect(screen.getByTestId("register-passkey-button")).toBeTruthy();
      });
      expect(passkeyPromptPending.current).toBe(true);
      expect(mockReplace).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByTestId("skip-passkey-button"));
      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith("/onboarding");
      });
      expect(passkeyPromptPending.current).toBe(false);
      expect(onboardingPending.current).toBe(true);
      onboardingPending.current = false;
    });

    it("フラグ有効では登録成功でもオンボーディングへ進む", async () => {
      mockPasskey = true;
      const auth = loggedInUser();
      auth.signUp.outcome = {
        status: "complete",
        createdSessionId: "session_new",
      };

      await render(<SignUpScreen />);
      await fillAndSubmit();

      await waitFor(() => {
        expect(screen.getByTestId("register-passkey-button")).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId("register-passkey-button"));
      await waitFor(() => {
        expect(auth.user?.createPasskey).toHaveBeenCalledTimes(1);
        expect(mockReplace).toHaveBeenCalledWith("/onboarding");
      });
      expect(passkeyPromptPending.current).toBe(false);
      onboardingPending.current = false;
    });

    it("フラグ有効ではメール認証の完了後にも促進ステップを表示する", async () => {
      mockPasskey = true;
      const auth = loggedInUser();
      auth.signUp.outcome = {
        status: "missing_requirements",
        unverifiedFields: ["email_address"],
        missingFields: [],
      };

      await render(<SignUpScreen />);
      await fillAndSubmit();

      await waitFor(() => {
        expect(screen.getByTestId("verification-code-input")).toBeTruthy();
      });

      auth.signUp.outcome = {
        status: "complete",
        createdSessionId: "session_456",
      };

      await fireEvent.changeText(
        screen.getByTestId("verification-code-input"),
        "123456",
      );
      await fireEvent.press(screen.getByTestId("verify-button"));

      await waitFor(() => {
        expect(screen.getByTestId("register-passkey-button")).toBeTruthy();
      });
      expect(passkeyPromptPending.current).toBe(true);
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it("フラグ無効では促進を出さずオンボーディングへ遷移する", async () => {
      const auth = getAuthMock();
      auth.signUp.outcome = {
        status: "complete",
        createdSessionId: "session_new",
      };

      await render(<SignUpScreen />);
      await fillAndSubmit();

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith("/onboarding");
      });
      expect(passkeyPromptPending.current).toBe(false);
      expect(onboardingPending.current).toBe(true);
      expect(screen.queryByTestId("register-passkey-button")).toBeNull();
      onboardingPending.current = false;
    });

    it("finalize が { error } ではなく例外で失敗しても促進フラグは解除される", async () => {
      mockPasskey = true;
      const auth = loggedInUser();
      auth.signUp.outcome = {
        status: "complete",
        createdSessionId: "session_new",
      };
      auth.signUp.finalize.mockRejectedValueOnce(new Error("network error"));

      await render(<SignUpScreen />);
      await fillAndSubmit();

      await waitFor(() => {
        expect(screen.getByTestId("error-message")).toBeTruthy();
      });
      expect(passkeyPromptPending.current).toBe(false);
      expect(screen.queryByTestId("register-passkey-button")).toBeNull();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe("Google サインアップ（issue #89）", () => {
    it("既存ユーザーの SSO フロー成功はホームへ遷移する", async () => {
      const auth = getAuthMock();
      auth.startSSOFlow.mockResolvedValueOnce({
        createdSessionId: "session_google",
        authSessionResult: { type: "success" },
      });

      await render(<SignUpScreen />);
      await fireEvent.press(screen.getByTestId("google-sign-in-button"));

      await waitFor(() => {
        expect(auth.startSSOFlow).toHaveBeenCalledWith(
          expect.objectContaining({ strategy: "oauth_google" }),
        );
        expect(auth.setActive).toHaveBeenCalledWith({
          session: "session_google",
        });
        expect(mockReplace).toHaveBeenCalledWith("/");
      });
    });

    it("新規ユーザーの SSO フロー成功はオンボーディングへ遷移する（issue #412）", async () => {
      const auth = getAuthMock();
      auth.startSSOFlow.mockResolvedValueOnce({
        createdSessionId: "session_google",
        authSessionResult: { type: "success" },
        signUp: { status: "complete" },
      });

      await render(<SignUpScreen />);
      await fireEvent.press(screen.getByTestId("google-sign-in-button"));

      await waitFor(() => {
        expect(auth.setActive).toHaveBeenCalledWith({
          session: "session_google",
        });
        expect(mockReplace).toHaveBeenCalledWith("/onboarding");
      });
      expect(onboardingPending.current).toBe(true);
      onboardingPending.current = false;
    });
  });
});
