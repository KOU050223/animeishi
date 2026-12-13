import { beforeEach, describe, expect, it } from "vitest";
import {
  activateSessionWithPostAuthFlow,
  usePostAuthFlowStore,
} from "./postAuthFlow";

beforeEach(() => {
  usePostAuthFlowStore.getState().reset();
});

describe("postAuthFlow", () => {
  it("enter / leave は一致するステップだけを idle に戻す", () => {
    const store = usePostAuthFlowStore.getState();
    store.enter("passkey-prompt");
    expect(usePostAuthFlowStore.getState().state).toBe("passkey-prompt");

    store.enter("onboarding");
    store.leave("passkey-prompt");
    expect(usePostAuthFlowStore.getState().state).toBe("onboarding");

    store.leave("onboarding");
    expect(usePostAuthFlowStore.getState().state).toBe("idle");
  });

  it("activateSessionWithPostAuthFlow は activate 実行前に状態を立て、成功後は維持する", async () => {
    let stateDuringActivate: string | null = null;
    const result = await activateSessionWithPostAuthFlow(
      "onboarding",
      async () => {
        stateDuringActivate = usePostAuthFlowStore.getState().state;
        return { ok: true };
      },
    );

    expect(result).toEqual({ ok: true });
    expect(stateDuringActivate).toBe("onboarding");
    expect(usePostAuthFlowStore.getState().state).toBe("onboarding");
  });

  it("activate が例外を投げたら状態を idle に戻して再送出する", async () => {
    await expect(
      activateSessionWithPostAuthFlow("onboarding", async () => {
        throw new Error("failed");
      }),
    ).rejects.toThrow("failed");

    expect(usePostAuthFlowStore.getState().state).toBe("idle");
  });

  it("didFail が true を返したら状態を idle に戻す", async () => {
    const result = await activateSessionWithPostAuthFlow(
      "passkey-prompt",
      async () => ({ error: "boom" }),
      (res) => Boolean(res.error),
    );

    expect(result).toEqual({ error: "boom" });
    expect(usePostAuthFlowStore.getState().state).toBe("idle");
  });
});
