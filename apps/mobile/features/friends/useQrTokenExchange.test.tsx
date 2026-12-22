import { act, renderHook } from "@testing-library/react-native";
import { useQrTokenExchange } from "./useQrTokenExchange";

const mockMutate = jest.fn();
let mockError: Error | null = null;
jest.mock("./useFriends", () => ({
  useAddFriend: () => ({
    mutate: mockMutate,
    isPending: false,
    error: mockError,
  }),
}));

beforeEach(() => {
  mockMutate.mockReset();
  mockError = null;
});

const params = { uid: "user_b", qrToken: "123.sig", enabled: true };

describe("useQrTokenExchange", () => {
  it("開いただけでは交換せず、確認を求める", async () => {
    const { result } = await renderHook(() => useQrTokenExchange(params));

    expect(mockMutate).not.toHaveBeenCalled();
    expect(result.current.canConfirm).toBe(true);
  });

  it("確認すると交換トークン付きで交換する", async () => {
    const { result } = await renderHook(() => useQrTokenExchange(params));
    await act(() => result.current.confirm());

    expect(mockMutate).toHaveBeenCalledWith(
      { friendId: "user_b", qrToken: "123.sig" },
      expect.anything(),
    );
  });

  it("交換が済んだら確認を出さない", async () => {
    mockMutate.mockImplementation(
      (_input: unknown, options: { onSuccess: () => void }) =>
        options.onSuccess(),
    );
    const { result } = await renderHook(() => useQrTokenExchange(params));
    await act(() => result.current.confirm());

    expect(result.current.canConfirm).toBe(false);
  });

  it("交換できない状態や交換トークンが無いときは確認を出さない", async () => {
    const disabled = await renderHook(() =>
      useQrTokenExchange({ ...params, enabled: false }),
    );
    const noToken = await renderHook(() =>
      useQrTokenExchange({ ...params, qrToken: undefined }),
    );

    expect(disabled.result.current.canConfirm).toBe(false);
    expect(noToken.result.current.canConfirm).toBe(false);
  });

  it("交換に失敗したら確認の代わりに理由を返す", async () => {
    mockError = new Error("QR の有効期限が切れています");
    const { result } = await renderHook(() => useQrTokenExchange(params));

    expect(result.current.canConfirm).toBe(false);
    expect(result.current.errorMessage).toBe("QR の有効期限が切れています");
  });
});
