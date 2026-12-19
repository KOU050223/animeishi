import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test } from "@playwright/test";
import {
  TEST_PASSWORD,
  TEST_VERIFICATION_CODE,
  deleteClerkUser,
  findClerkUserIdByEmail,
  testEmail,
} from "../support/clerk";
import { seedProfileUser, type SeededUser } from "../support/seed";

// G6: アプリを持っていない人が名刺の URL を受け取り、その場でサインアップして交換を申請する
// （docs/development/golden-routes.md、docs/14_appless-receive-design.md）

let owner: SeededUser | undefined;
const visitorEmail = testEmail("visitor");

test.afterAll(async () => {
  const visitorId = await findClerkUserIdByEmail(visitorEmail);
  await Promise.all([
    owner && deleteClerkUser(owner.clerkUserId),
    visitorId && deleteClerkUser(visitorId),
  ]);
});

test("アプリなしで名刺の URL を開いた人が、サインアップして戻り交換を申請できる", async ({
  page,
}) => {
  await setupClerkTestingToken({ page });
  owner = await seedProfileUser("owner");
  const visitorHandle = `e2e_v_${Date.now().toString(36)}`;

  await page.goto(`/user/${owner.clerkUserId}`);
  await expect(page.getByRole("heading", { name: owner.username })).toBeVisible();

  await page.getByTestId("guest-cta-button").click();

  await page.getByTestId("email-input").fill(visitorEmail);
  await page.getByTestId("username-input").fill(`e2evisitor${Date.now().toString(36)}`);
  await page.getByTestId("password-input").fill(TEST_PASSWORD);
  await page.getByTestId("password-confirmation-input").fill(TEST_PASSWORD);
  await page.getByTestId("sign-up-button").click();

  // メール検証は Clerk の設定次第で出ないことがある。出たらテスト用コードを入れる
  const verificationInput = page.getByTestId("verification-code-input");
  const skipPasskey = page.getByTestId("skip-passkey-button");
  await expect(verificationInput.or(skipPasskey)).toBeVisible();
  if (await verificationInput.isVisible()) {
    await verificationInput.fill(TEST_VERIFICATION_CODE);
    await page.getByTestId("verify-button").click();
  }
  await skipPasskey.click();

  await page.getByTestId("onboarding-handle-input").fill(visitorHandle);
  await page.getByTestId("onboarding-handle-next").click();
  await page.getByTestId("onboarding-skip").click();

  // オンボーディングを終えると、URL で開いた相手のプロフィールに戻る
  await expect(page).toHaveURL(new RegExp(`/user/${owner.clerkUserId}`));
  await expect(page.getByRole("heading", { name: owner.username })).toBeVisible();

  // 戻る前に開いていたプロフィールも Web のスタックに残る（非表示）ので、表示中の方を操作する
  await page.getByTestId("send-friend-request-button").filter({ visible: true }).click();
  await expect(
    page.getByTestId("friend-request-sent-badge").filter({ visible: true }),
  ).toBeVisible();
});
