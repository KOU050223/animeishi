import { describe, expect, it } from "vitest";

import {
  boardEditorReducer,
  emptyEditorBoard,
  initialBoardEditorState,
  isBoardDirty,
  type BoardEditorAction,
  type BoardEditorState,
  type EditorBoard,
} from "./boardEditor";

const board = (
  title: string,
  entries: [number, string][] = [],
): EditorBoard => ({
  ...emptyEditorBoard(title),
  assignment: new Map(entries),
});

const loaded = (
  scopeKey: string | null,
  b: EditorBoard,
  source: unknown = {},
): BoardEditorAction => ({
  type: "serverLoaded",
  scopeKey,
  source,
  board: b,
  failed: false,
});

const run = (state: BoardEditorState, ...actions: BoardEditorAction[]) =>
  actions.reduce(boardEditorReducer, state);

const ready = (b = board("v1")) =>
  run(initialBoardEditorState(board("default")), loaded("s1", b));

describe("boardEditorReducer", () => {
  it("読み込み完了前の編集は無視する", () => {
    const initial = initialBoardEditorState(board("default"));
    const state = run(
      initial,
      { type: "assign", itemId: 1, tierKey: "0" },
      { type: "setTitle", title: "edited" },
    );
    expect(state).toBe(initial);
  });

  it("取得失敗の間の編集は無視する", () => {
    const failed = run(initialBoardEditorState(board("default")), {
      ...loaded("s1", board("default")),
      failed: true,
    } as BoardEditorAction);
    expect(failed.status).toBe("error");
    expect(run(failed, { type: "setTitle", title: "edited" })).toBe(failed);
  });

  it("再読み込み中の編集は無視する", () => {
    const loading = run(ready(), { type: "serverLoading" });
    expect(run(loading, { type: "assign", itemId: 1, tierKey: "0" })).toBe(
      loading,
    );
  });

  it("未保存の判定は base と draft の比較から導出する", () => {
    const state = run(ready(), { type: "assign", itemId: 1, tierKey: "0" });
    expect(isBoardDirty(state)).toBe(true);
    // 元に戻せば未保存ではなくなる
    expect(
      isBoardDirty(run(state, { type: "assign", itemId: 1, tierKey: null })),
    ).toBe(false);
  });

  it("保存中に行った編集は保存後も未保存のまま残る", () => {
    const edited = run(ready(), { type: "assign", itemId: 1, tierKey: "0" });
    const sent = edited.draft;
    const duringSave = run(edited, { type: "setTitle", title: "edited" });

    const saved = run(duringSave, {
      type: "saveSucceeded",
      scopeKey: "s1",
      savedScopeKey: "s1",
      sent,
    });

    expect(saved.base).toMatchObject({ title: "v1" });
    expect(saved.base.assignment.get(1)).toBe("0");
    expect(saved.draft.title).toBe("edited");
    expect(isBoardDirty(saved)).toBe(true);
  });

  it("送った盤面のまま保存が終われば未保存ではなくなる", () => {
    const edited = run(ready(), { type: "assign", itemId: 1, tierKey: "0" });
    const saved = run(edited, {
      type: "saveSucceeded",
      scopeKey: "s1",
      savedScopeKey: "s1",
      sent: edited.draft,
    });
    expect(isBoardDirty(saved)).toBe(false);
  });

  it("未保存の draft はサーバーの更新で消えず、base だけが更新される", () => {
    const edited = run(ready(), { type: "assign", itemId: 1, tierKey: "0" });
    const updated = run(edited, loaded("s1", board("v2", [[9, "1"]])));

    expect(updated.base.title).toBe("v2");
    expect(updated.draft.title).toBe("v1");
    expect(updated.draft.assignment.get(1)).toBe("0");
    expect(updated.draft.assignment.has(9)).toBe(false);
  });

  it("未保存の変更が無ければ draft はサーバーの更新に追従する", () => {
    const updated = run(ready(), loaded("s1", board("v2", [[9, "1"]])));
    expect(updated.draft.title).toBe("v2");
    expect(updated.draft.assignment.get(9)).toBe("1");
    expect(isBoardDirty(updated)).toBe(false);
  });

  it("同じサーバー応答を受け取り直しても状態を変えない", () => {
    const source = {};
    const state = run(
      initialBoardEditorState(board("default")),
      loaded("s1", board("v1"), source),
    );
    expect(run(state, loaded("s1", board("v1"), source))).toBe(state);
  });

  it("スコープが変わると未保存の編集があっても base と draft を両方差し替える", () => {
    const edited = run(
      ready(),
      { type: "assign", itemId: 1, tierKey: "0" },
      { type: "addItem", item: { id: 5, title: "追加" } },
    );
    const switched = run(edited, loaded("s2", board("other", [[3, "2"]])));

    expect(switched.base).toBe(switched.draft);
    expect(switched.draft.title).toBe("other");
    expect(switched.draft.assignment.has(1)).toBe(false);
    expect(switched.draft.addedItems).toEqual([]);
    expect(isBoardDirty(switched)).toBe(false);
  });

  it("スコープが変わった後に届いた保存結果は捨てる", () => {
    const edited = run(ready(), { type: "assign", itemId: 1, tierKey: "0" });
    const switched = run(edited, loaded("s2", board("other")));
    expect(
      run(switched, {
        type: "saveSucceeded",
        scopeKey: "s1",
        savedScopeKey: "s1",
        sent: edited.draft,
      }),
    ).toBe(switched);
  });

  it("追加しただけで未配置の作品は未保存として扱い、保存後に落とす", () => {
    const added = run(ready(), {
      type: "addItem",
      item: { id: 5, title: "追加" },
    });
    expect(isBoardDirty(added)).toBe(true);

    const saved = run(added, {
      type: "saveSucceeded",
      scopeKey: "s1",
      savedScopeKey: "s1",
      sent: added.draft,
    });
    expect(saved.draft.addedItems).toEqual([]);
    expect(isBoardDirty(saved)).toBe(false);
  });

  it("段の追加は既存と重ならない key を採番し、既定の並びから色を選ぶ", () => {
    const state = run(ready(), { type: "addTier" });

    expect(state.draft.tiers).toHaveLength(6);
    expect(state.draft.tiers[5]).toEqual({
      key: "5",
      label: "E",
      color: "#ff0000",
    });
    expect(isBoardDirty(state)).toBe(true);
  });

  it("段の追加は連番の空きがある key を使う", () => {
    const custom = {
      ...board("v1"),
      tiers: [
        { key: "0", label: "S", color: "#ff0000" },
        { key: "custom", label: "押し", color: "#ff8000" },
      ],
    };
    const state = run(ready(custom), { type: "addTier" });

    expect(state.draft.tiers.map((tier) => tier.key)).toEqual([
      "0",
      "custom",
      "1",
    ]);
  });

  it("段が 12 あるときは追加しない", () => {
    const full = {
      ...board("v1"),
      tiers: Array.from({ length: 12 }, (_, i) => ({
        key: String(i),
        label: `T${i}`,
        color: "#ff0000",
      })),
    };
    const state = ready(full);

    expect(run(state, { type: "addTier" })).toBe(state);
  });

  it("段の削除はその段に置いたカードを未分類へ戻す", () => {
    const state = run(
      ready(
        board("v1", [
          [1, "0"],
          [2, "1"],
        ]),
      ),
      { type: "deleteTier", tierKey: "0" },
    );

    expect(state.draft.tiers.map((tier) => tier.key)).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(state.draft.assignment.has(1)).toBe(false);
    expect(state.draft.assignment.get(2)).toBe("1");
  });

  it("最後の 1 段は削除しない", () => {
    const single = {
      ...board("v1"),
      tiers: [{ key: "0", label: "S", color: "#ff0000" }],
    };
    const state = ready(single);

    expect(run(state, { type: "deleteTier", tierKey: "0" })).toBe(state);
  });

  it("段の並べ替えは隣と入れ替え、配置は変えない", () => {
    const state = run(ready(board("v1", [[1, "1"]])), {
      type: "moveTier",
      tierKey: "1",
      direction: "up",
    });

    expect(state.draft.tiers.map((tier) => tier.key)).toEqual([
      "1",
      "0",
      "2",
      "3",
      "4",
    ]);
    expect(state.draft.assignment.get(1)).toBe("1");
  });

  it("上下端の段の並べ替えは無操作にする", () => {
    const state = ready();

    expect(
      run(state, { type: "moveTier", tierKey: "0", direction: "up" }),
    ).toBe(state);
    expect(
      run(state, { type: "moveTier", tierKey: "4", direction: "down" }),
    ).toBe(state);
  });
});
