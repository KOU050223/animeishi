import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import * as Clipboard from "expo-clipboard";
import { QrSection } from "@mobile/features/friends/components/QrSection";
import { alert } from "@mobile/lib/dialog";
import { ApiRequestError } from "@mobile/lib/apiError";
import { parseQrPayload } from "@mobile/features/friends/qrParser";
import {
  loggedInUser,
  resetAuth,
  signedOutUser,
} from "@mobile/test-utils/auth";

const mockQRCodeProps = jest.fn();
jest.mock("react-native-qrcode-svg", () => {
  const React = require("react");
  const { Text } = require("react-native");
  const MockQRCode = (props: {
    value: string;
    size?: number;
    testID?: string;
  }) => {
    mockQRCodeProps(props);
    return React.createElement(
      Text,
      { testID: props.testID ?? "qr-code" },
      props.value,
    );
  };
  return { __esModule: true, default: MockQRCode };
});

let capturedCameraProps: {
  onMountError?: (event: { nativeEvent: { message: string } }) => void;
} | null = null;
jest.mock("expo-camera", () => ({
  CameraView: (props: {
    onMountError?: (event: { nativeEvent: { message: string } }) => void;
    testID?: string;
  }) => {
    capturedCameraProps = props;
    const { View } = require("react-native");
    const React = require("react");
    return React.createElement(View, { testID: props.testID });
  },
  useCameraPermissions: () => [
    { granted: true, canAskAgain: true, expires: "never", status: "granted" },
    jest.fn(),
  ],
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require("react");
    React.useEffect(effect, [effect]);
  },
}));

const mockAddFriendMutate = jest.fn();
const mockEnqueueExchange = jest.fn();
jest.mock("@mobile/features/friends/exchangeQueue", () => ({
  enqueueExchange: (item: unknown) => mockEnqueueExchange(item),
}));

let mockQrToken: { token: string; expiresAt: number } | undefined = {
  token: "test-qt-token",
  expiresAt: 1999999999,
};
jest.mock("@mobile/features/friends/useFriends", () => ({
  useFriends: () => ({ data: [] }),
  useAddFriend: () => ({ mutate: mockAddFriendMutate, isPending: false }),
  useQrExchangeToken: () => ({ data: mockQrToken }),
}));

let mockOfflineToken: string | null = null;
jest.mock("@mobile/features/friends/offlineExchangeToken", () => ({
  readOfflineExchangeToken: () => Promise.resolve(mockOfflineToken),
  saveOfflineExchangeToken: jest.fn(),
}));

const mockScannerReset = jest.fn();
const mockRequestPermission = jest.fn();
let capturedOnScanned:
  | ((result: {
      userId: string;
      qrToken?: string;
      offlineToken?: string;
      miniMeishi?: { username?: string; avatarUrl?: string };
      raw: string;
    }) => void)
  | undefined;
let mockScannerPermission: { granted: boolean } | null = { granted: true };
jest.mock("@mobile/features/friends/useQrScanner", () => ({
  useQrScanner: (options: {
    onScanned?: (result: {
      userId: string;
      qrToken?: string;
      offlineToken?: string;
      miniMeishi?: { username?: string; avatarUrl?: string };
      raw: string;
    }) => void;
  }) => {
    capturedOnScanned = options.onScanned;
    return {
      permission: mockScannerPermission,
      requestPermission: mockRequestPermission,
      scanned: false,
      handleBarcodeScanned: jest.fn(),
      reset: mockScannerReset,
    };
  },
}));

let mockNearbySupported = false;
let mockNearbyPlatformAvailable = false;
jest.mock("@mobile/features/friends/nearbyExchange", () => ({
  nearbyExchange: {
    get platformAvailable() {
      return mockNearbyPlatformAvailable;
    },
    isSupported: () => mockNearbySupported,
  },
}));
jest.mock(
  "@mobile/features/friends/components/nearby/NearbyExchangeView",
  () => ({
    NearbyExchangeView: ({ onShowQr }: { onShowQr: () => void }) => {
      const { Text } = require("react-native");
      const React = require("react");
      return React.createElement(
        Text,
        { testID: "nearby-exchange-view-stub", onPress: onShowQr },
        "nearby",
      );
    },
  }),
);

