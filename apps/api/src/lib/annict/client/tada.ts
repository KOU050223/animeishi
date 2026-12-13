// tsconfig の include に頼らず、このファイルを読むプログラムすべてにスキーマの型を
// 読ませる。apps/api 以外に tsconfig.rpc.json と packages/api-contract の
// tsconfig も apps/api のソースを辿り、片方でも欠けると Annict の型が unknown になる。
import type {} from "../graphql-env";
import type {} from "../graphql-config";
import { graphql } from "gql.tada";
import type { ResultOf } from "gql.tada";

// 型だけで書くと graphql のオーバーロードを 1 つに絞れない（インスタンス化式は
// "__cacheDisabled" を取るオーバーロードにも当たって失敗する）。呼び出しの戻り値から推論させる。
const tadaDocument = <Query extends string>(query: Query) => graphql(query);

type AnnictDocument<Query extends string> = ReturnType<
  typeof tadaDocument<Query>
>;

/**
 * クエリ文字列のレスポンス（data）型。
 *
 * @internal Hono RPC の schema を宣言出力するとき、TypeScript は依存した
 * 全ファイルの d.ts も出力しようとして gql.tada の内部型を直列化できずに失敗する
 * （TS4023 / TS7056）。rpcSchema.d.ts は Annict の型を参照しないため、
 * tsconfig.rpc.json の stripInternal でこの型を宣言出力から外す。
 */
export type AnnictResult<Query extends string> = ResultOf<
  AnnictDocument<Query>
>;
