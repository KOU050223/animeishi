import { renderHook, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { usePushNotificationSetup } from "./usePushNotificationSetup";
import {
  forgetRegisteredDevice,
  hasRegisteredDevice,
  unregisterThisDevice,
} from "./pushTokenRegistration";

let mockFriends: unknown[] = [];
jest.mock("@mobile/features/friends/useFriends", () => ({
  useFriends: () => ({ data: mockFriends }),
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const permissions = Notifications.getPermissionsAsync as jest.Mock;
const request = Notifications.requestPermissionsAsync as jest.Mock;
const fetchMock = jest.fn(async () => Response.json({ success: true }));

function calledRequests() {
  return (fetchMock.mock.calls as unknown as [RequestInfo, RequestInit?][]).map(
    ([input, init]) => ({
      method: (input instanceof Request ? input.method : init?.method) ?? "GET",
      url: input instanceof Request ? input.url : String(input),
    }),
  );
}

beforeEach(() => {
  resetAuth();
  loggedInUser({ userId: "user_a" }).getToken = async () => "jwt";
  mockFriends = [];
  fetchMock.mockClear();
  global.fetch = fetchMock;
  permissions.mockResolvedValue({ granted: false, canAskAgain: true });
  request.mockClear();
  forgetRegisteredDevice();
});

describe("usePushNotificationSetup", () => {
  it("フレンドがいないうちは許可を求めない", async () => {
    await renderHook(() => usePushNotificationSetup());
    await waitFor(() => expect(permissions).toHaveBeenCalled());
    expect(request).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("フレンドが 1 人以上いれば許可を求め、許可されたらトークンを登録する", async () => {
    mockFriends = [{ id: "f1" }];
    request.mockImplementationOnce(async () => {
      permissions.mockResolvedValue({ granted: true, canAskAgain: true });
      return { granted: true, canAskAgain: true };
    });

    await renderHook(() => usePushNotificationSetup());

    await waitFor(() => expect(hasRegisteredDevice()).toBe(true));
    expect(request).toHaveBeenCalledTimes(1);
    expect(calledRequests()).toEqual([
      expect.objectContaining({
        method: "PUT",
        url: expect.stringContaining("/me/push-tokens"),
      }),
    ]);
  });

  it("許可済みならフレンドがいなくても登録し、サインアウト前の解除で DELETE を呼ぶ", async () => {
    permissions.mockResolvedValue({ granted: true, canAskAgain: true });

    await renderHook(() => usePushNotificationSetup());
    await waitFor(() => expect(hasRegisteredDevice()).toBe(true));
    expect(request).not.toHaveBeenCalled();

    await unregisterThisDevice();
    expect(hasRegisteredDevice()).toBe(false);
    expect(calledRequests().map((r) => r.method)).toEqual(["PUT", "DELETE"]);
  });

  it("この起動中に登録していなくても、許可済みならサインアウト前に端末のトークンを消す", async () => {
    permissions.mockResolvedValue({ granted: true, canAskAgain: true });

    await unregisterThisDevice();

    expect(calledRequests()).toEqual([
      expect.objectContaining({
        method: "DELETE",
        url: expect.stringContaining("/me/push-tokens"),
      }),
    ]);
  });

  it("通知をタップしたら通知の path へ移動する", async () => {
    const listen =
      Notifications.addNotificationResponseReceivedListener as jest.Mock;
    await renderHook(() => usePushNotificationSetup());
    const listener = listen.mock.calls.at(-1)?.[0] as (r: unknown) => void;
    listener({
      notification: {
        request: {
          content: {
            data: { path: "/friends?requests=open" },
          },
        },
      },
    });
    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/friends\?requests=open&openedAt=\d+$/),
    );
  });

  it("フレンド以外の通知 path には開封キーを足さない", async () => {
    const listen =
      Notifications.addNotificationResponseReceivedListener as jest.Mock;
    await renderHook(() => usePushNotificationSetup());
    const listener = listen.mock.calls.at(-1)?.[0] as (r: unknown) => void;
    listener({
      notification: {
        request: {
          content: {
            data: { path: "/thanks" },
          },
        },
      },
    });
    expect(mockPush).toHaveBeenCalledWith("/thanks");
  });
});
