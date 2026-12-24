'use client'

import type { SVGProps } from 'react'

type DuoProps = SVGProps<SVGSVGElement> & { size?: number }

const INK = 'var(--duo-ink, #162630)'
const ACCENT = 'var(--duo-accent, #dc0a32)'

function baseSvg(size: number, props: SVGProps<SVGSVGElement>) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 28 28',
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    ...props,
  }
}

export function DuoBell({ size = 22, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path
        d="M14 4.5a6.5 6.5 0 0 0-6.5 6.5v4.6l-1.9 2.7a1 1 0 0 0 .82 1.57h15.16a1 1 0 0 0 .82-1.57l-1.9-2.7V11A6.5 6.5 0 0 0 14 4.5Z"
        stroke={INK}
        strokeWidth={1.9}
      />
      <path d="M10.7 21.2a3.4 3.4 0 0 0 6.6 0" fill={ACCENT} stroke={ACCENT} strokeWidth={1.2} />
      <circle cx="14" cy="4.2" r="1.2" fill={ACCENT} />
    </svg>
  )
}

export function DuoBot({ size = 22, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <rect x="6" y="7.5" width="16" height="14" rx="4.5" stroke={INK} strokeWidth={1.9} />
      <path d="M14 4.5v3" stroke={ACCENT} strokeWidth={1.9} />
      <circle cx="14" cy="3.8" r="1.2" fill={ACCENT} />
      <path d="M3.5 13v3.5M24.5 13v3.5" stroke={ACCENT} strokeWidth={2.2} />
      <circle cx="10.8" cy="13.8" r="1.4" fill={ACCENT} />
      <circle cx="17.2" cy="13.8" r="1.4" fill={ACCENT} />
      <path d="M11 17.8c1.5 1.1 4.5 1.1 6 0" stroke={ACCENT} strokeWidth={1.7} />
    </svg>
  )
}

export function DuoSearch({ size = 21, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="12.5" cy="12.5" r="7" stroke={INK} strokeWidth={2} />
      <path d="M17.8 17.8l5 5" stroke={ACCENT} strokeWidth={2.3} />
    </svg>
  )
}

export function DuoMoon({ size = 21, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path
        d="M21 16.6A8.5 8.5 0 1 1 11.4 7a6.6 6.6 0 0 0 9.6 9.6Z"
        stroke={INK}
        strokeWidth={1.9}
      />
      <path d="M18.5 5.2v3M17 6.7h3" stroke={ACCENT} strokeWidth={1.8} />
    </svg>
  )
}

export function DuoSun({ size = 21, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="14" cy="14" r="4.8" stroke={INK} strokeWidth={1.9} />
      <path d="M14 4.2v2.4M14 21.4v2.4M4.2 14h2.4M21.4 14h2.4M7.1 7.1l1.7 1.7M19.2 19.2l1.7 1.7M20.9 7.1l-1.7 1.7M8.8 19.2l-1.7 1.7" stroke={ACCENT} strokeWidth={1.9} />
    </svg>
  )
}

export function DuoIncome({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="14" cy="14" r="9.5" stroke={INK} strokeWidth={1.85} />
      <path d="M14 8.8v9.8M10.2 15.2L14 19l3.8-3.8" stroke={ACCENT} strokeWidth={2.1} />
    </svg>
  )
}

export function DuoExpense({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M7.5 6.5h13a1.8 1.8 0 0 1 1.8 1.8v14.2l-3-2-2.8 2-2.5-2-2.5 2-2.8-2-3 2V8.3a1.8 1.8 0 0 1 1.8-1.8Z" stroke={INK} strokeWidth={1.85} />
      <path d="M14 16.8v-6.2M11 13.4L14 10.4l3 3" stroke={ACCENT} strokeWidth={2.05} />
    </svg>
  )
}

