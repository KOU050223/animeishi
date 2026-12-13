export const AVATAR_PATH_PREFIX = "/me/profile/avatar/";
export const MEISHI_ASSET_PATH_PREFIX = "/me/meishi-assets/";
/** API が R2 から自前で配信する画像のパス。これ以外の画像は外部 CDN にある。 */
export const API_HOSTED_IMAGE_PATH_PREFIXES = [
  AVATAR_PATH_PREFIX,
  MEISHI_ASSET_PATH_PREFIX,
] as const;
