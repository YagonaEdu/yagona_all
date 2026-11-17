/* Maths icons in the student icon style (24px grid, 1.8 stroke, currentColor). */
function Svg({ size = 20, children, className = "" }) {
  return (
    <svg
      className={`y-icon ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Sidebar item: the four operations in a rounded square. */
export const IconMath = (p) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M7 8.5h4M9 6.5v4M13.5 8.5h4M7.3 14.3l3.4 3.4M10.7 14.3l-3.4 3.4M13.5 15h4M13.5 17.5h4" />
  </Svg>
);
export const IconCalculator = (p) => (
  <Svg {...p}>
    <rect x="5" y="3" width="14" height="18" rx="2.5" />
    <rect x="8" y="6" width="8" height="3.5" rx="1" />
    <path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01" strokeWidth="2.4" />
  </Svg>
);
export const IconFunction = (p) => (
  <Svg {...p}>
    <path d="M7 20c2.2 0 2.8-1.8 3.3-4.5l1.6-8C12.4 5 13.2 4 15 4" />
    <path d="M7.5 10.5h7M14.5 14.5l5 5M19.5 14.5l-5 5" />
  </Svg>
);
export const IconTriangle = (p) => (
  <Svg {...p}>
    <path d="M4 19.5 12 5l8 14.5z" />
    <path d="M7.6 19.5a3.6 3.6 0 0 0-1.5-3.4" />
  </Svg>
);
export const IconWave = (p) => (
  <Svg {...p}>
    <path d="M3 12h18M12 4v16" strokeOpacity="0.45" />
    <path d="M3 12c1.6-5.3 3.4-5.3 4.5 0s2.9 5.3 4.5 0 2.9-5.3 4.5 0 2.9 5.3 4.5 0" />
  </Svg>
);
export const IconChart = (p) => (
  <Svg {...p}>
    <path d="M4 4v16h16" />
    <path d="M8 16v-4M12 16V8M16 16v-6" />
  </Svg>
);
export const IconGrid = (p) => (
  <Svg {...p}>
    <path d="M6 4H4.5v16H6M18 4h1.5v16H18" />
    <path d="M8.5 8.5h.01M12 8.5h.01M15.5 8.5h.01M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01" strokeWidth="2.4" />
  </Svg>
);
export const IconFlame = (p) => (
  <Svg {...p}>
    <path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-4.2-3.4-6.3-4.2-10.5-2.3 1.6-3.3 3.8-3.3 6-1.1-.8-1.7-2-1.8-3.3C7 8.3 5.5 11 5.5 14.5A6.5 6.5 0 0 0 12 21Z" />
    <path d="M12 21a2.8 2.8 0 0 1-2.8-2.8c0-1.9 1.6-2.8 2.1-4.7 1.7 1 3.5 2.4 3.5 4.7A2.8 2.8 0 0 1 12 21Z" />
  </Svg>
);
export const IconTarget = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="0.8" fill="currentColor" />
  </Svg>
);
export const IconBulb = (p) => (
  <Svg {...p}>
    <path d="M9 18h6M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" />
  </Svg>
);
export const IconPlay = (p) => (
  <Svg {...p}>
    <path d="M8 5.5v13l10.5-6.5z" />
  </Svg>
);
export const IconTrophy = (p) => (
  <Svg {...p}>
    <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20.5h7M9.5 17h5v3.5h-5z" />
  </Svg>
);
export const IconX = (p) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

/** Category icon names from the library seed (mathlab/content.py). */
export const CATEGORY_ICONS = {
  calculator: IconCalculator,
  function: IconFunction,
  triangle: IconTriangle,
  wave: IconWave,
  chart: IconChart,
  grid: IconGrid,
};
