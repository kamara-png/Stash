import { NavLink } from "react-router-dom";

const tabs = [
  { to: "/library", label: "Library" },
  { to: "/news", label: "News" },
  { to: "/settings", label: "Settings" },
] as const;

export function NavTabs() {
  return (
    <nav
      aria-label="Main navigation"
      className="flex items-center gap-[var(--sp-1)]"
      style={{ height: "var(--tabbar-h)" }}
    >
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          data-focusable="true"
          className={({ isActive }) =>
            `relative rounded-[var(--radius-sm)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-base)] font-medium transition-colors ${
              isActive
                ? "bg-[var(--surface-2)] text-[var(--text)]"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-1)] hover:text-[var(--text)]"
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