jest.mock("@mobile/lib/haptics", () => ({
  haptics: {
    success: jest.fn(),
    warning: jest.fn(),
    selection: jest.fn(),
    impactLight: jest.fn(),
  },
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: jest.fn(),
  confirm: jest.fn(),
}));

const mockShareTierListUrl = jest.fn();
jest.mock("@mobile/features/tier-lists/share", () => ({
  shareTierListUrl: (url: string) => mockShareTierListUrl(url),
}));

const mockSaveQrImage = jest.fn();
jest.mock("@mobile/features/friends/qrImage", () => ({
  saveQrImage: (...args: unknown[]) => mockSaveQrImage(...args),
}));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(async () => {}),
}));

jest.mock("@mobile/lib/profileUrl", () => ({
  buildProfileUrl: (userId: string | null | undefined) =>
    userId ? `https://animeishi.uomi.dev/user/${userId}` : null,
  buildShareProfileUrl: (
    userId: string | null | undefined,
    handle?: string | null,
  ) =>
    userId
      ? handle
        ? `https://animeishi.uomi.dev/${handle}`
        : `https://animeishi.uomi.dev/user/${userId}`
      : null,
}));

const mockMeishiCardProps = jest.fn();
jest.mock("@mobile/features/meishi/components/MeishiCard", () => ({
  MeishiCard: (props: unknown) => {
    mockMeishiCardProps(props);
    const { Text } = require("react-native");
    const React = require("react");
    return React.createElement(Text, { testID: "meishi-card-stub" });
  },
}));

let mockProfile:
  | {
      username: string;
      handle?: string | undefined;
      basicVisibility?: "public" | "friends" | undefined;
    }
  | undefined = {
  username: "テストユーザー",
};
jest.mock("@mobile/features/me/useProfile", () => ({
  useProfile: () => ({ data: mockProfile }),
}));

let mockMeishiCards: { id: string; name: string; document: unknown }[] = [];
let mockDefaultCardId: string | null = null;
jest.mock("@mobile/features/meishi/useMeishiLibrary", () => ({
  useMeishiLibrary: () => ({
    library: {
      version: 1,
      cards: mockMeishiCards,
      defaultCardId: mockDefaultCardId,
    },
    loaded: true,
    cards: mockMeishiCards,
    defaultCard:
      mockMeishiCards.find((card) => card.id === mockDefaultCardId) ?? null,
    reload: jest.fn(),
    addCard: jest.fn(),
    duplicateCard: jest.fn(),
    removeCard: jest.fn(),
    setDefault: jest.fn(),
    updateCardDocument: jest.fn(),
  }),
}));

const USER_ID = "user_2abcDEF1234567890ghijKLMN";

const meishiDoc = (tag: string) => ({
  version: 1 as const,
  canvas: {
    aspectRatio: 1.6,
    background: { kind: "solid" as const, color: tag },
  },
  elements: [],
});

const PARTNER_PROFILE = {
  id: "user_partner",
  username: "交換相手",
  bio: "よろしく",
  favoriteQuote: null,
  profileImageUrl: null,
  genres: [],
};

function mockPublicProfileFetch(meishiSnapshotUrl: string | null) {
  global.fetch = jest.fn(async () => ({
    status: 200,
    ok: true,
    json: async () => ({ ...PARTNER_PROFILE, id: USER_ID, meishiSnapshotUrl }),
  })) as unknown as typeof fetch;
}

// expo-image の Image は testID を持たないため、要素タイプで拾う
// （DiscoverUsers.test.tsx と同じ手法）。
const findExpoImages = () =>
  screen.container.queryAll(
    (node) => typeof node.type === "string" && node.type.endsWith("ExpoImage"),
  );

function wrapper({ children }: { children: React.ReactNode }) {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetAuth();
  capturedOnScanned = undefined;
  capturedCameraProps = null;
  mockScannerPermission = { granted: true };
  mockNearbySupported = false;
  mockNearbyPlatformAvailable = false;
  mockProfile = { username: "テストユーザー" };
  mockMeishiCards = [];
  mockDefaultCardId = null;
  mockQrToken = { token: "test-qt-token", expiresAt: 1999999999 };
  mockOfflineToken = null;
  mockEnqueueExchange.mockResolvedValue({
    id: "queue-id",
    friendId: "user_partner",
    scannedAt: "2026-11-21T10:00:00.000Z",
  });
  global.fetch = jest.fn(async () => ({
    status: 200,
    ok: true,
    json: async () => PARTNER_PROFILE,
  })) as unknown as typeof fetch;
});

