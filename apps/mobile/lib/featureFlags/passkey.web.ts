const override = process.env.EXPO_PUBLIC_FEATURE_PASSKEY;
const clerkKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
export const passkey =
  override === "true"
    ? true
    : override === "false"
      ? false
      : clerkKey.startsWith("pk_test_");
