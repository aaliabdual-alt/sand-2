'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import {
  Camera,
  Check,
  Database,
  Download,
  Moon,
  Palette,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  CURRENCY_OPTIONS,
  normalizeUsername,
  type AccountSession,
  type AppAccentTheme,
  type BackupPayload,
  type DateFormat,
  type FontScale,
  type InvoiceAccent,
  type NumberFormat,
  type SindSettings,
  type ThermalPrintWidth,
  type VaultData,
} from '@/lib/sind/types'
import { APP_ACCENT_THEMES, normalizeHexColor } from '@/lib/sind/colors'
import { formatDate, formatFileSize, newId } from '@/lib/sind/calculations'
import { createBackupFile, downloadBlob, readBackupFile } from '@/lib/sind/accounts'
import { fileToAttachment, imageFileToAvatarDataUrl } from '@/lib/sind/browser'
import { Button, Field, Panel } from '../ui'
import { PWAInstallControl } from '../pwa-install-card'
import type { ThemePreference } from '../theme-picker-modal'

const invoiceAccents: { value: InvoiceAccent; label: string; color: string }[] = [
  { value: 'green', label: 'أخضر', color: '#104b38' },
  { value: 'blue', label: 'أزرق', color: '#2563eb' },
  { value: 'violet', label: 'بنفسجي', color: '#7c3aed' },
  { value: 'amber', label: 'كهرماني', color: '#b45309' },
  { value: 'rose', label: 'قرمزي', color: '#be123c' },
  { value: 'teal', label: 'فيروزي', color: '#0f766e' },
]

export type SettingsTab = 'appearance' | 'invoices' | 'backup'

