'use client'

/**
 * Delicate glowing silk light-trail curves sweeping from upper-left across the
 * bottom edge, matching the attached crimson banking card design.
 */
export function CardArcPattern({ className }: { className: string }) {
  return (
    <span className={className} aria-hidden="true">
      <svg
        viewBox="0 0 600 320"
        fill="none"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="sind-silk-glow" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="sind-silk-fade-a" x1="0" y1="0" x2="600" y2="300" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="38%" stopColor="#ffd7dc" stopOpacity="0.52" />
            <stop offset="68%" stopColor="#ffffff" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="sind-silk-fade-b" x1="40" y1="40" x2="590" y2="290" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.02" />
            <stop offset="45%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="75%" stopColor="#ffe4e8" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.03" />
          </linearGradient>
          <radialGradient id="sind-silk-hotspot" cx="0.46" cy="0.86" r="0.34">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#ff9ca9" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#ff9ca9" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft luminous sheen near bottom sweep */}
        <rect width="600" height="320" fill="url(#sind-silk-hotspot)" />

        {/* Broad diffused silk ribbons */}
        <path
          d="M-20 40 C 70 155, 195 270, 390 286 C 485 294, 555 278, 620 250"
          stroke="url(#sind-silk-fade-a)"
          strokeWidth="10"
          strokeOpacity="0.2"
          filter="url(#sind-silk-glow)"
        />
        <path
          d="M-10 110 C 90 198, 215 278, 415 292 C 500 298, 565 284, 620 264"
          stroke="url(#sind-silk-fade-b)"
          strokeWidth="14"
          strokeOpacity="0.16"
          filter="url(#sind-silk-glow)"
        />

        {/* Crisp fine luminous light threads */}
        <path
          d="M-15 18 C 58 145, 180 268, 372 288 C 470 298, 552 282, 620 256"
          stroke="url(#sind-silk-fade-a)"
          strokeWidth="1.6"
          strokeOpacity="0.72"
        />
        <path
          d="M35 -12 C 88 122, 198 258, 385 284 C 482 296, 558 286, 620 270"
          stroke="url(#sind-silk-fade-b)"
          strokeWidth="1.2"
          strokeOpacity="0.58"
        />
        <path
          d="M-20 135 C 78 212, 200 280, 396 296 C 492 304, 562 294, 620 278"
          stroke="url(#sind-silk-fade-a)"
          strokeWidth="1.4"
          strokeOpacity="0.62"
        />
        <path
          d="M-24 162 C 62 224, 178 286, 360 304 C 456 312, 540 300, 620 282"
          stroke="#ffffff"
          strokeWidth="0.9"
          strokeOpacity="0.34"
        />
        <path
          d="M78 -10 C 122 108, 224 246, 405 278 C 490 292, 560 284, 620 268"
          stroke="#ffd4da"
          strokeWidth="0.9"
          strokeOpacity="0.32"
        />
      </svg>
    </span>
  )
}
