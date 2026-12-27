import { useId } from "react";

interface ArmanEmblemProps {
  className?: string;
  animated?: boolean;
}

export function ArmanEmblem({ className = "h-7 w-7", animated = false }: ArmanEmblemProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `arman-grad-${uid}`;
  const coreId = `arman-core-${uid}`;
  const glowId = `arman-glow-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="50%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
        <radialGradient id={coreId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
          <stop offset="45%" stopColor="#67E8F9" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.2" />
        </radialGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#00F0FF" stopOpacity="0" />
        </radialGradient>
      </defs>

      {animated && <circle cx="32" cy="32" r="30" fill={`url(#${glowId})`} />}

      {/* Outer precision ring */}
      <circle
        cx="32"
        cy="32"
        r="26"
        stroke={`url(#${gradId})`}
        strokeWidth="1.75"
        strokeOpacity="0.6"
      />

      {/* Segmented orbital gyroscope ring */}
      <circle
        cx="32"
        cy="32"
        r="19.5"
        stroke={`url(#${gradId})`}
        strokeWidth="1.5"
        strokeDasharray="6 4 2 4"
        strokeOpacity="0.88"
        className={animated ? "arman-spin-slow origin-center" : ""}
      />

      {/* Four-point futuristic star core */}
      <path
        d="M32 11.5L36.8 27.2L52.5 32L36.8 36.8L32 52.5L27.2 36.8L11.5 32L27.2 27.2L32 11.5Z"
        fill={`url(#${gradId})`}
        fillOpacity="0.92"
      />

      {/* Inner crystalline facet */}
      <path
        d="M32 20.5L35 29L43.5 32L35 35L32 43.5L29 35L20.5 32L29 29L32 20.5Z"
        fill={`url(#${coreId})`}
      />

      <circle cx="32" cy="32" r="3.1" fill="#FFFFFF" />
    </svg>
  );
}