export function DuoTransfer({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="14" cy="14" r="9.5" stroke={INK} strokeWidth={1.85} />
      <path d="M9.6 11.4h8.6m-2.4-2.5 2.6 2.5-2.6 2.5" stroke={ACCENT} strokeWidth={1.95} />
      <path d="M18.4 16.6H9.8m2.4-2.5-2.6 2.5 2.6 2.5" stroke={INK} strokeWidth={1.85} />
    </svg>
  )
}

export function DuoAccounts({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <rect x="4" y="6.8" width="20" height="14.4" rx="3.4" stroke={INK} strokeWidth={1.85} />
      <path d="M4.5 11.4h19" stroke={INK} strokeWidth={1.85} />
      <circle cx="9.2" cy="16.2" r="1.5" fill={ACCENT} />
      <path d="M13.5 16.2h6" stroke={ACCENT} strokeWidth={2} />
    </svg>
  )
}

export function DuoWallets({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M5.5 9.2h15.2a2.8 2.8 0 0 1 2.8 2.8v8.2a2.8 2.8 0 0 1-2.8 2.8H7.2a2.8 2.8 0 0 1-2.8-2.8V8.4A2.9 2.9 0 0 1 7.3 5.5H18.5" stroke={INK} strokeWidth={1.85} />
      <path d="M18.6 14.2h4.9v3.8h-4.9a1.9 1.9 0 0 1 0-3.8Z" stroke={INK} strokeWidth={1.8} />
      <circle cx="19" cy="16.1" r="1" fill={ACCENT} />
      <path d="M9.5 18.8h5" stroke={ACCENT} strokeWidth={2} />
    </svg>
  )
}

export function DuoDebts({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="11" cy="10.2" r="3.6" stroke={INK} strokeWidth={1.85} />
      <path d="M4.5 21.5a6.5 6.5 0 0 1 13 0" stroke={INK} strokeWidth={1.85} />
      <circle cx="19.5" cy="10.8" r="2.7" stroke={ACCENT} strokeWidth={1.85} />
      <path d="M23.5 21.2a4.6 4.6 0 0 0-3.6-4.5" stroke={ACCENT} strokeWidth={1.9} />
    </svg>
  )
}

export function DuoInvoices({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M7 5.2h9.5l4.5 4.5v13.1a1.6 1.6 0 0 1-1.6 1.6H7a1.6 1.6 0 0 1-1.6-1.6V6.8A1.6 1.6 0 0 1 7 5.2Z" stroke={INK} strokeWidth={1.85} />
      <path d="M16.2 5.4v4.6h4.6" stroke={INK} strokeWidth={1.8} />
      <path d="M9.5 13.8h9M9.5 17.6h5.8" stroke={ACCENT} strokeWidth={1.95} />
      <circle cx="18.2" cy="17.6" r="1.2" fill={ACCENT} />
    </svg>
  )
}

export function DuoStatement({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <rect x="4.8" y="5.5" width="18.4" height="17" rx="3" stroke={INK} strokeWidth={1.85} />
      <path d="M8.8 11.2h6.8M8.8 16.5h6.8" stroke={INK} strokeWidth={1.85} />
      <path d="M17.5 11l1.2 1.2 2.2-2.4M17.5 16.4l1.2 1.2 2.2-2.4" stroke={ACCENT} strokeWidth={2} />
    </svg>
  )
}

export function DuoNotes({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <rect x="5" y="5" width="18" height="18" rx="3.4" stroke={INK} strokeWidth={1.85} />
      <path d="M9.5 10.6h9M9.5 14.5h9" stroke={INK} strokeWidth={1.85} />
      <path d="M9.5 18.4h5" stroke={ACCENT} strokeWidth={2} />
      <circle cx="18.2" cy="18.4" r="1.1" fill={ACCENT} />
    </svg>
  )
}

export function DuoNewDebt({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="12" cy="10.2" r="3.8" stroke={INK} strokeWidth={1.85} />
      <path d="M5 21.8a7 7 0 0 1 11.8-5.1" stroke={INK} strokeWidth={1.85} />
      <path d="M20.5 16v6.2M17.4 19.1h6.2" stroke={ACCENT} strokeWidth={2.2} />
    </svg>
  )
}

