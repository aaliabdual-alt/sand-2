'use client'

import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import {
  DuoAccounts,
  DuoBackup,
  DuoBatch,
  DuoBot,
  DuoCategories,
  DuoDebts,
  DuoDocuments,
  DuoExpense,
  DuoIncome,
  DuoInvoices,
  DuoMoon,
  DuoNewDebt,
  DuoNewInvoice,
  DuoNotes,
  DuoPeople,
  DuoRates,
  DuoReports,
  DuoStatement,
  DuoSun,
  DuoTables,
  DuoTransfer,
  DuoWallets,
} from '../duotone-icons'
import type { QuickCreateKind, ViewId } from '../view-types'

interface ServiceTileItem {
  id: string
  label: string
  icon: ReactNode
  onClick: () => void
}

export function ServicesPage({
  theme = 'light',
  onThemeToggle,
  onNavigate,
  onQuickCreate,
  onOpenStatement,
}: {
  theme?: 'light' | 'dark'
  onThemeToggle?: () => void
  onNavigate: (view: ViewId) => void
  onQuickCreate: (kind: QuickCreateKind) => void
  onOpenStatement: () => void
}) {
  const tiles: ServiceTileItem[] = [
    { id: 'income', label: 'دخل', icon: <DuoIncome size={34} />, onClick: () => onQuickCreate('transaction') },
    { id: 'expense', label: 'مصروف', icon: <DuoExpense size={34} />, onClick: () => onQuickCreate('transaction') },
    { id: 'transfer', label: 'تحويل', icon: <DuoTransfer size={34} />, onClick: () => onQuickCreate('transfer') },

    { id: 'accounts', label: 'الحسابات', icon: <DuoAccounts size={34} />, onClick: () => onNavigate('accounts') },
    { id: 'wallets', label: 'المحافظ', icon: <DuoWallets size={34} />, onClick: () => onNavigate('accounts') },
    { id: 'debts', label: 'الديون', icon: <DuoDebts size={34} />, onClick: () => onNavigate('debts') },

    { id: 'invoices', label: 'الفواتير', icon: <DuoInvoices size={34} />, onClick: () => onNavigate('invoices') },
    { id: 'statement', label: 'كشف حساب', icon: <DuoStatement size={34} />, onClick: onOpenStatement },
    { id: 'notes', label: 'الملاحظات', icon: <DuoNotes size={34} />, onClick: () => onNavigate('notes') },

    { id: 'new-debt', label: 'دين جديد', icon: <DuoNewDebt size={34} />, onClick: () => onQuickCreate('debt') },
    { id: 'new-invoice', label: 'فاتورة جديدة', icon: <DuoNewInvoice size={34} />, onClick: () => onQuickCreate('invoice') },
    { id: 'batch', label: 'تسجيل متعدد', icon: <DuoBatch size={34} />, onClick: () => onNavigate('batch') },

    { id: 'reports', label: 'التقارير', icon: <DuoReports size={34} />, onClick: () => onNavigate('reports') },
    { id: 'backup', label: 'نسخة احتياطية', icon: <DuoBackup size={34} />, onClick: () => onNavigate('settings') },
    { id: 'people', label: 'الأشخاص', icon: <DuoPeople size={34} />, onClick: () => onNavigate('people') },

    { id: 'assistant', label: 'المساعد الذكي', icon: <DuoBot size={34} />, onClick: () => onNavigate('assistant') },
    { id: 'tables', label: 'الجداول', icon: <DuoTables size={34} />, onClick: () => onNavigate('tables') },
    { id: 'documents', label: 'المستندات', icon: <DuoDocuments size={34} />, onClick: () => onNavigate('documents') },

    { id: 'categories', label: 'التصنيفات', icon: <DuoCategories size={32} />, onClick: () => onNavigate('settings') },
    { id: 'rates', label: 'العملات', icon: <DuoRates size={32} />, onClick: () => onNavigate('settings') },
  ]

  return (
    <div className="page-content fintech-page services-page">
      <header className="fintech-page-header">
        <h1>كافة الخدمات</h1>
        <div className="fintech-header-circles">
          {onThemeToggle && (
            <button
              type="button"
              className="fintech-circle-action"
              onClick={onThemeToggle}
              aria-label={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
              title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {theme === 'dark' ? <DuoSun size={21} /> : <DuoMoon size={21} />}
            </button>
          )}
          <button
            type="button"
            className="fintech-circle-action"
            onClick={() => onNavigate('assistant')}
            aria-label="المساعد الذكي أوفلاين"
            title="المساعد الذكي"
          >
            <DuoBot size={21} />
          </button>
          <button
            type="button"
            className="fintech-circle-action fintech-circle-action-primary"
            onClick={() => onQuickCreate('batch')}
            aria-label="تسجيل متعدد سريع"
            title="تسجيل متعدد"
          >
            <Plus size={19} strokeWidth={2.5} />
          </button>
        </div>
      </header>

      <section className="services-tile-grid" aria-label="كافة الخدمات والأقسام">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className="fintech-service-tile"
            onClick={tile.onClick}
          >
            <span className="fintech-tile-icon" aria-hidden="true">
              {tile.icon}
            </span>
            <span className="fintech-tile-label">{tile.label}</span>
          </button>
        ))}
      </section>
    </div>
  )
}
