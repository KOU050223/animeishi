import { describe, expect, it } from "vitest";
import { writeWorkCache } from "./workSearchCache";

// 実行はせず、typecheck で @ts-expect-error が効くことだけを確かめる。
function writeWorkCacheTypeCases(
  viewer: { state: string },
  optional: { state?: string },
  nested: { state: null; child: { state: string } },
  mixed: ({ state: null } | { state: string })[],
  shared: { state?: null; works: { state: null }[] },
) {
  // @ts-expect-error 視聴状態を持つ値は共有キャッシュに書けない
  void writeWorkCache("u", viewer, 1);
  // @ts-expect-error 省略可能な state も視聴状態として扱う
  void writeWorkCache("u", optional, 1);
  // @ts-expect-error 入れ子の state も検査する
  void writeWorkCache("u", nested, 1);
  // @ts-expect-error 視聴状態を含みうる要素が混ざった配列も拒む
  void writeWorkCache("u", mixed, 1);
  void writeWorkCache("u", shared, 1);
}

describe("writeWorkCache の型", () => {
  it("視聴状態を含みうる値を型で拒む（typecheck で検証）", () => {
    expect(writeWorkCacheTypeCases).toBeTypeOf("function");
  });
});