describe("マイQR（QR コード生成）", () => {
  it("カードが画面高さに収まらないときセグメントに被さらないよう、カードと共有ボタンはスクロール可能なコンテナ内にある", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    const scroll = screen.getByTestId("qr-generate-scroll");
    expect(within(scroll).getByTestId("qr-code-container")).toBeTruthy();
    expect(within(scroll).getByTestId("qr-share-link")).toBeTruthy();
    expect(within(scroll).getByTestId("qr-copy-link")).toBeTruthy();
    expect(within(scroll).getByTestId("qr-save-image")).toBeTruthy();
  });

  it("Web 版プロフィール URL に対面交換トークンとミニ名刺を付けて QR に埋め込む", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    const qrValue = mockQRCodeProps.mock.calls
      .map((c) => c[0].value as string)
      .find((v) => v.includes("?qt="));
    expect(qrValue).toContain(
      `https://animeishi.uomi.dev/user/${USER_ID}?qt=test-qt-token`,
    );
    expect(qrValue).toContain("&mc=");
    expect(parseQrPayload(qrValue)?.miniMeishi).toEqual({
      username: "テストユーザー",
    });
  });

  it("トークン未取得時はトークン無しの URL に落ちる", async () => {
    mockQrToken = undefined;
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(mockQRCodeProps).toHaveBeenCalledWith(
      expect.objectContaining({
        value: `https://animeishi.uomi.dev/user/${USER_ID}`,
      }),
    );
  });

  it("qt を取得できずキャッシュ済みの ot があるとき ?ot= とミニ名刺を載せる（issue #680）", async () => {
    mockQrToken = undefined;
    mockOfflineToken = "cached-ot-token";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() =>
      expect(mockQRCodeProps).toHaveBeenCalledWith(
        expect.objectContaining({
          value: expect.stringContaining("?ot=cached-ot-token"),
        }),
      ),
    );
    const qrValue = mockQRCodeProps.mock.calls
      .map((c) => c[0].value as string)
      .find((v) => v.includes("?ot="));
    expect(qrValue).not.toContain("qt=");
    expect(qrValue).toContain("&mc=");
    expect(parseQrPayload(qrValue)?.offlineToken).toBe("cached-ot-token");
    expect(parseQrPayload(qrValue)?.miniMeishi).toEqual({
      username: "テストユーザー",
    });
  });

  it("qt があればキャッシュ済みの ot があっても載せない", async () => {
    mockOfflineToken = "cached-ot-token";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() =>
      expect(mockQRCodeProps).toHaveBeenCalledWith(
        expect.objectContaining({
          value: expect.stringContaining("?qt=test-qt-token"),
        }),
      ),
    );
    const qrValue = mockQRCodeProps.mock.calls
      .map((c) => c[0].value as string)
      .find((v) => v.includes("?qt="));
    expect(qrValue).not.toContain("ot=");
  });

  it("qt が期限切れならキャッシュ済みの ot にフォールバックする", async () => {
    mockQrToken = { token: "expired-qt", expiresAt: 1_000_000_000 };
    mockOfflineToken = "cached-ot-token";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() =>
      expect(mockQRCodeProps).toHaveBeenCalledWith(
        expect.objectContaining({
          value: expect.stringContaining("?ot=cached-ot-token"),
        }),
      ),
    );
  });

  it("表示中の qt が期限を迎えると再取得を待たずに ot へ切り替わる", async () => {
    mockQrToken = {
      token: "short-lived-qt",
      expiresAt: Math.floor(Date.now() / 1000) + 1,
    };
    mockOfflineToken = "cached-ot-token";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() =>
      expect(mockQRCodeProps).toHaveBeenCalledWith(
        expect.objectContaining({
          value: expect.stringContaining("?qt=short-lived-qt"),
        }),
      ),
    );

    await waitFor(
      () =>
        expect(mockQRCodeProps).toHaveBeenCalledWith(
          expect.objectContaining({
            value: expect.stringContaining("?ot=cached-ot-token"),
          }),
        ),
      { timeout: 5000 },
    );
  });

  it("画像で保存のキャプチャ対象はトークン無しの URL を載せた QR カード", async () => {
    mockSaveQrImage.mockResolvedValue(undefined);
    mockOfflineToken = "cached-ot-token";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(mockQRCodeProps).toHaveBeenCalledWith(
      expect.objectContaining({
        value: `https://animeishi.uomi.dev/user/${USER_ID}`,
      }),
    );

    await fireEvent.press(screen.getByTestId("qr-save-image"));

    await waitFor(() =>
      expect(mockSaveQrImage).toHaveBeenCalledWith(
        expect.objectContaining({
          current: expect.objectContaining({
            props: expect.objectContaining({ testID: "qr-save-card" }),
          }),
        }),
        expect.anything(),
      ),
    );
  });

  it("生の userId ではなく /user/<id> 形式の URL になる", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    const qr = screen.getByTestId("qr-code");
    expect(qr.props.children).toContain(`/user/${USER_ID}`);
    expect(qr.props.children).not.toBe(USER_ID);
  });

  it("リンクの共有・コピーにはトークンを載せない", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByTestId("qr-copy-link"));

    await waitFor(() =>
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
        `https://animeishi.uomi.dev/user/${USER_ID}`,
      ),
    );
  });

  it("ハンドルがあるときコピー用 URL は短縮形、QR は恒久 URL のままにする", async () => {
    mockProfile = { username: "テストユーザー", handle: "test_handle" };
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    const qr = screen.getByTestId("qr-code");
    expect(qr.props.children).toContain(`/user/${USER_ID}`);
    expect(qr.props.children).not.toContain("/test_handle");

    await fireEvent.press(screen.getByTestId("qr-copy-link"));

    await waitFor(() =>
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
        "https://animeishi.uomi.dev/test_handle",
      ),
    );
  });

  it("未サインインなら QR を表示しない", async () => {
    signedOutUser();
    await render(<QrSection />, { wrapper });

    expect(mockQRCodeProps).not.toHaveBeenCalled();
    expect(
      screen.getByText("QR コードを表示するにはサインインしてください"),
    ).toBeTruthy();
  });

  it("リンクをコピーでプロフィール URL がクリップボードに入り「コピーしました」になる", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByTestId("qr-copy-link"));

    await waitFor(() =>
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
        `https://animeishi.uomi.dev/user/${USER_ID}`,
      ),
    );
    await waitFor(() =>
      expect(screen.getByText("コピーしました")).toBeTruthy(),
    );
  });

  it("リンクを共有で共有処理にプロフィール URL が渡される", async () => {
    mockShareTierListUrl.mockResolvedValue("shared");
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByTestId("qr-share-link"));

    await waitFor(() =>
      expect(mockShareTierListUrl).toHaveBeenCalledWith(
        `https://animeishi.uomi.dev/user/${USER_ID}`,
      ),
    );
  });

  it("共有を自動で渡せなかった（blocked）ときは URL 入りのアラートを出す", async () => {
    mockShareTierListUrl.mockResolvedValue("blocked");
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByTestId("qr-share-link"));

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "共有できませんでした",
        `https://animeishi.uomi.dev/user/${USER_ID}`,
        { okLabel: "OK" },
      ),
    );
  });

  it("画像で保存で QR カードの画像化・保存が呼ばれる", async () => {
    mockSaveQrImage.mockResolvedValue(undefined);
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByTestId("qr-save-image"));

    await waitFor(() =>
      expect(mockSaveQrImage).toHaveBeenCalledWith(
        expect.objectContaining({ current: expect.anything() }),
        expect.objectContaining({
          title: "マイ QR",
          backgroundColor: "#ffffff",
        }),
      ),
    );
  });

  it("名刺ライブラリが空のとき名刺には document が渡らず、ユーザー名が表示される", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(mockMeishiCardProps).toHaveBeenCalledWith(
      expect.objectContaining({
        document: null,
        username: "テストユーザー",
      }),
    );
    expect(screen.getByTestId("qr-owner-username").props.children).toBe(
      "テストユーザー",
    );
    expect(screen.queryByTestId("qr-meishi-picker")).toBeNull();
  });

  it("既定の名刺の document が名刺に渡り、プロフィール URL が共有 URL と一致する", async () => {
    const docA = meishiDoc("#111");
    const docB = meishiDoc("#222");
    mockMeishiCards = [
      { id: "card-a", name: "名刺 1", document: docA },
      { id: "card-b", name: "名刺 2", document: docB },
    ];
    mockDefaultCardId = "card-a";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(mockMeishiCardProps).toHaveBeenCalledWith(
      expect.objectContaining({
        document: docA,
        profileUrl: `https://animeishi.uomi.dev/user/${USER_ID}`,
      }),
    );
  });

  it("複数の名刺があるとき渡す名刺を切り替えられる", async () => {
    const docA = meishiDoc("#111");
    const docB = meishiDoc("#222");
    mockMeishiCards = [
      { id: "card-a", name: "名刺 1", document: docA },
      { id: "card-b", name: "名刺 2", document: docB },
    ];
    mockDefaultCardId = "card-a";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(screen.getByText("名刺 1（既定）")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("qr-meishi-pick-card-b"));

    expect(mockMeishiCardProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ document: docB }),
    );

    await fireEvent.press(screen.getByTestId("qr-meishi-pick-card-a"));

    expect(mockMeishiCardProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ document: docA }),
    );
  });

  it("名刺が 1 枚だけのとき渡す名刺の切り替えは出さない", async () => {
    mockMeishiCards = [
      { id: "card-a", name: "名刺 1", document: meishiDoc("#111") },
    ];
    mockDefaultCardId = "card-a";
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(screen.queryByTestId("qr-meishi-picker")).toBeNull();
  });

  it("既定の名刺に公開スナップショットがあるとき画像を出し、読み込み完了まで端末内レンダリングを見せる（issue #593/#595）", async () => {
    mockMeishiCards = [
      { id: "card-a", name: "名刺 1", document: meishiDoc("#111") },
    ];
    mockDefaultCardId = "card-a";
    mockPublicProfileFetch(
      "https://api.example/me/meishi-assets/x/public-snapshot.png?v=v1",
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() => expect(findExpoImages()).toHaveLength(1));
    const image = findExpoImages()[0];
    if (!image) throw new Error("ExpoImage が見つかりません");
    expect(JSON.stringify(image.props.source)).toContain(
      "public-snapshot.png?v=v1",
    );
    expect(screen.getByTestId("meishi-card-stub")).toBeTruthy();

    await fireEvent(image, "onLoad", {
      nativeEvent: { source: { width: 1280, height: 824 } },
    });

    const fallback = screen.getByTestId("meishi-snapshot-a11y-fallback");
    expect(fallback.props.pointerEvents).toBe("none");
    expect(within(fallback).getByTestId("meishi-card-stub")).toBeTruthy();
  });

  it("既定の名刺でも公開スナップショットが無ければ端末内レンダリングのままにする", async () => {
    mockMeishiCards = [
      { id: "card-a", name: "名刺 1", document: meishiDoc("#111") },
    ];
    mockDefaultCardId = "card-a";
    mockPublicProfileFetch(null);
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    expect(findExpoImages()).toHaveLength(0);
    expect(screen.getByTestId("meishi-card-stub")).toBeTruthy();
  });

  it("既定以外の名刺を選んだときは公開スナップショットを使わず端末内レンダリングにする", async () => {
    const docA = meishiDoc("#111");
    const docB = meishiDoc("#222");
    mockMeishiCards = [
      { id: "card-a", name: "名刺 1", document: docA },
      { id: "card-b", name: "名刺 2", document: docB },
    ];
    mockDefaultCardId = "card-a";
    mockPublicProfileFetch(
      "https://api.example/me/meishi-assets/x/public-snapshot.png?v=v1",
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() => expect(findExpoImages()).toHaveLength(1));
    await fireEvent.press(screen.getByTestId("qr-meishi-pick-card-b"));

    expect(findExpoImages()).toHaveLength(0);
    expect(mockMeishiCardProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ document: docB }),
    );
  });

  it("基本情報が交換した相手だけのとき警告を出し、「公開設定を開く」でプロフィール編集へ遷移する（issue #676）", async () => {
    mockProfile = { username: "テストユーザー", basicVisibility: "friends" };
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    const warning = screen.getByTestId("qr-private-warning");
    expect(
      within(warning).getByText(
        "プロフィールが非公開のため、アプリを持っていない相手には名刺が表示されません",
      ),
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId("qr-private-warning-open-settings"),
    );

    expect(mockPush).toHaveBeenCalledWith("/profile-edit");
  });

  it.each(["public" as const, undefined])(
    "基本情報の公開範囲が %s のとき警告は出さない",
    async (basicVisibility) => {
      mockProfile = { username: "テストユーザー", basicVisibility };
      loggedInUser({ userId: USER_ID });
      await render(<QrSection />, { wrapper });

      expect(screen.queryByTestId("qr-private-warning")).toBeNull();
    },
  );

  it("スナップショット画像の読み込みに失敗したら端末内レンダリングにフォールバックする", async () => {
    mockMeishiCards = [
      { id: "card-a", name: "名刺 1", document: meishiDoc("#111") },
    ];
    mockDefaultCardId = "card-a";
    mockPublicProfileFetch(
      "https://api.example/me/meishi-assets/x/public-snapshot.png?v=v1",
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await waitFor(() => expect(findExpoImages()).toHaveLength(1));
    await fireEvent(findExpoImages()[0]!, "onError", { nativeEvent: {} });

    expect(findExpoImages()).toHaveLength(0);
    expect(screen.getByTestId("meishi-card-stub")).toBeTruthy();
  });
});

