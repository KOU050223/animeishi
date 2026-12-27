// seed-annict-user.js で作ったユーザーを消す（Clerk のユーザーも DELETE /me が消す）。
// FRIEND_USERNAME を渡すと、消す前にその人が友だち一覧にいることを確かめる（G4 の双方向性）。
// 入力: CLERK_SECRET_KEY、API_URL、SESSION_ID、FRIEND_USERNAME（任意）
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

// 作ってから時間が経っているのでトークンは取り直す（有効期限が短い）
const token = call(
  "POST",
  "https://api.clerk.com/v1/sessions/" + SESSION_ID + "/tokens",
  { Authorization: "Bearer " + CLERK_SECRET_KEY },
  {},
).jwt;
const auth = { Authorization: "Bearer " + token };

const expectedFriend =
  typeof FRIEND_USERNAME === "string" ? FRIEND_USERNAME : "";
const friends = expectedFriend
  ? JSON.stringify(call("GET", API_URL + "/me/friends", auth))
  : "";

call("DELETE", API_URL + "/me", auth);
if (expectedFriend && friends.indexOf(expectedFriend) === -1) {
  throw new Error(
    "Friendship was not mutual: seeded user's friends lack " + expectedFriend,
  );
}
