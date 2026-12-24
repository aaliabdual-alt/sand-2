'use client'

import { useState } from 'react'
import {
  Check,
  ChevronLeft,
  Copy,
  LogOut,
  MessageCircle,
  Phone,
  Settings,
} from 'lucide-react'
import {
  DuoAccounts,
  DuoBackup,
  DuoBatch,
  DuoDebts,
  DuoDeveloper,
  DuoMoon,
  DuoNotes,
  DuoPalette,
  DuoSecurity,
  DuoSun,
} from '../duotone-icons'
import type { AccountSession, VaultData } from '@/lib/sind/types'
import { ThemePickerModal, type ThemePreference } from '../theme-picker-modal'
import type { ViewId } from '../view-types'

const DEVELOPER_PHONE = '773562476'

const CURRENCY_LABELS: Record<string, string> = {
  YER: 'ريال يمني',
  SAR: 'ريال سعودي',
  USD: 'دولار أمريكي',
  AED: 'درهم إماراتي',
  EUR: 'يورو',
}

const PREF_LABELS: Record<ThemePreference, string> = {
  light: 'نهار',
  dark: 'ليل',
  auto: 'أوتوماتيك',
}

export function ProfilePage({
  session,
  onCommit,
  onNavigate,
  onLock,
  onNotify,
}: {
  session: AccountSession
  onCommit: (mutate: (draft: VaultData) => void) => Promise<void>
  onNavigate: (view: ViewId) => void
  onLock: () => void
  onNotify?: (message: string) => void
}) {
  const { data } = session
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const [copiedPhone, setCopiedPhone] = useState(false)

  const themePreference: ThemePreference = data.settings.themePreference ?? data.settings.theme
  const activeAccountsCount = data.accounts.filter((a) => !a.archived).length

  const initials = data.profile.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join(' ') || 'س'

  async function applyThemePreference(next: ThemePreference) {
    const resolvedTheme =
      next === 'auto'
        ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : next
    await onCommit((draft) => {
      draft.settings.themePreference = next
      draft.settings.theme = resolvedTheme
    })
    onNotify?.(`تم تطبيق المظهر: ${PREF_LABELS[next]}.`)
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
      id: 'theme',
      label: 'المظهر',
      subtitle: PREF_LABELS[themePreference],
      icon: data.settings.theme === 'dark' ? <DuoMoon size={26} /> : <DuoSun size={26} />,
      onClick: () => setThemePickerOpen(true),
    },
    {
      id: 'customization',
      label: 'التخصيص والألوان والإعدادات',
      subtitle: 'تخصيص الاسم والعملة وألوان التطبيق',
      icon: <DuoPalette size={26} />,
      onClick: () => onNavigate('settings'),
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
      label: 'الملاحظات والتذكيرات',
      icon: <DuoNotes size={26} />,
      onClick: () => onNavigate('notes'),
    },
    {
      id: 'backup',
      label: 'النسخ الاحتياطي والاستعادة',
      icon: <DuoBackup size={26} />,
      onClick: () => onNavigate('settings'),
    },
    {
      id: 'security',
      label: 'الخصوصية والأمان',
      icon: <DuoSecurity size={26} />,
      onClick: () => onNavigate('settings'),
    },
  ]

  return (
    <div className="page-content fintech-page profile-page">
      {/* Header matching new style with quick dark/light toggle */}
      <header className="fintech-page-header">
        <h1>الملف</h1>
        <div className="fintech-header-circles">
          <button
            type="button"
            className="fintech-circle-action"
            onClick={() => setThemePickerOpen(true)}
            aria-label="اختيار المظهر"
            title="المظهر"
          >
            {data.settings.theme === 'dark' ? <DuoSun size={21} /> : <DuoMoon size={21} />}
          </button>
        </div>
      </header>

      {/* Hero Card matching attached Profile Screenshot (centered avatar, name, crimson pill + dark square settings trigger) */}
      <section className="profile-v2-hero">
        <div className="profile-v2-avatar" aria-hidden="true">
          <span>{initials}</span>
        </div>
        <h2 className="profile-v2-name">{data.profile.displayName}</h2>
        <div className="profile-v2-pill-row">
          <div className="profile-v2-crimson-pill">
            <div className="profile-v2-pill-col">
              <span>العملة الافتراضية</span>
              <strong>{CURRENCY_LABELS[data.settings.defaultCurrency] ?? data.settings.defaultCurrency}</strong>
            </div>
            <span className="profile-v2-pill-divider" aria-hidden="true" />
            <div className="profile-v2-pill-col">
              <span>الحسابات النشطة</span>
              <strong>{activeAccountsCount}</strong>
            </div>
          </div>
          <button
            type="button"
            className="profile-v2-settings-tile"
            onClick={() => onNavigate('settings')}
            aria-label="الإعدادات والتخصيص"
            title="الإعدادات والتخصيص"
          >
            <Settings size={24} strokeWidth={2} />
          </button>
        </div>
      </section>

      {/* Individual rounded stacked menu rows with dark charcoal icon badges matching attached Profile Screenshot */}
      <section className="fintech-menu-list" aria-label="قائمة الملف والإعدادات">
        {menuRows.map((row) => (
          <button
            key={row.id}
            type="button"
            className="fintech-menu-row"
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
      </section>

      {/* About Developer Card */}
      <section className="profile-group-section" aria-label="عن المطور">
        <span className="profile-section-label">عن المطور</span>
        <article className="fintech-dev-card">
          <div className="fintech-dev-head">
            <span className="fintech-dark-icon-badge fintech-dark-icon-badge-lg" aria-hidden="true">
              <DuoDeveloper size={28} />
            </span>
            <div className="fintech-dev-title">
              <h3>محمد نايف فرحان</h3>
              <strong>مبرمج ومطور</strong>
            </div>
          </div>
          <p className="fintech-dev-bio">
            مبرمج ومطور تطبيقات وحلول رقمية متكاملة، أعمل على تصميم وبناء تطبيقات عملية وسريعة تسهّل إدارة الحسابات والأعمال اليومية بدقة وأمان وواجهة عربية سلسة تعمل حتى بدون إنترنت.
          </p>
          <div className="fintech-dev-phone-row">
            <span className="fintech-dev-phone-label">رقم التواصل:</span>
            <strong dir="ltr" className="fintech-dev-phone">{DEVELOPER_PHONE}</strong>
          </div>
          <div className="fintech-dev-actions">
            <a className="fintech-dev-btn fintech-dev-btn-call" href={`tel:${DEVELOPER_PHONE}`}>
              <Phone size={15} />
              <span>اتصال</span>
            </a>
            <button type="button" className="fintech-dev-btn" onClick={() => void copyPhone()}>
              {copiedPhone ? <Check size={15} /> : <Copy size={15} />}
              <span>{copiedPhone ? 'تم النسخ' : 'نسخ الرقم'}</span>
            </button>
            <a
              className="fintech-dev-btn fintech-dev-btn-wa"
              href={`https://wa.me/967${DEVELOPER_PHONE}?text=${encodeURIComponent('مرحباً محمد، أتواصل معك بخصوص تطبيق سند')}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={15} />
              <span>واتساب</span>
            </a>
          </div>
        </article>
      </section>

      <section className="profile-group-section">
        <button type="button" className="profile-logout-button" onClick={onLock}>
          <LogOut size={18} />
          <span>قفل الحساب وتسجيل الخروج</span>
        </button>
      </section>

      <ThemePickerModal
        open={themePickerOpen}
        value={themePreference}
        onClose={() => setThemePickerOpen(false)}
        onApply={applyThemePreference}
      />
    </div>
  )
}
