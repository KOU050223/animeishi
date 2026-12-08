type MockUser = {
  id: string;
  username: string | null;
  passkeys: Array<{ id: string }>;
  createPasskey: jest.Mock;
};

type MockOutcome = {
  error?: unknown;
} & Record<string, unknown>;

type MockSignIn = {
  id: string | null;
  status: string | null;
  createdSessionId: string | null;
  existingSession?: { sessionId: string };
  outcome: MockOutcome | null;
  create: jest.Mock;
  password: jest.Mock;
  passkey: jest.Mock;
  sso: jest.Mock;
  resetPasswordEmailCode: {
    sendCode: jest.Mock;
    verifyCode: jest.Mock;
    submitPassword: jest.Mock;
  };
  mfa: {
    sendEmailCode: jest.Mock;
    verifyEmailCode: jest.Mock;
  };
  ticket: jest.Mock;
  finalize: jest.Mock;
};

type MockSignUp = {
  id: string | null;
  status: string | null;
  createdSessionId: string | null;
  unverifiedFields: string[];
  missingFields: string[];
  existingSession?: { sessionId: string };
  outcome: MockOutcome | null;
  password: jest.Mock;
  sso: jest.Mock;
  verifications: {
    sendEmailCode: jest.Mock;
    verifyEmailCode: jest.Mock;
  };
  finalize: jest.Mock;
};

type MockClerkState = {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  user: MockUser | null;
  getToken: () => Promise<string | null>;
  signOut: jest.Mock;
  setActive: jest.Mock;
  signIn: MockSignIn;
  signUp: MockSignUp;
  startSSOFlow: jest.Mock;
  handleRedirectCallback: jest.Mock;
  client: {
    sessions: Array<{ id: string }>;
    signedInSessions: Array<{ id: string }>;
    lastActiveSessionId: string | null;
  };
};

function applyOutcome(resource: { outcome: MockOutcome | null }): {
  error: unknown;
} {
  const outcome = resource.outcome;
  resource.outcome = null;
  if (!outcome) return { error: null };
  const { error, ...fields } = outcome;
  Object.assign(resource, fields);
  return { error: error ?? null };
}

async function finalizeResource(resource: {
  outcome: MockOutcome | null;
  createdSessionId: string | null;
}): Promise<{ error: unknown }> {
  const { error } = applyOutcome(resource);
  if (error) return { error };
  await state.setActive({ session: resource.createdSessionId });
  return { error: null };
}

function createDefaultState(): MockClerkState {
  const signIn: MockSignIn = {
    id: null,
    status: null,
    createdSessionId: null,
    outcome: null,
    create: jest.fn(async () => applyOutcome(signIn)),
    password: jest.fn(async () => applyOutcome(signIn)),
    resetPasswordEmailCode: {
      sendCode: jest.fn(async () => applyOutcome(signIn)),
      verifyCode: jest.fn(async () => applyOutcome(signIn)),
      submitPassword: jest.fn(async () => applyOutcome(signIn)),
    },
    mfa: {
      sendEmailCode: jest.fn(async () => applyOutcome(signIn)),
      verifyEmailCode: jest.fn(async () => applyOutcome(signIn)),
    },
    ticket: jest.fn(async () => applyOutcome(signIn)),
    passkey: jest.fn(async () => applyOutcome(signIn)),
    sso: jest.fn(async () => applyOutcome(signIn)),
    finalize: jest.fn(async () => finalizeResource(signIn)),
  };
  const signUp: MockSignUp = {
    id: null,
    status: null,
    createdSessionId: null,
    unverifiedFields: [],
    missingFields: [],
    outcome: null,
    password: jest.fn(async () => applyOutcome(signUp)),
    sso: jest.fn(async () => applyOutcome(signUp)),
    verifications: {
      sendEmailCode: jest.fn(async () => applyOutcome(signUp)),
      verifyEmailCode: jest.fn(async () => applyOutcome(signUp)),
    },
    finalize: jest.fn(async () => finalizeResource(signUp)),
  };
  return {
    isLoaded: true,
    isSignedIn: false,
    userId: null,
    user: null,
    getToken: async () => null,
    signOut: jest.fn(async () => {
      state.isSignedIn = false;
      state.userId = null;
      state.user = null;
    }),
    setActive: jest.fn(async () => {
      state.isSignedIn = true;
    }),
    signIn,
    signUp,
    startSSOFlow: jest.fn(),
    handleRedirectCallback: jest.fn(),
    client: {
      sessions: [],
      signedInSessions: [],
      lastActiveSessionId: null,
    },
  };
}

let state: MockClerkState = createDefaultState();

export function getMockClerkState(): MockClerkState {
  return state;
}

export function setMockClerkState(patch: Partial<MockClerkState>): void {
  state = { ...state, ...patch };
}

export function resetMockClerkState(): void {
  state = createDefaultState();
}

export const useAuth = () => ({
  isLoaded: state.isLoaded,
  isSignedIn: state.isSignedIn,
  userId: state.userId,
  getToken: state.getToken,
  signOut: state.signOut,
});

export const useUser = () => ({
  user: state.user,
  isLoaded: state.isLoaded,
});

const emptySignInErrors = {
  fields: { identifier: null, password: null, code: null },
  raw: null,
  global: null,
};

const emptySignUpErrors = {
  fields: {
    firstName: null,
    lastName: null,
    emailAddress: null,
    phoneNumber: null,
    password: null,
    username: null,
    code: null,
    captcha: null,
    legalAccepted: null,
  },
  raw: null,
  global: null,
};

export const useSignIn = () => ({
  signIn: state.isLoaded ? state.signIn : null,
  errors: emptySignInErrors,
  fetchStatus: "idle" as const,
});

export const useSignUp = () => ({
  signUp: state.isLoaded ? state.signUp : null,
  errors: emptySignUpErrors,
  fetchStatus: "idle" as const,
});

export const useClerk = () => ({
  client: state.client,
  setActive: state.setActive,
  handleRedirectCallback: state.handleRedirectCallback,
});

export const getClerkInstance = () => ({
  session: state.isSignedIn ? { getToken: state.getToken } : null,
});

export const useSSO = () => ({
  startSSOFlow: state.startSSOFlow,
});

export const ClerkProvider = ({ children }: { children: unknown }) => children;
