import {
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";
import { WorkDetailContext } from "@mobile/features/works/workDetailContext";
import {
  PublicSeasonScreen,
  type PublicSeasonInitialData,
} from "./PublicSeasonScreen";

const mockSetParams = jest.fn();
const mockUsePublicSeasonWorks = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ setParams: mockSetParams }),
  Stack: {
    Screen: ({ options }: { options?: { title?: string } }) => {
      const { Text } = jest.requireActual("react-native");
      return options?.title ? (
        <Text testID="screen-title">{options.title}</Text>
      ) : null;
    },
  },
}));

jest.mock("@mobile/features/works/usePublicSeasonWorks", () => ({
  usePublicSeasonWorks: (...args: unknown[]) =>
    mockUsePublicSeasonWorks(...args),
}));

function work(annictWorkId: number, title: string, watchersCount: number) {
  return {
    annictWorkId,
    nodeId: `n${annictWorkId}`,
    state: null,
    title,
    titleKana: null,
    titleEn: null,
    seasonName: "2025-spring",
    seasonYear: 2025,
    imageUrl: null,
    malAnimeId: null,
    watchersCount,
    resolvedImageUrl: null,
    hostedImageUrl: null,
    genres: null,
  };
}

const WORKS = [
  work(1, "あいうえお", 10),
  work(2, "かきくけこ", 300),
  work(3, "さしすせそ", 50),
];

function listState(overrides: Record<string, unknown> = {}) {
  return {
    works: WORKS,
    isLoading: false,
    isPlaceholderData: false,
    isFetching: false,
    isError: false,
    refetch: jest.fn(),
    ...overrides,
  };
}

const mockOpenWork = jest.fn();

async function renderScreen(
  season: string | undefined,
  initialData?: PublicSeasonInitialData,
) {
  await render(
    <WorkDetailContext.Provider value={mockOpenWork}>
      <PublicSeasonScreen
        params={season !== undefined ? { season } : {}}
        initialData={initialData}
      />
    </WorkDetailContext.Provider>,
  );
}

function renderedTitles() {
  return screen
    .getAllByTestId(/^public-season-item-/)
    .map((el) => el.props.testID as string);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUsePublicSeasonWorks.mockReturnValue(listState());
});

describe("PublicSeasonScreen", () => {
  it("指定シーズンの作品を人気順で出し、タイトル順に切り替えられる", async () => {
    await renderScreen("2025-spring");

    expect(mockUsePublicSeasonWorks).toHaveBeenCalledWith(
      "2025-spring",
      undefined,
    );
    expect(screen.getByTestId("screen-title")).toHaveTextContent("2025年 春");
    expect(renderedTitles()).toEqual([
      "public-season-item-2",
      "public-season-item-3",
      "public-season-item-1",
    ]);

    await fireEvent.press(screen.getByLabelText("タイトル"));
    expect(renderedTitles()).toEqual([
      "public-season-item-1",
      "public-season-item-2",
      "public-season-item-3",
    ]);
  });

  it("ログインが必要な操作（推し・リスト追加）は出さない", async () => {
    await renderScreen("2025-spring");

    const card = screen.getByTestId("public-season-item-1");
    expect(within(card).queryByLabelText(/推し/)).toBeNull();
    expect(within(card).queryByLabelText(/リストに追加/)).toBeNull();
  });

  it("作品をタップすると作品詳細シートを開く", async () => {
    await renderScreen("2025-spring");

    await fireEvent.press(screen.getByTestId("public-season-item-2"));
    expect(mockOpenWork).toHaveBeenCalledWith(
      expect.objectContaining({
        annictWorkId: 2,
        title: "かきくけこ",
        seasonName: "2025-spring",
        seasonYear: 2025,
      }),
    );
  });

  it("別のクールを選ぶと URL のシーズンを書き換える", async () => {
    await renderScreen("2025-spring");

    await fireEvent.press(screen.getByTestId("season-filter-season-winter"));
    expect(mockSetParams).toHaveBeenCalledWith({ season: "2025-winter" });
  });

  it("年だけのシーズンも開ける", async () => {
    await renderScreen("2025");

    expect(mockUsePublicSeasonWorks).toHaveBeenCalledWith("2025", undefined);
    expect(screen.getByTestId("screen-title")).toHaveTextContent("2025年");
  });

  it("シーズンの形式が不正なら案内を出し、取得しない", async () => {
    await renderScreen("spring");

    expect(screen.getByText("シーズンが見つかりません")).toBeTruthy();
    expect(mockUsePublicSeasonWorks).not.toHaveBeenCalled();
  });

  it("取得に失敗したら再試行できる", async () => {
    const refetch = jest.fn();
    mockUsePublicSeasonWorks.mockReturnValue(
      listState({ works: undefined, isError: true, refetch }),
    );
    await renderScreen("2025-spring");

    await fireEvent.press(screen.getByTestId("public-season-retry"));
    expect(refetch).toHaveBeenCalled();
  });

  it("同じシーズンの初期データがあれば usePublicSeasonWorks へ渡し、別シーズンには渡さない", async () => {
    const initialData: PublicSeasonInitialData = {
      season: "2025-spring",
      works: WORKS,
      fetchedAt: 1_700_000_000_000,
    };
    await renderScreen("2025-spring", initialData);
    expect(mockUsePublicSeasonWorks).toHaveBeenCalledWith("2025-spring", {
      works: WORKS,
      fetchedAt: 1_700_000_000_000,
    });

    mockUsePublicSeasonWorks.mockClear();
    await renderScreen("2025-winter", initialData);
    expect(mockUsePublicSeasonWorks).toHaveBeenCalledWith(
      "2025-winter",
      undefined,
    );
  });

  it("初期データの作品がある状態での再取得失敗では一覧を消さない", async () => {
    mockUsePublicSeasonWorks.mockReturnValue(listState({ isError: true }));
    await renderScreen("2025-spring");

    expect(screen.queryByTestId("public-season-error")).toBeNull();
    expect(renderedTitles()).toHaveLength(3);
  });
});
