const override = process.env.EXPO_PUBLIC_FEATURE_GOOGLE_SIGN_IN;
const clerkKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
export const googleSignIn =
  override === "true"
    ? true
    : override === "false"
      ? false
      : clerkKey.startsWith("pk_test_");
