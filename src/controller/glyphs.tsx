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

/** Original filled face-button SVG (no icon font, no brand artwork). */
function FaceGlyph({ label }: { label: string }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <circle cx="12" cy="12" r="9.3" fill="none" stroke="var(--bg)" strokeOpacity="0.25" strokeWidth="1" />
      <text
        x="12"
        y="12.5"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={label.length > 1 ? 9 : 12}
        fontWeight="800"
        fill="var(--bg)"
      >
        {label}
      </text>
    </svg>
  );
}

export function Glyph({ button }: { button: string }) {
  const style = useGlyphStyle();
  const label = (style === "xbox" ? xbox : playstation)[button] ?? button;
  if (label.length > 1) {
    return (
      <span
        aria-hidden="true"
        className="inline-grid h-6 min-w-6 place-items-center rounded-full bg-current px-1.5 text-[10px] font-bold text-[var(--bg)]"
      >
        {label}
      </span>
    );
  }
  return <FaceGlyph label={label} />;
}
