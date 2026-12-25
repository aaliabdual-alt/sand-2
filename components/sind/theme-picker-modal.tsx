'use client'

import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'

export type ThemePreference = 'light' | 'dark' | 'auto'
export type OfficialAppTheme = 'rose' | 'navy'

const THEME_PALETTES: {
  id: OfficialAppTheme
  label: string
  subtitle: string
  cardBg: string
  headingColor: string
}[] = [
  {
    id: 'rose',
    label: 'الأحمر القرمزي',
    subtitle: 'الرسمي الكلاسيكي',
    cardBg: 'radial-gradient(ellipse 80% 80% at 50% 35%, #f0163b 0%, #dc0a32 58%, #98031c 100%)',
    headingColor: '#162630',
  },
  {
    id: 'navy',
    label: 'الكحلي الملكي',
    subtitle: 'كحلي رسمي مع أحمر',
    cardBg: 'radial-gradient(ellipse 80% 80% at 50% 35%, #12347d 0%, #0a1f4c 58%, #040e27 100%)',
    headingColor: '#0a1f4c',
  },
]

function PhoneMockup({ variant, appTheme }: { variant: ThemePreference; appTheme: OfficialAppTheme }) {
  if (variant === 'auto') {
    return (
      <div className={`tp-phone tp-phone-auto is-theme-${appTheme}`} aria-hidden="true">
        <div className="tp-half tp-half-dark">
          <PhoneMockupInner dark appTheme={appTheme} />
        </div>
        <div className="tp-half tp-half-light">
          <PhoneMockupInner dark={false} appTheme={appTheme} />
        </div>
      </div>
    )
  }
  return (
    <div className={`tp-phone ${variant === 'dark' ? 'tp-phone-dark' : 'tp-phone-light'} is-theme-${appTheme}`} aria-hidden="true">
      <PhoneMockupInner dark={variant === 'dark'} appTheme={appTheme} />
    </div>
  )
}

function PhoneMockupInner({ dark, appTheme }: { dark: boolean; appTheme: OfficialAppTheme }) {
  const isNavy = appTheme === 'navy'
  const cardBg = isNavy
    ? 'radial-gradient(ellipse 85% 85% at 50% 35%, #133884 0%, #0a1f4c 60%, #040e27 100%)'
    : 'radial-gradient(ellipse 85% 85% at 50% 35%, #f0163b 0%, #dc0a32 60%, #98031c 100%)'
  return (
    <div className={`tp-inner ${dark ? 'is-dark' : 'is-light'} ${isNavy ? 'is-navy' : 'is-rose'}`}>
      <div className="tp-top-row">
        <span className="tp-top-dots">
          <i />
          <i />
        </span>
        <span className="tp-top-lines">
          <i />
          <i className="short" />
        </span>
      </div>
      <div className="tp-cards-row">
        <span className="tp-side-card" />
        <span className="tp-main-card" style={{ background: cardBg }}>
          <span className="tp-mc-top">
            <i className="pill" />
            <i className="lines" />
          </span>
          <span className="tp-mc-mid">••••</span>
          <span className="tp-mc-eye" />
        </span>
        <span className="tp-side-card" />
      </div>
      <div className="tp-dots-row">
        <i />
        <i className="active" />
        <i />
      </div>
      <div className="tp-grid">
        {Array.from({ length: 9 }).map((_, idx) => (
          <span className="tp-tile" key={idx}>
            <i className="tp-tile-dot" />
            <i className="tp-tile-bar" />
          </span>
        ))}
      </div>
      <div className="tp-dock">
        <i />
        <i />
        <i className="fab" />
        <i />
        <i className="active" />
      </div>
    </div>
  )
}

export function ThemePickerModal({
  open,
  value,
  appTheme = 'rose',
  onClose,
  onApply,
}: {
  open: boolean
  value: ThemePreference
  appTheme?: OfficialAppTheme
  onClose: () => void
  onApply: (nextMode: ThemePreference, nextTheme: OfficialAppTheme) => Promise<void> | void
}) {
  const [draftMode, setDraftMode] = useState<ThemePreference>(value)
  const [draftTheme, setDraftTheme] = useState<OfficialAppTheme>(appTheme)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setDraftMode(value)
      setDraftTheme(appTheme)
    }
  }, [open, value, appTheme])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const modeOptions: { id: ThemePreference; label: string }[] = [
    { id: 'light', label: 'نهار' },
    { id: 'dark', label: 'ليل' },
    { id: 'auto', label: 'أوتوماتيك' },
  ]

  async function handleConfirm() {
    setSaving(true)
    try {
      await onApply(draftMode, draftTheme)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="tp-backdrop" role="dialog" aria-modal="true" aria-label="اختيار الثيم والمظهر" onClick={onClose}>
      <div className={`tp-sheet is-preview-${draftTheme}`} onClick={(e) => e.stopPropagation()} dir="rtl">
        <div className="tp-sheet-head">
          <h3 className="tp-sheet-title">المظهر والثيم</h3>
          <button type="button" className="tp-close" onClick={onClose} aria-label="إغلاق">
            <X size={20} strokeWidth={2.2} />
          </button>
        </div>

        <div className="tp-theme-switch" role="radiogroup" aria-label="اختيار ثيم التطبيق">
          {THEME_PALETTES.map((palette) => {
            const active = draftTheme === palette.id
            return (
              <button
                key={palette.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`tp-theme-card ${active ? 'is-selected' : ''}`}
                onClick={() => setDraftTheme(palette.id)}
              >
                <span className="tp-theme-swatch" style={{ background: palette.cardBg }} aria-hidden="true">
                  {active && <Check size={14} strokeWidth={3} />}
                </span>
                <span className="tp-theme-copy">
                  <strong>{palette.label}</strong>
                  <small>{palette.subtitle}</small>
                </span>
              </button>
            )
          })}
        </div>

        <div className="tp-options" role="radiogroup" aria-label="مظهر التطبيق">
          {modeOptions.map((opt) => {
            const selected = draftMode === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`tp-option ${selected ? 'is-selected' : ''}`}
                onClick={() => setDraftMode(opt.id)}
              >
                <span className="tp-option-label">{opt.label}</span>
                <PhoneMockup variant={opt.id} appTheme={draftTheme} />
                <span className={`tp-radio ${selected ? 'is-checked' : ''}`} aria-hidden="true">
                  <span />
                </span>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          className="tp-apply-btn"
          onClick={() => void handleConfirm()}
          disabled={saving}
        >
          {saving ? 'جارٍ التطبيق...' : 'تطبيق المظهر'}
        </button>
      </div>
    </div>
  )
}
