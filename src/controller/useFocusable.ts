import { useEffect, useRef } from "react";

import { register, unregister, useFocusedId } from "./registry";
import type { Direction } from "./spatial";

export interface FocusableOptions {
  id: string;
  group?: string;
  onSelect: () => void;
  onOptions?: () => void;
  overrides?: Partial<Record<Direction, string>>;
  disabled?: boolean;
  /** First directional press with nothing focused lands here (see spatial.ts). */
  initial?: boolean;
}

/**
 * Register an element with the focus system.
 *
 * ```tsx
 * const { ref, focused } = useFocusable({ id: "play", onSelect: launch });
 * <button ref={ref} className={focused ? "focus-ring" : ""}>Play</button>
 * ```
 */
export function useFocusable(options: FocusableOptions) {
  const ref = useRef<HTMLElement | null>(null);
  const latest = useRef(options);
  latest.current = options;

  const { id, group = "default", disabled = false, initial = false } = options;

  useEffect(() => {
    register(id, {
      id,
      group,
      disabled,
      initial,
      getElement: () => ref.current,
      onSelect: () => latest.current.onSelect(),
      onOptions: () => latest.current.onOptions?.(),
      getOverrides: () => latest.current.overrides,
    });
    return () => unregister(id);
  }, [id, group, disabled, initial]);

  const focused = useFocusedId() === id;
  return { ref, focused };
}
