import { render, screen, waitFor } from "@testing-library/react-native";
import { AchievementCelebrationHost } from "./AchievementCelebrationHost";

const completion = {
  id: "season_completion",
  kind: "season_completion",
  threshold: null,
  earned: true,
  available: true,
  progress: { current: 12, target: 12 },
  work: { annictWorkId: 1, title: "作品A" },
};

let mockUserId = "user_a";
let mockData = { season: "2026-autumn", achievements: [completion] };
let mockProfile: { handle: string | null; basicVisibility: string } | undefined;
let mockSeenKeys = new Set<string>();

jest.mock("@clerk/expo", () => ({
  useAuth: () => ({ isSignedIn: true, userId: mockUserId }),
}));
jest.mock("@mobile/features/achievements/useAchievements", () => ({
  useAchievements: () => ({ data: mockData }),
}));
jest.mock("@mobile/features/me/useProfile", () => ({
  useProfile: () => ({ data: mockProfile }),
}));
jest.mock("@mobile/features/achievements/seenStore", () => ({
  loadSeenAchievementKeys: async () => ({
    status: "loaded",
    keys: mockSeenKeys,
  }),
  saveSeenAchievementKeys: async (_userId: string, keys: Iterable<string>) => {
    mockSeenKeys = new Set(keys);
  },
}));

describe("AchievementCelebrationHost", () => {
  beforeEach(() => {
    mockUserId = "user_a";
    mockData = { season: "2026-autumn", achievements: [completion] };
    mockProfile = { handle: null, basicVisibility: "public" };
    mockSeenKeys = new Set();
  });

  it("公開中なら自分の名刺の URL を共有文に載せる", async () => {
    await render(<AchievementCelebrationHost />);
    expect(await screen.findByText(/\/user\/user_a/)).toBeTruthy();
  });

  it("公開していなければ自分の名刺の URL を載せない", async () => {
    mockProfile = { handle: null, basicVisibility: "friends" };
    await render(<AchievementCelebrationHost />);
    expect(await screen.findByText(/作品A/)).toBeTruthy();
    expect(screen.queryByText(/\/user\//)).toBeNull();
  });

  it("開いたままクールが変わっても、獲得したときのクールで共有する", async () => {
    const view = await render(<AchievementCelebrationHost />);
    await screen.findByText(/2026年秋アニメ「作品A」/);
    mockData = { season: "2027-winter", achievements: [] };
    await view.rerender(<AchievementCelebrationHost />);
    expect(screen.getByText(/2026年秋アニメ「作品A」/)).toBeTruthy();
  });

  it("アカウントを切り替えたら前の利用者の実績を出さない", async () => {
    const view = await render(<AchievementCelebrationHost />);
    await screen.findByText(/作品A/);
    mockUserId = "user_b";
    mockData = { season: "2026-autumn", achievements: [] };
    await view.rerender(<AchievementCelebrationHost />);
    await waitFor(() => expect(screen.queryByText(/作品A/)).toBeNull());
  });
});
