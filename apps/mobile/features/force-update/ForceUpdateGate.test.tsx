import { AppState, Linking, type AppStateStatus } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ForceUpdateGate, APP_STORE_URL } from "./ForceUpdateGate";
import { useForceUpdateStore } from "./store";

const mockFetchMinAppVersion = jest.fn();

jest.mock("./fetchAppRequirements", () => ({
  fetchMinAppVersion: () => mockFetchMinAppVersion(),
}));

jest.mock("@mobile/lib/appInfo", () => ({
  getAppInfo: () => ({ appVersion: "1.0.0" }),
}));

function captureAppStateListener() {
  let listener: ((state: AppStateStatus) => void) | undefined;
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, handler) => {
      listener = handler;
      return { remove: jest.fn() };
    });
  return { emit: (state: AppStateStatus) => listener?.(state) };
}

async function renderGate() {
  await render(<ForceUpdateGate />);
  await act(async () => {});
}

beforeEach(() => {
  jest.restoreAllMocks();
  mockFetchMinAppVersion.mockReset();
  useForceUpdateStore.setState({ required: false });
});

describe("ForceUpdateGate", () => {
  it("取得が重なったときは、後から始めた取得の結果だけを反映する", async () => {
    const appState = captureAppStateListener();
    let resolveFirst: (v: string | null) => void = () => {};
    mockFetchMinAppVersion.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
    );
    mockFetchMinAppVersion.mockResolvedValueOnce(null);
    await renderGate();

    await act(async () => {
      appState.emit("background");
      appState.emit("active");
    });
    await act(async () => resolveFirst("2.0.0"));

    expect(screen.queryByTestId("force-update-screen")).toBeNull();
  });

  it("今の版が最低版を下回ると更新画面を出し、App Store へ誘導する", async () => {
    captureAppStateListener();
    mockFetchMinAppVersion.mockResolvedValue("1.1.0");
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await renderGate();

    expect(screen.getByTestId("force-update-screen")).toBeTruthy();
    expect(useForceUpdateStore.getState().required).toBe(true);
    await fireEvent.press(screen.getByTestId("force-update-open-store"));
    expect(openURL).toHaveBeenCalledWith(APP_STORE_URL);
  });

  it("最低版が未設定・今の版以下なら出さない", async () => {
    captureAppStateListener();
    mockFetchMinAppVersion.mockResolvedValue(null);
    await renderGate();
    expect(screen.queryByTestId("force-update-screen")).toBeNull();

    mockFetchMinAppVersion.mockResolvedValue("1.0.0");
    useForceUpdateStore.setState({ required: false });
    await renderGate();
    expect(screen.queryByTestId("force-update-screen")).toBeNull();
  });

  it("取得に失敗しても通常どおり使える", async () => {
    captureAppStateListener();
    mockFetchMinAppVersion.mockRejectedValue(new Error("offline"));
    await renderGate();

    expect(screen.queryByTestId("force-update-screen")).toBeNull();
    expect(useForceUpdateStore.getState().required).toBe(false);
  });

  it("バックグラウンドからの復帰で取り直し、最低版が下がれば画面を閉じる", async () => {
    const appState = captureAppStateListener();
    mockFetchMinAppVersion.mockResolvedValue("2.0.0");
    await renderGate();
    expect(screen.getByTestId("force-update-screen")).toBeTruthy();

    mockFetchMinAppVersion.mockResolvedValue(null);
    await act(async () => {
      appState.emit("background");
      appState.emit("active");
    });

    expect(mockFetchMinAppVersion).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("force-update-screen")).toBeNull();
  });
});
