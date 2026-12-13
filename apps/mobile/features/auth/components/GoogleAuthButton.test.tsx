import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { GoogleAuthButton } from "@mobile/features/auth/components/GoogleAuthButton";
import { usePostAuthFlowStore } from "@mobile/features/auth/postAuthFlow";
import { resetAuth, getAuthMock } from "@mobile/test-utils/auth";
import type { GoogleAuthResult } from "@mobile/features/auth/googleAuth";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

const mockStartGoogleAuth = jest.fn<Promise<GoogleAuthResult>, []>();
jest.mock("@mobile/features/auth/googleAuth", () => ({
  useGoogleAuth: () => ({ startGoogleAuth: mockStartGoogleAuth }),
}));

const onError = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  resetAuth();
  usePostAuthFlowStore.getState().reset();
});

describe("GoogleAuthButton", () => {
  it("新規ユーザーの Google 登録は setActive より前に pending を立ててオンボーディングへ", async () => {
    const auth = getAuthMock();
    mockStartGoogleAuth.mockResolvedValue({
      status: "session-created",
      sessionId: "session_google_new",
      isNewUser: true,
    });

    let stateAtSetActive: string | null = null;
    auth.setActive.mockImplementation(async () => {
      stateAtSetActive = usePostAuthFlowStore.getState().state;
    });

    await render(<GoogleAuthButton onError={onError} />);
    await fireEvent.press(screen.getByTestId("google-sign-in-button"));

    await waitFor(() => {
      expect(auth.setActive).toHaveBeenCalledWith({
        session: "session_google_new",
      });
      expect(mockReplace).toHaveBeenCalledWith("/onboarding");
    });
    expect(stateAtSetActive).toBe("onboarding");
    expect(usePostAuthFlowStore.getState().state).toBe("onboarding");
  });

  it("setActive が失敗した新規登録は pending を戻してエラーを表示する", async () => {
    const auth = getAuthMock();
    mockStartGoogleAuth.mockResolvedValue({
      status: "session-created",
      sessionId: "session_google_new",
      isNewUser: true,
    });
    auth.setActive.mockRejectedValueOnce(new Error("setActive failed"));

    await render(<GoogleAuthButton onError={onError} />);
    await fireEvent.press(screen.getByTestId("google-sign-in-button"));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        "Google でのサインインに失敗しました",
      );
    });
    expect(usePostAuthFlowStore.getState().state).toBe("idle");
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("既存ユーザーの Google サインインは pending を立てずホームへ", async () => {
    const auth = getAuthMock();
    mockStartGoogleAuth.mockResolvedValue({
      status: "session-created",
      sessionId: "session_google_existing",
      isNewUser: false,
    });

    await render(<GoogleAuthButton onError={onError} />);
    await fireEvent.press(screen.getByTestId("google-sign-in-button"));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
    expect(auth.setActive).toHaveBeenCalledWith({
      session: "session_google_existing",
    });
    expect(usePostAuthFlowStore.getState().state).toBe("idle");
  });
});
