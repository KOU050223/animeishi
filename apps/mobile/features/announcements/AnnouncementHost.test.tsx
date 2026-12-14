import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { AppState, Linking, type AppStateStatus } from "react-native";
import { useForceUpdateStore } from "@mobile/features/force-update/store";
import { AnnouncementHost } from "./AnnouncementHost";
import { fetchAnnouncements } from "./fetchAnnouncements";
import type { Announcement } from "./types";

jest.mock("./fetchAnnouncements", () => ({ fetchAnnouncements: jest.fn() }));

const mockFetch = jest.mocked(fetchAnnouncements);
const STORAGE_KEY = "announcements:seen:v1";

const announcement = (id: number, extra: Partial<Announcement> = {}) => ({
  id,
  titleJa: `お知らせ${id}`,
  bodyJa: `本文${id}`,
  titleEn: null,
  bodyEn: null,
  linkUrl: null,
  startsAt: "2026-12-01T00:00:00.000Z",
  ...extra,
});

const savedIds = async () =>
  JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? "null");

describe("AnnouncementHost", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockFetch.mockReset();
    useForceUpdateStore.setState({ required: false });
  });

  it("初めての起動では公開中のお知らせを出さずに既読にする", async () => {
    mockFetch.mockResolvedValue([announcement(1)]);
    await render(<AnnouncementHost />);
    await waitFor(async () => expect(await savedIds()).toEqual([1]));
    expect(screen.queryByTestId("announcement-modal")).toBeNull();
  });

  it("未読のお知らせを 1 件ずつ出し、閉じたら既読にする", async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([1]));
    mockFetch.mockResolvedValue([
      announcement(1),
      announcement(2),
      announcement(3),
    ]);
    await render(<AnnouncementHost />);

    expect(await screen.findByText("お知らせ2")).toBeTruthy();
    expect(screen.queryByText("お知らせ3")).toBeNull();

    await fireEvent.press(screen.getByTestId("announcement-close"));
    expect(await screen.findByText("お知らせ3")).toBeTruthy();
    await waitFor(async () => expect(await savedIds()).toEqual([1, 2]));

    await fireEvent.press(screen.getByTestId("announcement-close"));
    await waitFor(() =>
      expect(screen.queryByTestId("announcement-modal")).toBeNull(),
    );
    await waitFor(async () => expect(await savedIds()).toEqual([1, 2, 3]));
  });

  it("リンクがあれば開くボタンを出し、押すと開いて既読にする", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([]));
    mockFetch.mockResolvedValue([
      announcement(5, { linkUrl: "https://example.com/news" }),
    ]);
    await render(<AnnouncementHost />);

    await fireEvent.press(await screen.findByTestId("announcement-open-link"));
    expect(openURL).toHaveBeenCalledWith("https://example.com/news");
    await waitFor(async () => expect(await savedIds()).toEqual([5]));
    openURL.mockRestore();
  });

  it("リンクが無ければ開くボタンを出さない", async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([]));
    mockFetch.mockResolvedValue([announcement(6)]);
    await render(<AnnouncementHost />);
    expect(await screen.findByText("お知らせ6")).toBeTruthy();
    expect(screen.queryByTestId("announcement-open-link")).toBeNull();
  });

  it("取得に失敗したら何も出さず既読の記録も作らない", async () => {
    mockFetch.mockRejectedValue(new Error("offline"));
    await render(<AnnouncementHost />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(screen.queryByTestId("announcement-modal")).toBeNull();
    expect(await savedIds()).toBeNull();
  });

  it("更新画面が出ているあいだは出さず、更新画面が消えたら出す", async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([]));
    useForceUpdateStore.setState({ required: true });
    mockFetch.mockResolvedValue([announcement(7)]);
    await render(<AnnouncementHost />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(screen.queryByTestId("announcement-modal")).toBeNull();

    await act(async () => useForceUpdateStore.setState({ required: false }));
    expect(await screen.findByText("お知らせ7")).toBeTruthy();
  });

  it("復帰時の取り直しで公開が終わったお知らせは列から外す", async () => {
    let emit: ((state: AppStateStatus) => void) | undefined;
    const listener = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, handler) => {
        emit = handler;
        return { remove: jest.fn() };
      });
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([]));
    mockFetch.mockResolvedValue([announcement(8), announcement(9)]);
    await render(<AnnouncementHost />);
    expect(await screen.findByText("お知らせ8")).toBeTruthy();

    mockFetch.mockResolvedValue([announcement(8)]);
    await act(async () => {
      emit?.("background");
      emit?.("active");
    });
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));

    await fireEvent.press(screen.getByTestId("announcement-close"));
    await waitFor(() =>
      expect(screen.queryByTestId("announcement-modal")).toBeNull(),
    );
    listener.mockRestore();
  });
});
