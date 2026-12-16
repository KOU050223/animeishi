import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import OnboardingScreen from "@mobile/app/onboarding";
import { usePostAuthFlowStore } from "@mobile/features/auth/postAuthFlow";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { captureAnalyticsEvent } from "@mobile/lib/analytics/client";

const mockReplace = jest.fn();
const mockRedirect = jest.fn();
let mockParams: { fresh?: string } = {};
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));

const mockMutateAsync = jest.fn().mockResolvedValue({});
jest.mock("@mobile/features/favorites/useFavorites", () => ({
  useAddFavorite: () => ({ mutateAsync: mockMutateAsync }),
}));
const mockUpdateProfileAsync = jest.fn().mockResolvedValue({});
jest.mock("@mobile/features/me/useProfile", () => ({
  useUpdateProfile: () => ({ mutateAsync: mockUpdateProfileAsync }),
}));

function fakeWork(annictWorkId: number) {
  return {
    annictWorkId,
    nodeId: `node-${annictWorkId}`,
    state: null,
    title: `候補作品${annictWorkId}`,
    titleKana: null,
    titleEn: null,
    seasonName: null,
    seasonYear: null,
    imageUrl: null,
    malAnimeId: null,
    watchersCount: 10,
    resolvedImageUrl: null,
    hostedImageUrl: null,
    genres: null,
  };
}
const mockFakeWorks = [fakeWork(101), fakeWork(102), fakeWork(103)];

jest.mock("@mobile/features/onboarding/components/HandleStep", () => ({
  HandleStep: (props: { onNext: (handle: string) => void }) => {
    const { Pressable, View } = require("react-native");
    return (
      <View testID="step-handle">
        <Pressable
          testID="mock-handle-next"
          onPress={() => props.onNext("test_handle")}
        />
      </View>
    );
  },
}));

jest.mock("@mobile/features/onboarding/components/FavoriteWorksStep", () => ({
  ONBOARDING_FAVORITE_COUNT: 3,
  FavoriteWorksStep: (props: {
    selected: { annictWorkId: number }[];
    onToggle: (w: unknown) => void;
    onNext: () => void;
    onSkip: () => void;
    saving: boolean;
    error: string | null;
  }) => {
    const { Pressable, Text, View } = require("react-native");
    return (
      <View testID="step-favorites">
        <Text testID="mock-selected-count">{props.selected.length}</Text>
        {props.error ? <Text testID="mock-error">{props.error}</Text> : null}
        {mockFakeWorks.map((w) => (
          <Pressable
            key={w.annictWorkId}
            testID={`mock-toggle-${w.annictWorkId}`}
            onPress={() => props.onToggle(w)}
          />
        ))}
        <Pressable testID="mock-next" onPress={props.onNext} />
        <Pressable testID="mock-skip" onPress={props.onSkip} />
      </View>
    );
  },
}));

jest.mock("@mobile/features/onboarding/components/TemplateStep", () => ({
  TemplateStep: (props: {
    selectedTemplateId: string | null;
    onSelect: (id: string) => void;
    onNext: () => void;
    onSkip: () => void;
    saving: boolean;
    error: string | null;
  }) => {
    const { Pressable, Text, View } = require("react-native");
    return (
      <View testID="step-template">
        <Text testID="mock-template-id">{props.selectedTemplateId}</Text>
        {props.error ? <Text testID="mock-error">{props.error}</Text> : null}
        <Pressable
          testID="mock-select-template"
          onPress={() => props.onSelect("classic")}
        />
        <Pressable testID="mock-next" onPress={props.onNext} />
        <Pressable testID="mock-skip" onPress={props.onSkip} />
      </View>
    );
  },
}));

jest.mock("@mobile/features/onboarding/components/CompletionStep", () => ({
  CompletionStep: (props: { onNext: () => void; onSkip: () => void }) => {
    const { Pressable, View } = require("react-native");
    return (
      <View testID="step-completion">
        <Pressable testID="mock-next" onPress={props.onNext} />
        <Pressable testID="mock-skip" onPress={props.onSkip} />
      </View>
    );
  },
}));

jest.mock("@mobile/features/onboarding/components/AnnictStep", () => ({
  AnnictStep: (props: { onNext: () => void; onSkip: () => void }) => {
    const { Pressable, View } = require("react-native");
    return (
      <View testID="step-annict">
        <Pressable testID="mock-next" onPress={props.onNext} />
        <Pressable testID="mock-skip" onPress={props.onSkip} />
      </View>
    );
  },
}));

const STATUS_KEY = "onboarding:status:v1:user_test";
const LIBRARY_KEY = "meishi-library:v1";

async function completeHandleStep() {
  await fireEvent.press(screen.getByTestId("mock-handle-next"));
  expect(await screen.findByTestId("step-favorites")).toBeTruthy();
  expect(mockUpdateProfileAsync).toHaveBeenCalledWith({
    handle: "test_handle",
  });
}

async function selectThreeWorksAndNext() {
  await completeHandleStep();
  for (const id of [101, 102, 103]) {
    await fireEvent.press(screen.getByTestId(`mock-toggle-${id}`));
  }
  await fireEvent.press(screen.getByTestId("mock-next"));
  expect(await screen.findByTestId("step-template")).toBeTruthy();
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetAuth();
  mockParams = {};
  usePostAuthFlowStore.getState().reset();
  await AsyncStorage.clear();
  loggedInUser();
});

