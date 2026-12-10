import { useUiStore } from "../store/uiStore";

/**
 * Focus handler for text fields: in controller mode, focusing the field opens
 * the on-screen keyboard instead of waiting for physical typing.
 */
export function useOskInput(value: string, onChange: (value: string) => void) {
  const inputMode = useUiStore((state) => state.inputMode);
  const openOsk = useUiStore((state) => state.openOsk);

  return {
    onFocus: () => {
      if (inputMode === "controller") openOsk(value, onChange);
    },
  };
}