export function DuoNewInvoice({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M7.2 4.8h10l4.3 4.3v5.4M7.2 4.8A1.6 1.6 0 0 0 5.6 6.4v15.2a1.6 1.6 0 0 0 1.6 1.6h6.4" stroke={INK} strokeWidth={1.85} />
      <path d="M9.5 12h6.8M9.5 15.8h4.2" stroke={INK} strokeWidth={1.8} />
      <path d="M20 17v6M17 20h6" stroke={ACCENT} strokeWidth={2.2} />
    </svg>
  )
}

export function DuoBatch({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M14 5 4.8 9.8 14 14.6l9.2-4.8L14 5Z" stroke={INK} strokeWidth={1.85} />
      <path d="M4.8 14.4 14 19.2l9.2-4.8" stroke={ACCENT} strokeWidth={2} />
      <path d="M4.8 19 14 23.8l9.2-4.8" stroke={INK} strokeWidth={1.85} />
    </svg>
  )
}

export function DuoReports({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M5 22.2h18" stroke={INK} strokeWidth={1.85} />
      <rect x="7" y="13.8" width="3.2" height="8.4" rx="1.2" stroke={INK} strokeWidth={1.75} />
      <rect x="12.4" y="7.2" width="3.2" height="15" rx="1.2" fill={ACCENT} stroke={ACCENT} strokeWidth={0.8} />
      <rect x="17.8" y="11" width="3.2" height="11.2" rx="1.2" stroke={INK} strokeWidth={1.75} />
    </svg>
  )
}

export function DuoBackup({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M5 17.5v3.2A2.3 2.3 0 0 0 7.3 23h13.4a2.3 2.3 0 0 0 2.3-2.3v-3.2" stroke={INK} strokeWidth={1.85} />
      <path d="M14 5.5v11.2M10 12.8l4 4 4-4" stroke={ACCENT} strokeWidth={2.15} />
    </svg>
  )
}

export function DuoPeople({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <rect x="5" y="4.8" width="18" height="18.4" rx="3.2" stroke={INK} strokeWidth={1.85} />
      <circle cx="14" cy="11.6" r="2.7" stroke={ACCENT} strokeWidth={1.85} />
      <path d="M9.4 19a4.6 4.6 0 0 1 9.2 0" stroke={ACCENT} strokeWidth={1.85} />
    </svg>
  )
}

export function DuoTables({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <rect x="4.8" y="5.5" width="18.4" height="17" rx="2.8" stroke={INK} strokeWidth={1.85} />
      <path d="M4.8 11h18.4" stroke={ACCENT} strokeWidth={2} />
      <path d="M4.8 16.5h18.4M11.6 11v11.5" stroke={INK} strokeWidth={1.75} />
    </svg>
  )
}

export function DuoDocuments({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M4.5 9.2a2.5 2.5 0 0 1 2.5-2.5h4.8l2.2 2.5h7a2.5 2.5 0 0 1 2.5 2.5v9.3a2.5 2.5 0 0 1-2.5 2.5H7a2.5 2.5 0 0 1-2.5-2.5V9.2Z" stroke={INK} strokeWidth={1.85} />
      <path d="M10.2 15.8h7.6M10.2 19h4.6" stroke={ACCENT} strokeWidth={1.9} />
    </svg>
  )
}

export function DuoCategories({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M4.8 14.3V7a2.2 2.2 0 0 1 2.2-2.2h7.3l8.9 8.9a2.1 2.1 0 0 1 0 3l-6.5 6.5a2.1 2.1 0 0 1-3 0l-8.9-8.9Z" stroke={INK} strokeWidth={1.85} />
      <circle cx="9.8" cy="9.8" r="1.7" fill={ACCENT} />
    </svg>
  )
}

