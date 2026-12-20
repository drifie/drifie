import type { CSSProperties, ReactNode } from "react";

export type IconName =
  | "home"
  | "search"
  | "jam"
  | "library"
  | "user"
  | "play"
  | "pause"
  | "next"
  | "prev"
  | "shuffle"
  | "repeat"
  | "heart"
  | "plus"
  | "check"
  | "x"
  | "chevronDown"
  | "chevronLeft"
  | "chevronRight"
  | "chevronUp"
  | "download"
  | "trash"
  | "share"
  | "copy"
  | "crown"
  | "sync"
  | "lock"
  | "sun"
  | "moon"
  | "monitor"
  | "clock"
  | "music"
  | "more"
  | "lyrics"
  | "queue"
  | "edit"
  | "arrowUp"
  | "arrowDown"
  | "logout"
  | "sparkles"
  | "live"
  | "disc"
  | "globe"
  | "volume";

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
  filled?: boolean;
  style?: CSSProperties;
}

function body(name: IconName, filled: boolean): ReactNode {
  switch (name) {
    case "home":
      return <path d="M3 10.6 12 3l9 7.6V20a1 1 0 0 1-1 1h-5.2v-6.2H9.2V21H4a1 1 0 0 1-1-1z" />;
    case "search":
      return (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="m16.4 16.4 4.6 4.6" />
        </>
      );
    case "jam":
      return (
        <>
          <circle cx="9" cy="8" r="3.6" />
          <path d="M2.5 20c.5-3.8 3.3-6 6.5-6s6 2.2 6.5 6" />
          <path d="M15.8 4.7a3.6 3.6 0 0 1 0 6.6" />
          <path d="M18.2 14.4c1.9.8 3.1 2.8 3.4 5.6" />
        </>
      );
    case "library":
      return <path d="M7 3.5h10a2 2 0 0 1 2 2V21l-7-4.2L5 21V5.5a2 2 0 0 1 2-2z" />;
    case "user":
      return (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" />
        </>
      );
    case "play":
      return <path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1l-11-6.8a.6.6 0 0 0-.9.5z" fill="currentColor" stroke="none" />;
    case "pause":
      return (
        <>
          <rect x="6.5" y="5" width="4" height="14" rx="1.4" fill="currentColor" stroke="none" />
          <rect x="13.5" y="5" width="4" height="14" rx="1.4" fill="currentColor" stroke="none" />
        </>
      );
    case "next":
      return (
        <>
          <path d="M5 5.6v12.8a.6.6 0 0 0 .9.5l9.6-6.4a.6.6 0 0 0 0-1L5.9 5.1a.6.6 0 0 0-.9.5z" fill="currentColor" stroke="none" />
          <rect x="17" y="5" width="2.6" height="14" rx="1.2" fill="currentColor" stroke="none" />
        </>
      );
    case "prev":
      return (
        <>
          <path d="M19 5.6v12.8a.6.6 0 0 1-.9.5l-9.6-6.4a.6.6 0 0 1 0-1l9.6-6.4a.6.6 0 0 1 .9.5z" fill="currentColor" stroke="none" />
          <rect x="4.4" y="5" width="2.6" height="14" rx="1.2" fill="currentColor" stroke="none" />
        </>
      );
    case "shuffle":
      return (
        <>
          <path d="M3 7h3.2c4.2 0 7.2 10 11.4 10H21" />
          <path d="M3 17h3.2c1.5 0 2.7-.8 3.8-2.1" />
          <path d="M13.4 8.9C14.5 7.8 15.7 7 17.2 7H21" />
          <path d="m18.4 4.4 2.8 2.6-2.8 2.6" />
          <path d="m18.4 14.4 2.8 2.6-2.8 2.6" />
        </>
      );
    case "repeat":
      return (
        <>
          <path d="M4 11V9.2A3.2 3.2 0 0 1 7.2 6H20" />
          <path d="m17.2 3.2 2.8 2.8-2.8 2.8" />
          <path d="M20 13v1.8a3.2 3.2 0 0 1-3.2 3.2H4" />
          <path d="m6.8 20.8-2.8-2.8 2.8-2.8" />
        </>
      );
    case "heart":
      return (
        <path
          d="M12 20.6S3.4 15.2 3.4 8.9A4.7 4.7 0 0 1 12 6.3a4.7 4.7 0 0 1 8.6 2.6c0 6.3-8.6 11.7-8.6 11.7z"
          fill={filled ? "currentColor" : "none"}
        />
      );
    case "plus":
      return <path d="M12 5v14M5 12h14" />;
    case "check":
      return <path d="m5 12.6 4.3 4.3L19 7.2" />;
    case "x":
      return <path d="M6 6l12 12M18 6 6 18" />;
    case "chevronDown":
      return <path d="m6 9 6 6 6-6" />;
    case "chevronUp":
      return <path d="m6 15 6-6 6 6" />;
    case "chevronLeft":
      return <path d="m15 6-6 6 6 6" />;
    case "chevronRight":
      return <path d="m9 6 6 6-6 6" />;
    case "download":
      return (
        <>
          <path d="M12 4v11" />
          <path d="m7.5 11.2 4.5 4.5 4.5-4.5" />
          <path d="M5 19.5h14" />
        </>
      );
    case "trash":
      return (
        <>
          <path d="M4 7h16" />
          <path d="M9 7V4.5h6V7" />
          <path d="m6.5 7 .9 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.5 7" />
          <path d="M10 11v5M14 11v5" />
        </>
      );
    case "share":
      return (
        <>
          <path d="M12 15V4" />
          <path d="m8 7.4 4-3.4 4 3.4" />
          <path d="M5 12.5v6.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6.5" />
        </>
      );
    case "copy":
      return (
        <>
          <rect x="9" y="9" width="11" height="11" rx="2.4" />
          <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
        </>
      );
    case "crown":
      return <path d="M3.5 8.3 8 12l4-6.3 4 6.3 4.5-3.7L19 18.5H5z" />;
    case "sync":
      return (
        <>
          <path d="M4 12a8 8 0 0 1 13.6-5.6L20 8.6" />
          <path d="M20 4v4.6h-4.6" />
          <path d="M20 12a8 8 0 0 1-13.6 5.6L4 15.4" />
          <path d="M4 20v-4.6h4.6" />
        </>
      );
    case "lock":
      return (
        <>
          <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.8" />
          <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
          <circle cx="12" cy="15.8" r="1.2" fill="currentColor" stroke="none" />
        </>
      );
    case "sun":
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
        </>
      );
    case "moon":
      return <path d="M20 14.6A8.6 8.6 0 0 1 9.4 4 8.6 8.6 0 1 0 20 14.6z" />;
    case "monitor":
      return (
        <>
          <rect x="3" y="4" width="18" height="12.5" rx="2.2" />
          <path d="M8 20.5h8M12 16.5v4" />
        </>
      );
    case "clock":
      return (
        <>
          <circle cx="12" cy="12" r="8.6" />
          <path d="M12 7.2V12l3.4 2" />
        </>
      );
    case "music":
      return (
        <>
          <path d="M9 18V6.2l10-2v11.6" />
          <circle cx="6.4" cy="18" r="2.6" />
          <circle cx="16.4" cy="15.8" r="2.6" />
        </>
      );
    case "more":
      return (
        <>
          <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
        </>
      );
    case "lyrics":
      return (
        <>
          <path d="M4 6.5h16M4 11.5h11M4 16.5h8" />
          <path d="M18 13v5.2" />
          <circle cx="16" cy="18.4" r="2" />
        </>
      );
    case "queue":
      return (
        <>
          <path d="M4 6h11M4 11h11M4 16h6" />
          <path d="M16 14.5v6l5-3z" fill="currentColor" stroke="none" />
        </>
      );
    case "edit":
      return (
        <>
          <path d="M4 20h4.2L19.4 8.8l-4.2-4.2L4 15.8z" />
          <path d="m13.6 6.2 4.2 4.2" />
        </>
      );
    case "arrowUp":
      return <path d="M12 19V5M6.2 10.8 12 5l5.8 5.8" />;
    case "arrowDown":
      return <path d="M12 5v14M6.2 13.2 12 19l5.8-5.8" />;
    case "logout":
      return (
        <>
          <path d="M10 4H5v16h5" />
          <path d="m14 8 4 4-4 4" />
          <path d="M8 12h10" />
        </>
      );
    case "sparkles":
      return (
        <>
          <path d="M11 3.5 12.8 8.2 17.5 10l-4.7 1.8L11 16.5l-1.8-4.7L4.5 10l4.7-1.8z" />
          <path d="m18.5 14 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
        </>
      );
    case "live":
      return (
        <>
          <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" />
          <path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4" />
          <path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" />
        </>
      );
    case "disc":
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="2.6" />
          <path d="M12 3a9 9 0 0 1 9 9" />
        </>
      );
    case "globe":
      return (
        <>
          <circle cx="12" cy="12" r="8.8" />
          <path d="M3.2 12h17.6M12 3.2c2.6 2.4 4 5.4 4 8.8s-1.4 6.4-4 8.8c-2.6-2.4-4-5.4-4-8.8s1.4-6.4 4-8.8z" />
        </>
      );
    case "volume":
      return (
        <>
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
          <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" />
        </>
      );
    default:
      return null;
  }
}

export function Icon({ name, size = 20, className, strokeWidth = 1.8, filled = false, style }: IconProps) {
  return (
    <svg
      className={className ? "icon " + className : "icon"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={style}
    >
      {body(name, filled)}
    </svg>
  );
}
