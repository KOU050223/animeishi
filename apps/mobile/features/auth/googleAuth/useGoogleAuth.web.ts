import { useSignIn } from "@clerk/expo";
import { throwIfAuthError } from "@mobile/features/auth/authErrors";
import type { GoogleAuthResult, UseGoogleAuth } from "./types";

export const useGoogleAuth: UseGoogleAuth = () => {
  const { signIn } = useSignIn();

  const startGoogleAuth = async (): Promise<GoogleAuthResult> => {
    if (!signIn) return { status: "incomplete" };
    const origin = window.location.origin;
    // sso() のパラメータ名は旧 authenticateWithRedirect と意味が逆:
    //   redirectCallbackUrl = IdP からの戻り先（旧 redirectUrl）
    //   redirectUrl         = フロー完了後の最終遷移先（旧 redirectUrlComplete）
    const { error } = await signIn.sso({
      strategy: "oauth_google",
      redirectUrl: `${origin}/`,
      redirectCallbackUrl: `${origin}/sso-callback`,
    });
    throwIfAuthError(error);
    return { status: "redirected" };
  };

  return { startGoogleAuth };
};
