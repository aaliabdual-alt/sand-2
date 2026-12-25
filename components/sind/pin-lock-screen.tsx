'use client'

import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, KeyRound, LogOut, ShieldCheck } from 'lucide-react'
import { customAccentStyle } from '@/lib/sind/colors'
import { verifyPin } from '@/lib/sind/crypto'
import type { AccountSession } from '@/lib/sind/types'
import { Button, Field } from './ui'

import { normalizeAppTheme } from '@/lib/sind/colors'
import { sanadLogoForTheme } from '@/lib/sind/branding'

export function PinLockScreen({
  session,
  onUnlock,
  onFullSignOut,
}: {
  session: AccountSession
  onUnlock: () => void
  onFullSignOut: () => void
}) {
  const [pin, setPin] = useState('')
  const [showPin, setShowPin] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const { pinHash, pinSalt } = session.data.settings
    if (!pinHash || !pinSalt) {
      onUnlock()
      return
    }
    if (!pin.trim()) {
      setError('أدخل رمز القفل السريع.')
      return
    }
    setBusy(true)
    try {
      const ok = await verifyPin(pin.trim(), pinSalt, pinHash)
      if (!ok) {
        setError('رمز القفل غير صحيح. حاول مجدداً.')
        return
      }
      setPin('')
      onUnlock()
    } finally {
      setBusy(false)
    }
  }

  return (
    <main
      className={`pin-lock-screen ${session.data.settings.theme === 'dark' ? 'theme-dark' : ''}`}
      data-accent={session.data.settings.accentTheme ?? 'rose'}
      style={customAccentStyle(session.data.settings.accentTheme, session.data.settings.customAccentColor, session.data.settings.theme)}
      dir="rtl"
    >
      <div className="pin-lock-card">
        <div className="pin-lock-badge">
          <img
            src={sanadLogoForTheme(normalizeAppTheme(session.data.settings.accentTheme))}
            alt="سند"
            className="pin-lock-logo"
          />
        </div>
        <span className="eyebrow">خزنة محلية مشفّرة</span>
        <h1>الجلسة مقفلة</h1>
        <p>أدخل رمز القفل السريع لفتح حساب <strong>{session.displayName}</strong> دون فقدان أي بيانات.</p>

        <form className="form-stack" onSubmit={handleSubmit}>
          <Field label="رمز القفل السريع (PIN)">
            <span className="input-wrap">
              <KeyRound size={17} />
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                dir="ltr"
                value={pin}
                onChange={(event) => setPin(event.target.value)}
                placeholder="••••"
                maxLength={12}
                required
              />
              <button
                type="button"
                className="input-action"
                aria-label={showPin ? 'إخفاء الرمز' : 'إظهار الرمز'}
                onClick={() => setShowPin((v) => !v)}
              >
                {showPin ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </Field>

          {error && <div className="form-error" role="alert">{error}</div>}

          <Button type="submit" disabled={busy} className="auth-submit">
            {busy ? 'جارٍ التحقق...' : 'فتح الخزنة'}
            <ShieldCheck size={17} />
          </Button>
        </form>

        <div className="pin-lock-footer">
          <button type="button" className="text-button" onClick={onFullSignOut}>
            <LogOut size={15} />
            <span>قفل كامل والعودة لتسجيل الدخول بكلمة المرور</span>
          </button>
        </div>
      </div>
    </main>
  )
}
