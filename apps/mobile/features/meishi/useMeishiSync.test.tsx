import { AppState } from "react-native";
import { renderHook, waitFor } from "@testing-library/react-native";
import {
  loggedInUser,
  resetAuth,
  signedOutUser,
} from "@mobile/test-utils/auth";
import { useMeishiSync } from "./useMeishiSync";
import * as syncModule from "./sync";

const mockConfirm = jest.fn();
const mockAlert = jest.fn();

jest.mock("@mobile/lib/dialog", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
  alert: (...args: unknown[]) => mockAlert(...args),
}));

let appStateListener: ((state: string) => void) | null = null;
const mockRemove = jest.fn();

beforeEach(() => {
  resetAuth();
  jest.clearAllMocks();
  appStateListener = null;
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, listener) => {
      appStateListener = listener as (state: string) => void;
      return { remove: mockRemove };
    });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("useMeishiSync", () => {
  it("サインイン中にマウント時と AppState が active へ復帰したときに同期を実行する", async () => {
    loggedInUser({ userId: "user_1" });
    const syncSpy = jest
      .spyOn(syncModule, "syncMeishiLibrary")
      .mockResolvedValue({ ok: true, conflicts: [] });

    const { unmount } = await renderHook(() => useMeishiSync());
    await waitFor(() => expect(syncSpy).toHaveBeenCalledTimes(1));

    appStateListener?.("background");
    expect(syncSpy).toHaveBeenCalledTimes(1);

    appStateListener?.("active");
    await waitFor(() => expect(syncSpy).toHaveBeenCalledTimes(2));

    await unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it("未サインイン時は同期を実行しない", async () => {
    signedOutUser();
    const syncSpy = jest
      .spyOn(syncModule, "syncMeishiLibrary")
      .mockResolvedValue({ ok: true, conflicts: [] });

    await renderHook(() => useMeishiSync());
    expect(syncSpy).not.toHaveBeenCalled();
  });

  it("再送で 409 競合が起きたらダイアログを出し、上書き・読み込みの選択を処理する", async () => {
    loggedInUser({ userId: "user_1" });
    const overwriteSpy = jest
      .spyOn(syncModule, "resolveCardConflictWithOverwrite")
      .mockResolvedValue({
        status: "ok",
        card: {
          id: "c1",
          name: "名刺 1",
          document: {
            version: 1,
            canvas: {
              aspectRatio: 1.6,
              background: { kind: "solid", color: "#ffffff" },
            },
            elements: [],
          },
          revision: 3,
          createdAt: new Date(1_000).toISOString(),
          updatedAt: new Date(2_000).toISOString(),
        },
      });
    jest
      .spyOn(syncModule, "syncMeishiLibrary")
      .mockImplementation(async (options) => {
        options?.onConflict?.({
          cardId: "c1",
          cardName: "名刺 1",
          serverCard: {
            id: "c1",
            name: "名刺 1",
            document: {
              version: 1,
              canvas: {
                aspectRatio: 1.6,
                background: { kind: "solid", color: "#111827" },
              },
              elements: [],
            },
            revision: 2,
            createdAt: new Date(1_000).toISOString(),
            updatedAt: new Date(2_000).toISOString(),
          },
        });
        return { ok: true, conflicts: [] };
      });
    mockConfirm.mockImplementation(
      (_title: string, _msg: string, onConfirm: () => void) => onConfirm(),
    );

    await renderHook(() => useMeishiSync());

    await waitFor(() => {
      expect(mockConfirm).toHaveBeenCalledWith(
        "名刺が別の端末で更新されています",
        expect.stringContaining("名刺 1"),
        expect.any(Function),
        expect.objectContaining({
          confirmLabel: "上書きする",
          cancelLabel: "最新を読み込む",
        }),
      );
      expect(overwriteSpy).toHaveBeenCalledWith(
        "c1",
        expect.objectContaining({ revision: 2 }),
      );
    });
  });
});
