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
      <circle cx="12" cy="12" r="5.6" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M12 3.6v3M12 17.4v3M3.6 12h3M17.4 12h3M6.1 6.1l2.1 2.1M15.8 15.8l2.1 2.1M17.9 6.1l-2.1 2.1M8.2 15.8l-2.1 2.1" />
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

/** Original two-link mark for game/community links. */
export function LinkIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M10.2 13.8 13.8 10.2" />
      <path d="M8.4 15.6 7 17a3.4 3.4 0 0 1-4.8-4.8l2.2-2.2a3.4 3.4 0 0 1 4.8 0" />
      <path d="M15.6 8.4 17 7a3.4 3.4 0 0 1 4.8 4.8l-2.2 2.2a3.4 3.4 0 0 1-4.8 0" />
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

/** Large circular play control: blue disc with a white triangle. */
export function CirclePlayIcon({ size = 56, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <circle cx="32" cy="32" r="30" fill="currentColor" />
      <circle cx="32" cy="32" r="30" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
      <path d="M26 20.5v23a1.2 1.2 0 0 0 1.83 1.02l18-11.5a1.2 1.2 0 0 0 0-2.04l-18-11.5A1.2 1.2 0 0 0 26 20.5Z" fill="#fff" />
    </svg>
  );
}

export function CheckIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="m4.5 12.5 5 5 10-11" />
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
      <path d="M7.2 7h9.6c2.6 0 4.4 2 4.9 4.7l.6 3.6a2.6 2.6 0 0 1-4.6 2.1L16 15H8l-1.7 2.4a2.6 2.6 0 0 1-4.6-2.1l.6-3.6C2.8 9 4.6 7 7.2 7Z" />
      <path d="M8 10v3M6.5 11.5h3" />
      <circle cx="16" cy="11" r="0.75" fill="currentColor" stroke="none" />
      <circle cx="18" cy="13" r="0.75" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AchievementIcon({ size = 24, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M12 3.2 14.5 7l4.3.5-1.5 4.1 2.2 3.8-4.2.6L12 19.6 8.7 16l-4.2-.6 2.2-3.8L5.2 7.5 9.5 7 12 3.2Z" />
      <circle cx="12" cy="11.5" r="2.4" />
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
      <path d="M5 4v16M10 4v16M15 4.8 18.5 19l-3.2.7L12 5.5" />
      <path d="M5 4.5h5M5 19.5h5" />
    </svg>
  );
}

export function NewsIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <rect x="4" y="4.5" width="16" height="15" rx="1.5" />
      <path d="M8 9h8M8 12.5h8M8 16h5" />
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

export function SlidersIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
      <circle cx="15" cy="8" r="2.2" />
      <circle cx="9" cy="16" r="2.2" />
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

export function FriendIcon({ size = 20, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <circle cx="9" cy="9" r="3.4" />
      <path d="M2.8 19.5c.4-3.3 3-5.4 6.2-5.4s5.8 2.1 6.2 5.4" />
      <path d="M16.2 6.2a3.2 3.2 0 0 1 0 6.1M17.5 14.5c2.1.6 3.5 2.3 3.8 5" />
    </svg>
  );
}
