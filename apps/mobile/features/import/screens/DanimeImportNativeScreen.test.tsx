import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import DanimeImportScreen from "@mobile/app/danime-import";

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
}));

const mockFeatureFlags = { danimeImport: true };
jest.mock("@mobile/lib/featureFlags", () => ({
  featureFlags: {
    get danimeImport() {
      return mockFeatureFlags.danimeImport;
    },
  },
}));

const mockEpisodeJobStatus = jest.fn((_props?: unknown) => null);
jest.mock("@mobile/features/import/components/EpisodeJobStatus", () => ({
  DanimeEpisodeJobStatus: (props: unknown) => mockEpisodeJobStatus(props),
}));

let webViewProps: {
  onShouldStartLoadWithRequest?: (request: {
    url: string;
    isTopFrame: boolean;
  }) => boolean;
} = {};
jest.mock("react-native-webview", () => ({
  WebView: (props: Record<string, unknown>) => {
    webViewProps = props;
    return null;
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  mockFeatureFlags.danimeImport = true;
  webViewProps = {};
});

describe("DanimeImportScreen（ネイティブ・フラグ有効）", () => {
  it("WebView の案内と読み取りボタンを表示する", async () => {
    await render(<DanimeImportScreen />);

    expect(screen.getByTestId("danime-extract-button")).toBeTruthy();
    expect(screen.getByLabelText("戻る")).toBeTruthy();
    expect(screen.queryByTestId("danime-open-web-button")).toBeNull();
    expect(mockEpisodeJobStatus).toHaveBeenCalled();
  });

  it("dアニメストアと dアカウント認証への遷移は WebView 内で許可する", async () => {
    const openURL = jest
      .spyOn(Linking, "openURL")
      .mockImplementation(() => Promise.resolve());
    await render(<DanimeImportScreen />);
    const shouldStart = webViewProps.onShouldStartLoadWithRequest;
    expect(shouldStart).toBeDefined();

    expect(
      shouldStart?.({
        url: "https://animestore.docomo.ne.jp/animestore/ci?workId=99999",
        isTopFrame: true,
      }),
    ).toBe(true);
    expect(
      shouldStart?.({
        url: "https://id.smt.docomo.ne.jp/cgi8/touchtown/oidc/authorizactn?client_id=x",
        isTopFrame: true,
      }),
    ).toBe(true);
    expect(
      shouldStart?.({
        url: "https://cfg.smt.docomo.ne.jp/authx/cgi/baseauth?clientid=x",
        isTopFrame: true,
      }),
    ).toBe(true);
    expect(openURL).not.toHaveBeenCalled();
  });

  it("許可外ドメインへのトップレベル遷移は外部ブラウザで開く", async () => {
    const openURL = jest
      .spyOn(Linking, "openURL")
      .mockImplementation(() => Promise.resolve());
    await render(<DanimeImportScreen />);
    const shouldStart = webViewProps.onShouldStartLoadWithRequest;

    expect(
      shouldStart?.({ url: "https://example.com/", isTopFrame: true }),
    ).toBe(false);
    expect(openURL).toHaveBeenCalledWith("https://example.com/");
  });

  it("iframe などのサブフレーム遷移は外部ブラウザを開かずブロックする", async () => {
    const openURL = jest
      .spyOn(Linking, "openURL")
      .mockImplementation(() => Promise.resolve());
    await render(<DanimeImportScreen />);
    const shouldStart = webViewProps.onShouldStartLoadWithRequest;

    expect(
      shouldStart?.({ url: "https://example.com/ad", isTopFrame: false }),
    ).toBe(false);
    expect(openURL).not.toHaveBeenCalled();
  });
});

describe("DanimeImportScreen（ネイティブ・フラグ無効）", () => {
  beforeEach(() => {
    mockFeatureFlags.danimeImport = false;
  });

  it("Web 版への案内を表示し、取り込み UI は出さない", async () => {
    await render(<DanimeImportScreen />);

    expect(
      screen.getByText("この機能は現在 Web 版でのみ利用できます。"),
    ).toBeTruthy();
    expect(screen.getByTestId("danime-open-web-button")).toBeTruthy();
    expect(screen.queryByTestId("danime-extract-button")).toBeNull();
  });

  it("「Web 版を開く」で Web 版の取り込み画面を外部ブラウザで開く", async () => {
    const openURL = jest
      .spyOn(Linking, "openURL")
      .mockImplementation(() => Promise.resolve());
    await render(<DanimeImportScreen />);

    await fireEvent.press(screen.getByTestId("danime-open-web-button"));

    expect(openURL).toHaveBeenCalledWith(
      expect.stringMatching(/\/danime-import$/),
    );
  });

  it("「戻る」で前の画面へ戻る", async () => {
    await render(<DanimeImportScreen />);

    await fireEvent.press(screen.getByLabelText("戻る"));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
