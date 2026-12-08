import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import PasskeyPromptScreen from "@/app/passkey-prompt.web";
import { loggedInUser, resetAuth } from "@/test-utils/auth";
import { passkeyPromptPending } from "@/features/auth/passkeyPromptPending";

const mockReplace = jest.fn();
const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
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

beforeEach(() => {
  jest.clearAllMocks();
  resetAuth();
  mockPasskey = false;
  passkeyPromptPending.current = false;
});

describe("PasskeyPromptScreen（Web、issue #332）", () => {
  it("フラグ有効ではパスキー登録促進を表示する", async () => {
    mockPasskey = true;
    loggedInUser();

    await render(<PasskeyPromptScreen />);

    expect(screen.getByTestId("register-passkey-button")).toBeTruthy();
    expect(screen.getByTestId("skip-passkey-button")).toBeTruthy();
  });

  it("「あとで」でオンボーディングへ遷移する", async () => {
    mockPasskey = true;
    loggedInUser();

    await render(<PasskeyPromptScreen />);
    await fireEvent.press(screen.getByTestId("skip-passkey-button"));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/onboarding?fresh=1");
    });
  });

  it("既にパスキーを持っているユーザーは促さずオンボーディングへ遷移する", async () => {
    mockPasskey = true;
    const auth = loggedInUser();
    auth.user!.passkeys = [{ id: "pk_1" }];

    await render(<PasskeyPromptScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/onboarding?fresh=1");
    });
    expect(screen.queryByTestId("register-passkey-button")).toBeNull();
  });

  it("フラグ無効では促進を出さずホームへリダイレクトする", async () => {
    loggedInUser();

    await render(<PasskeyPromptScreen />);

    expect(mockRedirect).toHaveBeenCalledWith("/");
    expect(screen.queryByTestId("register-passkey-button")).toBeNull();
  });
});
