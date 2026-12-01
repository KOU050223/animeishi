import type { ComponentProps } from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { confirm } from "@/lib/dialog";
import { TierLabelEditSheet } from "./TierLabelEditSheet";

jest.mock("@/lib/dialog", () => ({ alert: jest.fn(), confirm: jest.fn() }));

const mockConfirm = jest.mocked(confirm);

type SheetProps = ComponentProps<typeof TierLabelEditSheet>;

const sheetElement = (props: Partial<SheetProps> = {}) => {
  const merged: SheetProps = {
    visible: true,
    initialValue: "S",
    canMoveUp: true,
    canMoveDown: true,
    canDelete: true,
    onMoveUp: jest.fn(),
    onMoveDown: jest.fn(),
    onDelete: jest.fn(),
    onClose: jest.fn(),
    onSubmit: jest.fn(),
    ...props,
  };
  return <TierLabelEditSheet {...merged} />;
};

const renderSheet = async (props?: Partial<SheetProps>) =>
  await render(sheetElement(props));

describe("TierLabelEditSheet", () => {
  beforeEach(() => {
    mockConfirm.mockClear();
  });

  it("初期値を入力欄に表示する", async () => {
    const { getByTestId } = await renderSheet({ initialValue: "神" });
    expect(getByTestId("tier-label-input").props.value).toBe("神");
  });

  it("完了で入力値を onSubmit に渡して閉じる", async () => {
    const onSubmit = jest.fn();
    const onClose = jest.fn();
    const { getByTestId } = await renderSheet({ onSubmit, onClose });

    await fireEvent.changeText(getByTestId("tier-label-input"), "最強");
    await fireEvent.press(getByTestId("tier-label-submit"));

    expect(onSubmit).toHaveBeenCalledWith("最強");
    expect(onClose).toHaveBeenCalled();
  });

  it("空文字ではエラーを出して確定できない", async () => {
    const onSubmit = jest.fn();
    const { getByTestId } = await renderSheet({ onSubmit });

    await fireEvent.changeText(getByTestId("tier-label-input"), "   ");

    expect(getByTestId("tier-label-error")).toBeTruthy();
    await fireEvent.press(getByTestId("tier-label-submit"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("24 文字を超える入力はエラーになる", async () => {
    const onSubmit = jest.fn();
    const { getByTestId } = await renderSheet({ onSubmit });

    await fireEvent.changeText(
      getByTestId("tier-label-input"),
      "あ".repeat(25),
    );

    expect(getByTestId("tier-label-error")).toBeTruthy();
    await fireEvent.press(getByTestId("tier-label-submit"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  // 入力値のリセットはレンダー中の状態調整で行う（#267）
  it("一度閉じて開き直すと入力値が初期値に戻る", async () => {
    const { getByTestId, rerender } = await renderSheet({ initialValue: "S" });
    await fireEvent.changeText(getByTestId("tier-label-input"), "最強");

    await rerender(sheetElement({ visible: false, initialValue: "S" }));
    await rerender(sheetElement({ visible: true, initialValue: "神" }));

    expect(getByTestId("tier-label-input").props.value).toBe("神");
  });

  it("開いたまま initialValue が変わると入力値が追従する", async () => {
    const { getByTestId, rerender } = await renderSheet({ initialValue: "S" });
    await fireEvent.changeText(getByTestId("tier-label-input"), "最強");

    await rerender(sheetElement({ visible: true, initialValue: "A" }));

    expect(getByTestId("tier-label-input").props.value).toBe("A");
  });

  it("キャンセルは onSubmit を呼ばずに閉じる", async () => {
    const onSubmit = jest.fn();
    const onClose = jest.fn();
    const { getByLabelText } = await renderSheet({ onSubmit, onClose });

    await fireEvent.press(getByLabelText("キャンセル"));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("上へ / 下へボタンで並べ替えのコールバックを呼ぶ", async () => {
    const onMoveUp = jest.fn();
    const onMoveDown = jest.fn();
    const { getByTestId } = await renderSheet({ onMoveUp, onMoveDown });

    await fireEvent.press(getByTestId("tier-move-up"));
    await fireEvent.press(getByTestId("tier-move-down"));

    expect(onMoveUp).toHaveBeenCalledTimes(1);
    expect(onMoveDown).toHaveBeenCalledTimes(1);
  });

  it("上下端では並べ替えボタンを無効にする", async () => {
    const { getByTestId } = await renderSheet({
      canMoveUp: false,
      canMoveDown: false,
    });

    expect(getByTestId("tier-move-up")).toBeDisabled();
    expect(getByTestId("tier-move-down")).toBeDisabled();
  });

  it("削除は確認ダイアログの承認後に onDelete を呼んで閉じる", async () => {
    const onDelete = jest.fn();
    const onClose = jest.fn();
    const { getByTestId } = await renderSheet({
      initialValue: "S",
      onDelete,
      onClose,
    });

    await fireEvent.press(getByTestId("tier-delete"));

    expect(mockConfirm).toHaveBeenCalledWith(
      "段を削除しますか？",
      "「S」を削除します。この段に置いたカードは未分類に戻ります。",
      expect.any(Function),
      expect.objectContaining({
        confirmLabel: "削除する",
        cancelLabel: "キャンセル",
        destructive: true,
      }),
    );
    expect(onDelete).not.toHaveBeenCalled();

    const onConfirm = mockConfirm.mock.calls[0]?.[2];
    onConfirm?.();

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("最後の 1 段では削除ボタンを無効にする", async () => {
    const { getByTestId } = await renderSheet({ canDelete: false });

    expect(getByTestId("tier-delete")).toBeDisabled();
    await fireEvent.press(getByTestId("tier-delete"));
    expect(mockConfirm).not.toHaveBeenCalled();
  });
});
