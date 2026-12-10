import { useUiStore } from "../store/uiStore";
import type { GlyphStyle } from "../store/uiStore";

const xbox: Record<string, string> = {
  select: "A",
  back: "B",
  options: "X",
  search: "Y",
  tabPrev: "LB",
  tabNext: "RB",
  pageUp: "LT",
  pageDown: "RT",
  view: "View",
  menu: "Menu",
};

const playstation: Record<string, string> = {
  select: "✕",
  back: "○",
  options: "□",
  search: "△",
  tabPrev: "L1",
  tabNext: "R1",
  pageUp: "L2",
  pageDown: "R2",
  view: "Create",
  menu: "Options",
};

export function useGlyphStyle(): GlyphStyle {
  const override = useUiStore((state) => state.glyphOverride);
  const controllerKind = useUiStore((state) => state.controllerKind);
  return override === "auto" ? controllerKind : override;
}

export function Glyph({ button }: { button: string }) {
  const style = useGlyphStyle();
  const label = (style === "xbox" ? xbox : playstation)[button] ?? button;
  const long = label.length > 1;
  return (
    <span
      aria-hidden="true"
      className={`inline-grid place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] font-bold text-[var(--text)] ${
        long
          ? "h-6 min-w-6 px-1.5 text-[10px]"
          : "h-6 w-6 text-[11px]"
      }`}
    >
      {label}
    </span>
  );
}
