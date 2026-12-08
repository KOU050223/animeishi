export const webUrl: string = (
  process.env.EXPO_PUBLIC_WEB_URL ?? "https://animeishi.uomi.dev"
).replace(/\/+$/, "");
