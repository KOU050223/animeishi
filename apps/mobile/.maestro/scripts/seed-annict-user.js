// Annict（スタブ、issue #1047）と連携済みのユーザーを UI を通さずに用意する。
// Clerk Backend API でユーザーとセッショントークンを作り、プロフィール登録・
// Annict 連携・視聴記録の同期を済ませてから QR トークンを発行する。
// 同期でスタブの作品が D1 の作品カタログに入るので、空の D1 でもオンボーディングの
// 推し作品候補が出る（seed-catalog.yaml）。Annict はユーザーごとに別アカウントとして
// 連携するので、ここで変えた記録はアプリの利用者のライブラリに混ざらない。
// 入力: CLERK_SECRET_KEY（sk_test_ のみ）、API_URL、WATCHING_WORK_ID（任意）
// 出力: output.seeded = { userId, sessionId, username, qrToken }
if (!String(CLERK_SECRET_KEY).startsWith("sk_test_")) {
  throw new Error("CLERK_SECRET_KEY (sk_test_) is required to seed users");
}

function call(method, url, headers, body) {
  const config = {
    method,
    headers: Object.assign({ "Content-Type": "application/json" }, headers),
  };
  if (body !== undefined) config.body = JSON.stringify(body);
  const res = http.request(url, config);
  if (!res.ok) {
    throw new Error(
      method + " " + url + " failed (" + res.status + "): " + res.body,
    );
  }
  return res.body ? json(res.body) : null;
}

function clerk(method, path, body) {
  return call(
    method,
    "https://api.clerk.com/v1" + path,
    { Authorization: "Bearer " + CLERK_SECRET_KEY },
    body,
  );
}

const suffix = Date.now().toString(36);
const email = "e2e-seed-" + suffix + "+clerk_test@example.com";
// 途中で落ちたときに e2e-ios.sh がログから拾って消す
console.log("seeded " + email);
const user = clerk("POST", "/users", {
  email_address: [email],
  password: "Animeishi-e2e-Passw0rd!",
  skip_password_checks: true,
});
// ここから先で落ちると delete-seeded-user.js まで進まないので、作ったユーザーをその場で消す
try {
  const session = clerk("POST", "/sessions", { user_id: user.id });
  const token = clerk("POST", "/sessions/" + session.id + "/tokens", {}).jwt;

  const api = (method, path, body, extraHeaders) =>
    call(
      method,
      API_URL + path,
      Object.assign({ Authorization: "Bearer " + token }, extraHeaders || {}),
      body,
    );

  const username = "e2e相手" + suffix;
  api("PUT", "/me/profile", {
    username,
    handle: "e2e_seed_" + suffix,
    isPublic: true,
  });
  // 交換した側も同じスタブのライブラリを持つので、G4 では共通点が必ず出る
  const annict = api("POST", "/me/annict/exchange/native", {
    code: "e2e-annict-stub-code:" + suffix,
    redirectUri: "animeishi://annict",
  });
  api("GET", "/me/watch-histories/states", undefined, {
    "X-Annict-Token": annict.accessToken,
  });
  // WATCHING_WORK_ID を渡すと、その作品をこのユーザーだけ視聴中にする（G4 の「相手だけのアニメ」）。
  // アプリと同じ API で記録するので、フレンドの「最近」に出る
  if (typeof WATCHING_WORK_ID !== "undefined" && WATCHING_WORK_ID) {
    api(
      "PUT",
      "/me/watch-histories/" + WATCHING_WORK_ID,
      { state: "WATCHING" },
      { "X-Annict-Token": annict.accessToken },
    );
  }

  // 推し作品は 3 つ選ぶ。スタブの作品が 3 つ未満なのは、古い版の API が動いたままのとき
  const candidates = api("GET", "/works/candidates").works;
  if (candidates.length < 3) {
    throw new Error(
      "Only " +
        candidates.length +
        " candidate works. Restart the local API (" +
        API_URL +
        ") on this branch",
    );
  }

  const qr = api("GET", "/me/friends/qr-token");

  output.seeded = {
    userId: user.id,
    sessionId: session.id,
    username,
    qrToken: qr.token,
  };
} catch (error) {
  try {
    clerk("DELETE", "/users/" + user.id);
  } catch (cleanupError) {
    console.log("failed to delete seeded user " + email + ": " + cleanupError);
  }
  throw error;
}
