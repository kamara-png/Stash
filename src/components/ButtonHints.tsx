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
      { button: "menu", label: "Panel" },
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
      { button: "menu", label: "Panel" },
    ];
  }
  return [
    { button: "select", label: "Play" },
    { button: "options", label: "Options" },
    { button: "view", label: "Sort" },
    { button: "menu", label: "Panel" },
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

  const menuHint = hints.find((hint) => hint.button === "menu");
  const rest = hints.filter((hint) => hint.button !== "menu");
  const renderHint = (hint: Hint) => (
    <span
      key={`${hint.button}-${hint.label}`}
      className="flex items-center gap-[var(--sp-2)] text-[length:var(--text-xs)] text-[var(--text-muted)]"
    >
      <Glyph button={hint.button} />
      {hint.label}
    </span>
  );

  return (
    <footer
      className="page-pad flex shrink-0 items-center justify-between gap-[var(--sp-6)] bg-transparent"
      style={{ height: "var(--hintbar-h)" }}
      aria-label="Controller hints"
    >
      <span>{menuHint ? renderHint(menuHint) : null}</span>
      <span className="flex items-center gap-[var(--sp-6)]">{rest.map(renderHint)}</span>
    </footer>
  );
}
