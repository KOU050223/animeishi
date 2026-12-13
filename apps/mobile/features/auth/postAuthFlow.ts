import { create } from "zustand";

export type PostAuthStep = "passkey-prompt" | "onboarding";
export type PostAuthFlowState = "idle" | PostAuthStep;

type PostAuthFlowStore = {
  state: PostAuthFlowState;
  enter: (step: PostAuthStep) => void;
  leave: (step: PostAuthStep) => void;
  reset: () => void;
};

export const usePostAuthFlowStore = create<PostAuthFlowStore>((set) => ({
  state: "idle",
  enter: (step) => set({ state: step }),
  leave: (step) =>
    set((prev) => (prev.state === step ? { state: "idle" } : prev)),
  reset: () => set({ state: "idle" }),
}));

export async function activateSessionWithPostAuthFlow<T>(
  step: PostAuthStep,
  activate: () => Promise<T>,
  didFail?: (result: T) => boolean,
): Promise<T> {
  const { enter, leave } = usePostAuthFlowStore.getState();
  enter(step);
  try {
    const result = await activate();
    if (didFail?.(result)) {
      leave(step);
    }
    return result;
  } catch (err) {
    leave(step);
    throw err;
  }
}