describe("OnboardingScreen エントリ判定", () => {
  it("pending でも fresh でもない直打ちはホームへリダイレクトする", async () => {
    await render(<OnboardingScreen />);
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });

  it("postAuthFlow が onboarding なら 1 問目を表示する", async () => {
    usePostAuthFlowStore.getState().enter("onboarding");
    await render(<OnboardingScreen />);
    expect(screen.getByTestId("step-handle")).toBeTruthy();
  });

  it("fresh=1（Web OAuth 着地）でも pending 無しで表示する", async () => {
    mockParams = { fresh: "1" };
    await render(<OnboardingScreen />);
    expect(screen.getByTestId("step-handle")).toBeTruthy();
  });

  it("完了/スキップ記録済みのユーザーはホームへ戻す", async () => {
    usePostAuthFlowStore.getState().enter("onboarding");
    await AsyncStorage.setItem(
      STATUS_KEY,
      JSON.stringify({ status: "completed", finishedAt: 1 }),
    );

    await render(<OnboardingScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
  });
});

describe("OnboardingScreen フロー", () => {
  beforeEach(() => {
    usePostAuthFlowStore.getState().enter("onboarding");
  });

  it("3 作選択 → テンプレート → 完成 → Annict で completed を記録する", async () => {
    await render(<OnboardingScreen />);

    await selectThreeWorksAndNext();

    await waitFor(() => {
      expect(mockMutateAsync).toHaveBeenCalledTimes(3);
    });
    expect(mockMutateAsync.mock.calls.map((c) => c[0])).toEqual([
      101, 102, 103,
    ]);

    await fireEvent.press(screen.getByTestId("mock-select-template"));
    await fireEvent.press(screen.getByTestId("mock-next"));
    expect(await screen.findByTestId("step-completion")).toBeTruthy();
    const savedLibrary = JSON.parse((await AsyncStorage.getItem(LIBRARY_KEY))!);
    expect(savedLibrary.cards).toHaveLength(1);
    expect(savedLibrary.defaultCardId).toBe(savedLibrary.cards[0].id);
    await waitFor(() =>
      expect(captureAnalyticsEvent).toHaveBeenCalledWith(
        "meishi_create",
        expect.any(Object),
      ),
    );

    await fireEvent.press(screen.getByTestId("mock-next"));
    expect(await screen.findByTestId("step-annict")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("mock-next"));
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
    const record = JSON.parse((await AsyncStorage.getItem(STATUS_KEY))!);
    expect(record.status).toBe("completed");
  });

  it("既にカードがあるライブラリでは既定を奪わず追加だけする", async () => {
    await AsyncStorage.setItem(
      LIBRARY_KEY,
      JSON.stringify({
        version: 1,
        defaultCardId: "existing-card",
        cards: [
          {
            id: "existing-card",
            name: "名刺 1",
            document: { version: 1, canvas: {}, elements: [] },
            createdAtMs: 1,
            updatedAtMs: 1,
          },
        ],
      }),
    );

    jest.mocked(captureAnalyticsEvent).mockClear();
    await render(<OnboardingScreen />);
    await selectThreeWorksAndNext();
    await fireEvent.press(screen.getByTestId("mock-select-template"));
    await fireEvent.press(screen.getByTestId("mock-next"));

    expect(await screen.findByTestId("step-completion")).toBeTruthy();
    const savedLibrary = JSON.parse((await AsyncStorage.getItem(LIBRARY_KEY))!);
    expect(savedLibrary.cards).toHaveLength(2);
    expect(savedLibrary.defaultCardId).toBe("existing-card");
    expect(captureAnalyticsEvent).not.toHaveBeenCalledWith(
      "meishi_create",
      expect.anything(),
    );
  });

  it("途中のスキップは skipped を記録してホームへ戻る", async () => {
    await render(<OnboardingScreen />);
    await completeHandleStep();
    await fireEvent.press(screen.getByTestId("mock-skip"));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/");
    });
    const record = JSON.parse((await AsyncStorage.getItem(STATUS_KEY))!);
    expect(record.status).toBe("skipped");
  });

  it("推しの保存に失敗したらエラーを表示して 1 問目に留まる", async () => {
    mockMutateAsync.mockRejectedValueOnce(new Error("network"));
    await render(<OnboardingScreen />);
    await completeHandleStep();

    for (const id of [101, 102, 103]) {
      await fireEvent.press(screen.getByTestId(`mock-toggle-${id}`));
    }
    await fireEvent.press(screen.getByTestId("mock-next"));

    expect(await screen.findByTestId("mock-error")).toBeTruthy();
    expect(screen.queryByTestId("step-template")).toBeNull();
  });

  it("名刺の保存に失敗したらエラーを表示して 2 問目に留まる", async () => {
    const multiSet = jest
      .spyOn(AsyncStorage, "multiSet")
      .mockRejectedValue(new Error("storage full"));

    await render(<OnboardingScreen />);
    await selectThreeWorksAndNext();
    await fireEvent.press(screen.getByTestId("mock-select-template"));
    await fireEvent.press(screen.getByTestId("mock-next"));

    expect(await screen.findByTestId("mock-error")).toBeTruthy();
    expect(screen.queryByTestId("step-completion")).toBeNull();
    expect(await AsyncStorage.getItem(STATUS_KEY)).toBeNull();
    multiSet.mockRestore();
  });

  it("未選択のままテンプレートの「次へ」を押しても進まない", async () => {
    await render(<OnboardingScreen />);
    await selectThreeWorksAndNext();

    await fireEvent.press(screen.getByTestId("mock-next"));
    expect(screen.queryByTestId("step-completion")).toBeNull();
    expect(screen.getByTestId("step-template")).toBeTruthy();
  });
});
