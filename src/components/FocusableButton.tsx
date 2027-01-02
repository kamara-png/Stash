import { useId } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { useFocusable } from "../controller/useFocusable";
import type { Direction } from "../controller/spatial";

interface FocusableButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onSelect"> {
  id?: string;
  group?: string;
  onSelect: () => void;
  onOptions?: () => void;
  overrides?: Partial<Record<Direction, string>>;
  /** First directional press with nothing focused lands here (see spatial.ts). */
  initialFocus?: boolean;
  children: ReactNode;
}

/** A button that participates in controller/keyboard focus. */
export function FocusableButton({
  id,
  group,
  onSelect,
  onOptions,
  overrides,
  initialFocus = false,
  disabled = false,
  className = "",
  children,
  ...rest
}: FocusableButtonProps) {
  const generatedId = useId();
  const { ref, focused } = useFocusable({
    id: id ?? generatedId,
    group,
    disabled,
    onSelect,
    onOptions,
    overrides,
    initial: initialFocus,
  });

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      disabled={disabled}
      data-focusable="true"
      onClick={onSelect}
      className={`${className} ${focused ? "focus-ring" : ""}`}
      {...rest}
    >
      {children}
    </button>
  );
}