describe("スキャン", () => {
  it("スキャンタブに切り替えられる", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));

    expect(screen.getByText("QR コードを枠内に収めてください")).toBeTruthy();
  });

  it("トークン付き QR のフレンド追加が成立したら名刺交換成立の演出を出し、「プロフィールを見る」で遷移する", async () => {
    mockAddFriendMutate.mockImplementation(
      (
        _vars: unknown,
        options?: { onSuccess?: (result: { meetingCount: number }) => void },
      ) => options?.onSuccess?.({ meetingCount: 1 }),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        qrToken: "scanned-qt",
        raw: "https://animeishi.uomi.dev/user/user_partner?qt=scanned-qt",
      }),
    );

    expect(mockAddFriendMutate).toHaveBeenCalledWith(
      { friendId: "user_partner", qrToken: "scanned-qt" },
      expect.any(Object),
    );
    await waitFor(() => expect(screen.getByText("名刺交換成立")).toBeTruthy());
    expect(alert).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("exchange-success-profile-link"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[uid]",
      params: { uid: "user_partner" },
    });
    expect(mockScannerReset).toHaveBeenCalled();
  });

  it("成立演出を「閉じる」で閉じるとスキャン状態がリセットされる", async () => {
    mockAddFriendMutate.mockImplementation(
      (
        _vars: unknown,
        options?: { onSuccess?: (result: { meetingCount: number }) => void },
      ) => options?.onSuccess?.({ meetingCount: 1 }),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        qrToken: "scanned-qt",
        raw: "https://animeishi.uomi.dev/user/user_partner?qt=scanned-qt",
      }),
    );
    await waitFor(() => expect(screen.getByText("名刺交換成立")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("exchange-success-close"));

    expect(mockScannerReset).toHaveBeenCalled();
    expect(screen.queryByTestId("exchange-success-overlay")).toBeNull();
  });

  it("ot だけ載った QR は offlineToken で即時追加を試す（issue #680）", async () => {
    mockAddFriendMutate.mockImplementation(
      (
        _vars: unknown,
        options?: { onSuccess?: (result: { meetingCount: number }) => void },
      ) => options?.onSuccess?.({ meetingCount: 1 }),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        offlineToken: "scanned-ot",
        raw: "https://animeishi.uomi.dev/user/user_partner?ot=scanned-ot",
      }),
    );

    expect(mockAddFriendMutate).toHaveBeenCalledWith(
      {
        friendId: "user_partner",
        qrToken: undefined,
        offlineToken: "scanned-ot",
      },
      expect.any(Object),
    );
    await waitFor(() => expect(screen.getByText("名刺交換成立")).toBeTruthy());
  });

  it("トークン無しの QR（共有 URL）は即時追加せずプロフィールへ誘導する", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        raw: "https://animeishi.uomi.dev/user/user_partner",
      }),
    );

    expect(mockAddFriendMutate).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[uid]",
      params: { uid: "user_partner" },
    });
    expect(mockScannerReset).toHaveBeenCalled();
  });

  it("期限切れトークン（qr_exchange_required）は alert の後プロフィールへ誘導する", async () => {
    mockAddFriendMutate.mockImplementation(
      (_vars: unknown, options?: { onError?: (e: unknown) => void }) =>
        options?.onError?.(
          new ApiRequestError(
            403,
            "QR の有効期限が切れています",
            "qr_exchange_required",
          ),
        ),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        qrToken: "expired-qt",
        raw: "https://animeishi.uomi.dev/user/user_partner?qt=expired-qt",
      }),
    );

    expect(alert).toHaveBeenCalledWith(
      "QR の有効期限が切れています",
      "プロフィール画面からフレンド申請を送れます",
      { okLabel: "OK", onClose: expect.any(Function) },
    );
    const onClose = jest.mocked(alert).mock.calls[0]?.[2]?.onClose;
    await act(async () => onClose?.());
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[uid]",
      params: { uid: "user_partner" },
    });
  });

  it("カメラ権限が拒否されているときは許可を求めるフォールバックを出す", async () => {
    mockScannerPermission = { granted: false };
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));

    expect(
      screen.getByText("QR コードをスキャンするにはカメラの許可が必要です"),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("scan-fallback-retry"));

    expect(mockRequestPermission).toHaveBeenCalled();
  });

  it("カメラの起動に失敗したらフォールバックを出し、再試行で再マウントする", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    expect(screen.getByTestId("qr-camera-view")).toBeTruthy();

    await act(async () =>
      capturedCameraProps?.onMountError?.({
        nativeEvent: { message: "Could not start camera" },
      }),
    );

    expect(screen.getByText("カメラを起動できませんでした")).toBeTruthy();
    expect(screen.queryByTestId("qr-camera-view")).toBeNull();

    await fireEvent.press(screen.getByTestId("scan-fallback-retry"));

    expect(screen.getByTestId("qr-camera-view")).toBeTruthy();
  });

  it("フレンド追加に失敗したら従来どおりエラーの alert を出す", async () => {
    mockAddFriendMutate.mockImplementation(
      (_vars: unknown, options?: { onError?: (e: unknown) => void }) =>
        options?.onError?.(
          new ApiRequestError(500, "フレンド追加に失敗しました"),
        ),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        qrToken: "scanned-qt",
        raw: "https://animeishi.uomi.dev/user/user_partner?qt=scanned-qt",
      }),
    );

    expect(alert).toHaveBeenCalledWith(
      "追加できませんでした",
      "フレンド追加に失敗しました",
      { okLabel: "OK", onClose: expect.any(Function) },
    );
    expect(screen.queryByTestId("exchange-success-overlay")).toBeNull();
  });

  it("POST がネットワークに届かない失敗では交換キューへ積み、オフライン受付画面を出す（issue #681）", async () => {
    mockAddFriendMutate.mockImplementation(
      (_vars: unknown, options?: { onError?: (e: unknown) => void }) =>
        options?.onError?.(new TypeError("Network request failed")),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        offlineToken: "scanned-ot",
        miniMeishi: { username: "オフライン相手" },
        raw: "https://animeishi.uomi.dev/user/user_partner?ot=scanned-ot",
      }),
    );

    await waitFor(() =>
      expect(mockEnqueueExchange).toHaveBeenCalledWith(
        expect.objectContaining({
          friendId: "user_partner",
          offlineToken: "scanned-ot",
          miniMeishi: { username: "オフライン相手" },
        }),
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByText("接続が回復したら名刺交換が完了します"),
      ).toBeTruthy(),
    );
    expect(screen.getByText("オフライン相手")).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("exchange-queued-close"));
    expect(mockScannerReset).toHaveBeenCalled();
    expect(screen.queryByTestId("exchange-queued-overlay")).toBeNull();
  });

  it("成立画面の「自分の QR も見せる」でマイ QR 表示へ切り替わる（issue #682）", async () => {
    mockAddFriendMutate.mockImplementation(
      (
        _vars: unknown,
        options?: { onSuccess?: (result: { meetingCount: number }) => void },
      ) => options?.onSuccess?.({ meetingCount: 1 }),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        qrToken: "scanned-qt",
        raw: "https://animeishi.uomi.dev/user/user_partner?qt=scanned-qt",
      }),
    );
    await waitFor(() => expect(screen.getByText("名刺交換成立")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("exchange-success-show-my-qr"));

    expect(screen.queryByTestId("exchange-success-overlay")).toBeNull();
    expect(screen.getByTestId("qr-generate-scroll")).toBeTruthy();
    expect(screen.getByTestId("qr-code-container")).toBeTruthy();
  });

  it("オフライン受付画面の「自分の QR も見せる」でもマイ QR 表示へ切り替わる", async () => {
    mockAddFriendMutate.mockImplementation(
      (_vars: unknown, options?: { onError?: (e: unknown) => void }) =>
        options?.onError?.(new TypeError("Network request failed")),
    );
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        offlineToken: "scanned-ot",
        raw: "https://animeishi.uomi.dev/user/user_partner?ot=scanned-ot",
      }),
    );
    await waitFor(() =>
      expect(screen.getByText("名刺交換を受け付けました")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("exchange-queued-show-my-qr"));

    expect(screen.queryByTestId("exchange-queued-overlay")).toBeNull();
    expect(screen.getByTestId("qr-generate-scroll")).toBeTruthy();
    expect(screen.getByTestId("qr-code-container")).toBeTruthy();
  });

  it("キューへの保存自体に失敗したら従来どおりエラーの alert を出す", async () => {
    mockAddFriendMutate.mockImplementation(
      (_vars: unknown, options?: { onError?: (e: unknown) => void }) =>
        options?.onError?.(new TypeError("Network request failed")),
    );
    mockEnqueueExchange.mockRejectedValueOnce(new Error("storage full"));
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    await fireEvent.press(screen.getByLabelText("スキャン"));
    await act(async () =>
      capturedOnScanned?.({
        userId: "user_partner",
        offlineToken: "scanned-ot",
        raw: "https://animeishi.uomi.dev/user/user_partner?ot=scanned-ot",
      }),
    );

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "追加できませんでした",
        "フレンド追加に失敗しました",
        { okLabel: "OK", onClose: expect.any(Function) },
      ),
    );
    expect(screen.queryByTestId("exchange-queued-overlay")).toBeNull();
  });
});

