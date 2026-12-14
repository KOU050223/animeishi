import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";
import { trackEvent } from "@mobile/lib/events";
import { maybeRequestStoreReview, recordExchangeSuccess } from "./storeReview";

jest.mock("expo-store-review", () => ({
  isAvailableAsync: jest.fn(),
  requestReview: jest.fn(),
}));
jest.mock("@mobile/lib/events", () => ({ trackEvent: jest.fn() }));

const isAvailable = jest.mocked(StoreReview.isAvailableAsync);
const requestReview = jest.mocked(StoreReview.requestReview);
const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  jest.clearAllMocks();
  isAvailable.mockResolvedValue(true);
  requestReview.mockResolvedValue(undefined);
  await AsyncStorage.clear();
});

async function exchangeAndAsk(now: number) {
  await recordExchangeSuccess();
  await maybeRequestStoreReview("exchange", now);
}

describe("maybeRequestStoreReview", () => {
  it("名刺交換は 3 回目で一度だけ頼み、30 日以内の交換では頼まない", async () => {
    await exchangeAndAsk(NOW);
    await exchangeAndAsk(NOW);
    expect(requestReview).not.toHaveBeenCalled();

    await exchangeAndAsk(NOW);
    expect(requestReview).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith("store_review_request", {
      source: "exchange",
    });

    await exchangeAndAsk(NOW + 29 * DAY);
    expect(requestReview).toHaveBeenCalledTimes(1);

    await exchangeAndAsk(NOW + 30 * DAY);
    expect(requestReview).toHaveBeenCalledTimes(2);
  });

  it("オフラインで同期できた交換もまとめて数える", async () => {
    await recordExchangeSuccess(2);
    await exchangeAndAsk(NOW);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it("Tier 表の保存では交換の回数に関係なく頼み、30 日以内は頼まない", async () => {
    await maybeRequestStoreReview("tier_list", NOW);
    expect(requestReview).toHaveBeenCalledTimes(1);

    await maybeRequestStoreReview("tier_list", NOW + DAY);
    await exchangeAndAsk(NOW + DAY);
    await exchangeAndAsk(NOW + DAY);
    await exchangeAndAsk(NOW + DAY);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it("レビューを出せない環境では頼まず、間隔も数え始めない", async () => {
    isAvailable.mockResolvedValue(false);
    await maybeRequestStoreReview("tier_list", NOW);
    expect(requestReview).not.toHaveBeenCalled();
    expect(trackEvent).not.toHaveBeenCalled();

    isAvailable.mockResolvedValue(true);
    await maybeRequestStoreReview("tier_list", NOW + DAY);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it("依頼に失敗しても例外を投げない", async () => {
    requestReview.mockRejectedValue(new Error("boom"));
    await expect(
      maybeRequestStoreReview("tier_list", NOW),
    ).resolves.toBeUndefined();
  });
});
