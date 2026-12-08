export type GoogleAuthResult =
  | {
      status: "session-created";
      sessionId: string;
      isNewUser: boolean;
    }
  | { status: "cancelled" }
  | { status: "incomplete" }
  | { status: "redirected" };

export type UseGoogleAuth = () => {
  startGoogleAuth: () => Promise<GoogleAuthResult>;
};
