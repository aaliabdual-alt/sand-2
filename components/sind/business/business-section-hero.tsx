'use client'

import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { sanadLogoForTheme } from '@/lib/sind/branding'
import type { OfficialAppTheme } from '../theme-picker-modal'

export function BusinessSectionHero({
  theme,
  title,
  subtitle,
  icon,
  onBack,
  actions,
}: {
  theme: OfficialAppTheme
  title: string
  subtitle?: string
  icon: ReactNode
  onBack?: () => void
  actions?: ReactNode
}) {
  return (
    <section
      className="profile-v3-hero"
      style={{ borderBottomLeftRadius: 28, borderBottomRightRadius: 28, paddingBottom: 22 }}
    >
      <div className="profile-v3-hero-pattern" aria-hidden="true" />
      <div className="profile-v3-topbar" style={{ alignItems: 'center' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack ? (
            <button
              type="button"
              className="profile-v3-icon-btn"
              onClick={onBack}
              aria-label="رجوع"
              title="رجوع"
            >
              <ArrowRight size={20} />
            </button>
          ) : (
            <img
              src={sanadLogoForTheme(theme)}
              alt="سند"
              className="profile-v3-brand-logo"
            />
          )}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>

      <div className="profile-v3-hero-body" style={{ paddingTop: 4, paddingBottom: 6 }}>
        <div className="profile-v3-identity" style={{ textAlign: 'right' }}>
          <strong className="profile-v3-name" style={{ fontSize: 22 }}>
            {title}
          </strong>
          {subtitle && (
            <span className="text-xs opacity-90 block truncate" style={{ color: '#ffffff' }}>
              {subtitle}
            </span>
          )}
        </div>
        <div
          className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl shadow-md"
          style={{ background: 'rgba(255,255,255,0.18)', color: '#ffffff' }}
        >
          {icon}
        </div>
      </div>
    </section>
  )
}