export function DuoRates({ size = 28, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M20.8 11.2A7.5 7.5 0 0 0 7.7 8.4L6.2 10" stroke={INK} strokeWidth={1.85} />
      <path d="M6 6.2v4h4" stroke={INK} strokeWidth={1.85} />
      <path d="M7.2 16.8a7.5 7.5 0 0 0 13.1 2.8l1.5-1.6" stroke={ACCENT} strokeWidth={2} />
      <path d="M22 21.8v-4h-4" stroke={ACCENT} strokeWidth={2} />
    </svg>
  )
}

export function DuoSettings({ size = 26, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M14 9.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z" stroke={ACCENT} strokeWidth={1.95} />
      <path d="M12.2 4.5h3.6l.6 2.6 2.2 1.3 2.5-.9 1.8 3.1-2 1.8v2.6l2 1.8-1.8 3.1-2.5-.9-2.2 1.3-.6 2.6h-3.6l-.6-2.6-2.2-1.3-2.5.9-1.8-3.1 2-1.8v-2.6l-2-1.8 1.8-3.1 2.5.9 2.2-1.3.6-2.6Z" stroke={INK} strokeWidth={1.7} />
    </svg>
  )
}

export function DuoPalette({ size = 24, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M14 4.8a9.2 9.2 0 1 0 0 18.4 2.4 2.4 0 0 0 2.4-2.4c0-.6-.2-1.2-.6-1.6a2.3 2.3 0 0 1 1.7-3.8h2a3.8 3.8 0 0 0 3.7-3.8A8.6 8.6 0 0 0 14 4.8Z" stroke={INK} strokeWidth={1.85} />
      <circle cx="9.6" cy="11.2" r="1.4" fill={ACCENT} />
      <circle cx="14" cy="9" r="1.4" fill={ACCENT} />
      <circle cx="18.2" cy="11.6" r="1.4" fill={INK} />
    </svg>
  )
}

export function DuoSecurity({ size = 24, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M14 4.2l8.5 3.3v6.2c0 5-3.6 8.5-8.5 10.1-4.9-1.6-8.5-5.1-8.5-10.1V7.5L14 4.2Z" stroke={INK} strokeWidth={1.85} />
      <circle cx="14" cy="13.2" r="1.6" fill={ACCENT} />
      <path d="M14 14.8v2.8" stroke={ACCENT} strokeWidth={2.1} />
    </svg>
  )
}

export function DuoDeveloper({ size = 26, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M9.6 9.5L4.8 14l4.8 4.5M18.4 9.5l4.8 4.5-4.8 4.5" stroke={INK} strokeWidth={2} />
      <path d="M15.8 6.8l-3.6 14.4" stroke={ACCENT} strokeWidth={2.1} />
    </svg>
  )
}

export function DuoPrinter({ size = 26, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <path d="M8.5 9.5V5.2h11v4.3" stroke={INK} strokeWidth={1.85} />
      <rect x="4.8" y="9.5" width="18.4" height="8.5" rx="2.4" stroke={INK} strokeWidth={1.85} />
      <rect x="8.5" y="15.2" width="11" height="7.6" rx="1.2" fill="var(--surface, #fff)" stroke={INK} strokeWidth={1.85} />
      <path d="M11 19h6" stroke={ACCENT} strokeWidth={2} />
      <circle cx="19.8" cy="12.6" r="1.1" fill={ACCENT} />
    </svg>
  )
}

export function DuoArrowIn({ size = 24, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="14" cy="14" r="9.2" stroke={INK} strokeWidth={1.8} />
      <path d="M17.2 10.8l-6.4 6.4M10.8 12.2v5h5" stroke="#059669" strokeWidth={2.1} />
    </svg>
  )
}

export function DuoArrowOut({ size = 24, ...props }: DuoProps) {
  return (
    <svg {...baseSvg(size, props)}>
      <circle cx="14" cy="14" r="9.2" stroke={INK} strokeWidth={1.8} />
      <path d="M10.8 17.2l6.4-6.4M12.2 10.8h5v5" stroke={ACCENT} strokeWidth={2.1} />
    </svg>
  )
}
