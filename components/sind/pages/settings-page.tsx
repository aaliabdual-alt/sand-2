'use client'

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import {
  Activity, AlertTriangle, Bell, BookOpen, Building2, Check, CheckCircle2, Code2,
  Database, Download, KeyRound, LockKeyhole, MessageCircle, Moon, Palette,
  RotateCcw, ShieldAlert, ShieldCheck, Smartphone, Sun, Trash2, Upload, Wrench,
} from 'lucide-react'
import {
  CURRENCY_OPTIONS, normalizeUsername,
  type AccountSession, type AppAccentTheme, type BackupPayload, type DateFormat,
  type FontScale, type InvoiceAccent, type NumberFormat, type SindSettings,
  type ThermalPrintWidth, type VaultData,
} from '@/lib/sind/types'
import { APP_ACCENT_THEMES, normalizeHexColor } from '@/lib/sind/colors'
import { formatDate, formatFileSize, newId } from '@/lib/sind/calculations'
import { createBackupFile, downloadBlob, readBackupFile } from '@/lib/sind/accounts'
import { fileToAttachment } from '@/lib/sind/browser'
import { hashPin } from '@/lib/sind/crypto'
import { runIntegrityAudit } from '@/lib/sind/integrity'
import { Button, Field, Modal, Panel, StatusBadge } from '../ui'
import { ThemePickerModal, type ThemePreference } from '../theme-picker-modal'

const invoiceAccents: { value: InvoiceAccent; label: string; color: string }[] = [
  { value: 'green', label: 'أخضر', color: '#104b38' },
  { value: 'blue', label: 'أزرق', color: '#2563eb' },
  { value: 'violet', label: 'بنفسجي', color: '#7c3aed' },
  { value: 'amber', label: 'كهرماني', color: '#b45309' },
  { value: 'rose', label: 'وردي', color: '#be123c' },
  { value: 'teal', label: 'فيروزي', color: '#0f766e' },
]