export function SettingsPage({
  session,
  initialTab = 'appearance',
  onCommit,
  onRestore,
  onSafeReset,
  canInstall,
  onInstall,
}: {
  session: AccountSession
  initialTab?: SettingsTab
  onCommit: (mutate: (draft: VaultData) => void) => Promise<void>
  onPasswordChange?: (currentPassword: string, newPassword: string) => Promise<void>
  onRestore: (payload: BackupPayload, backupPassword: string) => Promise<void>
  onRepairIntegrity?: () => Promise<number>
  onSafeReset?: (backupPassword?: string) => Promise<void>
  onRequestNotifications?: () => Promise<NotificationPermission | 'unsupported'>
  canInstall: boolean
  onInstall: () => Promise<void>
  onLock?: () => void
  onQuickPinLock?: () => void
}) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  const [displayName, setDisplayName] = useState(session.data.profile.displayName)
  const [profilePhone, setProfilePhone] = useState(session.data.profile.phone ?? '')
  const [profileAvatar, setProfileAvatar] = useState(session.data.profile.avatar ?? '')
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const [currency, setCurrency] = useState(session.data.settings.defaultCurrency ?? session.data.settings.currency)
  const [numberFormat, setNumberFormat] = useState<NumberFormat>(session.data.settings.numberFormat)
  const [dateFormat, setDateFormat] = useState<DateFormat>(session.data.settings.dateFormat)
  const [invoicePrefix, setInvoicePrefix] = useState(session.data.settings.invoicePrefix)
  const [invoiceAccent, setInvoiceAccent] = useState<InvoiceAccent>(session.data.settings.invoiceAccent)
  const [theme, setTheme] = useState(session.data.settings.theme)
  const [themePreference, setThemePreference] = useState<ThemePreference>(session.data.settings.themePreference ?? session.data.settings.theme)
  const [accentTheme, setAccentTheme] = useState<AppAccentTheme>(session.data.settings.accentTheme ?? 'rose')
  const [customAccentColor, setCustomAccentColor] = useState(session.data.settings.customAccentColor ?? '#dc0a32')
  const [fontScale, setFontScale] = useState<FontScale>(session.data.settings.fontScale ?? 'normal')
  const [incomeCategories, setIncomeCategories] = useState(session.data.settings.incomeCategories.join('، '))
  const [expenseCategories, setExpenseCategories] = useState(session.data.settings.expenseCategories.join('، '))

  // Organization & Print Settings
  const [orgName, setOrgName] = useState(session.data.settings.organizationName ?? '')
  const [orgPhone, setOrgPhone] = useState(session.data.settings.organizationPhone ?? '')
  const [orgAddress, setOrgAddress] = useState(session.data.settings.organizationAddress ?? '')
  const [orgLogo, setOrgLogo] = useState(session.data.settings.organizationLogo ?? '')
  const [orgStamp, setOrgStamp] = useState(session.data.settings.organizationStamp ?? '')
  const [thermalPrintWidth, setThermalPrintWidth] = useState<ThermalPrintWidth>(session.data.settings.thermalPrintWidth ?? 'a4')

  const [saveMessage, setSaveMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [backupPassword, setBackupPassword] = useState('')
  const [backupConfirm, setBackupConfirm] = useState('')
  const [backupBusy, setBackupBusy] = useState(false)
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [restorePayload, setRestorePayload] = useState<BackupPayload | null>(null)
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const [resetBackupPassword, setResetBackupPassword] = useState('')
  const [resetBusy, setResetBusy] = useState(false)

  const storageBytes = useMemo(() => new Blob([JSON.stringify(session.data)]).size, [session.data])

  useEffect(() => {
    setDisplayName(session.data.profile.displayName)
    setProfilePhone(session.data.profile.phone ?? '')
    setProfileAvatar(session.data.profile.avatar ?? '')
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
    setOrgName(session.data.settings.organizationName ?? '')
    setOrgPhone(session.data.settings.organizationPhone ?? '')
    setOrgAddress(session.data.settings.organizationAddress ?? '')
    setOrgLogo(session.data.settings.organizationLogo ?? '')
    setOrgStamp(session.data.settings.organizationStamp ?? '')
    setThermalPrintWidth(session.data.settings.thermalPrintWidth ?? 'a4')
  }, [session.accountId, session.data])

  async function applyThemeImmediately(next: ThemePreference) {
    const resolved =
      next === 'auto'
        ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : next
    setThemePreference(next)
    setTheme(resolved)
    setError('')
    try {
      await onCommit((draft) => {
        draft.settings.themePreference = next
        draft.settings.theme = resolved
      })
      setSaveMessage(`تم تطبيق المظهر: ${next === 'auto' ? 'تلقائي' : next === 'dark' ? 'ليل' : 'نهار'}.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تغيير المظهر.')
    }
  }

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
      incomeCategories: parseCategories(incomeCategories, session.data.settings.incomeCategories),
      expenseCategories: parseCategories(expenseCategories, session.data.settings.expenseCategories),
    }
    setSaving(true)
    try {
      await onCommit((draft) => {
        draft.profile.displayName = displayName.trim() || draft.profile.displayName
        draft.profile.phone = profilePhone.trim() || undefined
        draft.profile.avatar = profileAvatar || undefined
        draft.settings = nextSettings
        draft.activityLog = [
          ...(draft.activityLog ?? []),
          { id: newId(), action: 'تحديث التخصيص والإعدادات', entityType: 'system' as const, detail: 'تم حفظ تفضيلات المظهر والعملة والتصنيفات.', createdAt: new Date().toISOString() },
        ].slice(-300)
      })
      setSaveMessage('تم حفظ التخصيص والملف الشخصي في خزنتك المحلية.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ الإعدادات.')
    } finally {
      setSaving(false)
    }
  }

  async function handleAvatarPick(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setError('')
    try {
      const dataUrl = await imageFileToAvatarDataUrl(file)
      setProfileAvatar(dataUrl)
      await onCommit((draft) => {
        draft.profile.avatar = dataUrl
      })
      setSaveMessage('تم تحديث صورة البروفايل بنجاح.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل الصورة.')
    }
  }

  async function handleAvatarRemove() {
    setProfileAvatar('')
    try {
      await onCommit((draft) => {
        draft.profile.avatar = undefined
      })
      setSaveMessage('تمت إزالة صورة البروفايل.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إزالة الصورة.')
    }
  }

  async function saveInvoiceAndBranding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(''); setSaveMessage('')
    setSaving(true)
    try {
      await onCommit((draft) => {
        draft.settings = {
          ...draft.settings,
          invoicePrefix: invoicePrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'SND',
          invoiceAccent,
          organizationName: orgName.trim() || undefined,
          organizationPhone: orgPhone.trim() || undefined,
          organizationAddress: orgAddress.trim() || undefined,
          organizationLogo: orgLogo || undefined,
          organizationStamp: orgStamp || undefined,
          thermalPrintWidth,
        }
        draft.activityLog = [
          ...(draft.activityLog ?? []),
          { id: newId(), action: 'تحديث إعدادات الفواتير والطباعة', entityType: 'system' as const, detail: `تم حفظ قالب الفاتورة والطباعة (${thermalPrintWidth.toUpperCase()}).`, createdAt: new Date().toISOString() },
        ].slice(-300)
      })
      setSaveMessage('تم حفظ إعدادات الفواتير والهوية والطباعة.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ إعدادات الفواتير والطباعة.')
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

  const restoreCounts = restorePayload ? [
    `${restorePayload.data.people.length} أشخاص`, `${restorePayload.data.debts.length} ديون`, `${restorePayload.data.transactions.length} حركات`,
    `${restorePayload.data.invoices.length} فواتير`, `${restorePayload.data.documents.length} ملفات`,
  ].join(' · ') : ''

  return (
    <div className="page-content">
      <div className="settings-simple-shell">
        <nav className="settings-tabs-bar settings-tabs-bar-three" aria-label="أقسام الإعدادات">
          <button
            type="button"
            className={`settings-tab-btn ${activeTab === 'appearance' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('appearance')}
          >
            <Palette size={15} />
            <span>المظهر والتخصيص</span>
          </button>
          <button
            type="button"
            className={`settings-tab-btn ${activeTab === 'invoices' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('invoices')}
          >
            <Printer size={15} />
            <span>الفواتير والطباعة</span>
          </button>
          <button
            type="button"
            className={`settings-tab-btn ${activeTab === 'backup' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('backup')}
          >
            <Download size={15} />
            <span>النسخ الاحتياطي</span>
          </button>
        </nav>

        {saveMessage && <div className="success-banner" role="status"><Check size={16} />{saveMessage}</div>}
        {error && <div className="form-error settings-error" role="alert">{error}</div>}

        {activeTab === 'appearance' && (
          <div className="settings-panel-stack">
            <Panel title="المظهر والتخصيص" description="تُحفظ التفضيلات داخل خزنتك المشفّرة وتطبّق فوراً دون اتصال.">
              <form className="form-stack" onSubmit={savePreferences}>
                <div className="settings-profile-card settings-profile-card-clean">
                  <div className="profile-avatar-editor">
                    <button
                      type="button"
                      className="profile-avatar-large profile-avatar-btn"
                      onClick={() => avatarInputRef.current?.click()}
                      aria-label="تغيير صورة البروفايل"
                      title="اضغط لتغيير صورة البروفايل"
                    >
                      {profileAvatar ? (
                        <img src={profileAvatar} alt={displayName || session.username} className="profile-avatar-img" />
                      ) : (
                        <span>{(displayName || session.data.profile.displayName || 'س').trim().slice(0, 1)}</span>
                      )}
                      <span className="profile-avatar-cam" aria-hidden="true"><Camera size={13} /></span>
                    </button>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(event) => {
                        void handleAvatarPick(event.target.files)
                        event.target.value = ''
                      }}
                    />
                  </div>
                  <div className="settings-profile-meta">
                    <strong>{displayName.trim() || session.data.profile.displayName}</strong>
                    <small dir="ltr">@{session.username}</small>
                    {profilePhone.trim() && <small dir="ltr">{profilePhone.trim()}</small>}
                  </div>
                  {profileAvatar && (
                    <button
                      type="button"
                      className="profile-avatar-remove"
                      onClick={() => void handleAvatarRemove()}
                      title="إزالة الصورة"
                      aria-label="إزالة صورة البروفايل"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                <div className="form-grid-two">
                  <Field label="الاسم">
                    <input className="form-input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} placeholder="اسمك الكامل" />
                  </Field>
                  <Field label="رقم الهاتف (اختياري)">
                    <input className="form-input numeric-input" type="tel" dir="ltr" value={profilePhone} onChange={(event) => setProfilePhone(event.target.value)} maxLength={24} placeholder="7xxxxxxxx" />
                  </Field>
                </div>

                <Field label="العملة الافتراضية للحسابات الجديدة" hint="لا يغيّر عملات الحسابات الحالية.">
                  <select className="form-input" value={currency} onChange={(event) => setCurrency(event.target.value)}>
                    {CURRENCY_OPTIONS.map((option) => <option value={option.code} key={option.code}>{option.name} · {option.code}</option>)}
                  </select>
                </Field>

                <div className="settings-choice-row">
                  <div>
                    <strong>مظهر التطبيق</strong>
                    <small>{themePreference === 'auto' ? 'تلقائي حسب النظام' : themePreference === 'dark' ? 'الوضع الليلي' : 'الوضع النهاري'}</small>
                  </div>
                  <div className="theme-segment" role="group" aria-label="اختيار مظهر التطبيق">
                    <button
                      type="button"
                      className={themePreference === 'light' ? 'theme-segment-active' : ''}
                      onClick={() => void applyThemeImmediately('light')}
                    >
                      <Sun size={14} /> نهار
                    </button>
                    <button
                      type="button"
                      className={themePreference === 'dark' ? 'theme-segment-active' : ''}
                      onClick={() => void applyThemeImmediately('dark')}
                    >
                      <Moon size={14} /> ليل
                    </button>
                    <button
                      type="button"
                      className={themePreference === 'auto' ? 'theme-segment-active' : ''}
                      onClick={() => void applyThemeImmediately('auto')}
                    >
                      تلقائي
                    </button>
                  </div>
                </div>

                <fieldset className="account-color-field">
                  <legend><Palette size={14} style={{ display: 'inline', verticalAlign: 'middle', marginInlineEnd: 4 }} />لون التطبيق</legend>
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

                <Field label="حجم الخط">
                  <select className="form-input" value={fontScale} onChange={(event) => setFontScale(event.target.value as FontScale)}>
                    <option value="small">مدمج (صغير)</option>
                    <option value="normal">قياسي (موصى به)</option>
                    <option value="large">مريح للعين (كبير)</option>
                  </select>
                </Field>

                <Field label="تصنيفات المدخلات" hint="افصل التصنيفات بفاصلة.">
                  <textarea className="form-input form-textarea" rows={2} value={incomeCategories} onChange={(event) => setIncomeCategories(event.target.value)} />
                </Field>
                <Field label="تصنيفات المخرجات" hint="يمكنك تخصيصها في أي وقت.">
                  <textarea className="form-input form-textarea" rows={2} value={expenseCategories} onChange={(event) => setExpenseCategories(event.target.value)} />
                </Field>

                <Button type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ التخصيص'}</Button>
              </form>
            </Panel>
          </div>
        )}

        {activeTab === 'invoices' && (
          <div className="settings-panel-stack">
            <Panel title="الفواتير والهوية والطباعة" description="اضبط بادئة الترقيم، اللون الافتراضي، بيانات المؤسسة، وحجم الورقة في مكان واحد.">
              <form className="form-stack" onSubmit={saveInvoiceAndBranding}>
                <div className="form-grid-two">
                  <Field label="بادئة رقم الفاتورة" hint="من 1 إلى 8 أحرف لاتينية أو أرقام (مثال: SND).">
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
                <div className="settings-divider" style={{ marginBlock: 4 }} />
                <div className="form-grid-two">
                  <Field label="اسم المؤسسة أو النشاط">
                    <input className="form-input" value={orgName} onChange={(event) => setOrgName(event.target.value)} placeholder="مثال: مؤسسة سند للتجارة" maxLength={80} />
                  </Field>
                  <Field label="رقم الهاتف للترويسة">
                    <input className="form-input" dir="ltr" value={orgPhone} onChange={(event) => setOrgPhone(event.target.value)} placeholder="+967 ..." maxLength={40} />
                  </Field>
                </div>
                <div className="form-grid-two">
                  <Field label="العنوان">
                    <input className="form-input" value={orgAddress} onChange={(event) => setOrgAddress(event.target.value)} placeholder="المدينة · الشارع" maxLength={100} />
                  </Field>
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
                <Button type="submit" disabled={saving}>
                  <Printer size={16} /> {saving ? 'جارٍ الحفظ...' : 'حفظ إعدادات الفواتير والطباعة'}
                </Button>
              </form>
            </Panel>
          </div>
        )}

        {activeTab === 'backup' && (
          <div className="settings-panel-stack">
            <Panel title="النسخ الاحتياطي والاستعادة" description="ملف مشفّر بكلمة مرور مستقلة ومحمي ببصمة SHA-256.">
              <form className="form-stack" onSubmit={createBackup}>
                <div className="form-grid-two">
                  <Field label="كلمة مرور النسخة">
                    <input className="form-input" type="password" value={backupPassword} onChange={(event) => setBackupPassword(event.target.value)} required minLength={8} autoComplete="new-password" />
                  </Field>
                  <Field label="تأكيد كلمة المرور">
                    <input className="form-input" type="password" value={backupConfirm} onChange={(event) => setBackupConfirm(event.target.value)} required minLength={8} autoComplete="new-password" />
                  </Field>
                </div>
                <div className="backup-includes">
                  <ShieldCheck size={17} />
                  <span><strong>نسخة كاملة ومشفّرة (.sind)</strong><small>الأشخاص، الحسابات، الحركات، الديون، الفواتير، الملاحظات، والمرفقات.</small></span>
                </div>
                <Button type="submit" disabled={backupBusy}><Download size={16} />{backupBusy ? 'جارٍ إعداد النسخة...' : 'إنشاء وتنزيل نسخة احتياطية'}</Button>
              </form>
              <div className="settings-divider" style={{ marginBlock: 14 }} />
              <form className="form-stack" onSubmit={inspectRestore}>
                <Field label="استعادة من ملف نسخة (.sind)">
                  <input className="form-input file-input" type="file" accept=".sind,.json,application/vnd.sind.backup+json" onChange={(event) => { setRestoreFile(event.target.files?.[0] ?? null); setRestorePayload(null) }} />
                </Field>
                {restoreFile && <div className="selected-file-card"><Upload size={16} /><span>{restoreFile.name}</span><small>{formatFileSize(restoreFile.size)}</small></div>}
                <Field label="كلمة مرور النسخة">
                  <input className="form-input" type="password" value={backupPassword} onChange={(event) => setBackupPassword(event.target.value)} placeholder="كلمة المرور التي أنشأت بها النسخة" autoComplete="current-password" />
                </Field>
                <Button type="submit" variant="outline" disabled={backupBusy || !restoreFile}><ShieldCheck size={16} />{backupBusy ? 'جارٍ الفحص...' : 'فحص النسخة'}</Button>
              </form>
              {restorePayload && (
                <div className="restore-preview" style={{ marginTop: 12 }}>
                  <div className="restore-preview-title"><Check size={16} /><strong>نسخة سليمة وجاهزة</strong></div>
                  <p>الحساب: {restorePayload.displayName} · أُنشئت {formatDate(restorePayload.createdAt)}</p>
                  <small>{restoreCounts}</small>
                  <Button variant="danger" onClick={() => setRestoreConfirmOpen(true)}>استعادة هذه النسخة</Button>
                </div>
              )}
            </Panel>

            <Panel title="مساحة التخزين وتثبيت التطبيق">
              <div className="storage-summary">
                <span className="storage-summary-icon"><Database size={18} /></span>
                <div>
                  <strong>{formatFileSize(storageBytes)}</strong>
                  <small>تقدير حجم البيانات قبل التشفير (تعمل 100% أوفلاين).</small>
                </div>
              </div>
              <div className="storage-counts">
                <span>{session.data.accounts.length} حسابات ومحافظ</span>
                <span>{session.data.transactions.length} حركة</span>
                <span>{session.data.documents.length} مستندات</span>
                <span>{session.data.notes.length} ملاحظات</span>
              </div>
              <div style={{ marginTop: 12 }}>
                <PWAInstallControl canInstall={canInstall} onInstall={onInstall} />
              </div>
            </Panel>

            {onSafeReset && (
              <Panel title="تصفير البيانات والبدء من الصفر" description="يحذف جميع العمليات والديون والفواتير والأشخاص ويعيد رصيد الحسابات إلى صفر.">
                <div className="danger-reset-row">
                  <small>يمكنك أولاً تنزيل نسخة احتياطية مشفّرة، أو التصفير مباشرة للبدء بحساب فارغ تماماً.</small>
                  <Button variant="danger" onClick={() => setResetConfirmOpen(true)}>
                    <RotateCcw size={16} /> تصفير شامل للبيانات
                  </Button>
                </div>
              </Panel>
            )}
          </div>
        )}
      </div>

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
      {resetConfirmOpen && onSafeReset && (
        <div className="confirm-overlay" role="presentation">
          <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="reset-dialog-title">
            <span className="confirm-icon-danger"><RotateCcw size={20} /></span>
            <h2 id="reset-dialog-title">تصفير جميع البيانات؟</h2>
            <p>سيُعاد التطبيق لحالته الفارغة المصفّرة دون أي عمليات أو ديون أو فواتير سابقة، مع بقاء إعدادات المظهر وحساب الدخول.</p>
            <Field label="كلمة مرور نسخة احتياطية قبل التصفير (اختياري)" hint="اتركه فارغاً إذا كنت لا ترغب بتنزيل نسخة قبل التصفير.">
              <input
                className="form-input"
                type="password"
                value={resetBackupPassword}
                onChange={(event) => setResetBackupPassword(event.target.value)}
                placeholder="8 أحرف على الأقل إن رغبت بحفظ نسخة"
                autoComplete="new-password"
              />
            </Field>
            <div className="modal-actions">
              <Button variant="outline" onClick={() => { setResetConfirmOpen(false); setResetBackupPassword('') }}>إلغاء</Button>
              <Button
                variant="danger"
                disabled={resetBusy || (resetBackupPassword.length > 0 && resetBackupPassword.length < 8)}
                onClick={() => {
                  setResetBusy(true)
                  setError('')
                  void onSafeReset(resetBackupPassword || undefined)
                    .then(() => {
                      setResetConfirmOpen(false)
                      setResetBackupPassword('')
                    })
                    .catch((caught) => setError(caught instanceof Error ? caught.message : 'تعذر تصفير البيانات.'))
                    .finally(() => setResetBusy(false))
                }}
              >
                {resetBusy ? 'جارٍ التصفير...' : 'تأكيد التصفير'}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
