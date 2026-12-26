'use client'

import { useId } from 'react'

/**
 * Clean matte-silk banking card artwork for Crimson & Royal Navy themes.
 * Uses zero white-filled wedges, zero glowing blur filters, and zero spotlights
 * so there is no milky reflection, no glare, and no vertical clipping seam.
 */
export function CardArcPattern({ className }: { className: string }) {
  const uid = useId().replace(/[:]/g, '')
  const dotsId = `sind-dots-${uid}`
  const dotsMaskId = `sind-dots-mask-${uid}`
  const dotsMaskGradId = `sind-dots-mg-${uid}`
  const lineAId = `sind-la-${uid}`
  const lineBId = `sind-lb-${uid}`

  return (
    <span className={`${className} card-art-layer`} aria-hidden="true">
      {/* Seamlessly blended wallet-receipt line pattern (no milky rectangle) */}
      <span className="card-art-wallet-pattern" />

      <svg
        viewBox="0 0 600 320"
        fill="none"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id={dotsId} width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="7" cy="7" r="1.15" fill="var(--card-dot-color, #ff8fa0)" />
          </pattern>

          <radialGradient id={dotsMaskGradId} cx="0.48" cy="0.62" r="0.34">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
            <stop offset="60%" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>

          <mask id={dotsMaskId}>
            <rect width="600" height="320" fill={`url(#${dotsMaskGradId})`} />
          </mask>

          <linearGradient id={lineAId} x1="0" y1="0" x2="600" y2="300" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--card-highlight-a, #ff9aa8)" stopOpacity="0" />
            <stop offset="30%" stopColor="var(--card-highlight-a, #ff9aa8)" stopOpacity="0.28" />
            <stop offset="65%" stopColor="var(--card-highlight-a, #ff9aa8)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--card-highlight-a, #ff9aa8)" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={lineBId} x1="0" y1="120" x2="600" y2="290" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--card-highlight-b, #ffb5bf)" stopOpacity="0" />
            <stop offset="36%" stopColor="var(--card-highlight-b, #ffb5bf)" stopOpacity="0.22" />
            <stop offset="72%" stopColor="var(--card-highlight-b, #ffb5bf)" stopOpacity="0.10" />
            <stop offset="100%" stopColor="var(--card-highlight-b, #ffb5bf)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Whisper-soft halftone dot texture */}
        <rect
          width="600"
          height="320"
          fill={`url(#${dotsId})`}
          mask={`url(#${dotsMaskId})`}
          opacity="0.14"
        />

        {/* Subtle matte sweeping contour lines (zero glare, zero blur box) */}
        <path
          d="M-12 204 C128 164, 224 94, 276 -12"
          stroke={`url(#${lineAId})`}
          strokeWidth="1.2"
        />
        <path
          d="M-12 114 C74 198, 188 278, 392 296 C486 304, 554 286, 612 258"
          stroke={`url(#${lineBId})`}
          strokeWidth="1.15"
        />
        <path
          d="M-12 168 C96 226, 226 280, 416 286 C500 288, 560 270, 612 246"
          stroke={`url(#${lineAId})`}
          strokeWidth="0.85"
          strokeOpacity="0.65"
        />
      </svg>
    </span>
  )
}
