'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  Camera,
  Check,
  ChevronLeft,
  LogOut,
  MessageCircle,
  Moon,
  Phone,
  Settings2,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react'
import {
  DuoAccounts,
  DuoBackup,
  DuoBatch,
  DuoBell,
  DuoDebts,
  DuoNotes,
  DuoPalette,
  DuoPrinter,
} from '../duotone-icons'
import type { AccountSession, VaultData } from '@/lib/sind/types'
import { imageFileToAvatarDataUrl } from '@/lib/sind/browser'
import { buildTelUrl, buildWhatsAppUrl } from '@/lib/sind/phone'
import { normalizeAppTheme } from '@/lib/sind/colors'
import { SANAD_LOGO_NAVY, sanadLogoForTheme } from '@/lib/sind/branding'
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
  onOpenThemePicker,
  onOpenAccountSwitcher,
  onLock,
  onNotify,
}: {
  session: AccountSession
  onCommit: (mutate: (draft: VaultData) => void) => Promise<void>
  onNavigate: (view: ViewId) => void
  onOpenSettingsTab?: (tab: SettingsTab) => void
  onOpenThemePicker?: () => void
  onOpenAccountSwitcher?: () => void
  onLock: () => void
  onNotify?: (message: string) => void
}) {
  const { data } = session
  const [devModalOpen, setDevModalOpen] = useState(false)
  const [copiedPhone, setCopiedPhone] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const activeAppTheme = normalizeAppTheme(data.settings.accentTheme)
  const heroLogoSrc = sanadLogoForTheme(activeAppTheme)
  const isDark = data.settings.theme === 'dark'

  useEffect(() => {
    if (!devModalOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDevModalOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [devModalOpen])

  const initials =
    data.profile.displayName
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
      label: 'المظهر والثيم',
      icon: <DuoPalette size={24} />,
      onClick: () => (onOpenThemePicker ? onOpenThemePicker() : onOpenSettingsTab ? onOpenSettingsTab('appearance') : onNavigate('settings')),
    },
    {
      id: 'invoices-settings',
      label: 'الفواتير والطباعة',
      icon: <DuoPrinter size={24} />,
      onClick: () => (onOpenSettingsTab ? onOpenSettingsTab('invoices') : onNavigate('settings')),
    },
    {
      id: 'reminders',
      label: 'الإشعارات والتذكيرات',
      icon: <DuoBell size={24} />,
      onClick: () => onNavigate('reminders'),
    },
    {
      id: 'accounts',
      label: 'الحسابات والمحافظ',
      icon: <DuoAccounts size={24} />,
      onClick: () => onNavigate('accounts'),
    },
    {
      id: 'batch',
      label: 'التسجيل المتعدد والجرد',
      icon: <DuoBatch size={24} />,
      onClick: () => onNavigate('batch'),
    },
    {
      id: 'people',
      label: 'الأشخاص والعملاء',
      icon: <DuoDebts size={24} />,
      onClick: () => onNavigate('people'),
    },
    {
      id: 'notes',
      label: 'الملاحظات المالية',
      icon: <DuoNotes size={24} />,
      onClick: () => onNavigate('notes'),
    },
    {
      id: 'backup',
      label: 'النسخ الاحتياطي والاستعادة',
      icon: <DuoBackup size={24} />,
      onClick: () => (onOpenSettingsTab ? onOpenSettingsTab('backup') : onNavigate('settings')),
    },
    ...(onOpenAccountSwitcher
      ? [
          {
            id: 'account-switcher',
            label: 'إدارة والتبديل بين الحسابات (شخصي / تجاري)',
            icon: <ArrowLeftRight size={21} strokeWidth={1.9} className="profile-lucide-icon" />,
            onClick: onOpenAccountSwitcher,
          },
        ]
      : []),
    {
      id: 'general-settings',
      label: 'الإعدادات العامة',
      icon: <Settings2 size={21} strokeWidth={1.9} className="profile-lucide-icon" />,
      onClick: () => (onOpenSettingsTab ? onOpenSettingsTab('appearance') : onNavigate('settings')),
    },
  ]

  const devWaMsg = `مرحباً ${DEVELOPER_NAME}، أتواصل معك بخصوص تطبيق سند`
  const totalRecords = data.transactions.length + data.debts.length + data.invoices.length
  const lastBackupMs = data.settings.lastBackupAt ? Date.parse(data.settings.lastBackupAt) : 0
  const daysSinceBackup = lastBackupMs > 0 ? Math.floor((Date.now() - lastBackupMs) / 86_400_000) : null
  const needsBackupReminder = totalRecords > 0 && (daysSinceBackup === null || daysSinceBackup >= 7)

  return (
    <div className={`profile-v3-page is-theme-${activeAppTheme}`}>
      {/* Full-bleed curved top hero banner matching attached Profile screenshots */}
      <section className="profile-v3-hero">
        <div className="profile-v3-hero-pattern" aria-hidden="true" />
        <div className="profile-v3-topbar">
          <button
            type="button"
            className="profile-v3-icon-btn"
            onClick={() => void toggleLightDark()}
            aria-label={isDark ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
            title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
          >
            {isDark ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <h1>الملف</h1>
          <img src={heroLogoSrc} alt="سند" className="profile-v3-brand-logo" />
        </div>

        <div className="profile-v3-hero-body">
          <button
            type="button"
            className="profile-v3-avatar-wrap"
            onClick={() => avatarInputRef.current?.click()}
            aria-label="تغيير صورة البروفايل"
            title="اضغط لتغيير صورة البروفايل"
          >
            <span className="profile-v3-avatar">
              {data.profile.avatar ? (
                <img src={data.profile.avatar} alt={data.profile.displayName} />
              ) : (
                <span>{initials}</span>
              )}
            </span>
            <span className="profile-v3-avatar-cam" aria-hidden="true">
              <Camera size={14} />
            </span>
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

          <div className="profile-v3-identity">
            <span className="profile-v3-welcome">مرحباً</span>
            <strong className="profile-v3-name">{data.profile.displayName}</strong>
            <div className="profile-v3-meta-row">
              <div className="profile-v3-meta-col">
                <small>اسم المستخدم</small>
                <strong dir="ltr">@{data.profile.username}</strong>
              </div>
              {data.profile.phone && (
                <>
                  <span className="profile-v3-meta-sep" aria-hidden="true" />
                  <div className="profile-v3-meta-col">
                    <small>الرقم</small>
                    <strong dir="ltr">{data.profile.phone}</strong>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Stacked rounded pill menu cards matching attached Profile screenshots */}
      <div className="profile-v3-body">
        {needsBackupReminder && (
          <button
            type="button"
            className="profile-backup-tip"
            onClick={() => (onOpenSettingsTab ? onOpenSettingsTab('backup') : onNavigate('settings'))}
          >
            <span className="profile-backup-tip-icon" aria-hidden="true">
              <ShieldCheck size={20} />
            </span>
            <span className="profile-backup-tip-copy">
              <strong>تذكير بالنسخ الاحتياطي المحلي</strong>
              <small>
                {daysSinceBackup === null
                  ? 'بياناتك محفوظة محلياً فقط — أنشئ أول نسخة مشفّرة لحمايتها.'
                  : `مرّ ${daysSinceBackup} يوم منذ آخر نسخة احتياطية — احفظ نسخة جديدة الآن.`}
              </small>
            </span>
            <ChevronLeft size={18} className="profile-v3-pill-chevron" aria-hidden="true" />
          </button>
        )}
        <div className="profile-v3-pills" role="list">
          {menuRows.map((row) => (
            <button
              key={row.id}
              type="button"
              role="listitem"
              className="profile-v3-pill-row"
              onClick={row.onClick}
            >
              <span className="profile-v3-pill-icon" aria-hidden="true">{row.icon}</span>
              <span className="profile-v3-pill-label">{row.label}</span>
              <ChevronLeft size={18} className="profile-v3-pill-chevron" aria-hidden="true" />
            </button>
          ))}
        </div>

        {/* Standalone Developer card row matching attached Profile screenshots */}
        <button
          type="button"
          className="profile-v3-dev-trigger"
          onClick={() => setDevModalOpen(true)}
        >
          <span className="profile-v3-dev-trigger-badge" aria-hidden="true">
            <img src={SANAD_LOGO_NAVY} alt="" />
          </span>
          <span className="profile-v3-dev-trigger-copy">
            <strong>عن المطور</strong>
            <small>{DEVELOPER_NAME}</small>
          </span>
          <ChevronLeft size={18} className="profile-v3-pill-chevron" aria-hidden="true" />
        </button>

        <button type="button" className="profile-v3-logout" onClick={onLock}>
          <LogOut size={17} />
          <span>قفل الحساب وتسجيل الخروج</span>
        </button>
      </div>

      {/* Centered Developer Card Modal matching attached WA0054 (Crimson) & WA0051 (Navy) */}
      {devModalOpen && (
        <div
          className="dev-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="عن المطور"
          onClick={() => setDevModalOpen(false)}
        >
          <div
            className={`dev-modal-card is-theme-${activeAppTheme}`}
            dir="rtl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="dev-modal-curve-head">
              <div className="dev-modal-curve-pattern" aria-hidden="true" />
              <button
                type="button"
                className="dev-modal-close"
                onClick={() => setDevModalOpen(false)}
                aria-label="إغلاق"
              >
                <X size={19} strokeWidth={2.4} />
              </button>
              <svg className="dev-modal-arc" viewBox="0 0 360 54" preserveAspectRatio="none" aria-hidden="true">
                {activeAppTheme === 'navy' ? (
                  <>
                    <path d="M0 10 Q180 56 360 10 L360 54 L0 54 Z" fill="#c8102e" />
                    <path d="M0 15 Q180 61 360 15 L360 54 L0 54 Z" fill="var(--surface)" />
                  </>
                ) : (
                  <>
                    <path d="M0 12 Q180 56 360 12 L360 54 L0 54 Z" fill="rgba(130, 8, 28, .18)" />
                    <path d="M0 14 Q180 58 360 14 L360 54 L0 54 Z" fill="var(--surface)" />
                  </>
                )}
              </svg>
            </div>

            <div className="dev-modal-avatar-wrap">
              <span className="dev-modal-avatar-ring">
                <img src={SANAD_LOGO_NAVY} alt="سند" />
              </span>
            </div>

            <div className="dev-modal-content">
              <h3>{DEVELOPER_NAME}</h3>
              <strong className="dev-modal-role">{DEVELOPER_ROLE}</strong>
              <p>
                مبرمج ومطور تطبيقات وحلول رقمية متكاملة. أعمل على بناء أنظمة عملية وسريعة لإدارة الحسابات والديون والفواتير بدقة وواجهة عربية مريحة تعمل حتى بدون إنترنت.
              </p>

              <button
                type="button"
                className="dev-modal-phone-box"
                onClick={() => void copyPhone()}
                title="اضغط لنسخ الرقم"
              >
                <span>{copiedPhone ? 'تم نسخ الرقم' : 'رقم التواصل المباشر'}</span>
                <strong dir="ltr">
                  {copiedPhone && <Check size={16} />}
                  {DEVELOPER_PHONE}
                </strong>
              </button>

              <div className="dev-modal-actions">
                <a className="dev-modal-circle-action is-call" href={buildTelUrl(DEVELOPER_PHONE)}>
                  <span className="dev-modal-circle-btn" aria-hidden="true">
                    <Phone size={24} fill="currentColor" strokeWidth={1.6} />
                  </span>
                  <small>اتصال</small>
                </a>
                <a
                  className="dev-modal-circle-action is-wa"
                  href={buildWhatsAppUrl(DEVELOPER_PHONE, devWaMsg)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="dev-modal-circle-btn" aria-hidden="true">
                    <MessageCircle size={25} strokeWidth={2.2} />
                  </span>
                  <small>واتساب</small>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
