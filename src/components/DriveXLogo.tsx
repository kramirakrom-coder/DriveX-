interface DriveXLogoProps {
  compact?: boolean;
}

export function DriveXLogo({ compact = false }: DriveXLogoProps) {
  return (
    <div className="flex items-center gap-2.5 select-none shrink-0">
      <svg
        width="34"
        height="34"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="34"
          height="34"
          rx="10"
          fill="#0F172A"
          stroke="#1E293B"
          strokeWidth="1.5"
        />
        {/* Navigation chevron forming precision apex */}
        <path
          d="M18 6.5L27.5 27.5L18 22.8L8.5 27.5L18 6.5Z"
          fill="url(#drivex-blue-grad)"
        />
        {/* Precision metallic X cross-vector */}
        <path
          d="M12.5 16L23.5 26M23.5 16L12.5 26"
          stroke="#E2E8F0"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeOpacity="0.9"
        />
        <defs>
          <linearGradient
            id="drivex-blue-grad"
            x1="18"
            y1="6.5"
            x2="18"
            y2="27.5"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#60A5FA" />
            <stop offset="1" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
      </svg>
      {!compact && (
        <span className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap">
          Drive<span className="text-blue-500">X</span>
        </span>
      )}
    </div>
  );
}
