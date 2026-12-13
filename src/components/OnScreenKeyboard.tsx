import { useEffect, useRef, useState } from "react";

import { setOskHandler } from "../controller/oskBridge";
import { captureFocus, focusFirstInGroup, restoreFocus } from "../controller/registry";
import { useFocusable } from "../controller/useFocusable";
import { useUiStore } from "../store/uiStore";

interface KeyDef {
  label: string;
  kind: "char" | "shift" | "space" | "backspace" | "done";
  wide?: boolean;
}

const ROWS: KeyDef[][] = [
  "1234567890".split("").map((label) => ({ label, kind: "char" as const })),
  "qwertyuiop".split("").map((label) => ({ label, kind: "char" as const })),
  "asdfghjkl-".split("").map((label) => ({ label, kind: "char" as const })),
  "zxcvbnm._/".split("").map((label) => ({ label, kind: "char" as const })),
  [
    { label: "Shift", kind: "shift", wide: true },
    { label: "Space", kind: "space", wide: true },
    { label: "Delete", kind: "backspace", wide: true },
    { label: "Done", kind: "done", wide: true },
  ],
];

function OskKey({
  id,
  label,
  wide,
  onPress,
}: {
  id: string;
  label: string;
  wide?: boolean;
  onPress: () => void;
}) {
  const { ref, focused } = useFocusable({ id, group: "osk", onSelect: onPress });
  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      onClick={onPress}
      className={`rounded-[var(--radius-sm)] bg-[var(--surface-2)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-medium hover:bg-[var(--surface-hover)] ${
        wide ? "px-[var(--sp-4)]" : "w-9"
      } ${focused ? "focus-ring" : ""}`}
    >
      {label}
    </button>
  );
}

export function OnScreenKeyboard() {
  const osk = useUiStore((state) => state.osk);
  const [shift, setShift] = useState(false);
  const previousFocus = useRef<string | null>(null);

  const commitRef = useRef(osk?.onCommit);
  commitRef.current = osk?.onCommit;

  const append = (text: string) => {
    if (!osk) return;
    const next = osk.value + text;
    useUiStore.setState({ osk: { ...osk, value: next } });
    commitRef.current?.(next);
  };

  const backspace = () => {
    if (!osk) return;
    const next = osk.value.slice(0, -1);
    useUiStore.setState({ osk: { ...osk, value: next } });
    commitRef.current?.(next);
  };

  const done = () => useUiStore.getState().closeOsk();

  useEffect(() => {
    previousFocus.current = captureFocus();
    setOskHandler((action) => {
      if (action === "space") append(" ");
      else if (action === "backspace") backspace();
      else if (action === "done") done();
    });
    // Keys register in their own effects, which run before this one.
    const timer = window.setTimeout(() => focusFirstInGroup("osk"), 0);
    return () => {
      window.clearTimeout(timer);
      setOskHandler(null);
      restoreFocus(previousFocus.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!osk) return null;

  const press = (key: KeyDef) => {
    switch (key.kind) {
      case "char":
        append(shift ? key.label.toUpperCase() : key.label);
        break;
      case "shift":
        setShift((value) => !value);
        break;
      case "space":
        append(" ");
        break;
      case "backspace":
        backspace();
        break;
      case "done":
        done();
        break;
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-[calc(var(--hintbar-h)+var(--sp-4))] z-40 mx-auto w-fit rounded-[var(--radius-modal)] border border-[var(--border-strong)] bg-[var(--surface-1)] p-[var(--sp-4)] shadow-[var(--shadow-lg)]">
      <div className="mb-[var(--sp-2)] flex items-center gap-[var(--sp-2)]">
        <span className="text-[length:var(--text-xs)] uppercase tracking-wide text-[var(--text-muted)]">
          On-screen keyboard
        </span>
        <span className="min-w-40 truncate rounded-[var(--radius-sm)] bg-[var(--surface-2)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-sm)]">
          {osk.value || " "}
        </span>
        {shift && (
          <span className="rounded-[var(--radius-pill)] bg-[var(--accent)] px-[var(--sp-2)] text-[length:var(--text-xs)] font-bold text-[var(--accent-ink)]">
            Shift
          </span>
        )}
      </div>
      <div className="flex flex-col gap-[var(--sp-1)]">
        {ROWS.map((row, rowIndex) => (
          <div key={rowIndex} className="flex gap-[var(--sp-1)]">
            {row.map((key, keyIndex) => (
              <OskKey
                key={`${rowIndex}-${keyIndex}`}
                id={`osk-${rowIndex}-${keyIndex}`}
                label={
                  key.kind === "char" && shift
                    ? key.label.toUpperCase()
                    : key.label
                }
                wide={key.wide}
                onPress={() => press(key)}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
