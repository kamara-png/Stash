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

/** Filled pause bars, for media controls. */
export function PauseIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <rect x="7" y="5" width="3.4" height="14" rx="1" />
      <rect x="13.6" y="5" width="3.4" height="14" rx="1" />
    </svg>
  );
}

/** Skip-previous: bar plus left-pointing triangle. */
export function SkipBackIcon({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <rect x="6" y="6" width="2.6" height="12" rx="1" />
      <path d="M19 6.5v11a1 1 0 0 1-1.5.87l-8-5.5a1 1 0 0 1 0-1.74l8-5.5A1 1 0 0 1 19 6.5Z" />
    </svg>
  );
}

/** Skip-next: right-pointing triangle plus bar. */
export function SkipForwardIcon({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M5 6.5v11a1 1 0 0 0 1.5.87l8-5.5a1 1 0 0 0 0-1.74l-8-5.5A1 1 0 0 0 5 6.5Z" />
      <rect x="15.4" y="6" width="2.6" height="12" rx="1" />
    </svg>
  );
}

/** Speaker with sound waves, for volume. */
export function VolumeIcon({ size = 18, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M11 5 6.5 9H3.5v6h3L11 19Z" />
      <path d="M15 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10" />
    </svg>
  );
}

export function MinusIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} {...outline} className={className}>
      <path d="M5 12h14" />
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
