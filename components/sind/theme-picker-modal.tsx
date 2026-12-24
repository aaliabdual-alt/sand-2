'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

export type ThemePreference = 'light' | 'dark' | 'auto'

function PhoneMockup({ variant }: { variant: ThemePreference }) {
  if (variant === 'auto') {
    return (
      <div className="tp-phone tp-phone-auto" aria-hidden="true">
        <div className="tp-half tp-half-dark">
          <PhoneMockupInner dark />
        </div>
        <div className="tp-half tp-half-light">
          <PhoneMockupInner dark={false} />
        </div>
      </div>
    )
  }
  return (
    <div className={`tp-phone ${variant === 'dark' ? 'tp-phone-dark' : 'tp-phone-light'}`} aria-hidden="true">
      <PhoneMockupInner dark={variant === 'dark'} />
    </div>
  )
}

function PhoneMockupInner({ dark }: { dark: boolean }) {
  return (
    <div className={`tp-inner ${dark ? 'is-dark' : 'is-light'}`}>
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
        <span className="tp-main-card">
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
  onClose,
  onApply,
}: {
  open: boolean
  value: ThemePreference
  onClose: () => void
  onApply: (next: ThemePreference) => Promise<void> | void
}) {
  const [draft, setDraft] = useState<ThemePreference>(value)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setDraft(value)
  }, [open, value])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const options: { id: ThemePreference; label: string }[] = [
    { id: 'light', label: 'نهار' },
    { id: 'dark', label: 'ليل' },
    { id: 'auto', label: 'أوتوماتيك' },
  ]

  async function handleConfirm() {
    setSaving(true)
    try {
      await onApply(draft)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="tp-backdrop" role="dialog" aria-modal="true" aria-label="اختيار المظهر" onClick={onClose}>
      <div className="tp-sheet" onClick={(e) => e.stopPropagation()} dir="rtl">
        <button type="button" className="tp-close" onClick={onClose} aria-label="إغلاق">
          <X size={20} strokeWidth={2.2} />
        </button>

        <div className="tp-options" role="radiogroup" aria-label="مظهر التطبيق">
          {options.map((opt) => {
            const selected = draft === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`tp-option ${selected ? 'is-selected' : ''}`}
                onClick={() => setDraft(opt.id)}
              >
                <span className="tp-option-label">{opt.label}</span>
                <PhoneMockup variant={opt.id} />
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
