'use client'

import {
  Activity,
  ArrowLeftRight,
  BadgeDollarSign,
  BarChart3,
  BellRing,
  Bot,
  Briefcase,
  ChevronRight,
  FileText,
  FolderArchive,
  Home,
  Landmark,
  Layers,
  List,
  LockKeyhole,
  LogOut,
  Mic,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  PlusCircle,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  TableProperties,
  User,
  Users,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { DuoBell, DuoMoon, DuoSearch, DuoSun } from './duotone-icons'
import type { ViewId } from './view-types'
import { BrandMark, IconButton } from './ui'

export const navigationItems: { id: ViewId; label: string; icon: ReactNode; group: string }[] = [
  { id: 'home', label: 'الرئيسية', icon: <Home size={18} />, group: 'الأقسام الرئيسية' },
  { id: 'services', label: 'الخدمات', icon: <Briefcase size={18} />, group: 'الأقسام الرئيسية' },
  { id: 'reports', label: 'التقارير', icon: <List size={18} />, group: 'الأقسام الرئيسية' },
  { id: 'profile', label: 'الملف', icon: <User size={18} />, group: 'الأقسام الرئيسية' },
  { id: 'assistant', label: 'المساعد الذكي', icon: <Bot size={18} />, group: 'الأموال والحسابات' },
  { id: 'accounts', label: 'الحسابات والمحافظ', icon: <Landmark size={18} />, group: 'الأموال والحسابات' },
  { id: 'batch', label: 'التسجيل المتعدد والجرد', icon: <Layers size={18} />, group: 'الأموال والحسابات' },
  { id: 'transactions', label: 'الحركات المالية', icon: <Activity size={18} />, group: 'الأموال والحسابات' },
  { id: 'debts', label: 'الديون والسداد', icon: <BadgeDollarSign size={18} />, group: 'الأموال والحسابات' },
  { id: 'people', label: 'الأشخاص والحسابات', icon: <Users size={18} />, group: 'الأموال والحسابات' },
  { id: 'invoices', label: 'الفواتير والسندات', icon: <FileText size={18} />, group: 'المستندات والتحليل' },
  { id: 'analytics', label: 'التحليلات البيانية', icon: <BarChart3 size={18} />, group: 'المستندات والتحليل' },
  { id: 'tables', label: 'الجداول المخصصة', icon: <TableProperties size={18} />, group: 'المستندات والتحليل' },
  { id: 'notes', label: 'الملاحظات المالية', icon: <NotebookPen size={18} />, group: 'المستندات والتحليل' },
  { id: 'documents', label: 'الملفات والمستندات', icon: <FolderArchive size={18} />, group: 'المستندات والتحليل' },
  { id: 'reminders', label: 'المواعيد والتنبيهات', icon: <BellRing size={18} />, group: 'النظام والأمان' },
  { id: 'settings', label: 'الإعدادات والأمان', icon: <Settings size={18} />, group: 'النظام والأمان' },
]

export function Sidebar({
  active,
  displayName,
  username,
  overdueCount,
  onNavigate,
  onLock,
  onOpenAccountSwitcher,
  collapsed,
  onToggleCollapsed,
}: {
  active: ViewId
  displayName: string
  username: string
  overdueCount: number
  onNavigate: (view: ViewId) => void
  onLock: () => void
  onOpenAccountSwitcher?: () => void
  collapsed: boolean
  onToggleCollapsed: () => void
}) {
  const groups = Array.from(new Set(navigationItems.map((item) => item.group)))
  return (
    <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''}`} aria-label="التنقل الرئيسي">
      <div className="sidebar-top">
        <button className="brand-lockup sidebar-brand" type="button" onClick={() => onNavigate('home')} aria-label="سند، الرئيسية">
          <BrandMark />
          {!collapsed && <span className="brand-name">سند</span>}
        </button>
        <IconButton label={collapsed ? 'توسيع القائمة' : 'طي القائمة'} onClick={onToggleCollapsed} className="sidebar-collapse">
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </IconButton>
      </div>

      <div className="sidebar-account">
        <div className="profile-avatar">{displayName.trim().slice(0, 1) || 'س'}</div>
        {!collapsed && (
          <div className="sidebar-account-copy">
            <strong>{displayName}</strong>
            <span dir="auto">@{username}</span>
          </div>
        )}
      </div>

      <nav className="sidebar-nav">
        {groups.map((group) => (
          <div className="nav-group" key={group}>
            {!collapsed && <span className="nav-group-label">{group}</span>}
            {navigationItems
              .filter((item) => item.group === group)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${active === item.id ? 'nav-item-active' : ''}`}
                  aria-current={active === item.id ? 'page' : undefined}
                  title={collapsed ? item.label : undefined}
                  onClick={() => onNavigate(item.id)}
                >
                  <span className="nav-item-icon">{item.icon}</span>
                  {!collapsed && <span>{item.label}</span>}
                  {item.id === 'debts' && overdueCount > 0 && <span className="nav-count">{overdueCount}</span>}
                </button>
              ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="offline-chip" title="تخزين محلي مشفّر دون اتصال">
          <ShieldCheck size={15} />
          {!collapsed && <span>خزنة محلية مشفّرة</span>}
        </div>
        {onOpenAccountSwitcher && (
          <button className="nav-item" type="button" onClick={onOpenAccountSwitcher} title={collapsed ? 'تبديل وإدارة الحسابات' : undefined}>
            <span className="nav-item-icon"><ArrowLeftRight size={18} /></span>
            {!collapsed && <span>تبديل الحسابات (تجاري / شخصي)</span>}
          </button>
        )}
        <button className="nav-item logout-item" type="button" onClick={onLock} title={collapsed ? 'قفل الحساب' : undefined}>
          <span className="nav-item-icon"><LogOut size={18} /></span>
          {!collapsed && <span>قفل الحساب</span>}
        </button>
      </div>
    </aside>
  )
}

