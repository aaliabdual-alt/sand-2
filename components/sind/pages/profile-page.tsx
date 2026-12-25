'use client'

import { useRef, useState } from 'react'
import {
  Camera,
  Check,
  ChevronLeft,
  Copy,
  LogOut,
  MessageCircle,
  MessageSquare,
  Phone,
} from 'lucide-react'
import {
  DuoAccounts,
  DuoBackup,
  DuoBatch,
  DuoBell,
  DuoDebts,
  DuoMoon,
  DuoNotes,
  DuoPalette,
  DuoPrinter,
  DuoSun,
} from '../duotone-icons'
import type { AccountSession, VaultData } from '@/lib/sind/types'
import { imageFileToAvatarDataUrl } from '@/lib/sind/browser'
import { buildSmsUrl, buildTelUrl, buildWhatsAppUrl } from '@/lib/sind/phone'
import type { ViewId } from '../view-types'
import type { SettingsTab } from './settings-page'

const DEVELOPER_NAME = 'محمد نايف فرحان'
const DEVELOPER_ROLE = 'مبرمج ومطور تطبيقات'
const DEVELOPER_PHONE = '773562476'

export function ProfilePage({
  session,
  onCommit,
  onNavigate,
  onOpenSettingsTab,
  onLock,
  onNotify,
}: {
  session: AccountSession
  onCommit: (mutate: (draft: VaultData) => void) => Promise<void>
  onNavigate: (view: ViewId) => void
  onOpenSettingsTab?: (tab: SettingsTab) => void
  onLock: () => void
  onNotify?: (message: string) => void
}) {
  const { data } = session
  const [copiedPhone, setCopiedPhone] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const activeAccountsCount = data.accounts.filter((a) => !a.archived).length

  const initials = data.profile.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join(' ') || 'س'

  async function handleAvatarChange(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    try {
      const dataUrl = await imageFileToAvatarDataUrl(file)
      await onCommit((draft) => {
        draft.profile.avatar = dataUrl
      })
      onNotify?.('تم تحديث صورة البروفايل بنجاح.')
    } catch (caught) {
      onNotify?.(caught instanceof Error ? caught.message : 'تعذر تحميل الصورة.')
    }
  }

  async function toggleLightDark() {
    const next = data.settings.theme === 'dark' ? 'light' : 'dark'
    await onCommit((draft) => {
      draft.settings.themePreference = next
      draft.settings.theme = next
    })
    onNotify?.(next === 'dark' ? 'تم تفعيل الوضع الليلي.' : 'تم تفعيل الوضع النهاري.')
  }

  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(DEVELOPER_PHONE)
      setCopiedPhone(true)
      onNotify?.(`تم نسخ رقم المطور: ${DEVELOPER_PHONE}`)
      window.setTimeout(() => setCopiedPhone(false), 1800)
    } catch {
      onNotify?.(`رقم المطور: ${DEVELOPER_PHONE}`)
    }
  }

  const menuRows = [
    {
      id: 'customization',
      label: 'المظهر والتخصيص',
      subtitle: 'الألوان، العملة، تنسيق الأرقام، والخط',
      icon: <DuoPalette size={26} />,
      onClick: () => (onOpenSettingsTab ? onOpenSettingsTab('appearance') : onNavigate('settings')),
    },
    {
      id: 'invoices-settings',
      label: 'الفواتير والطباعة',
      subtitle: 'الشعار، الختم، البادئة، ومقاس الورق',
      icon: <DuoPrinter size={26} />,
      onClick: () => (onOpenSettingsTab ? onOpenSettingsTab('invoices') : onNavigate('settings')),
    },
    {
      id: 'reminders',
      label: 'الإشعارات والتذكيرات',
      subtitle: 'تخصيص التنبيهات وإرسال تذكير واتساب أو رسالة',
      icon: <DuoBell size={26} />,
      onClick: () => onNavigate('reminders'),
    },
    {
      id: 'accounts',
      label: 'الحسابات والمحافظ',
      subtitle: `${activeAccountsCount} حساب نشط`,
      icon: <DuoAccounts size={26} />,
      onClick: () => onNavigate('accounts'),
    },
    {
      id: 'batch',
      label: 'التسجيل المتعدد والجرد',
      icon: <DuoBatch size={26} />,
      onClick: () => onNavigate('batch'),
    },
    {
      id: 'people',
      label: 'الأشخاص والعملاء',
      icon: <DuoDebts size={26} />,
      onClick: () => onNavigate('people'),
    },
    {
      id: 'notes',
      label: 'الملاحظات المالية',
      icon: <DuoNotes size={26} />,
      onClick: () => onNavigate('notes'),
    },
    {
      id: 'backup',
      label: 'النسخ الاحتياطي والاستعادة',
      icon: <DuoBackup size={26} />,
      onClick: () => (onOpenSettingsTab ? onOpenSettingsTab('backup') : onNavigate('settings')),
    },
  ]

  const devWaMsg = `مرحباً ${DEVELOPER_NAME}، أتواصل معك بخصوص تطبيق سند`

  return (
    <div className="page-content fintech-page profile-page">
      <header className="fintech-page-header">
        <h1>الملف</h1>
        <div className="fintech-header-circles">
          <button
            type="button"
            className="fintech-circle-action"
            onClick={() => void toggleLightDark()}
            aria-label={data.settings.theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
            title={data.settings.theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
          >
            {data.settings.theme === 'dark' ? <DuoSun size={21} /> : <DuoMoon size={21} />}
          </button>
        </div>
      </header>

      {/* Hero Card — displays changeable avatar and only the user's info */}
      <section className="profile-v2-hero">
        <button
          type="button"
          className="profile-v2-avatar profile-v2-avatar-btn"
          onClick={() => avatarInputRef.current?.click()}
          aria-label="تغيير صورة البروفايل"
          title="اضغط لتغيير صورة البروفايل"
        >
          {data.profile.avatar ? (
            <img src={data.profile.avatar} alt={data.profile.displayName} className="profile-avatar-img" />
          ) : (
            <span>{initials}</span>
          )}
          <span className="profile-v2-avatar-cam" aria-hidden="true"><Camera size={14} /></span>
        </button>
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(event) => {
            void handleAvatarChange(event.target.files)
            event.target.value = ''
          }}
        />
        <h2 className="profile-v2-name">{data.profile.displayName}</h2>
        <div className="profile-v2-pill-row profile-v2-pill-row-solo">
          <div className="profile-v2-crimson-pill">
            <div className="profile-v2-pill-col">
              <span>اسم المستخدم</span>
              <strong dir="ltr">@{data.profile.username}</strong>
            </div>
            {data.profile.phone && (
              <>
                <span className="profile-v2-pill-divider" aria-hidden="true" />
                <div className="profile-v2-pill-col">
                  <span>رقم الهاتف</span>
                  <strong dir="ltr">{data.profile.phone}</strong>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Grouped white card list matching Screenshot 2 */}
      <section className="profile-group-section" aria-label="دفتري">
        <span className="profile-section-label">دفتري</span>
        <div className="fintech-grouped-card">
          {menuRows.map((row) => (
            <button
              key={row.id}
              type="button"
              className="fintech-grouped-row"
              onClick={row.onClick}
            >
              <span className="fintech-dark-icon-badge" aria-hidden="true">{row.icon}</span>
              <span className="fintech-menu-copy">
                <strong>{row.label}</strong>
                {row.subtitle && <small>{row.subtitle}</small>}
              </span>
              <ChevronLeft size={18} className="fintech-menu-chevron" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      {/* Default Currency Pills matching Screenshot 2 */}
      <section className="profile-group-section" aria-label="العملة الافتراضية">
        <span className="profile-section-label">العملة الافتراضية</span>
        <div className="tx-pill-group">
          {([
            ['YER', 'ريال يمني'],
            ['SAR', 'ريال سعودي'],
            ['USD', 'دولار أمريكي'],
          ] as const).map(([code, label]) => (
            <button
              key={code}
              type="button"
              className={`tx-pill-btn ${data.settings.defaultCurrency === code ? 'is-active' : ''}`}
              onClick={() => void onCommit((draft) => {
                draft.settings.defaultCurrency = code
              }).then(() => onNotify?.(`تم تعيين العملة الافتراضية: ${label}`))}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Polished Developer Card */}
      <section className="profile-group-section" aria-label="عن المطور">
        <span className="profile-section-label">عن المطور</span>
        <article className="fintech-dev-card fintech-dev-card-v2">
          <div className="fintech-dev-head">
            <span className="fintech-dev-avatar" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="46" height="46" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="32" cy="23" r="11" fill="#ffffff" />
                <path d="M12 54c0-11 9-18 20-18s20 7 20 18" fill="#ffffff" fillOpacity="0.96" />
                <path d="M21 21c1-8 6-12 11-12 5.5 0 10.5 4 11 12-3-2.2-6.5-3.2-11-3.2S24 18.8 21 21Z" fill="#181a1f" fillOpacity="0.32" />
                <rect x="20" y="45" width="24" height="12" rx="3" fill="#181a1f" />
                <circle cx="32" cy="51" r="1.8" fill="#fecdd3" />
              </svg>
            </span>
            <div className="fintech-dev-title">
              <h3>{DEVELOPER_NAME}</h3>
              <strong>{DEVELOPER_ROLE}</strong>
            </div>
          </div>
          <p className="fintech-dev-bio">
            مبرمج ومطور تطبيقات وحلول رقمية متكاملة. أعمل على بناء أنظمة عملية وسريعة لإدارة الحسابات والديون والفواتير بدقة وواجهة عربية مريحة تعمل حتى بدون إنترنت.
          </p>
          <div className="fintech-dev-phone-row">
            <span className="fintech-dev-phone-label">رقم التواصل المباشر</span>
            <strong dir="ltr" className="fintech-dev-phone">{DEVELOPER_PHONE}</strong>
          </div>
          <div className="fintech-dev-actions fintech-dev-actions-grid">
            <a className="fintech-dev-btn fintech-dev-btn-call" href={buildTelUrl(DEVELOPER_PHONE)}>
              <Phone size={15} />
              <span>اتصال</span>
            </a>
            <a
              className="fintech-dev-btn fintech-dev-btn-wa"
              href={buildWhatsAppUrl(DEVELOPER_PHONE, devWaMsg)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={15} />
              <span>واتساب</span>
            </a>
            <a className="fintech-dev-btn fintech-dev-btn-sms" href={buildSmsUrl(DEVELOPER_PHONE, devWaMsg)}>
              <MessageSquare size={15} />
              <span>رسالة</span>
            </a>
            <button type="button" className="fintech-dev-btn" onClick={() => void copyPhone()}>
              {copiedPhone ? <Check size={15} /> : <Copy size={15} />}
              <span>{copiedPhone ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>
        </article>
      </section>

      <section className="profile-group-section">
        <button type="button" className="profile-logout-button" onClick={onLock}>
          <LogOut size={18} />
          <span>قفل الحساب وتسجيل الخروج</span>
        </button>
      </section>
    </div>
  )
}
