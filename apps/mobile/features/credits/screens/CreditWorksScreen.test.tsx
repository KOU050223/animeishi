import React from "react";
import { Linking } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import PersonWorksRoute from "@mobile/app/people/[id]";
import OrganizationWorksRoute from "@mobile/app/organizations/[id]";
import type { CreditWorksResponse } from "@mobile/lib/queries/credits";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";

let mockParams: { id?: string; name?: string } = {};

jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: any) => {
      const { Text } = require("react-native");
      return options?.title ? (
        <Text testID="screen-title">{options.title}</Text>
      ) : null;
    },
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("@mobile/components/anime-list/WorkThumbnail", () => ({
  WorkThumbnail: () => null,
}));

const mockQueryArgs: { kind: string; annictId: number }[] = [];
let mockPages: CreditWorksResponse[] = [];

jest.mock("@mobile/lib/queries/credits", () => ({
  creditQueries: {
    works: {
      query: (args: { kind: string; annictId: number }) => {
        mockQueryArgs.push(args);
        return {
          queryKey: ["credit-works", args.kind, args.annictId],
          initialPageParam: 0,
          queryFn: async ({ pageParam }: { pageParam: number }) =>
            mockPages[pageParam],
          getNextPageParam: (_last: unknown, all: unknown[]) =>
            all.length < mockPages.length ? all.length : undefined,
          retry: false,
        };
      },
    },
  },
}));

function work(
  annictWorkId: number,
  title: string,
  roles: string[],
  characters: string[],
) {
  return {
    annictWorkId,
    title,
    seasonName: "2024-autumn",
    seasonYear: 2024,
    hostedImageUrl: null,
    roles,
    characters,
  };
}

async function renderRoute(Route: React.ComponentType) {
  const client = createTestQueryClient();
  await render(
    <QueryClientProvider client={client}>
      <Route />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockQueryArgs.length = 0;
  mockParams = { id: "11", name: "人物A" };
  mockPages = [
    {
      name: "人物A",
      items: [
        work(1, "作品甲", ["監督", "絵コンテ"], []),
        work(2, "作品乙", [], ["主人公"]),
      ],
      nextCursor: null,
    },
  ];
});

describe("CreditWorksScreen", () => {
  it("人物が関わった作品を役職・キャラクター名付きで出す", async () => {
    await renderRoute(PersonWorksRoute);

    expect(await screen.findByText("作品甲")).toBeTruthy();
    expect(screen.getByText("監督・絵コンテ")).toBeTruthy();
    expect(screen.getByText("主人公 役")).toBeTruthy();
    expect(screen.getByTestId("screen-title").props.children).toBe("人物A");
    expect(mockQueryArgs[0]).toEqual({ kind: "person", annictId: 11 });
  });

  it("団体のルートは団体として問い合わせ、Annict のページへのリンクを残す", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    mockParams = { id: "21", name: "スタジオ" };
    await renderRoute(OrganizationWorksRoute);

    await screen.findByText("作品甲");
    expect(mockQueryArgs[0]).toEqual({ kind: "organization", annictId: 21 });
    await fireEvent.press(screen.getByTestId("credit-works-annict-link"));
    expect(openURL).toHaveBeenCalledWith("https://annict.com/organizations/21");
  });

  it("まだ取り込めていないときは Annict で確かめるよう案内する", async () => {
    mockPages = [{ name: null, items: [], nextCursor: null }];
    await renderRoute(PersonWorksRoute);

    expect(await screen.findByTestId("credit-works-empty")).toBeTruthy();
    expect(screen.getByTestId("screen-title").props.children).toBe("人物A");
  });

  it("ID が不正なら問い合わせずにエラーを出す", async () => {
    mockParams = { id: "abc" };
    await renderRoute(PersonWorksRoute);

    expect(screen.getByTestId("credit-works-error")).toBeTruthy();
  });
});
