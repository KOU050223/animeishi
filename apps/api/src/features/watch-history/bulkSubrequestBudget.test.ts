import { describe, expect, it } from "vitest";
import { WATCH_HISTORY_BULK_MAX_ENTRIES } from "@animeishi/shared";
import {
  BULK_EXTERNAL_SUBREQUEST_BUDGET,
  bulkExternalSubrequestsWorstCase,
} from "./bulkSubrequestBudget";

describe("WATCH_HISTORY_BULK_MAX_ENTRIES", () => {
  it("最悪ケースでも外部向けサブリクエストの予算に収まる", () => {
    expect(
      bulkExternalSubrequestsWorstCase(WATCH_HISTORY_BULK_MAX_ENTRIES),
    ).toBeLessThanOrEqual(BULK_EXTERNAL_SUBREQUEST_BUDGET);
  });

  it("予算に収まる最大の件数になっている", () => {
    expect(
      bulkExternalSubrequestsWorstCase(WATCH_HISTORY_BULK_MAX_ENTRIES + 1),
    ).toBeGreaterThan(BULK_EXTERNAL_SUBREQUEST_BUDGET);
  });
});
