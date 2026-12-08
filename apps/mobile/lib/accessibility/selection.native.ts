import type {
  CurrentAccessibilityProps,
  SelectionAccessibilityProps,
} from "./types";

export function selectionAccessibilityProps(
  _selected: boolean,
): SelectionAccessibilityProps {
  return {};
}

export function currentAccessibilityProps(
  _current: boolean,
): CurrentAccessibilityProps {
  return {};
}
