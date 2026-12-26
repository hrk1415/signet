import { useId } from "react";

interface SealMarkProps {
  size?: number;
  className?: string;
  /** Slowly rotates the circular lettering (decorative). */
  spin?: boolean;
  title?: string;
}

/** The Signet maker's mark: a serif S inside a diamond, ringed with lettering. */
export function SealMark({ size = 48, className = "", spin = false, title }: SealMarkProps) {
  const rawId = useId();
  const ringId = `seal-ring-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={`seal-mark ${className}`.trim()}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      <circle cx="60" cy="60" r="55.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle
        cx="60"
        cy="60"
        r="50.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="1.5 4.2"
        opacity="0.75"
      />
      <g className={spin ? "seal-ring-spin" : undefined}>
        <path
          id={ringId}
          d="M 60,60 m -39,0 a 39,39 0 1,1 78,0 a 39,39 0 1,1 -78,0"
          fill="none"
        />
        <text
          className="seal-mark-ringtext"
          fontFamily="'Instrument Sans', 'Segoe UI', sans-serif"
          fontSize="7.6"
          fontWeight="700"
          letterSpacing="1.25"
          fill="currentColor"
        >
          <textPath href={`#${ringId}`} startOffset="0" textLength="244" lengthAdjust="spacing">
            SIGNET · PRIVATE PROOF PASSPORT · PRIMUS ZKTLS ·
          </textPath>
        </text>
      </g>
      <rect
        x="43"
        y="43"
        width="34"
        height="34"
        transform="rotate(45 60 60)"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="47.5"
        y="47.5"
        width="25"
        height="25"
        transform="rotate(45 60 60)"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.7"
        opacity="0.55"
      />
      <text
        x="60"
        y="73.2"
        textAnchor="middle"
        fontFamily="Fraunces, 'Iowan Old Style', Georgia, serif"
        fontSize="38"
        fontWeight="700"
        fill="currentColor"
      >
        S
      </text>
      <circle cx="60" cy="27.5" r="1.6" fill="currentColor" />
      <circle cx="60" cy="92.5" r="1.6" fill="currentColor" />
    </svg>
  );
}
