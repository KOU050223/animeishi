import React from "react";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import SignInScreen from "@mobile/app/(auth)/sign-in";
import { loggedInUser, resetAuth, getAuthMock } from "@mobile/test-utils/auth";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

async function fillCredentials(email: string, password: string) {
  await fireEvent.changeText(screen.getByTestId("email-input"), email);
  await fireEvent.changeText(screen.getByTestId("password-input"), password);
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetAuth();
});

describe("認証シナリオ: サインイン → ログアウト → 再サインイン", () => {
  it("ログイン → ログアウト → 別アカウントで再ログインが成功する", async () => {
    const auth = getAuthMock();

    auth.signIn.outcome = {
      status: "complete",
      createdSessionId: "session_first",
    };

    const { rerender } = await render(<SignInScreen />);
    await fillCredentials("first@example.com", "StrongPass1");
    await fireEvent.press(screen.getByTestId("sign-in-button"));

    await waitFor(() => {
      expect(auth.setActive).toHaveBeenCalledWith({ session: "session_first" });
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
    expect(auth.isSignedIn).toBe(true);

    await auth.signOut();
    expect(auth.isSignedIn).toBe(false);

    auth.signIn.outcome = {
      status: "complete",
      createdSessionId: "session_second",
    };
    await rerender(<SignInScreen />);
    await fillCredentials("second@example.com", "StrongPass1");
    await fireEvent.press(screen.getByTestId("sign-in-button"));

    await waitFor(() => {
      expect(auth.signIn.password).toHaveBeenLastCalledWith({
        identifier: "second@example.com",
        password: "StrongPass1",
      });
      expect(auth.setActive).toHaveBeenLastCalledWith({
        session: "session_second",
      });
    });
    expect(auth.isSignedIn).toBe(true);
  });

  it("サインイン済みのまま再度サインインすると、先にサインアウトしてから新セッションを張る", async () => {
    const auth = loggedInUser();
    auth.signIn.outcome = {
      status: "complete",
      createdSessionId: "session_relogin",
    };

    await render(<SignInScreen />);
    await fillCredentials("again@example.com", "StrongPass1");
    await fireEvent.press(screen.getByTestId("sign-in-button"));

    await waitFor(() => {
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(auth.setActive).toHaveBeenCalledWith({
        session: "session_relogin",
      });
    });

    expect(auth.signOut.mock.invocationCallOrder[0]!).toBeLessThan(
      auth.signIn.password.mock.invocationCallOrder[0]!,
    );
  });
});

describe("認証シナリオ: 色々変な行動をするパターン", () => {
  it("エラーで失敗 → 入力を直して再試行すると成功する（リカバリ）", async () => {
    const auth = getAuthMock();

    auth.signIn.password.mockResolvedValueOnce({
      error: {
        errors: [{ code: "form_password_incorrect", message: "wrong" }],
      },
    });

    await render(<SignInScreen />);
    await fillCredentials("user@example.com", "WrongPass1");
    await fireEvent.press(screen.getByTestId("sign-in-button"));

    await waitFor(() => {
      expect(screen.getByTestId("error-message")).toBeTruthy();
    });
    expect(auth.setActive).not.toHaveBeenCalled();

    auth.signIn.outcome = {
      status: "complete",
      createdSessionId: "session_recover",
    };
    await fireEvent.changeText(
      screen.getByTestId("password-input"),
      "CorrectPass1",
    );
    await fireEvent.press(screen.getByTestId("sign-in-button"));

    await waitFor(() => {
      expect(auth.setActive).toHaveBeenCalledWith({
        session: "session_recover",
      });
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
    expect(screen.queryByTestId("error-message")).toBeNull();
  });

  it("ローディング中はボタンが無効化され、二重送信されない", async () => {
    const auth = getAuthMock();

    let resolvePassword!: (value: { error: unknown }) => void;
    auth.signIn.password.mockImplementationOnce(() =>
      new Promise<{ error: unknown }>((resolve) => {
        resolvePassword = resolve;
      }).then((r) => {
        auth.signIn.status = "complete";
        auth.signIn.createdSessionId = "session_x";
        return r;
      }),
    );

    await render(<SignInScreen />);
    await fillCredentials("user@example.com", "StrongPass1");

    const button = screen.getByTestId("sign-in-button");
    // RNTL 14 の fireEvent はハンドラの返す Promise まで act で待つ。
    // onPress が未解決の create を await するため、press を act に委ねると
    // 永遠に返らない。Pressable の onClick を act 内で同期起動だけして
    // loading=true をコミットさせ、戻り値の Promise は act に渡さない。
    await act(() => {
      button.props.onClick?.({});
    });
    await fireEvent.press(button);
    await fireEvent.press(button);

    expect(auth.signIn.password).toHaveBeenCalledTimes(1);

    resolvePassword({ error: null });
    await waitFor(() => {
      expect(auth.setActive).toHaveBeenCalled();
    });
  });

  it("空入力で連打してもバリデーションで弾かれ、API は一度も呼ばれない", async () => {
    const auth = getAuthMock();

    await render(<SignInScreen />);
    const button = screen.getByTestId("sign-in-button");
    await fireEvent.press(button);
    await fireEvent.press(button);
    await fireEvent.press(button);

    await waitFor(() => {
      expect(screen.getByTestId("error-message")).toBeTruthy();
    });
    expect(auth.signIn.password).not.toHaveBeenCalled();
    expect(auth.setActive).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("2要素認証が必要なステータスではホームへ遷移せず理由を表示する", async () => {
    const auth = getAuthMock();
    auth.signIn.outcome = { status: "needs_second_factor" };

    await render(<SignInScreen />);
    await fillCredentials("2fa@example.com", "StrongPass1");
    await fireEvent.press(screen.getByTestId("sign-in-button"));

    await waitFor(() => {
      expect(screen.getByTestId("error-message")).toBeTruthy();
    });
    expect(auth.setActive).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
