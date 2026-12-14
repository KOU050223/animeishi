import { describe, expect, it } from "vitest";
import { renderThemeCss } from "./themeCss";

describe("theme.generated.css", () => {
  it("正本のトークンから生成した内容と一致する（ずれたら vp run @animeishi/mobile#theme:generate）", async () => {
    await expect(renderThemeCss()).toMatchFileSnapshot(
      "../../theme.generated.css",
    );
  });
});
