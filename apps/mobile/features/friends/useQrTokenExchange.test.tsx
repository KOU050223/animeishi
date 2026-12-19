import { renderHook } from "@testing-library/react-native";
import { useQrTokenExchange } from "./useQrTokenExchange";

const mockMutate = jest.fn();
jest.mock("./useFriends", () => ({
  useAddFriend: () => ({ mutate: mockMutate }),
}));

beforeEach(() => mockMutate.mockClear());

describe("useQrTokenExchange", () => {
  it("交換トークン付きで開いたら 1 回だけ交換する", async () => {
    const { rerender } = await renderHook(
      (props: { enabled: boolean }) =>
        useQrTokenExchange({ uid: "user_b", qrToken: "123.sig", ...props }),
      { initialProps: { enabled: true } },
    );
    await rerender({ enabled: true });

    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockMutate).toHaveBeenCalledWith({
      friendId: "user_b",
      qrToken: "123.sig",
    });
  });

  it("交換できる状態になるまで待つ", async () => {
    const { rerender } = await renderHook(
      (props: { enabled: boolean }) =>
        useQrTokenExchange({ uid: "user_b", qrToken: "123.sig", ...props }),
      { initialProps: { enabled: false } },
    );
    expect(mockMutate).not.toHaveBeenCalled();

    await rerender({ enabled: true });
    expect(mockMutate).toHaveBeenCalledTimes(1);
  });

  it("交換トークンが無ければ交換しない", async () => {
    await renderHook(() =>
      useQrTokenExchange({ uid: "user_b", qrToken: undefined, enabled: true }),
    );
    expect(mockMutate).not.toHaveBeenCalled();
  });
});
