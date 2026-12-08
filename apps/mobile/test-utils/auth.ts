// 型・実装ともにモック本体を直接参照する。moduleNameMapper はランタイム解決
// のみで型を伴わないため、ヘルパー API（getMockClerkState 等）は本物の
// @clerk/expo の型には存在せず、相対 import が必要。
import {
  getMockClerkState,
  resetMockClerkState,
  setMockClerkState,
} from "../__mocks__/@clerk/expo";

type LoggedInOptions = {
  userId?: string;
  username?: string | null;
};

export function loggedInUser(options: LoggedInOptions = {}) {
  const userId = options.userId ?? "user_test";
  const username = options.username ?? "testuser";
  setMockClerkState({
    isSignedIn: true,
    userId,
    user: {
      id: userId,
      username,
      passkeys: [],
      createPasskey: jest.fn(async () => ({ id: "passkey_mock" })),
    },
  });
  return getMockClerkState();
}

export function signedOutUser() {
  setMockClerkState({ isSignedIn: false, userId: null, user: null });
  return getMockClerkState();
}

export function resetAuth() {
  resetMockClerkState();
}

export function getAuthMock() {
  return getMockClerkState();
}