export function SettingsPage({
  session,
  onCommit,
  onPasswordChange,
  onRestore,
  onRepairIntegrity,
  onSafeReset,
  onRequestNotifications,
  canInstall,
  onInstall,
  onLock,
  onQuickPinLock,
}: {
  session: AccountSession
  onCommit: (mutate: (draft: VaultData) => void) => Promise<void>
  onPasswordChange: (currentPassword: string, newPassword: string) => Promise<void>
  onRestore: (payload: BackupPayload, backupPassword: string) => Promise<void>
  onRepairIntegrity: () => Promise<number>
  onSafeReset: (backupPassword?: string) => Promise<void>
  onRequestNotifications: () => Promise<NotificationPermission | 'unsupported'>
  canInstall: boolean
  onInstall: () => Promise<void>
  onLock: () => void
  onQuickPinLock?: () => void
}) {
  const [displayName, setDisplayName] = useState(session.data.profile.displayName)
  const [currency, setCurrency] = useState(session.data.settings.defaultCurrency ?? session.data.settings.currency)
  const [numberFormat, setNumberFormat] = useState<NumberFormat>(session.data.settings.numberFormat)
  const [dateFormat, setDateFormat] = useState<DateFormat>(session.data.settings.dateFormat)
  const [invoicePrefix, setInvoicePrefix] = useState(session.data.settings.invoicePrefix)
  const [invoiceAccent, setInvoiceAccent] = useState<InvoiceAccent>(session.data.settings.invoiceAccent)
  const [theme, setTheme] = useState(session.data.settings.theme)
  const [themePreference, setThemePreference] = useState<ThemePreference>(session.data.settings.themePreference ?? session.data.settings.theme)
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const [accentTheme, setAccentTheme] = useState<AppAccentTheme>(session.data.settings.accentTheme ?? 'rose')
  const [customAccentColor, setCustomAccentColor] = useState(session.data.settings.customAccentColor ?? '#dc0a32')
  const [fontScale, setFontScale] = useState<FontScale>(session.data.settings.fontScale ?? 'normal')
  const [incomeCategories, setIncomeCategories] = useState(session.data.settings.incomeCategories.join('، '))
  const [expenseCategories, setExpenseCategories] = useState(session.data.settings.expenseCategories.join('، '))
  const [remindersEnabled, setRemindersEnabled] = useState(session.data.settings.remindersEnabled)

  // Organization & Print Settings
  const [orgName, setOrgName] = useState(session.data.settings.organizationName ?? '')
  const [orgPhone, setOrgPhone] = useState(session.data.settings.organizationPhone ?? '')
  const [orgAddress, setOrgAddress] = useState(session.data.settings.organizationAddress ?? '')
  const [orgLogo, setOrgLogo] = useState(session.data.settings.organizationLogo ?? '')
  const [orgStamp, setOrgStamp] = useState(session.data.settings.organizationStamp ?? '')
  const [thermalPrintWidth, setThermalPrintWidth] = useState<ThermalPrintWidth>(session.data.settings.thermalPrintWidth ?? 'a4')

  // PIN & Auto-lock
  const [pinInput, setPinInput] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [autoLockMinutes, setAutoLockMinutes] = useState(String(session.data.settings.autoLockMinutes ?? 0))
  const [pinMessage, setPinMessage] = useState('')

  // Passwords & Backup
  const [saveMessage, setSaveMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')
  const [backupPassword, setBackupPassword] = useState('')
  const [backupConfirm, setBackupConfirm] = useState('')
  const [backupBusy, setBackupBusy] = useState(false)
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [restorePayload, setRestorePayload] = useState<BackupPayload | null>(null)
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false)
  const [notificationStatus, setNotificationStatus] = useState('')
  const [installing, setInstalling] = useState(false)

  // Guides & Safe Reset
  const [guideOpen, setGuideOpen] = useState(false)
  const [guideTab, setGuideTab] = useState<'usage' | 'backup' | 'offline'>('usage')
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const [resetBackupPassword, setResetBackupPassword] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const [auditMessage, setAuditMessage] = useState('')

  const hasPin = Boolean(session.data.settings.pinHash && session.data.settings.pinSalt)
  const storageBytes = useMemo(() => new Blob([JSON.stringify(session.data)]).size, [session.data])
  const integrityReport = useMemo(() => runIntegrityAudit(session.data), [session.data])
  const recentActivity = useMemo(() => [...(session.data.activityLog ?? [])].slice(-25).reverse(), [session.data.activityLog])

  useEffect(() => {
    setDisplayName(session.data.profile.displayName)
    setCurrency(session.data.settings.defaultCurrency ?? session.data.settings.currency)
    setNumberFormat(session.data.settings.numberFormat)
    setDateFormat(session.data.settings.dateFormat)
    setInvoicePrefix(session.data.settings.invoicePrefix)
    setInvoiceAccent(session.data.settings.invoiceAccent)
    setTheme(session.data.settings.theme)
    setThemePreference(session.data.settings.themePreference ?? session.data.settings.theme)
    setAccentTheme(session.data.settings.accentTheme ?? 'rose')
    setCustomAccentColor(session.data.settings.customAccentColor ?? '#dc0a32')
    setFontScale(session.data.settings.fontScale ?? 'normal')
    setIncomeCategories(session.data.settings.incomeCategories.join('، '))
    setExpenseCategories(session.data.settings.expenseCategories.join('، '))
    setRemindersEnabled(session.data.settings.remindersEnabled)
    setOrgName(session.data.settings.organizationName ?? '')
    setOrgPhone(session.data.settings.organizationPhone ?? '')
    setOrgAddress(session.data.settings.organizationAddress ?? '')
    setOrgLogo(session.data.settings.organizationLogo ?? '')
    setOrgStamp(session.data.settings.organizationStamp ?? '')
    setThermalPrintWidth(session.data.settings.thermalPrintWidth ?? 'a4')
    setAutoLockMinutes(String(session.data.settings.autoLockMinutes ?? 0))
  }, [session.accountId, session.data])

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(''); setSaveMessage('')
    const parseCategories = (value: string, fallback: string[]) => {
      const items = Array.from(new Set(value.split(/[،,\n]/).map((item) => item.trim()).filter(Boolean))).slice(0, 30)
      return items.length ? items : fallback
    }
    const nextSettings: SindSettings = {
      ...session.data.settings,
      currency,
      defaultCurrency: currency,
      numberFormat,
      dateFormat,
      theme,
      themePreference,
      accentTheme,
      customAccentColor: accentTheme === 'custom' ? (normalizeHexColor(customAccentColor) ?? '#dc0a32') : session.data.settings.customAccentColor,
      fontScale,
      invoicePrefix: invoicePrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'SND',
      invoiceAccent,
      incomeCategories: parseCategories(incomeCategories, session.data.settings.incomeCategories),
      expenseCategories: parseCategories(expenseCategories, session.data.settings.expenseCategories),
      remindersEnabled,
    }
    setSaving(true)
    try {
      await onCommit((draft) => {
        draft.profile.displayName = displayName.trim() || draft.profile.displayName
        draft.settings = nextSettings
        draft.activityLog = [
          ...(draft.activityLog ?? []),
          { id: newId(), action: 'تحديث الإعدادات الشخصية', entityType: 'system' as const, detail: 'تم حفظ تفضيلات المظهر والعملة والتصنيفات.', createdAt: new Date().toISOString() },
        ].slice(-300)
      })
      setSaveMessage('تم حفظ الإعدادات والمظهر في خزنتك المحلية.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ الإعدادات.')
    } finally {
      setSaving(false)
    }
  }

  async function saveBranding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(''); setSaveMessage('')
    setSaving(true)
    try {
      await onCommit((draft) => {
        draft.settings = {
          ...draft.settings,
          organizationName: orgName.trim() || undefined,
          organizationPhone: orgPhone.trim() || undefined,
          organizationAddress: orgAddress.trim() || undefined,
          organizationLogo: orgLogo || undefined,
          organizationStamp: orgStamp || undefined,
          thermalPrintWidth,
        }
        draft.activityLog = [
          ...(draft.activityLog ?? []),
          { id: newId(), action: 'تحديث بيانات المؤسسة والطباعة', entityType: 'system' as const, detail: `تم ضبط قالب الطباعة (${thermalPrintWidth.toUpperCase()}) وبيانات الهوية.`, createdAt: new Date().toISOString() },
        ].slice(-300)
      })
      setSaveMessage('تم حفظ بيانات المؤسسة وإعدادات الطباعة.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ بيانات المؤسسة.')
    } finally {
      setSaving(false)
    }
  }

  async function uploadBrandingImage(files: FileList | null, target: 'logo' | 'stamp') {
    const file = files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('اختر ملف صورة صالحاً (PNG أو JPG أو WebP).')
      return
    }
    try {
      const attachment = await fileToAttachment(file)
      if (target === 'logo') setOrgLogo(attachment.dataUrl)
      else setOrgStamp(attachment.dataUrl)
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر قراءة الصورة.')
    }
  }

  async function savePinSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(''); setPinMessage('')
    const minutes = Math.max(0, Math.min(120, Number(autoLockMinutes) || 0))
    if (pinInput.trim()) {
      if (!/^\d{4,12}$/.test(pinInput.trim())) {
        setError('رمز القفل السريع (PIN) يجب أن يتكون من 4 إلى 12 رقماً.')
        return
      }
      if (pinInput.trim() !== pinConfirm.trim()) {
        setError('تأكيد رمز القفل غير مطابق.')
        return
      }
    }
    setSaving(true)
    try {
      const hashed = pinInput.trim() ? await hashPin(pinInput.trim()) : null
      await onCommit((draft) => {
        draft.settings = {
          ...draft.settings,
          autoLockMinutes: minutes,
          ...(hashed ? { pinHash: hashed.hash, pinSalt: hashed.salt } : {}),
        }
        draft.activityLog = [
          ...(draft.activityLog ?? []),
          { id: newId(), action: hashed ? 'تعيين رمز القفل السريع (PIN)' : 'تحديث مهلة القفل التلقائي', entityType: 'security' as const, detail: `القفل التلقائي: ${minutes === 0 ? 'معطّل' : `${minutes} دقيقة`}`, createdAt: new Date().toISOString() },
        ].slice(-300)
      })
      setPinInput(''); setPinConfirm('')
      setPinMessage(hashed ? 'تم تفعيل رمز القفل السريع وتشفيره محلياً.' : 'تم حفظ إعدادات القفل التلقائي.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحديث إعدادات القفل السريع.')
    } finally {
      setSaving(false)
    }
  }

  async function removePin() {
    setError(''); setPinMessage(''); setSaving(true)
    try {
      await onCommit((draft) => {
        draft.settings = { ...draft.settings, pinHash: undefined, pinSalt: undefined, autoLockMinutes: 0 }
        draft.activityLog = [
          ...(draft.activityLog ?? []),
          { id: newId(), action: 'إزالة رمز القفل السريع', entityType: 'security' as const, detail: 'تم تعطيل رمز PIN والاعتماد على كلمة المرور الرئيسية.', createdAt: new Date().toISOString() },
        ].slice(-300)
      })
      setAutoLockMinutes('0')
      setPinMessage('تمت إزالة رمز القفل السريع.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إزالة رمز القفل.')
    } finally {
      setSaving(false)
    }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordMessage(''); setError('')
    if (newPassword.length < 8) { setError('كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف.'); return }
    if (newPassword !== confirmPassword) { setError('تأكيد كلمة المرور غير مطابق.'); return }
    setSaving(true)
    try {
      await onPasswordChange(currentPassword, newPassword)
      setPasswordMessage('تم تغيير كلمة المرور وإعادة تشفير الخزنة.')
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر تغيير كلمة المرور.') } finally { setSaving(false) }
  }

  async function createBackup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    if (backupPassword.length < 8) { setError('كلمة مرور النسخة يجب ألا تقل عن 8 أحرف.'); return }
    if (backupPassword !== backupConfirm) { setError('تأكيد كلمة مرور النسخة غير مطابق.'); return }
    setBackupBusy(true)
    try {
      const blob = await createBackupFile(session, backupPassword)
      downloadBlob(blob, `sind-backup-${new Date().toISOString().slice(0, 10)}.sind`)
      setBackupPassword(''); setBackupConfirm(''); setSaveMessage('تم إنشاء النسخة المشفّرة وتنزيلها.')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر إنشاء النسخة الاحتياطية.') } finally { setBackupBusy(false) }
  }

  async function inspectRestore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setRestorePayload(null)
    if (!restoreFile) { setError('اختر ملف النسخة أولاً.'); return }
    setBackupBusy(true)
    try {
      const payload = await readBackupFile(restoreFile, backupPassword)
      if (payload.account.id !== session.accountId || normalizeUsername(payload.username) !== session.username) {
        throw new Error('هذه النسخة لا تخص الحساب المفتوح حالياً. لاستعادة حساب آخر، سجّل الخروج واستعده من شاشة الدخول.')
      }
      setRestorePayload(payload)
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر فحص النسخة.') } finally { setBackupBusy(false) }
  }

  async function confirmRestore() {
    if (!restorePayload) return
    setBackupBusy(true); setError('')
    try {
      await onRestore(restorePayload, backupPassword)
      setRestoreConfirmOpen(false); setRestorePayload(null); setRestoreFile(null); setBackupPassword('')
      setSaveMessage('تمت الاستعادة. حُفظت نسخة مشفّرة من البيانات السابقة قبل الاستبدال.')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذرت استعادة النسخة.') } finally { setBackupBusy(false) }
  }

  async function handleRepair() {
    setAuditMessage(''); setError('')
    try {
      const count = await onRepairIntegrity()
      setAuditMessage(count > 0 ? `تم إصلاح ${count} نقطة ربط تلقائياً دون التأثير على الأرصدة.` : 'جميع السجلات مترابطة ولا توجد أخطاء تحتاج إلى إصلاح.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تنفيذ الإصلاح التلقائي.')
    }
  }

  async function handleSafeReset() {
    if (resetBackupPassword && resetBackupPassword.length < 8) {
      setError('كلمة مرور النسخة الاحتياطية يجب ألا تقل عن 8 أحرف، أو اتركها فارغة للمتابعة دون نسخة.')
      return
    }
    setResetBusy(true); setError('')
    try {
      await onSafeReset(resetBackupPassword || undefined)
      setResetConfirmOpen(false)
      setResetBackupPassword('')
      setSaveMessage('تمت إعادة ضبط البيانات المالية مع الحفاظ على الحساب المحلي.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذرت إعادة الضبط.')
    } finally {
      setResetBusy(false)
    }
  }

  async function requestNotifications() {
    const result = await onRequestNotifications()
    setNotificationStatus(result === 'unsupported' ? 'المتصفح لا يدعم الإشعارات.' : result === 'granted' ? 'تم تفعيل إشعارات المتصفح.' : result === 'denied' ? 'الإشعارات محظورة من إعدادات المتصفح.' : 'لم يتم منح الإذن بعد.')
  }

  const restoreCounts = restorePayload ? [
    `${restorePayload.data.people.length} أشخاص`, `${restorePayload.data.debts.length} ديون`, `${restorePayload.data.transactions.length} حركات`,
    `${restorePayload.data.invoices.length} فواتير`, `${restorePayload.data.documents.length} ملفات`,
  ].join(' · ') : ''

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">مساحة خاصة بك</span>
          <h1>الإعدادات والأمان والنظام</h1>
          <p>تحكم كامل بالهوية البصرية، الأمان المحلي، فحص سلامة الأرصدة، والنسخ الاحتياطي المشفّر.</p>
        </div>
        <Button variant="outline" onClick={() => setGuideOpen(true)}>
          <BookOpen size={16} /> الدليل والتوثيق
        </Button>
      </div>

      {saveMessage && <div className="success-banner" role="status"><Check size={16} />{saveMessage}</div>}
      {error && <div className="form-error settings-error" role="alert">{error}</div>}

      <div className="settings-grid">
        <section className="settings-main">
          <Panel title="الإعدادات الشخصية والمظهر" description="تُحفظ هذه التفضيلات داخل خزنتك المشفّرة وتطبّق فوراً دون اتصال.">
            <form className="form-stack" onSubmit={savePreferences}>
              <div className="settings-profile-card">
                <span className="profile-avatar-large">{session.data.profile.displayName.slice(0, 1)}</span>
                <span><strong>{session.data.profile.displayName}</strong><small>اسم المستخدم: {session.username}</small></span>
                <StatusBadge tone="success">حساب محلي</StatusBadge>
              </div>
              <Field label="الاسم الظاهر"><input className="form-input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} /></Field>
              <Field label="العملة الافتراضية للحسابات الجديدة">
                <select className="form-input" value={currency} onChange={(event) => setCurrency(event.target.value)}>
                  {CURRENCY_OPTIONS.map((option) => <option value={option.code} key={option.code}>{option.name} · {option.code}</option>)}
                </select>
                <span className="field-hint">لا يغيّر هذا الاختيار عملات الحسابات الحالية، ولا يجري تحويلات تلقائية.</span>
              </Field>
              <div className="form-grid-two">
                <Field label="تنسيق الأرقام">
                  <select className="form-input" value={numberFormat} onChange={(event) => setNumberFormat(event.target.value as NumberFormat)}>
                    <option value="latin">أرقام إنجليزية (0123)</option>
                    <option value="arabic">أرقام عربية (٠١٢٣)</option>
                  </select>
                </Field>
                <Field label="تنسيق التاريخ">
                  <select className="form-input" value={dateFormat} onChange={(event) => setDateFormat(event.target.value as DateFormat)}>
                    <option value="latin">عربي بأرقام إنجليزية</option>
                    <option value="arabic">عربي بأرقام عربية</option>
                    <option value="iso">ISO · YYYY-MM-DD</option>
                  </select>
                </Field>
              </div>
              <div className="form-grid-two settings-invoice-preferences">
                <Field label="بادئة رقم الفاتورة" hint="من حرف إلى 8 أحرف لاتينية أو أرقام، مثل SND.">
                  <input className="form-input numeric-input" dir="ltr" value={invoicePrefix} onChange={(event) => setInvoicePrefix(event.target.value)} maxLength={8} pattern="[A-Za-z0-9]{1,8}" />
                </Field>
                <fieldset className="account-color-field invoice-accent-field">
                  <legend>لون قالب الفاتورة</legend>
                  <div className="account-color-options">
                    {invoiceAccents.map((accent) => (
                      <button
                        key={accent.value}
                        type="button"
                        className="account-color-swatch"
                        style={{ '--swatch-color': accent.color } as CSSProperties}
                        aria-label={`لون الفاتورة ${accent.label}`}
                        aria-pressed={invoiceAccent === accent.value}
                        onClick={() => setInvoiceAccent(accent.value)}
                      >
                        {invoiceAccent === accent.value && <Check size={15} />}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
              <div className="settings-choice-row">
                <div>
                  <strong>مظهر التطبيق</strong>
                  <small>{themePreference === 'auto' ? 'أوتوماتيك (حسب النظام)' : themePreference === 'dark' ? 'ليل (الوضع الليلي)' : 'نهار (الوضع النهاري)'}</small>
                </div>
                <div className="theme-segment">
                  <button
                    type="button"
                    className={themePreference === 'light' ? 'theme-segment-active' : ''}
                    onClick={() => { setThemePreference('light'); setTheme('light') }}
                  >
                    <Sun size={15} /> نهار
                  </button>
                  <button
                    type="button"
                    className={themePreference === 'dark' ? 'theme-segment-active' : ''}
                    onClick={() => { setThemePreference('dark'); setTheme('dark') }}
                  >
                    <Moon size={15} /> ليل
                  </button>
                  <button
                    type="button"
                    className={themePreference === 'auto' ? 'theme-segment-active' : ''}
                    onClick={() => setThemePickerOpen(true)}
                  >
                    معاينة
                  </button>
                </div>
              </div>
              <ThemePickerModal
                open={themePickerOpen}
                value={themePreference}
                onClose={() => setThemePickerOpen(false)}
                onApply={async (next) => {
                  const resolved =
                    next === 'auto'
                      ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
                      : next
                  setThemePreference(next)
                  setTheme(resolved)
                  await onCommit((draft) => {
                    draft.settings.themePreference = next
                    draft.settings.theme = resolved
                  })
                  setSaveMessage(`تم تطبيق المظهر: ${next === 'auto' ? 'أوتوماتيك' : next === 'dark' ? 'ليل' : 'نهار'}.`)
                }}
              />
              <div className="form-grid-two">
                <fieldset className="account-color-field">
                  <legend><Palette size={14} style={{ display: 'inline', verticalAlign: 'middle', marginInlineEnd: 4 }} />ثيم الألوان العام</legend>
                  <div className="account-color-options">
                    {APP_ACCENT_THEMES.map((accent) => (
                      <button
                        key={accent.value}
                        type="button"
                        title={accent.label}
                        className="account-color-swatch"
                        style={{ '--swatch-color': accent.color } as CSSProperties}
                        aria-label={accent.label}
                        aria-pressed={accentTheme === accent.value}
                        onClick={() => setAccentTheme(accent.value)}
                      >
                        <Check size={15} />
                      </button>
                    ))}
                    <label
                      className={`account-color-native-pick account-accent-custom-chip ${accentTheme === 'custom' ? 'is-selected' : ''}`}
                      title="اختيار لون مخصص للتطبيق"
                    >
                      <input
                        type="color"
                        value={customAccentColor}
                        onChange={(event) => {
                          setCustomAccentColor(event.target.value)
                          setAccentTheme('custom')
                        }}
                        aria-label="تخصيص لون التطبيق"
                      />
                      <span className="account-color-preview-dot" style={{ background: customAccentColor }} />
                      <span>لون مخصص</span>
                    </label>
                  </div>
                </fieldset>
                <Field label="حجم الخط">
                  <select className="form-input" value={fontScale} onChange={(event) => setFontScale(event.target.value as FontScale)}>
                    <option value="small">مدمج (صغير)</option>
                    <option value="normal">قياسي (موصى به)</option>
                    <option value="large">مريح للعين (كبير)</option>
                  </select>
                </Field>
              </div>
              <Field label="تصنيفات المدخلات" hint="افصل التصنيفات بفاصلة."><textarea className="form-input form-textarea" rows={2} value={incomeCategories} onChange={(event) => setIncomeCategories(event.target.value)} /></Field>
              <Field label="تصنيفات المخرجات" hint="يمكنك تخصيصها في أي وقت."><textarea className="form-input form-textarea" rows={2} value={expenseCategories} onChange={(event) => setExpenseCategories(event.target.value)} /></Field>
              <div className="settings-choice-row"><div><strong>تذكيرات التطبيق</strong><small>عرض التنبيهات عند فتح سند.</small></div><label className="switch-control"><input type="checkbox" checked={remindersEnabled} onChange={(event) => setRemindersEnabled(event.target.checked)} /><span className="switch-track" /></label></div>
              <Button type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات والمظهر'}</Button>
            </form>
          </Panel>

          <Panel title="هوية المؤسسة والطباعة الحرارية" description="تظهر هذه البيانات والشعار والختم على الفواتير وسندات القبض والصرف.">
            <form className="form-stack" onSubmit={saveBranding}>
              <div className="form-grid-two">
                <Field label="اسم المؤسسة أو النشاط"><input className="form-input" value={orgName} onChange={(event) => setOrgName(event.target.value)} placeholder="مثال: مؤسسة سند للتجارة" maxLength={80} /></Field>
                <Field label="رقم الهاتف للترويسة"><input className="form-input" dir="ltr" value={orgPhone} onChange={(event) => setOrgPhone(event.target.value)} placeholder="+967 ..." maxLength={40} /></Field>
              </div>
              <div className="form-grid-two">
                <Field label="العنوان"><input className="form-input" value={orgAddress} onChange={(event) => setOrgAddress(event.target.value)} placeholder="المدينة · الشارع" maxLength={100} /></Field>
                <Field label="عرض ورقة الطباعة">
                  <select className="form-input" value={thermalPrintWidth} onChange={(event) => setThermalPrintWidth(event.target.value as ThermalPrintWidth)}>
                    <option value="a4">A4 قياسي (مكتبي / PDF)</option>
                    <option value="80mm">طابعة حرارية 80mm</option>
                    <option value="58mm">طابعة حرارية 58mm</option>
                  </select>
                </Field>
              </div>
              <div className="form-grid-two">
                <Field label="شعار المؤسسة (اختياري)">
                  <input className="form-input file-input" type="file" accept="image/*" onChange={(event) => void uploadBrandingImage(event.target.files, 'logo')} />
                  {orgLogo && (
                    <div className="selected-file-card">
                      <img src={orgLogo} alt="معاينة الشعار" className="invoice-org-logo" />
                      <Button variant="ghost" size="sm" onClick={() => setOrgLogo('')}>إزالة الشعار</Button>
                    </div>
                  )}
                </Field>
                <Field label="الختم / التوقيع المصور (اختياري)">
                  <input className="form-input file-input" type="file" accept="image/*" onChange={(event) => void uploadBrandingImage(event.target.files, 'stamp')} />
                  {orgStamp && (
                    <div className="selected-file-card">
                      <img src={orgStamp} alt="معاينة الختم" className="invoice-org-stamp" />
                      <Button variant="ghost" size="sm" onClick={() => setOrgStamp('')}>إزالة الختم</Button>
                    </div>
                  )}
                </Field>
              </div>
              <Button type="submit" variant="outline" disabled={saving}><Building2 size={16} /> حفظ بيانات المؤسسة والطباعة</Button>
            </form>
          </Panel>

          <Panel title="القفل السريع (PIN) والقفل التلقائي" description="أضف رمزاً سريعاً من أرقام لقفل الواجهة وحماية الشاشة دون تسجيل الخروج.">
            <form className="form-stack" onSubmit={savePinSettings}>
              <div className="security-list">
                <div>
                  <span className="security-icon"><LockKeyhole size={16} /></span>
                  <span><strong>حالة رمز القفل السريع</strong><small>{hasPin ? 'مفعّل ومشفّر محلياً باستخدام PBKDF2-SHA256.' : 'غير مفعّل حالياً.'}</small></span>
                  <StatusBadge tone={hasPin ? 'success' : 'neutral'}>{hasPin ? 'مفعّل' : 'معطّل'}</StatusBadge>
                </div>
              </div>
              <div className="form-grid-two">
                <Field label={hasPin ? 'تغيير رمز PIN (أرقام 4-12)' : 'تعيين رمز PIN جديد'}>
                  <input className="form-input" type="password" inputMode="numeric" dir="ltr" value={pinInput} onChange={(event) => setPinInput(event.target.value)} placeholder="••••" maxLength={12} />
                </Field>
                <Field label="تأكيد رمز PIN">
                  <input className="form-input" type="password" inputMode="numeric" dir="ltr" value={pinConfirm} onChange={(event) => setPinConfirm(event.target.value)} placeholder="••••" maxLength={12} />
                </Field>
              </div>
              <Field label="القفل التلقائي عند الخمول" hint="يتطلب تفعيل رمز PIN ليعمل القفل السريع تلقائياً.">
                <select className="form-input" value={autoLockMinutes} onChange={(event) => setAutoLockMinutes(event.target.value)}>
                  <option value="0">معطّل</option>
                  <option value="1">بعد دقيقة واحدة</option>
                  <option value="5">بعد 5 دقائق</option>
                  <option value="15">بعد 15 دقيقة</option>
                  <option value="30">بعد 30 دقيقة</option>
                </select>
              </Field>
              {pinMessage && <div className="success-inline"><Check size={15} />{pinMessage}</div>}
              <div className="heading-actions">
                <Button type="submit" variant="outline" disabled={saving}><LockKeyhole size={16} /> حفظ إعدادات PIN</Button>
                {hasPin && onQuickPinLock && <Button type="button" variant="secondary" onClick={onQuickPinLock}>اختبار القفل السريع الآن</Button>}
                {hasPin && <Button type="button" variant="ghost" className="text-danger" onClick={() => void removePin()} disabled={saving}>إزالة الرمز</Button>}
              </div>
            </form>
          </Panel>

          <Panel title="فحص وسلامة البيانات" description="تدقيق تلقائي لترابط الأرصدة، الدفعات، الحوالات الداخلية، والعملات.">
            <div className="form-stack">
              <div className="audit-findings-list">
                {integrityReport.findings.map((finding) => (
                  <div key={finding.id} className={`audit-finding-row audit-finding-${finding.severity}`}>
                    {finding.severity === 'ok' ? <CheckCircle2 size={17} className="text-green" /> : <AlertTriangle size={17} className={finding.severity === 'error' ? 'text-danger' : 'text-amber'} />}
                    <div>
                      <strong>{finding.title}</strong>
                      <small>{finding.detail}</small>
                    </div>
                  </div>
                ))}
              </div>
              {auditMessage && <div className="success-inline"><Check size={15} />{auditMessage}</div>}
              <div className="heading-actions">
                <Button type="button" variant="outline" onClick={() => void handleRepair()}>
                  <Wrench size={16} /> فحص وإصلاح الروابط تلقائياً
                </Button>
              </div>
            </div>
          </Panel>

          <Panel title="سجل النشاط الأخير" description="توثيق آخر العمليات والتعديلات داخل الخزنة المحلية.">
            {recentActivity.length === 0 ? (
              <p className="muted-copy">لا توجد أحداث مسجلة بعد.</p>
            ) : (
              <div className="activity-log-list">
                {recentActivity.map((entry) => (
                  <div className="activity-log-row" key={entry.id}>
                    <div>
                      <strong><Activity size={13} style={{ display: 'inline', verticalAlign: 'middle', marginInlineEnd: 5 }} />{entry.action}</strong>
                      <small>{entry.detail}</small>
                    </div>
                    <span className="activity-log-time">{formatDate(entry.createdAt, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, session.data.settings.dateFormat)}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="تغيير كلمة المرور" description="تُستخدم كلمة المرور لفك تشفير بيانات الحساب على هذا الجهاز.">
            <form className="form-stack" onSubmit={updatePassword}>
              <Field label="كلمة المرور الحالية"><input className="form-input" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required autoComplete="current-password" /></Field>
              <Field label="كلمة المرور الجديدة" hint="8 أحرف على الأقل."><input className="form-input" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} required autoComplete="new-password" /></Field>
              <Field label="تأكيد كلمة المرور الجديدة"><input className="form-input" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} required autoComplete="new-password" /></Field>
              {passwordMessage && <div className="success-inline"><Check size={15} />{passwordMessage}</div>}
              <Button type="submit" variant="outline" disabled={saving}><KeyRound size={16} /> تحديث كلمة المرور</Button>
            </form>
          </Panel>
        </section>

        <aside className="settings-side">
          <Panel title="وضع التشغيل المحلي" description="يعمل سند دون خادم أو حساب سحابي. تُحفظ البيانات مشفّرة على هذا الجهاز، ويمكن نقلها عبر النسخ الاحتياطي المشفّر.">
            <div className="security-list">
              <div><span className="security-icon"><ShieldCheck size={16} /></span><span><strong>تخزين محلي مشفّر</strong><small>لا تُرسل الحسابات أو الديون أو الفواتير إلى أي خادم.</small></span><StatusBadge tone="success">نشط</StatusBadge></div>
              <div><span className="security-icon"><Smartphone size={16} /></span><span><strong>يعمل دون إنترنت</strong><small>بعد التثبيت، يعمل في وضع الطيران دون اتصال.</small></span><StatusBadge tone="success">جاهز</StatusBadge></div>
            </div>
          </Panel>

          <Panel title="مركز النسخ الاحتياطي" description="ملف مشفّر بكلمة مرور مستقلة ومحمي ببصمة SHA-256.">
            <form className="form-stack" onSubmit={createBackup}>
              <Field label="كلمة مرور النسخة"><input className="form-input" type="password" value={backupPassword} onChange={(event) => setBackupPassword(event.target.value)} required minLength={8} autoComplete="new-password" /></Field>
              <Field label="تأكيد كلمة المرور"><input className="form-input" type="password" value={backupConfirm} onChange={(event) => setBackupConfirm(event.target.value)} required minLength={8} autoComplete="new-password" /></Field>
              <div className="backup-includes"><ShieldCheck size={17} /><span><strong>نسخة كاملة ومشفّرة (.sind)</strong><small>الأشخاص، الحسابات، الحركات، الديون، الفواتير، الملاحظات، والمرفقات.</small></span></div>
              <Button type="submit" disabled={backupBusy}><Download size={16} />{backupBusy ? 'جارٍ إعداد النسخة...' : 'إنشاء نسخة احتياطية'}</Button>
            </form>
            <div className="settings-divider" />
            <form className="form-stack" onSubmit={inspectRestore}>
              <Field label="ملف النسخة"><input className="form-input file-input" type="file" accept=".sind,.json,application/vnd.sind.backup+json" onChange={(event) => { setRestoreFile(event.target.files?.[0] ?? null); setRestorePayload(null) }} /></Field>
              {restoreFile && <div className="selected-file-card"><Upload size={16} /><span>{restoreFile.name}</span><small>{formatFileSize(restoreFile.size)}</small></div>}
              <Field label="كلمة مرور النسخة"><input className="form-input" type="password" value={backupPassword} onChange={(event) => setBackupPassword(event.target.value)} placeholder="كلمة المرور التي أنشأت بها النسخة" autoComplete="current-password" /></Field>
              <Button type="submit" variant="outline" disabled={backupBusy || !restoreFile}><ShieldCheck size={16} />{backupBusy ? 'جارٍ الفحص...' : 'فحص النسخة'}</Button>
            </form>
            {restorePayload && (
              <div className="restore-preview">
                <div className="restore-preview-title"><Check size={16} /><strong>نسخة سليمة وجاهزة</strong></div>
                <p>الحساب: {restorePayload.displayName} · أُنشئت {formatDate(restorePayload.createdAt)}</p>
                <small>{restoreCounts}</small>
                <Button variant="danger" onClick={() => setRestoreConfirmOpen(true)}>استعادة هذه النسخة</Button>
              </div>
            )}
          </Panel>

          <Panel title="الأمان والخصوصية">
            <div className="security-list">
              <div><span className="security-icon"><LockKeyhole size={16} /></span><span><strong>تشفير AES-GCM 256</strong><small>تُشفّر الخزنة قبل كتابتها في IndexedDB.</small></span><StatusBadge tone="success">نشط</StatusBadge></div>
              <div><span className="security-icon"><ShieldCheck size={16} /></span><span><strong>جلسة هذا الجهاز</strong><small>استخدم «قفل الحساب» أو «رمز PIN» لحماية الوصول.</small></span><StatusBadge tone="success">نشط</StatusBadge></div>
            </div>
          </Panel>

          <Panel title="التنبيهات المحلية" description="تذكيرات داخل التطبيق، وإشعارات المتصفح عند إتاحة الإذن.">
            <div className="notification-settings">
              <div className="notification-status"><Bell size={18} /><span>{notificationStatus || 'لم يتم التحقق من إذن الإشعارات.'}</span></div>
              <Button variant="outline" onClick={() => void requestNotifications()}><Bell size={15} /> طلب إذن الإشعارات</Button>
              <small>قد لا يستطيع المتصفح إرسال إشعارات عند إغلاق التطبيق أو في وضع الطيران.</small>
            </div>
          </Panel>

          <Panel title="تثبيت التطبيق">
            <div className="install-card"><span className="install-icon"><Smartphone size={19} /></span><span><strong>سند على جهازك</strong><small>ثبّت التطبيق للوصول السريع والعمل دون اتصال.</small></span></div>
            <Button variant="outline" onClick={() => { setInstalling(true); void onInstall().finally(() => setInstalling(false)) }} disabled={!canInstall || installing}><Download size={16} />{installing ? 'جارٍ التثبيت...' : canInstall ? 'تثبيت سند' : 'التثبيت من قائمة المتصفح'}</Button>
          </Panel>

          <Panel title="إدارة مساحة التخزين">
            <div className="storage-summary"><span className="storage-summary-icon"><Database size={18} /></span><div><strong>{formatFileSize(storageBytes)}</strong><small>تقدير حجم البيانات قبل التشفير.</small></div></div>
            <div className="storage-counts"><span>{session.data.accounts.length} حسابات ومحافظ</span><span>{session.data.transactions.length} حركة</span><span>{session.data.documents.length} مستندات</span><span>{session.data.notes.length} ملاحظات</span></div>
          </Panel>

          <Panel title="قفل التطبيق">
            <div className="heading-actions">
              {hasPin && onQuickPinLock && <Button variant="secondary" onClick={onQuickPinLock}><LockKeyhole size={16} /> قفل سريع (PIN)</Button>}
              <Button variant="outline" onClick={onLock}><LockKeyhole size={16} /> قفل الحساب بالكامل</Button>
            </div>
          </Panel>

          <Panel title="إعادة ضبط آمنة للبيانات" className="danger-zone-panel" description="تفريغ السجلات المالية للبدء من جديد دون حذف الحساب المحلي، مع خيار تنزيل نسخة مشفّرة قبل المسح.">
            <Button variant="danger" onClick={() => { setResetBackupPassword(''); setResetConfirmOpen(true) }}>
              <RotateCcw size={16} /> إعادة ضبط السجلات المالية
            </Button>
          </Panel>

          <Panel title="عن المطور" className="developer-panel">
            <div className="developer-profile">
              <span className="developer-icon"><Code2 size={23} /></span>
              <div className="developer-copy">
                <h2>محمد نايف فرحان</h2>
                <strong>مبرمج ومطور</strong>
                <p>مبرمج ومطور تطبيقات وحلول رقمية متكاملة، أعمل على تصميم وبناء تطبيقات عملية وسريعة تسهّل إدارة الحسابات والأعمال اليومية بدقة وأمان وواجهة عربية سلسة تعمل حتى بدون إنترنت.</p>
                <div className="developer-meta">
                  <StatusBadge tone="info">الإصدار 0.1.0</StatusBadge>
                  <span>رقم التواصل: <strong dir="ltr">773562476</strong></span>
                </div>
                <div className="developer-contact-group">
                  <a className="developer-contact" href="tel:773562476">اتصال: <span dir="ltr">773562476</span></a>
                  <a className="developer-contact" href="https://wa.me/967773562476?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D9%8B%20%D9%85%D8%AD%D9%85%D8%AF%D8%8C%20%D8%A3%D8%AA%D9%88%D8%A7%D8%B5%D9%84%20%D8%A8%D8%B4%D8%A3%D9%86%20%D8%AA%D8%B7%D8%A8%D9%8A%D9%82%20%D8%B3%D9%86%D8%AF" target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> تواصل عبر واتساب</a>
                </div>
              </div>
            </div>
          </Panel>
        </aside>
      </div>

      <Modal open={guideOpen} onClose={() => setGuideOpen(false)} title="الدليل والتوثيق الشامل" wide>
        <div className="form-stack">
          <div className="filter-pills">
            <button type="button" className={guideTab === 'usage' ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setGuideTab('usage')}>دليل الاستخدام</button>
            <button type="button" className={guideTab === 'backup' ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setGuideTab('backup')}>النسخ الاحتياطي والاستعادة</button>
            <button type="button" className={guideTab === 'offline' ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setGuideTab('offline')}>الأمان والعمل دون اتصال</button>
          </div>
          {guideTab === 'usage' && (
            <div className="guide-grid">
              <div className="guide-card">
                <h3>1. إدارة الأشخاص ومنع التكرار</h3>
                <p>عند كتابة اسم أي شخص في الديون أو الحركات أو الفواتير، يعرض سند اقتراحات ذكية تميّز التطابق التام عن الجزئي مع عرض الهاتف والرمز، كما يسمح بإضافة أشخاص مستقلين بنفس الاسم عند التأكيد.</p>
              </div>
              <div className="guide-card">
                <h3>2. الديون والقيود العكسية</h3>
                <p>كل دين أو دفعة سداد تنشئ قيداً نقدياً موثقاً في الحساب المختار. في حال الخطأ، استخدم زر «قيد عكسي» لعكس الدين أو الدفعة بدقة مع بقاء أثر التدقيق الكامل.</p>
              </div>
              <div className="guide-card">
                <h3>3. الحوالات الداخلية</h3>
                <p>يتم التحويل بين الصناديق والبنوك بقيد مزدوج متوازن؛ لا تُحتسب الحوالة الداخلية كإيراد أو مصروف ولا تشوّه تقارير الأرباح.</p>
              </div>
              <div className="guide-card">
                <h3>4. الفواتير والسندات والطباعة</h3>
                <p>يدعم سند فواتير المبيعات والمشتريات وسندات القبض والصرف مع شعار المؤسسة والختم، وإمكانية الطباعة على A4 أو الطابعات الحرارية 80mm و58mm.</p>
              </div>
            </div>
          )}
          {guideTab === 'backup' && (
            <div className="guide-grid">
              <div className="guide-card">
                <h3>إنشاء نسخة احتياطية آمنة</h3>
                <ul>
                  <li>اختر كلمة مرور مستقلة لا تقل عن 8 أحرف.</li>
                  <li>يصدّر التطبيق ملفاً بامتداد <code>.sind</code> مشفراً بـ AES-GCM ومحمي ببصمة SHA-256.</li>
                  <li>احتفظ بالملف في هاتفك أو وحدة تخزين خارجية.</li>
                </ul>
              </div>
              <div className="guide-card">
                <h3>الاستعادة الآمنة دون فقدان</h3>
                <ul>
                  <li>افحص ملف النسخة أولاً للتحقق من سلامة البصمة وفك التشفير.</li>
                  <li>عند تأكيد الاستعادة، ينزّل سند تلقائياً نسخة احتياطية من وضعك الحالي قبل الاستبدال.</li>
                  <li>يمكنك أيضاً استعادة حساب كامل من شاشة تسجيل الدخول.</li>
                </ul>
              </div>
            </div>
          )}
          {guideTab === 'offline' && (
            <div className="guide-grid">
              <div className="guide-card">
                <h3>عمل كامل دون إنترنت</h3>
                <ul>
                  <li>جميع الحسابات والقيود والملفات تُحفظ محلياً في IndexedDB.</li>
                  <li>لا يعتمد التطبيق على خطوط أو مكتبات من الإنترنت وقت التشغيل.</li>
                  <li>يدعم البحث الفوري والتصدير إلى Excel وإنشاء تقارير الطباعة وPDF محلياً.</li>
                </ul>
              </div>
              <div className="guide-card">
                <h3>التشفير والقفل السريع</h3>
                <ul>
                  <li>مفاتيح التشفير تشتق عبر PBKDF2 بـ 310,000 دورة.</li>
                  <li>تتوفر طبقة قفل سريع برمز PIN وقفل تلقائي عند الخمول لحماية الجهاز.</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {restoreConfirmOpen && (
        <div className="confirm-overlay" role="presentation">
          <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="restore-dialog-title">
            <span className="confirm-icon-danger"><Upload size={20} /></span>
            <h2 id="restore-dialog-title">استعادة النسخة؟</h2>
            <p>سيُستبدل محتوى هذا الحساب ببيانات النسخة. سينزّل سند نسخة مشفّرة من البيانات الحالية أولاً باستخدام كلمة مرور النسخة المدخلة.</p>
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setRestoreConfirmOpen(false)}>إلغاء</Button>
              <Button variant="danger" onClick={() => void confirmRestore()} disabled={backupBusy}>{backupBusy ? 'جارٍ النسخ والاستعادة...' : 'تأكيد الاستعادة'}</Button>
            </div>
          </section>
        </div>
      )}

      {resetConfirmOpen && (
        <div className="confirm-overlay" role="presentation">
          <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="reset-dialog-title">
            <span className="confirm-icon-danger"><ShieldAlert size={20} /></span>
            <h2 id="reset-dialog-title">إعادة ضبط السجلات المالية؟</h2>
            <p>سيتم مسح جميع الأشخاص والديون والحركات والفواتير والمستندات والبدء بصندوق رئيسي فارغ. يمكنك إدخال كلمة مرور أدناه لتنزيل نسخة مشفّرة تلقائياً قبل المسح.</p>
            <Field label="كلمة مرور النسخة الاحتياطية (اختياري لكن يوصى به)">
              <input className="form-input" type="password" value={resetBackupPassword} onChange={(event) => setResetBackupPassword(event.target.value)} placeholder="8 أحرف على الأقل لحفظ نسخة أمان" />
            </Field>
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setResetConfirmOpen(false)}>إلغاء</Button>
              <Button variant="danger" onClick={() => void handleSafeReset()} disabled={resetBusy}>
                <Trash2 size={15} /> {resetBusy ? 'جارٍ التنفيذ...' : 'تأكيد إعادة الضبط'}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
