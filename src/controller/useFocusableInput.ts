import { useRef } from "react";

import { useFocusable } from "./useFocusable";
import { useUiStore } from "../store/uiStore";

/**
 * Registers a text input with the focus system. In controller mode selecting
 * it focuses the field and opens the on-screen keyboard.
 */
export function useFocusableInput(
  id: string,
  group: string,
  value: string,
  onChange: (value: string) => void,
) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const inputMode = useUiStore((state) => state.inputMode);
  const openOsk = useUiStore((state) => state.openOsk);

  const { focused } = useFocusable({
    id,
    group,
    onSelect: () => {
      inputRef.current?.focus();
      if (inputMode === "controller") openOsk(value, onChange);
    },
  });

  return { ref: inputRef, focused };
}
