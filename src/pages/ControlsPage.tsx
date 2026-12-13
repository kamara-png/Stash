import { useState } from "react";

import { FocusableButton } from "../components/FocusableButton";

type LayoutKey = "xbox" | "playstation" | "generic" | "keyboard";

interface PadConfig {
  face: { top: string; left: string; right: string; bottom: string };
  shoulder: { lt: string; lb: string; rb: string; rt: string };
  center: { left: string; right: string };
}

const layouts: Array<{ key: LayoutKey; label: string }> = [
  { key: "xbox", label: "Xbox" },
  { key: "playstation", label: "PlayStation" },
  { key: "generic", label: "Generic" },
  { key: "keyboard", label: "Keyboard" },
];

const configs: Record<Exclude<LayoutKey, "keyboard">, PadConfig> = {
  xbox: {
    face: { top: "Y", left: "X", right: "B", bottom: "A" },
    shoulder: { lt: "LT", lb: "LB", rb: "RB", rt: "RT" },
    center: { left: "View", right: "Menu" },
  },
  playstation: {
    face: { top: "△", left: "□", right: "○", bottom: "✕" },
    shoulder: { lt: "L2", lb: "L1", rb: "R1", rt: "R2" },
    center: { left: "Create", right: "Options" },
  },
  generic: {
    face: { top: "4", left: "3", right: "2", bottom: "1" },
    shoulder: { lt: "L2", lb: "L1", rb: "R1", rt: "R2" },
    center: { left: "Select", right: "Start" },
  },
};

/** Original, locally committed SVG controllers. Decorative: the Legend below
 * is the accessible source of truth for every button label. */
const controllerImages: Record<Exclude<LayoutKey, "keyboard">, string> = {
  xbox: "xbox-controller.svg",
  playstation: "playstation-controller.svg",
  generic: "generic-controller.svg",
};

function ControllerImage({ layout }: { layout: Exclude<LayoutKey, "keyboard"> }) {
  return (
    <div className="aspect-[16/9] w-full max-w-[640px] shrink-0 overflow-hidden rounded-[var(--radius-card)]">
      <img
        src={`${import.meta.env.BASE_URL}controllers/${controllerImages[layout]}`}
        alt=""
        aria-hidden="true"
        decoding="async"
        className="h-full w-full object-contain"
      />
    </div>
  );
}

function Legend({ config }: { config: PadConfig }) {
  const rows = [
    ["D-pad / left stick", "Move focus"],
    [config.face.bottom, "Select"],
    [config.face.right, "Back"],
    [config.face.left, "Game options"],
    [config.face.top, "Search"],
    [`${config.shoulder.lb} / ${config.shoulder.rb}`, "Previous / next tab"],
    [`${config.shoulder.lt} / ${config.shoulder.rt}`, "Page up / down"],
    [config.center.left, "Sort & filter"],
    [config.center.right, "Open menu"],
    ["Right stick", "Scroll content"],
  ];
  return (
    <ul className="flex min-w-0 flex-1 flex-col gap-0">
      {rows.map(([keys, action]) => (
        <li
          key={action}
          className="flex items-center justify-between gap-[var(--sp-3)] border-b border-[var(--border)] py-[var(--sp-2)] last:border-0"
        >
          <span className="font-[var(--font-label)] text-[length:var(--text-sm)] font-semibold text-[var(--text)]">
            {keys}
          </span>
          <span className="text-[length:var(--text-sm)] text-[var(--text-muted)]">{action}</span>
        </li>
      ))}
    </ul>
  );
}

const KEY_ROWS: string[][] = [
  ["Esc", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "Backspace"],
  ["Tab", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "Enter"],
  ["Shift", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "Shift"],
  ["Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "Shift"],
  ["Ctrl", "Win", "Alt", "Space", "Alt", "Fn", "Ctrl", "←", "↑", "↓", "→"],
];
const HIGHLIGHTED = new Set(["Esc", "Tab", "Enter", "Backspace", "Shift", "←", "↑", "↓", "→"]);

function KeyboardDiagram() {
  return (
    <div className="w-full max-w-[640px] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-1)] p-[var(--sp-3)]">
      {KEY_ROWS.map((row, rowIndex) => (
        <div key={rowIndex} className="mb-1 flex gap-1 last:mb-0">
          {row.map((key, keyIndex) => (
            <span
              key={`${key}-${keyIndex}`}
              className={`grid h-8 min-w-8 flex-1 place-items-center rounded-[6px] px-1 font-[var(--font-label)] text-[11px] font-semibold ${
                HIGHLIGHTED.has(key)
                  ? "bg-[rgba(var(--accent-rgb),0.18)] text-[var(--accent)] shadow-[inset_0_0_0_1px_rgba(var(--accent-rgb),0.45)]"
                  : "bg-[var(--surface-2)] text-[var(--text-faint)]"
              }`}
            >
              {key}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

export function ControlsPage() {
  const [layout, setLayout] = useState<LayoutKey>("xbox");
  const config = layout === "keyboard" ? null : configs[layout];

  const keyboardLegend = [
    ["Arrow keys", "Move focus"],
    ["Enter", "Select"],
    ["Esc / Backspace", "Back"],
    ["Tab / Shift+Tab", "Next / previous section"],
    ["Type", "Search, titles and API keys"],
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-[var(--sp-4)]">
      <div>
        <h1 className="text-display text-[length:var(--text-2xl)]">Controls</h1>
        <p className="mt-[var(--sp-1)] max-w-prose text-[length:var(--text-sm)] text-[var(--text-muted)]">
          Stash works with mouse, keyboard and controller. Focus moves spatially:
          arrows (or the d-pad and left stick) pick the nearest control in that
          direction.
        </p>
      </div>

      <div className="flex flex-wrap gap-[var(--sp-1)]">
        {layouts.map((entry) => (
          <FocusableButton
            key={entry.key}
            id={`controls-${entry.key}`}
            group="controls"
            onSelect={() => setLayout(entry.key)}
            className={`rounded-[var(--radius-pill)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold ${
              layout === entry.key
                ? "bg-[var(--surface-2)] text-[var(--text)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {entry.label}
          </FocusableButton>
        ))}
      </div>

      <div className="flex flex-col gap-[var(--sp-5)] rounded-[var(--radius-card)] bg-[var(--surface-1)]/40 p-[var(--sp-4)] lg:flex-row lg:items-center">
        {layout === "keyboard" ? (
          <KeyboardDiagram />
        ) : (
          config && <ControllerImage layout={layout} />
        )}
        {layout === "keyboard" ? (
          <ul className="flex min-w-0 flex-1 flex-col">
            {keyboardLegend.map(([keys, action]) => (
              <li
                key={action}
                className="flex items-center justify-between gap-[var(--sp-3)] border-b border-[var(--border)] py-[var(--sp-2)] last:border-0"
              >
                <span className="font-[var(--font-label)] text-[length:var(--text-sm)] font-semibold">{keys}</span>
                <span className="text-[length:var(--text-sm)] text-[var(--text-muted)]">{action}</span>
              </li>
            ))}
          </ul>
        ) : (
          config && <Legend config={config} />
        )}
      </div>

      <p className="font-[var(--font-label)] text-[length:var(--text-xs)] text-[var(--text-faint)]">
        Tip: in controller mode, the hint bar at the bottom of the window shows
        the buttons available on the current screen.
      </p>
    </div>
  );
}
