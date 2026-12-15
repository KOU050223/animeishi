import { render, screen } from "@testing-library/react-native";
import { Text } from "./Text";

describe("Text", () => {
  it("variant と tone の className を付け、利用側の className を後ろに足す", async () => {
    await render(
      <Text variant="title" tone="muted" className="mt-2">
        見出し
      </Text>,
    );

    expect(screen.getByText("見出し").props.className).toBe(
      "text-title font-bold text-muted mt-2",
    );
  });

  it("指定がなければ本文の大きさ・前景色になる", async () => {
    await render(<Text>本文</Text>);

    expect(screen.getByText("本文").props.className).toBe(
      "text-body text-foreground",
    );
  });
});
