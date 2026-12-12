'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, Eye, EyeOff, Fingerprint, KeyRound, LockKeyhole, Moon, ShieldCheck, Sun, UserRound, WifiOff } from 'lucide-react'
import { readBackupFile, restoreBackupAsAccount } from '@/lib/sind/accounts'
import { hasAnyLocalAccount } from '@/lib/sind/database'
import type { AccountSession, BackupPayload } from '@/lib/sind/types'
import { BrandMark, Button, Field } from './ui'

const AUTH_THEME_KEY = 'sind-ui-theme-pref'

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (session: AccountSession) => void | Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register' | 'restore'>('login')
  const [hasAccounts, setHasAccounts] = useState<boolean | null>(null)
  const [themePref, setThemePref] = useState<'light' | 'dark'>('light')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [backupPassword, setBackupPassword] = useState('')
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const [backupPreview, setBackupPreview] = useState<BackupPayload | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem(AUTH_THEME_KEY)
      if (savedTheme === 'dark' || savedTheme === 'light') {
        setThemePref(savedTheme)
      }
    } catch {
      // Ignore storage failures
    }
    let active = true
    void hasAnyLocalAccount()
      .then((exists) => {
        if (!active) return
        setHasAccounts(exists)
        if (!exists) setMode('register')
      })
      .catch(() => {
        if (active) setHasAccounts(false)
      })
    return () => { active = false }
  }, [])

  function toggleAuthTheme() {
    setThemePref((curr) => {
      const next = curr === 'dark' ? 'light' : 'dark'
      try {
        window.localStorage.setItem(AUTH_THEME_KEY, next)
      } catch {
        // Ignore storage failures
      }
      return next
    })
  }

  const passwordStrength = useMemo(() => {
    if (!password) return { level: 0, label: '' }
    let score = 0
    if (password.length >= 8) score += 1
    if (password.length >= 12) score += 1
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
    if (/\d/.test(password)) score += 1
    if (/[^A-Za-z0-9\s]/.test(password)) score += 1
    if (score <= 1) return { level: 1, label: 'ضعيفة' }
    if (score <= 3) return { level: 2, label: 'متوسطة' }
    return { level: 3, label: 'قوية' }
  }, [password])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'restore') {
        if (!backupFile) throw new Error('اختر ملف النسخة الاحتياطية أولاً.')
        if (!backupPreview) {
          const preview = await readBackupFile(backupFile, backupPassword)
          setBackupPreview(preview)
          setUsername(preview.username)
          setDisplayName(preview.displayName)
          setBusy(false)
          return
        }
        const session = await restoreBackupAsAccount(backupPreview, password)
        await onAuthenticated(session)
        return
      }

      if (mode === 'register') {
        if (password.length < 8) throw new Error('يجب أن تكون كلمة المرور 8 أحرف على الأقل.')
        if (password !== confirmPassword) throw new Error('تأكيد كلمة المرور غير متطابق.')
        const { createLocalAccount } = await import('@/lib/sind/accounts')
        const session = await createLocalAccount(displayName, username, password)
        await onAuthenticated(session)
        return
      }

      const { signInLocalAccount } = await import('@/lib/sind/accounts')
      const session = await signInLocalAccount(username, password)
      await onAuthenticated(session)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'حدث خطأ غير متوقع. حاول مجدداً.')
    } finally {
      setBusy(false)
    }
  }

  function changeMode(nextMode: 'login' | 'register' | 'restore') {
    setMode(nextMode)
    setError('')
    setPassword('')
    setConfirmPassword('')
    setBackupPreview(null)
  }

  const isRestorePreview = mode === 'restore' && backupPreview !== null

  return (
    <main className={`auth-page ${themePref === 'dark' ? 'theme-dark' : ''}`} dir="rtl">
      <section className="auth-brand-panel">
        <div className="auth-brand-content">
          <div className="brand-lockup brand-lockup-large">
            <BrandMark />
            <span className="brand-name">سند</span>
          </div>
          <p className="auth-brand-kicker">نظام مالي ومحاسبي محلي بالكامل</p>
          <h1>كل حساباتك،<br />في خزنةٍ آمنة.</h1>
          <p className="auth-brand-copy">
            أدِر حساباتك النقدية والديون والفواتير والأشخاص بدقة تامة دون الحاجة إلى إنترنت. تبقى بياناتك مشفّرة ومحفوظة على جهازك فقط.
          </p>
          <ul className="auth-trust-list">
            <li><LockKeyhole size={16} /> تشفير محلي AES-GCM للخزنة وكلمة المرور</li>
            <li><WifiOff size={16} /> يعمل 100% دون اتصال بالإنترنت أو خادم</li>
            <li><Fingerprint size={16} /> حسابات مستقلة متعدّدة على الجهاز نفسه</li>
            <li><ShieldCheck size={16} /> نسخ احتياطي مشفّر مع فحص سلامة SHA-256</li>
          </ul>
          <div className="auth-orbit auth-orbit-one" />
          <div className="auth-orbit auth-orbit-two" />
          <div className="auth-brand-foot">سند — حساباتك أوضح، وقراراتك أهدأ.</div>
        </div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-top-utility">
          <div className="auth-mobile-brand brand-lockup">
            <BrandMark />
            <span className="brand-name">سند</span>
          </div>
          <button
            type="button"
            className="icon-button auth-theme-toggle"
            onClick={toggleAuthTheme}
            aria-label={themePref === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
            title={themePref === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
          >
            {themePref === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>

        <div className="auth-form-wrap">
          <div className="auth-heading">
            <span className="eyebrow">مساحتك المالية الآمنة</span>
            <h2>{mode === 'register' ? 'أنشئ حسابك المحلي' : mode === 'restore' ? 'استعد حسابك' : 'أهلاً بعودتك'}</h2>
            <p>
              {mode === 'register'
                ? 'أنشئ خزنة حسابات مستقلة ومشفّرة على هذا الجهاز.'
                : mode === 'restore'
                ? 'استعد نسخة مشفّرة بصيغة .sind على هذا الجهاز أو جهاز جديد.'
                : 'سجّل الدخول إلى خزنتك على هذا الجهاز دون اتصال.'}
            </p>
            {hasAccounts === false && mode === 'register' && (
              <div className="auth-first-run-hint">
                <ShieldCheck size={16} />
                <span>لا توجد حسابات مسجّلة على هذا الجهاز بعد — أنشئ حسابك الأول للبدء فوراً دون إنترنت.</span>
              </div>
            )}
          </div>

          <div className="auth-mode-tabs" role="tablist" aria-label="طريقة الدخول">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'auth-tab-active' : ''} onClick={() => changeMode('login')}>
              تسجيل الدخول
            </button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'auth-tab-active' : ''} onClick={() => changeMode('register')}>
              حساب جديد
            </button>
            <button type="button" role="tab" aria-selected={mode === 'restore'} className={mode === 'restore' ? 'auth-tab-active' : ''} onClick={() => changeMode('restore')}>
              استعادة نسخة
            </button>
          </div>

          {mode === 'restore' && isRestorePreview && (
            <div className="backup-preview-card" role="status">
              <span className="preview-icon"><ShieldCheck size={18} /></span>
              <div>
                <strong>تم التحقق من سلامة النسخة</strong>
                <p>{backupPreview.displayName} · @{backupPreview.username}</p>
                <span>
                  {backupPreview.data.accounts.length} حسابات · {backupPreview.data.people.length} أشخاص · {backupPreview.data.debts.length} ديون · {backupPreview.data.transactions.length} حركات
                </span>
              </div>
            </div>
          )}

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && (
              <Field label="الاسم الكامل">
                <span className="input-wrap">
                  <UserRound size={17} />
                  <input autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="مثال: أحمد محمد" required minLength={2} maxLength={60} />
                </span>
              </Field>
            )}
            {mode === 'restore' && !isRestorePreview && (
              <Field label="ملف النسخة الاحتياطية">
                <input
                  className="form-input file-input"
                  type="file"
                  accept=".sind,.sand,.json,.backup,application/vnd.sind.backup+json,application/json"
                  onChange={(event) => {
                    setBackupFile(event.target.files?.[0] ?? null)
                    setBackupPreview(null)
                  }}
                  required
                />
              </Field>
            )}
            {mode !== 'restore' && (
              <Field label="اسم المستخدم" hint="يمكن استخدام الحروف العربية أو اللاتينية والأرقام.">
                <span className="input-wrap">
                  <UserRound size={17} />
                  <input autoComplete="username" dir="auto" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="اسم المستخدم" required minLength={3} maxLength={32} />
                </span>
              </Field>
            )}
            {mode === 'restore' && !isRestorePreview && (
              <Field label="كلمة مرور النسخة" hint="كلمة المرور التي استخدمتها عند إنشاء ملف النسخة.">
                <span className="input-wrap">
                  <KeyRound size={17} />
                  <input type="password" autoComplete="off" value={backupPassword} onChange={(event) => setBackupPassword(event.target.value)} placeholder="كلمة مرور النسخة" required minLength={8} />
                </span>
              </Field>
            )}
            {mode === 'restore' && isRestorePreview && (
              <Field label="كلمة مرور الحساب" hint="كلمة المرور الأصلية للحساب قبل إنشاء النسخة.">
                <span className="input-wrap">
                  <LockKeyhole size={17} />
                  <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="كلمة مرور الحساب" required minLength={8} />
                </span>
              </Field>
            )}
            {mode === 'register' && (
              <>
                <Field label="كلمة المرور" hint="استخدم 8 أحرف على الأقل. لا يمكن استعادتها إذا نسيتها لأن التشفير محلي.">
                  <span className="input-wrap">
                    <LockKeyhole size={17} />
                    <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="كلمة مرور قوية" required minLength={8} />
                    <button className="input-action" type="button" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShowPassword((value) => !value)}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </Field>
                {password && (
                  <div className="password-strength" aria-live="polite">
                    <div className="password-strength-bars">
                      <span className={passwordStrength.level >= 1 ? `strength-bar strength-${passwordStrength.level}` : 'strength-bar'} />
                      <span className={passwordStrength.level >= 2 ? `strength-bar strength-${passwordStrength.level}` : 'strength-bar'} />
                      <span className={passwordStrength.level >= 3 ? `strength-bar strength-${passwordStrength.level}` : 'strength-bar'} />
                    </div>
                    <small>قوة كلمة المرور: <strong>{passwordStrength.label}</strong></small>
                  </div>
                )}
                <Field label="تأكيد كلمة المرور">
                  <span className="input-wrap">
                    <LockKeyhole size={17} />
                    <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="أعد كتابة كلمة المرور" required minLength={8} />
                    {confirmPassword && confirmPassword === password && (
                      <span className="input-match-ok" aria-label="كلمة المرور متطابقة">
                        <Check size={16} />
                      </span>
                    )}
                  </span>
                </Field>
              </>
            )}
            {mode === 'login' && (
              <Field label="كلمة المرور">
                <span className="input-wrap">
                  <LockKeyhole size={17} />
                  <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="كلمة المرور" required />
                  <button className="input-action" type="button" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShowPassword((value) => !value)}>
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </Field>
            )}
            {error && <div className="form-error" role="alert">{error}</div>}
            <Button type="submit" disabled={busy} className="auth-submit">
              {busy
                ? 'جارٍ التحقق...'
                : mode === 'register'
                ? 'إنشاء الحساب والبدء'
                : mode === 'restore'
                ? isRestorePreview
                  ? 'استعادة الحساب على هذا الجهاز'
                  : 'فحص النسخة المشفّرة'
                : 'تسجيل الدخول'}
              {!busy && <ArrowLeft size={18} />}
            </Button>
          </form>

          <p className="auth-private-note">
            <LockKeyhole size={14} /> سيبقى هذا الجهاز مسجّلاً بعد إغلاق الصفحة. استخدم «قفل الحساب» لطلب كلمة المرور مجدداً؛ وتبقى بياناتك محلية بالكامل على هذا الجهاز.
          </p>
        </div>
      </section>
    </main>
  )
}
