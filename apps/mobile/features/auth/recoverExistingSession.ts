type ClerkClientLike =
  | {
      lastActiveSessionId?: string | null;
      sessions?: ReadonlyArray<{ id: string }>;
      signedInSessions?: ReadonlyArray<{ id: string }>;
    }
  | null
  | undefined;

export type RecoverExistingSessionResult = "activated" | "signed_out";

export async function recoverExistingSession(params: {
  client: ClerkClientLike;
  setActive: (params: { session: string }) => Promise<void>;
  signOut: () => Promise<unknown>;
}): Promise<RecoverExistingSessionResult> {
  const { client, setActive, signOut } = params;

  const sessions = [
    ...(client?.signedInSessions ?? []),
    ...(client?.sessions ?? []),
  ];
  const lastActive = client?.lastActiveSessionId;
  const sessionId =
    (lastActive && sessions.some((s) => s.id === lastActive)
      ? lastActive
      : undefined) ?? sessions[0]?.id;

  if (sessionId) {
    try {
      await setActive({ session: sessionId });
      return "activated";
    } catch {}
  }

  try {
    await signOut();
  } catch {}
  return "signed_out";
}
