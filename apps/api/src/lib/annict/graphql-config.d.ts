// モジュール化しないと declare module が node_modules 側を上書きするため export {} を付ける。
export {};

declare module "gql.tada" {
  interface setupSchema {
    disableMasking: true;
    scalars: {
      DateTime: string;
    };
  }
}
