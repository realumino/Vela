/**
 * The icon set the admin UI needs, drawn as 16px outline glyphs (the design
 * prototype's sprite geometry, stroke ~1.5).
 *
 * WHY inline paths and not an icon package: the shell uses a few dozen glyphs,
 * and a dependency is not justified by that; the paths below are the same
 * geometry the design system was drawn with, so the visuals match without
 * a runtime library. The width/height attributes are a fallback for contexts
 * that set no size; CSS (.btn svg, .nav a svg, …) overrides them.
 */
import type { CSSProperties } from "react";

const PATHS = {
  mark: <path d="M3 4.5 12 20.5 21 4.5h-3.4L12 14.1 6.4 4.5Z" fill="currentColor" stroke="none" />,
  overview: (
    <path d="M1.5 8h2.6l1.7-4.6L9 12.4l1.7-4.4h3.8" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  ),
  node: (
    <>
      <rect x="2" y="2.2" width="12" height="4.6" rx="1.1" fill="none" strokeWidth="1.6" />
      <rect x="2" y="9.2" width="12" height="4.6" rx="1.1" fill="none" strokeWidth="1.6" />
      <path d="M4.6 4.5h.01M4.6 11.5h.01" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  user: (
    <>
      <circle cx="8" cy="5.2" r="2.7" fill="none" strokeWidth="1.6" />
      <path d="M2.6 13.6c.9-2.5 3-3.9 5.4-3.9s4.5 1.4 5.4 3.9" fill="none" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  cert: (
    <>
      <circle cx="8" cy="6.2" r="3.6" fill="none" strokeWidth="1.6" />
      <path d="m6.4 9.2-1.1 4.6L8 12.4l2.7 1.4-1.1-4.6" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 4.6v3.2M6.9 6.2h2.2" strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),
  name: <path d="M2.5 4V2.6h11V4M6.7 13.4h2.6M8 2.9v10.5" fill="none" strokeWidth="1.6" strokeLinecap="round" />,
  key: (
    <>
      <circle cx="5.4" cy="10.6" r="2.9" fill="none" strokeWidth="1.6" />
      <path
        d="m7.6 8.5 5-5m-1.6 1.6 1.7 1.7m-3.4-3.4 1.7 1.7"
        fill="none"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  "chev-r": <path d="m6 3.5 4.5 4.5L6 12.5" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  "chev-d": <path d="m4 6.5 4 4 4-4" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  plus: <path d="M8 3v10M3 8h10" strokeWidth="1.6" strokeLinecap="round" />,
  x: <path d="m4 4 8 8m0-8-8 8" strokeWidth="1.6" strokeLinecap="round" />,
  check: <path d="m2.8 8.4 3.3 3.3 7-7.4" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />,
  copy: (
    <>
      <rect x="5.4" y="5.4" width="8" height="8" rx="1.4" fill="none" strokeWidth="1.5" />
      <path
        d="M10.6 5.4V4a1.4 1.4 0 0 0-1.4-1.4H4A1.4 1.4 0 0 0 2.6 4v5.2A1.4 1.4 0 0 0 4 10.6h1.4"
        fill="none"
        strokeWidth="1.5"
      />
    </>
  ),
  alert: (
    <>
      <path d="M8 2.2 14.6 13.4H1.4Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 6.4v3.2" strokeLinecap="round" />
      <path d="M8 11.4h.01" strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),
  "alert-c": (
    <>
      <circle cx="8" cy="8" r="6.2" fill="none" strokeWidth="1.5" />
      <path d="M8 4.8v3.8" strokeLinecap="round" />
      <path d="M8 11.2h.01" strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="6.2" fill="none" strokeWidth="1.5" />
      <path d="M8 7.4v4" strokeLinecap="round" />
      <path d="M8 4.9h.01" strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),
  refresh: (
    <>
      <path d="M13.2 8a5.2 5.2 0 1 1-1.5-3.7L13.4 6" fill="none" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M13.6 2.8v3.4h-3.4" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  dots: <path d="M8 3.6h.01M8 8h.01M8 12.4h.01" strokeWidth="2" strokeLinecap="round" />,
  ext: (
    <>
      <path d="M6.8 3.4H3.4v9.2h9.2V9.2" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.4 2.6h4v4M13.1 2.9 8.2 7.8" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  terminal: (
    <>
      <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.4" fill="none" strokeWidth="1.5" />
      <path d="m4.6 6.2 2.2 2-2.2 2M8.4 10.4h3" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  globe: (
    <>
      <circle cx="8" cy="8" r="6.2" fill="none" strokeWidth="1.5" />
      <path d="M1.8 8h12.4M8 1.8c-4.6 3.9-4.6 8.5 0 12.4M8 1.8c4.6 3.9 4.6 8.5 0 12.4" fill="none" strokeWidth="1.5" />
    </>
  ),
  shield: (
    <>
      <path d="M8 1.8 13 3.6v4.2c0 3.1-2 5.4-5 6.4-3-1-5-3.3-5-6.4V3.6Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="m5.8 7.8 1.7 1.7 3-3.2" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  dl: (
    <>
      <path d="M8 2.6v7.6m0 0 2.8-2.8M8 10.2 5.2 7.4" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 12.6h10" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="6.2" fill="none" strokeWidth="1.5" />
      <path d="M8 4.8V8l2.4 1.6" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  hash: (
    <path
      d="M6.2 2.4 4.8 13.6M11.2 2.4 9.8 13.6M3 5.8h10.4M2.6 10.2H13"
      fill="none"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  ),
  trash: (
    <path
      d="M2.8 4.4h10.4M6.2 4.4V3a1 1 0 0 1 1-1h1.6a1 1 0 0 1 1 1v1.4m3.4 0-.7 8.2a1.6 1.6 0 0 1-1.6 1.5H5.1a1.6 1.6 0 0 1-1.6-1.5L2.8 4.4M6.6 7v4M9.4 7v4"
      fill="none"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  rotate: (
    <>
      <path d="M2.8 6.4A5.2 5.2 0 0 1 12.8 5M13.2 9.6A5.2 5.2 0 0 1 3.2 11" fill="none" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M12.9 1.8v3.4H9.5M3.1 14.2v-3.4h3.4" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  search: (
    <>
      <circle cx="7.2" cy="7.2" r="4.4" fill="none" strokeWidth="1.5" />
      <path d="m10.6 10.6 2.8 2.8" strokeLinecap="round" />
    </>
  ),
  lock: (
    <>
      <rect x="3" y="7" width="10" height="7" rx="1.4" fill="none" strokeWidth="1.5" />
      <path d="M5.4 7V5.4a2.6 2.6 0 0 1 5.2 0V7" fill="none" strokeWidth="1.5" />
    </>
  ),
  signout: (
    <>
      <path d="M9.4 2.6H4A1.4 1.4 0 0 0 2.6 4v8A1.4 1.4 0 0 0 4 13.4h5.4" fill="none" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M7 8h6.4m0 0-2.2-2.2M13.4 8l-2.2 2.2" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  inbox: (
    <>
      <path d="M2.2 9.4V12a1.4 1.4 0 0 0 1.4 1.4h8.8A1.4 1.4 0 0 0 13.8 12V9.4" fill="none" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M2.2 9.4h3.4l.9 1.6h3l.9-1.6h3.4L11.9 3.4H4.1Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
    </>
  ),
  doc: (
    <>
      <path d="M4 1.8h5.2L12.6 5.2V14.2H4Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 2v3.4h3.4" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M6 8.6h4M6 11h4" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  eye: (
    <>
      <path d="M1.6 8S3.8 3.8 8 3.8 14.4 8 14.4 8 12.2 12.2 8 12.2 1.6 8 1.6 8Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="8" cy="8" r="1.9" fill="none" strokeWidth="1.5" />
    </>
  ),
  edit: <path d="M11.3 2.3a1.6 1.6 0 0 1 2.3 2.3L5.4 12.8l-3 .8.8-3Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />,
  link: (
    <>
      <path d="M6.6 9.4a3 3 0 0 0 4.3 0l2-2a3 3 0 0 0-4.3-4.3l-1 1" fill="none" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9.4 6.6a3 3 0 0 0-4.3 0l-2 2a3 3 0 0 0 4.3 4.3l1-1" fill="none" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  sun: (
    <>
      <circle cx="8" cy="8" r="3" fill="none" strokeWidth="1.5" />
      <path
        d="M8 1.4v1.7M8 12.9v1.7M1.4 8h1.7M12.9 8h1.7M3.3 3.3l1.2 1.2M11.5 11.5l1.2 1.2M12.7 3.3l-1.2 1.2M4.5 11.5l-1.2 1.2"
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </>
  ),
  moon: <path d="M13.4 9.7A5.7 5.7 0 0 1 6.3 2.6 5.7 5.7 0 1 0 13.4 9.7Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />,
} as const;

export type IconName = keyof typeof ALL;

/* Names the pages used before the redesign; each maps onto the design glyph
   that plays the same role. Prune entries as pages drop the old names. */
const LEGACY_ALIASES = {
  "alert-triangle": "alert",
  "arrow-left": "chev-l",
  "arrow-right": "chev-r",
  box: "node",
  "chevron-down": "chev-d",
  "chevron-right": "chev-r",
  "circle-check": "check",
  download: "dl",
  "file-lock": "lock",
  "key-round": "key",
  pencil: "edit",
  "refresh-cw": "refresh",
  "rotate-ccw": "rotate",
  server: "node",
  "shield-check": "shield",
  "trash-2": "trash",
  users: "user",
} as const;

/* A left-pointing chevron, the mirror of chev-r. */
const EXTRA = {
  "chev-l": <path d="m10 3.5-4.5 4.5L10 12.5" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  /* Eye with a slash, for password reveal toggles. */
  "eye-off": (
    <>
      <path d="M1.6 8S3.8 3.8 8 3.8 14.4 8 14.4 8 12.2 12.2 8 12.2 1.6 8 1.6 8Z" fill="none" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="8" cy="8" r="1.9" fill="none" strokeWidth="1.5" />
      <path d="m2.5 13.5 11-11" strokeLinecap="round" />
    </>
  ),
} as const;

const ALL = { ...PATHS, ...EXTRA } as const;
export type LegacyIconName = keyof typeof LEGACY_ALIASES;

export default function Icon({
  name,
  className,
  style,
}: {
  name: IconName | LegacyIconName;
  className?: string;
  style?: CSSProperties;
}) {
  const resolved = (name as string) in ALL ? (name as IconName) : LEGACY_ALIASES[name as LegacyIconName];
  return (
    <svg
      viewBox="0 0 16 16"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
      className={className}
      style={style}
    >
      {ALL[resolved]}
    </svg>
  );
}

/** The Vela mark: the filled triangle glyph of the brand row. */
export function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="currentColor" aria-hidden="true">
      {PATHS.mark}
    </svg>
  );
}
