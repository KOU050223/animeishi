import { forwardRef } from "react";
import { TextInput } from "react-native";
import type { TextInputInstance, TextInputProps } from "react-native";
import { useThemeColors } from "@mobile/lib/theme";

export type InputProps = TextInputProps;

export const Input = forwardRef<TextInputInstance, InputProps>(function Input(
  { placeholderTextColor, ...props },
  ref,
) {
  const colors = useThemeColors();

  return (
    <TextInput
      ref={ref}
      placeholderTextColor={placeholderTextColor ?? colors.placeholder}
      {...props}
    />
  );
});
