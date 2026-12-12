'use client'

import { useState } from 'react'
import {
  Activity, BadgeDollarSign, BarChart3, BellRing, Bot, FileText, FolderArchive,
  Landmark, Layers, LayoutGrid, LockKeyhole, LogOut, Moon, MoreHorizontal, NotebookPen,
  PanelLeftClose, PanelLeftOpen, PlusCircle, Search, Settings, ShieldCheck,
  SlidersHorizontal, Sun, TableProperties, Users,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { ViewId } from './view-types'
import { BrandMark, IconButton } from './ui'

export const navigationItems: { id: ViewId; label: string; icon: ReactNode; group: string }[] = [
  { id: 'home', label: 'الرئيسية', icon: <LayoutGrid size={18} />, group: 'نظرة عامة' },
  { id: 'assistant', label: 'المساعد الذكي', icon: <Bot size={18} />, group: 'نظرة عامة' },
  { id: 'accounts', label: 'الحسابات والمحافظ', icon: <Landmark size={18} />, group: 'الأموال والحسابات' },
  { id: 'batch', label: 'التسجيل المتعدد والجرد', icon: <Layers size={18} />, group: 'الأموال والحسابات' },
  { id: 'transactions', label: 'الحركات المالية', icon: <Activity size={18} />, group: 'الأموال والحسابات' },
  { id: 'debts', label: 'الديون والسداد', icon: <BadgeDollarSign size={18} />, group: 'الأموال والحسابات' },
  { id: 'people', label: 'الأشخاص والحسابات', icon: <Users size={18} />, group: 'الأموال والحسابات' },
  { id: 'invoices', label: 'الفواتير والسندات', icon: <FileText size={18} />, group: 'المستندات والتقارير' },
  { id: 'reports', label: 'التقارير والتحليل', icon: <BarChart3 size={18} />, group: 'المستندات والتقارير' },
  { id: 'tables', label: 'الجداول المخصصة', icon: <TableProperties size={18} />, group: 'المستندات والتقارير' },
  { id: 'notes', label: 'الملاحظات المالية', icon: <NotebookPen size={18} />, group: 'المستندات والتقارير' },
  { id: 'documents', label: 'الملفات والمستندات', icon: <FolderArchive size={18} />, group: 'المستندات والتقارير' },
  { id: 'reminders', label: 'المواعيد والتنبيهات', icon: <BellRing size={18} />, group: 'المتابعة والنظام' },
  { id: 'settings', label: 'الإعدادات والأمان', icon: <Settings size={18} />, group: 'المتابعة والنظام' },
]

export function Sidebar({
  active,
  displayName,
  username,
  overdueCount,
  onNavigate,
  onLock,
  collapsed,
  onToggleCollapsed,
}: {
  active: ViewId
  displayName: string
  username: string
  overdueCount: number
  onNavigate: (view: ViewId) => void
  onLock: () => void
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
  onThemeToggle,
  onCreate,
  onNotificationClick,
  hasPin,
  onQuickPinLock,
  overdueCount,
}: {
  title: string
  theme: 'light' | 'dark'
  query: string
  onQueryChange: (value: string) => void
  onOpenAdvancedSearch: () => void
  onOpenAssistant: () => void
  onThemeToggle: () => void
  onCreate: () => void
  onNotificationClick: () => void
  hasPin?: boolean
  onQuickPinLock?: () => void
  overdueCount: number
}) {
  return (
    <header className="topbar">
      <div className="mobile-brand brand-lockup">
        <BrandMark />
        <span className="brand-name">سند</span>
      </div>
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
  )
}

export function MobileNavigation({ active, onNavigate }: { active: ViewId; onNavigate: (view: ViewId) => void }) {
  const [openMore, setOpenMore] = useState(false)
  const mainItems: ViewId[] = ['home', 'accounts', 'transactions', 'debts']
  const moreItems: ViewId[] = ['batch', 'assistant', 'people', 'invoices', 'reports', 'reminders', 'notes', 'tables', 'documents', 'settings']
  return (
    <>
      {openMore && (
        <div className="mobile-more-menu" role="dialog" aria-label="صفحات إضافية">
          {moreItems.map((id) => {
            const item = navigationItems.find((entry) => entry.id === id)!
            return (
              <button
                type="button"
                key={id}
                className={active === id ? 'mobile-more-active' : ''}
                onClick={() => {
                  onNavigate(id)
                  setOpenMore(false)
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      )}
      <nav className="mobile-nav" aria-label="التنقل السفلي">
        {mainItems.map((id) => {
          const item = navigationItems.find((entry) => entry.id === id)!
          const shortLabel =
            id === 'transactions' ? 'الحركات' : id === 'accounts' ? 'الحسابات' : id === 'debts' ? 'الديون' : item.label
          return (
            <button
              type="button"
              key={id}
              className={active === id ? 'mobile-nav-active' : ''}
              onClick={() => {
                setOpenMore(false)
                onNavigate(id)
              }}
              aria-current={active === id ? 'page' : undefined}
            >
              {item.icon}
              <span>{shortLabel}</span>
            </button>
          )
        })}
        <button
          type="button"
          className={openMore || moreItems.includes(active) ? 'mobile-nav-active' : ''}
          onClick={() => setOpenMore((value) => !value)}
          aria-expanded={openMore}
        >
          <MoreHorizontal size={19} />
          <span>المزيد</span>
        </button>
      </nav>
    </>
  )
}
