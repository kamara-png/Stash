import { useLocation } from "react-router-dom";

import { Glyph } from "../controller/glyphs";
import { useUiStore } from "../store/uiStore";
import type { Hint } from "../store/uiStore";

function defaultHints(pathname: string): Hint[] {
  if (pathname.startsWith("/game/")) {
    return [
      { button: "select", label: "Play" },
      { button: "options", label: "Options" },
      { button: "back", label: "Back" },
      { button: "menu", label: "Menu" },
    ];
  }
  if (pathname.startsWith("/news")) {
    return [
      { button: "select", label: "Open" },
      { button: "tabPrev", label: "Tab" },
      { button: "tabNext", label: "Tab" },
      { button: "back", label: "Back" },
    ];
  }
  if (pathname.startsWith("/settings")) {
    return [
      { button: "select", label: "Toggle" },
      { button: "back", label: "Back" },
      { button: "menu", label: "Menu" },
    ];
  }
  return [
    { button: "select", label: "Select" },
    { button: "options", label: "Options" },
    { button: "search", label: "Search" },
    { button: "tabPrev", label: "Tabs" },
    { button: "view", label: "Sort" },
    { button: "menu", label: "Menu" },
  ];
}

/** The hint bar shown in controller mode. */
export function ButtonHints() {
  const location = useLocation();
  const inputMode = useUiStore((state) => state.inputMode);
  const pageActions = useUiStore((state) => state.pageActions);
  const osk = useUiStore((state) => state.osk);

  if (inputMode !== "controller") return null;

  const hints: Hint[] = osk
    ? [
        { button: "select", label: "Type" },
        { button: "back", label: "Delete" },
        { button: "search", label: "Space" },
        { button: "menu", label: "Done" },
      ]
    : (pageActions.hints ?? defaultHints(location.pathname));

  return (
    <footer
      className="flex shrink-0 items-center justify-center gap-[var(--sp-5)] border-t border-[var(--border)] bg-[var(--surface-1)] px-[var(--sp-4)]"
      style={{ height: "var(--hintbar-h)" }}
      aria-label="Controller hints"
    >
      {hints.map((hint) => (
        <span
          key={`${hint.button}-${hint.label}`}
          className="flex items-center gap-[var(--sp-2)] text-[var(--text-xs)] text-[var(--text-muted)]"
        >
          <Glyph button={hint.button} />
          {hint.label}
        </span>
      ))}
    </footer>
  );
}