export function Topbar({
  title,
  theme,
  query,
  onQueryChange,
  onOpenAdvancedSearch,
  onOpenAssistant,
  onOpenVoice,
  onThemeToggle,
  onCreate,
  onNotificationClick,
  onBackHome,
  hasPin,
  onQuickPinLock,
  overdueCount,
  hideOnMobileHub,
}: {
  title: string
  theme: 'light' | 'dark'
  query: string
  onQueryChange: (value: string) => void
  onOpenAdvancedSearch: () => void
  onOpenAssistant: () => void
  onOpenVoice?: () => void
  onThemeToggle: () => void
  onCreate: () => void
  onNotificationClick: () => void
  onBackHome?: () => void
  hasPin?: boolean
  onQuickPinLock?: () => void
  overdueCount: number
  hideOnMobileHub?: boolean
}) {
  return (
    <>
      {/* New clean mobile subpage header (replaces old crowded mobile topbar) */}
      {!hideOnMobileHub && (
        <header className="fintech-mobile-topbar">
          <div className="fintech-mobile-topbar-start">
            {onBackHome && (
              <button
                type="button"
                className="fintech-icon-square"
                onClick={onBackHome}
                aria-label="العودة إلى الرئيسية"
                title="الرئيسية"
              >
                <ChevronRight size={20} strokeWidth={2.2} />
              </button>
            )}
            <strong className="fintech-mobile-topbar-title">{title}</strong>
          </div>
          <div className="fintech-home-header-actions">
            <button
              type="button"
              className="fintech-icon-square"
              onClick={onThemeToggle}
              aria-label={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
              title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {theme === 'dark' ? <DuoSun size={21} /> : <DuoMoon size={21} />}
            </button>
            {onOpenVoice && (
              <button
                type="button"
                className="fintech-icon-square"
                onClick={onOpenVoice}
                aria-label="التسجيل بالصوت بدون نت"
                title="تسجيل بالصوت"
              >
                <Mic size={19} />
              </button>
            )}
            <button
              type="button"
              className="fintech-icon-square"
              onClick={onOpenAdvancedSearch}
              aria-label="البحث الشامل"
              title="بحث شامل"
            >
              <DuoSearch size={20} />
            </button>
            <button
              type="button"
              className="fintech-icon-square fintech-icon-square-bell"
              onClick={onNotificationClick}
              aria-label={`التنبيهات${overdueCount ? `، ${overdueCount} متأخرة` : ''}`}
              title="التنبيهات"
            >
              <DuoBell size={21} />
              {overdueCount > 0 && <span className="fintech-bell-badge">{overdueCount}</span>}
            </button>
          </div>
        </header>
      )}

      {/* Desktop topbar only */}
      <header className="topbar topbar-desktop-only">
        <div className="topbar-title">
          <span className="eyebrow">مساحتك المالية</span>
          <strong>{title}</strong>
        </div>
        <div className="global-search-group">
          <label className="global-search">
            <span className="sr-only">بحث شامل</span>
            <Search size={16} className="search-symbol-icon" />
            <input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="ابحث عن شخص، مبلغ، فاتورة..."
            />
            <kbd>⌘ K</kbd>
          </label>
          <IconButton label="بحث متقدم ومفصل" onClick={onOpenAdvancedSearch}>
            <SlidersHorizontal size={17} />
          </IconButton>
        </div>
        <div className="topbar-actions">
          {onOpenVoice && (
            <button className="button button-secondary topbar-add" type="button" onClick={onOpenVoice} title="التسجيل بالصوت (بدون نت)">
              <Mic size={16} /> <span>تسجيل صوتي</span>
            </button>
          )}
          <button className="button button-secondary topbar-add" type="button" onClick={onOpenAssistant} title="المساعد الذكي أوفلاين">
            <Bot size={16} /> <span>المساعد الذكي</span>
          </button>
          <button className="button button-primary topbar-add" type="button" onClick={onCreate}>
            <PlusCircle size={17} /> <span>إضافة جديدة</span>
          </button>
          {hasPin && onQuickPinLock && (
            <IconButton label="قفل سريع بالرمز (PIN)" onClick={onQuickPinLock}>
              <LockKeyhole size={18} />
            </IconButton>
          )}
          <IconButton label={theme === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'} onClick={onThemeToggle}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </IconButton>
          <button
            className="notification-button"
            type="button"
            onClick={onNotificationClick}
            aria-label={`المواعيد والتنبيهات${overdueCount ? `، ${overdueCount} متأخرة` : ''}`}
          >
            <BellRing size={18} />
            {overdueCount > 0 && <span className="notification-dot">{overdueCount}</span>}
          </button>
        </div>
      </header>
    </>
  )
}

export function MobileNavigation({
  active,
  onNavigate,
  onOpenQuickCreate,
}: {
  active: ViewId
  onNavigate: (view: ViewId) => void
  onOpenQuickCreate: () => void
}) {
  const isServicesActive =
    active === 'services' ||
    active === 'accounts' ||
    active === 'debts' ||
    active === 'batch' ||
    active === 'invoices' ||
    active === 'people' ||
    active === 'notes' ||
    active === 'tables' ||
    active === 'documents' ||
    active === 'assistant'
  const isReportsActive = active === 'reports' || active === 'analytics' || active === 'transactions'
  const isProfileActive = active === 'profile' || active === 'settings' || active === 'reminders'

  return (
    <nav className="mobile-dock" aria-label="التنقل السفلي">
      <button
        type="button"
        className={`mobile-dock-item ${active === 'home' ? 'active' : ''}`}
        onClick={() => onNavigate('home')}
        aria-current={active === 'home' ? 'page' : undefined}
      >
        <Home size={22} strokeWidth={active === 'home' ? 2.4 : 2} />
        <span>الرئيسية</span>
      </button>

      <button
        type="button"
        className={`mobile-dock-item ${isServicesActive ? 'active' : ''}`}
        onClick={() => onNavigate('services')}
        aria-current={active === 'services' ? 'page' : undefined}
      >
        <Briefcase size={22} strokeWidth={isServicesActive ? 2.4 : 2} />
        <span>الخدمات</span>
      </button>

      <div className="mobile-dock-fab-slot">
        <button
          type="button"
          className="mobile-dock-fab"
          onClick={onOpenQuickCreate}
          aria-label="إضافة عملية جديدة"
        >
          <Plus size={25} strokeWidth={2.5} />
        </button>
      </div>

      <button
        type="button"
        className={`mobile-dock-item ${isReportsActive ? 'active' : ''}`}
        onClick={() => onNavigate('reports')}
        aria-current={active === 'reports' ? 'page' : undefined}
      >
        <List size={22} strokeWidth={isReportsActive ? 2.4 : 2} />
        <span>التقارير</span>
      </button>

      <button
        type="button"
        className={`mobile-dock-item ${isProfileActive ? 'active' : ''}`}
        onClick={() => onNavigate('profile')}
        aria-current={active === 'profile' ? 'page' : undefined}
      >
        <User size={22} strokeWidth={isProfileActive ? 2.4 : 2} />
        <span>الملف</span>
      </button>
    </nav>
  )
}
