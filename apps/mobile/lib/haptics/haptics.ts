import type { Haptics } from "./types";

const noop = () => {};

export const haptics: Haptics = {
  success: noop,
  warning: noop,
  selection: noop,
  impactLight: noop,
  impactMedium: noop,
  impactHeavy: noop,
};
