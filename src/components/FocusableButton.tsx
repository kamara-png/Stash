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
  children: ReactNode;
}

/** A button that participates in controller/keyboard focus. */
export function FocusableButton({
  id,
  group,
  onSelect,
  onOptions,
  overrides,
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
