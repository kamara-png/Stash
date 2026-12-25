/**
 * Original 24px-grid icons drawn for Stash. Shapes follow the familiar game
 * launcher vocabulary (magnifier, gear, link, play, etc.) but none of these are
 * copied assets. All strokes use currentColor so focus/hover states work.
 */
type IconProps = { size?: number; className?: string };

const outline = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
  "aria-hidden": true as const,
};

export function MagnifierIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5" />
    </svg>
  );
}

export function GearIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Power symbol, used for the Close Stash drawer action. */
export function PowerIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M12 3v8" />
      <path d="M18.4 6.6a8 8 0 1 1-12.8 0" />
    </svg>
  );
}

/** X mark, used for the Close game action on the game page. */
export function CloseIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  );
}

/** Download arrow, used for "Check for updates". */
export function UpdateIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M12 4v11M7.5 11.5 12 16l4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </svg>
  );
}

/** Crescent moon, used for the Sleep (hide to tray) action. */
export function MoonIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5Z" />
    </svg>
  );
}

/** Bell, used for notifications (unread news). */
export function BellIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4 1.6 5.4 2.4 6H4.1c.8-.6 2.4-2 2.4-6Z" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

export function WifiIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M2.5 8.5a14 14 0 0 1 19 0" />
      <path d="M5.5 12a9.5 9.5 0 0 1 13 0" />
      <path d="M8.5 15.5a5 5 0 0 1 7 0" />
      <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ClockIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.3l3.4 2" />
    </svg>
  );
}

/** Small filled play triangle, used with the green accent. */
export function PlayTriangleIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 5.3v13.4a1 1 0 0 0 1.5.86l11-6.7a1 1 0 0 0 0-1.72l-11-6.7A1 1 0 0 0 8 5.3Z" />
    </svg>
  );
}

export function StarIcon({ filled, size = 19, className }: IconProps & { filled: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8L12 3.6Z" />
    </svg>
  );
}

export function ControllerIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M17.32 5H6.68a4 4 0 0 0-3.98 3.59l-.7 7A3 3 0 0 0 5 18.5c.83 0 1.63-.33 2.22-.91L8.5 16h7l1.28 1.59c.59.58 1.39.91 2.22.91a3 3 0 0 0 3-2.91l-.7-7A4 4 0 0 0 17.32 5Z" />
      <path d="M6 12h4M8 10v4" />
      <circle cx="15.5" cy="10.5" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="18" cy="13" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AchievementIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 5.5H4.5a2.5 2.5 0 0 0 0 5H7.2M17 5.5h2.5a2.5 2.5 0 0 1 0 5h-2.2" />
      <path d="M12 14v7M8.5 21h7" />
    </svg>
  );
}

export function HomeIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="m3.5 9.5 8.5-6.5 8.5 6.5V20a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 3.5 20Z" />
      <path d="M9.5 21.5v-7h5v7" />
    </svg>
  );
}

export function LibraryIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="M8.5 6.5h7M8.5 10h5" />
    </svg>
  );
}

export function NewsIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <rect x="3.5" y="4" width="17" height="16" rx="1.5" />
      <path d="M14.5 4v16M7 8.5h4.5M7 12h4.5M7 15.5h4.5" />
    </svg>
  );
}

export function PlusIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** Nine-dot grid, used for the big-art (Big Picture) entry. */
export function GridIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <rect x="4" y="4" width="4.5" height="4.5" rx="1.2" />
      <rect x="9.75" y="4" width="4.5" height="4.5" rx="1.2" />
      <rect x="15.5" y="4" width="4.5" height="4.5" rx="1.2" />
      <rect x="4" y="9.75" width="4.5" height="4.5" rx="1.2" />
      <rect x="9.75" y="9.75" width="4.5" height="4.5" rx="1.2" />
      <rect x="15.5" y="9.75" width="4.5" height="4.5" rx="1.2" />
      <rect x="4" y="15.5" width="4.5" height="4.5" rx="1.2" />
      <rect x="9.75" y="15.5" width="4.5" height="4.5" rx="1.2" />
      <rect x="15.5" y="15.5" width="4.5" height="4.5" rx="1.2" />
    </svg>
  );
}

/** Chain link, used for external links (Website, GitHub). */
export function LinkIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </svg>
  );
}

/** GitHub octocat mark, used for the GitHub link. */
export function GithubIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.17c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 1.28.54.88 1.54.41.88 1.8 0 .41-.01.91-.01 2.07 0 .55.2 1.13.79.94A10.52 10.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}


