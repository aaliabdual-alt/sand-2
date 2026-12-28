'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Building2, Check, ChevronLeft, Eye, EyeOff, KeyRound, LockKeyhole, Moon, Plus, ShieldCheck, Store, Sun, UserRound, WifiOff } from 'lucide-react'
import { restoreBackupAsAccount } from '@/lib/sind/accounts'
import {
  isBusinessBackupPayload,
  readAnyBackupFile,
  restoreBusinessBackupAsAccount,
  signInAnyAccount,
  type AnyAccountSession,
  type AnyBackupPayload,
} from '@/lib/sind/business-accounts'
import { hasAnyLocalAccount } from '@/lib/sind/database'
import type { AccountType } from '@/lib/sind/types'
import { BusinessWizard } from './business/business-wizard'
import { Button, Field } from './ui'

const AUTH_THEME_KEY = 'sind-ui-theme-pref'
const SIND_LOGO_WHITE = '/assets/optimized/sanad-logo-white-navy.webp'

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (session: AnyAccountSession) => void | Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register' | 'restore'>('login')
  const [accountType, setAccountType] = useState<AccountType>('personal')
  const [wizardOpen, setWizardOpen] = useState(false)
  const [hasAccounts, setHasAccounts] = useState<boolean | null>(null)
  const [themePref, setThemePref] = useState<'light' | 'dark'>('light')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [backupPassword, setBackupPassword] = useState('')
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const [backupPreview, setBackupPreview] = useState<AnyBackupPayload | null>(null)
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
          const preview = await readAnyBackupFile(backupFile, backupPassword)
          setBackupPreview(preview)
          setUsername(preview.username)
          setDisplayName(preview.displayName)
          setBusy(false)
          return
        }
        const session = isBusinessBackupPayload(backupPreview)
          ? await restoreBusinessBackupAsAccount(backupPreview, password)
          : await restoreBackupAsAccount(backupPreview, password)
        await onAuthenticated(session)
        return
      }

      if (mode === 'register') {
        if (accountType === 'business') {
          setBusy(false)
          setWizardOpen(true)
          return
        }
        if (password.length < 8) throw new Error('يجب أن تكون كلمة المرور 8 أحرف على الأقل.')
        if (password !== confirmPassword) throw new Error('تأكيد كلمة المرور غير متطابق.')
        const { createLocalAccount } = await import('@/lib/sind/accounts')
        const session = await createLocalAccount(displayName, username, password)
        await onAuthenticated(session)
        return
      }

      const session = await signInAnyAccount(username, password)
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

  if (wizardOpen) {
    return (
      <BusinessWizard
        theme={themePref}
        accentTheme="rose"
        onCancel={() => setWizardOpen(false)}
        onCreated={async (session) => {
          setWizardOpen(false)
          await onAuthenticated(session)
        }}
      />
    )
  }

  return (
    <main className={`auth-page ${themePref === 'dark' ? 'theme-dark' : ''}`} dir="rtl">
      <section className="auth-brand-panel">
        <div className="auth-brand-content">
          <div className="auth-logo-hero">
            <img src={SIND_LOGO_WHITE} alt="سند" className="auth-logo-white" />
          </div>
          <p className="auth-brand-kicker">حساباتك، ديونك، وفواتيرك في مكان واحد</p>
          <h1>إدارة مالية أوضح،<br />بأمانٍ كامل دون إنترنت.</h1>
          <p className="auth-brand-copy">
            سجّل حركاتك وديونك وأصدر فواتير PDF ملونة وتذكيرات استحقاق مع حفظ محلي مشفّر بالكامل على جهازك.
          </p>
          <div className="auth-feature-row">
            <div className="auth-feature-item">
              <WifiOff size={16} />
              <span>يعمل 100% دون إنترنت</span>
            </div>
            <div className="auth-feature-item">
              <LockKeyhole size={16} />
              <span>تشفير محلي على الجهاز</span>
            </div>
            <div className="auth-feature-item">
              <ShieldCheck size={16} />
              <span>نسخ احتياطي واستعادة فورية</span>
            </div>
          </div>
        </div>
        <div className="auth-orbit auth-orbit-one" />
        <div className="auth-orbit auth-orbit-two" />
        <div className="auth-brand-foot">سند — تطوير محمد نايف فرحان</div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-mobile-hero">
          <div className="auth-mobile-hero-top">
            <div className="auth-mobile-brand-pill">
              <img src={SIND_LOGO_WHITE} alt="سند" className="auth-mobile-logo" />
            </div>
            <button
              type="button"
              className="auth-mobile-theme-btn"
              onClick={toggleAuthTheme}
              aria-label={themePref === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
              title={themePref === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
            >
              {themePref === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
          <div className="auth-mobile-hero-copy">
            <strong>{mode === 'register' ? 'أنشئ خزنتك المالية' : mode === 'restore' ? 'استعادة نسخة محلية' : 'أهلاً بك في سند'}</strong>
            <span>تطبيق مالي محلي يعمل بالكامل دون إنترنت</span>
          </div>
        </div>

        <div className="auth-top-utility">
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
          <div className="auth-card-sheet">
            <div className="auth-heading">
              <span className="eyebrow">مساحتك المالية المحلية</span>
              <h2>{mode === 'register' ? 'حساب جديد' : mode === 'restore' ? 'استعادة نسخة' : 'تسجيل الدخول'}</h2>
              <p>
                {mode === 'register'
                  ? 'أنشئ حساباً محلياً مشفّراً لحفظ بياناتك على هذا الجهاز.'
                  : mode === 'restore'
                  ? 'استرجع بياناتك من ملف نسخة بصيغة .sind بأمان.'
                  : 'أدخل اسم المستخدم وكلمة المرور لفتح خزنتك.'}
              </p>
              {hasAccounts === false && mode === 'register' && (
                <div className="auth-first-run-hint">
                  <ShieldCheck size={16} />
                  <span>أنشئ حسابك الأول للبدء فوراً دون الحاجة إلى إنترنت.</span>
                </div>
              )}
            </div>

            <div className="auth-mode-tabs" role="tablist" aria-label="طريقة الدخول">
              <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'auth-tab-active' : ''} onClick={() => changeMode('login')}>
                دخول
              </button>
              <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'auth-tab-active' : ''} onClick={() => changeMode('register')}>
                حساب جديد
              </button>
              <button type="button" role="tab" aria-selected={mode === 'restore'} className={mode === 'restore' ? 'auth-tab-active' : ''} onClick={() => changeMode('restore')}>
                استعادة
              </button>
            </div>

            {mode === 'register' && (
              <div className="grid grid-cols-2 gap-2 mb-4" role="group" aria-label="نوع الحساب">
                <button
                  type="button"
                  onClick={() => { setAccountType('personal'); setError('') }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-sm font-bold transition-colors cursor-pointer"
                  style={{
                    borderColor: accountType === 'personal' ? 'var(--color-brand)' : 'var(--border)',
                    background: accountType === 'personal' ? 'var(--color-brand-soft)' : 'var(--surface-soft)',
                    color: accountType === 'personal' ? 'var(--color-brand)' : 'var(--ink)',
                  }}
                >
                  <UserRound size={16} />
                  <span>شخصي</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setAccountType('business'); setError('') }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-sm font-bold transition-colors cursor-pointer"
                  style={{
                    borderColor: accountType === 'business' ? 'var(--color-brand)' : 'var(--border)',
                    background: accountType === 'business' ? 'var(--color-brand-soft)' : 'var(--surface-soft)',
                    color: accountType === 'business' ? 'var(--color-brand)' : 'var(--ink)',
                  }}
                >
                  <Building2 size={16} />
                  <span>تجاري</span>
                </button>
              </div>
            )}

          {mode === 'restore' && isRestorePreview && (
            <div className="backup-preview-card" role="status">
              <span className="preview-icon"><ShieldCheck size={18} /></span>
              <div>
                <strong>
                  تم التحقق من سلامة النسخة · {isBusinessBackupPayload(backupPreview) ? 'حساب تجاري' : 'حساب شخصي'}
                </strong>
                <p>{backupPreview.displayName} · @{backupPreview.username}</p>
                <span>
                  {isBusinessBackupPayload(backupPreview)
                    ? `${backupPreview.data.warehouses.length} مستودع · ${backupPreview.data.cashboxes.length} صندوق · ${backupPreview.data.currencies.length} عملة`
                    : `${backupPreview.data.accounts.length} حسابات · ${backupPreview.data.people.length} أشخاص · ${backupPreview.data.debts.length} ديون · ${backupPreview.data.transactions.length} حركات`}
                </span>
              </div>
            </div>
          )}

          {mode === 'register' && accountType === 'business' ? (
            <div className="form-stack">
              <div
                className="rounded-2xl border p-4 text-sm flex flex-col gap-2"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}
              >
                <div className="flex items-center gap-2 font-extrabold" style={{ color: 'var(--ink)' }}>
                  <Store size={18} style={{ color: 'var(--color-brand)' }} />
                  <span>حساب تجاري معزول في 3 خطوات</span>
                </div>
                <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                  نجهّز لك المستودع والصندوق وفئات التسعير الثلاث تلقائياً مع خزنة ومفتاح تشفير مستقلين تماماً عن حساباتك الشخصية — وبنفس التصميم البسيط والواضح.
                </p>
              </div>
              <Button type="button" onClick={() => setWizardOpen(true)} className="auth-submit">
                بدء إنشاء الحساب التجاري
                <ArrowLeft size={18} />
              </Button>
            </div>
          ) : (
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
          )}

            <p className="auth-private-note">
              <LockKeyhole size={14} /> بياناتك تبقى محلية ومشفّرة بالكامل على هذا الجهاز ولا تُرفع لأي خادم.
            </p>
          </div>

          {mode === 'login' && (
            <div className="mt-4 flex flex-col gap-2.5" aria-label="اختر نوع الحساب">
              <h3 className="m-0 text-center text-sm font-extrabold" style={{ color: 'var(--ink)' }}>
                اختر نوع الحساب
              </h3>

              <button
                type="button"
                onClick={() => {
                  setAccountType('personal')
                  setError('')
                  const input = document.querySelector<HTMLInputElement>('input[autocomplete="username"]')
                  input?.focus()
                }}
                className="flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-right transition-colors cursor-pointer"
                style={{
                  background: 'var(--surface)',
                  borderColor: accountType === 'personal' ? '#2563eb' : 'var(--border)',
                  boxShadow: '0 3px 10px rgba(15, 23, 42, .035)',
                }}
              >
                <span
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full"
                  style={{ background: 'rgba(37, 99, 235, 0.12)', color: '#2563eb' }}
                >
                  <UserRound size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block text-sm font-extrabold" style={{ color: 'var(--ink)' }}>الحساب الشخصي</strong>
                  <span className="block text-xs" style={{ color: 'var(--muted)' }}>إدارة أموالك وحساباتك وديونك</span>
                </span>
                <ChevronLeft size={18} style={{ color: 'var(--muted)', flexShrink: 0 }} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountType('business')
                  setError('')
                  const input = document.querySelector<HTMLInputElement>('input[autocomplete="username"]')
                  input?.focus()
                }}
                className="flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-right transition-colors cursor-pointer"
                style={{
                  background: 'var(--surface)',
                  borderColor: accountType === 'business' ? 'var(--color-brand)' : 'var(--border)',
                  boxShadow: '0 3px 10px rgba(15, 23, 42, .035)',
                }}
              >
                <span
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full"
                  style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                >
                  <Store size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block text-sm font-extrabold" style={{ color: 'var(--ink)' }}>الحساب التجاري</strong>
                  <span className="block text-xs" style={{ color: 'var(--muted)' }}>إدارة المبيعات والمشتريات والمخازن</span>
                </span>
                <ChevronLeft size={18} style={{ color: 'var(--muted)', flexShrink: 0 }} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountType('business')
                  setError('')
                  setWizardOpen(true)
                }}
                className="flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-right transition-colors cursor-pointer"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--border)',
                  boxShadow: '0 3px 10px rgba(15, 23, 42, .035)',
                }}
              >
                <span
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full"
                  style={{ background: '#059669', color: '#ffffff' }}
                >
                  <Plus size={22} strokeWidth={2.6} />
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block text-sm font-extrabold" style={{ color: 'var(--ink)' }}>إنشاء حساب تجاري</strong>
                  <span className="block text-xs" style={{ color: 'var(--muted)' }}>إعداد منشأتك وبدء الاستخدام</span>
                </span>
                <ChevronLeft size={18} style={{ color: 'var(--muted)', flexShrink: 0 }} />
              </button>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
