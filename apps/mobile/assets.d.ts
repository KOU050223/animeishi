// Metro は画像を、アセットレジストリの ID（数値）を返すモジュールに変換する。
declare module "*.png" {
  const assetId: number;
  export default assetId;
}