describe("近づける（issue #693）", () => {
  it("対応端末では「近づける」が既定で開き、QR へ切り替えられる", async () => {
    mockNearbyPlatformAvailable = true;
    mockNearbySupported = true;
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(screen.getByTestId("nearby-exchange-view-stub")).toBeTruthy();
    expect(screen.queryByTestId("qr-generate-scroll")).toBeNull();

    await fireEvent.press(screen.getByTestId("nearby-exchange-view-stub"));
    expect(screen.getByTestId("qr-generate-scroll")).toBeTruthy();
  });

  it("UWB 非対応の iPhone でも「近づける」を既定にする（近くの人をタップして交換できる）", async () => {
    mockNearbyPlatformAvailable = true;
    mockNearbySupported = false;
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(screen.getByTestId("nearby-exchange-view-stub")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("マイQR"));
    expect(screen.getByTestId("qr-generate-scroll")).toBeTruthy();
  });

  it("近づけて交換の実装が無いプラットフォームでは「近づける」を出さない", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection />, { wrapper });

    expect(screen.queryByTestId("qr-mode-nearby")).toBeNull();
    expect(screen.getByTestId("qr-generate-scroll")).toBeTruthy();
  });
});

describe("QR 交換画面からの初期モード", () => {
  it("scan 指定では最初からカメラを開く", async () => {
    loggedInUser({ userId: USER_ID });
    await render(<QrSection initialMode="scan" />, { wrapper });

    expect(screen.getByTestId("qr-camera-view")).toBeTruthy();
    expect(screen.queryByTestId("qr-generate-scroll")).toBeNull();
  });

  it("generate 指定では近づけて交換が使える端末でもマイ QR を開く", async () => {
    mockNearbyPlatformAvailable = true;
    loggedInUser({ userId: USER_ID });
    await render(<QrSection initialMode="generate" />, { wrapper });

    expect(screen.getByTestId("qr-generate-scroll")).toBeTruthy();
    expect(screen.queryByTestId("nearby-exchange-view-stub")).toBeNull();
  });
});
