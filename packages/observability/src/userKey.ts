export const USER_KEY_SALT = "animeishi-annict-funnel-v1:";
export const USER_KEY_LENGTH = 16;

export function userKeyDigestInput(userId: string): string {
  return USER_KEY_SALT + userId;
}

export function userKeyFromDigest(hexDigest: string): string {
  return hexDigest.slice(0, USER_KEY_LENGTH);
}
