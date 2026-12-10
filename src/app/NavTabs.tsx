import { NavLink, useNavigate } from "react-router-dom";

import { useFocusable } from "../controller/useFocusable";

const tabs = [
  { to: "/library", label: "Library" },
  { to: "/news", label: "News" },
  { to: "/settings", label: "Settings" },
] as const;

function Tab({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate();
  const { ref, focused } = useFocusable({
    id: `tab-${to}`,
    group: "tabs",
    onSelect: () => navigate(to),
  });

  return (
    <NavLink
      ref={ref as React.RefObject<HTMLAnchorElement>}
      to={to}
      data-focusable="true"
      className={({ isActive }) =>
        `relative rounded-[var(--radius-sm)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-base)] font-medium transition-colors ${
          isActive
            ? "bg-[var(--surface-2)] text-[var(--text)]"
            : "text-[var(--text-muted)] hover:bg-[var(--surface-1)] hover:text-[var(--text)]"
        } ${focused ? "focus-ring" : ""}`
      }
    >
      {label}
    </NavLink>
  );
}

export function NavTabs() {
  return (
    <nav
      aria-label="Main navigation"
      className="flex items-center gap-[var(--sp-1)]"
      style={{ height: "var(--tabbar-h)" }}
    >
      {tabs.map((tab) => (
        <Tab key={tab.to} to={tab.to} label={tab.label} />
      ))}
    </nav>
  );
}
