'use client'

import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import {
  DuoBatch,
  DuoBot,
  DuoInvoices,
  DuoMoon,
  DuoPrinter,
  DuoReports,
  DuoSearch,
  DuoStatement,
  DuoSun,
} from '../duotone-icons'
import type { DocumentFile, Invoice, VaultData } from '@/lib/sind/types'
import { DateRangeInvoiceModal } from '../date-range-invoice-modal'
import type { ViewId } from '../view-types'

export function ReportsHubPage({
  data,
  theme = 'light',
  onThemeToggle,
  onNavigate,
  onOpenSearch,
  onSaveInvoice,
  onSaveDocument,
  onNotify,
}: {
  data: VaultData
  theme?: 'light' | 'dark'
  onThemeToggle?: () => void
  onNavigate: (view: ViewId) => void
  onOpenSearch: () => void
  onSaveInvoice: (invoice: Invoice) => Promise<void>
  onSaveDocument?: (file: DocumentFile) => Promise<void>
  onNotify?: (message: string) => void
}) {
  const [rangeModalOpen, setRangeModalOpen] = useState(false)

  const rows = [
    {
      id: 'transactions',
      title: 'آخر العمليات',
      subtitle: `${data.transactions.filter((t) => t.status !== 'reversed').length} حركة مالية مسجلة`,
      icon: <DuoStatement size={28} />,
      onClick: () => onNavigate('transactions'),
    },
    {
      id: 'statement-pdf',
      title: 'كشف حساب',
      subtitle: 'لفترة تختارها، مع تصدير PDF ملون',
      icon: <DuoInvoices size={28} />,
      onClick: () => setRangeModalOpen(true),
    },
    {
      id: 'invoices',
      title: 'الفواتير والسندات',
      subtitle: `${data.invoices.length} فاتورة وسند قبض وصرف`,
      icon: <DuoPrinter size={28} />,
      onClick: () => onNavigate('invoices'),
    },
    {
      id: 'analytics',
      title: 'التقارير المالية',
      subtitle: 'الدخل والمصروف والصافي والرسوم البيانية',
      icon: <DuoReports size={28} />,
      onClick: () => onNavigate('analytics'),
    },
    {
      id: 'batch',
      title: 'التسجيل المتعدد والجرد',
      subtitle: 'جرد وتصفية فورية وتعديل وحذف العمليات',
      icon: <DuoBatch size={28} />,
      onClick: () => onNavigate('batch'),
    },
    {
      id: 'search',
      title: 'بحث مخصص',
      subtitle: 'بالاسم أو البيان أو رقم السند',
      icon: <DuoSearch size={26} />,
      onClick: onOpenSearch,
    },
    {
      id: 'assistant',
      title: 'المساعد الذكي أوفلاين',
      subtitle: 'استخراج كشف حساب أي شخص بسرعة',
      icon: <DuoBot size={28} />,
      onClick: () => onNavigate('assistant'),
    },
  ]

  return (
    <div className="page-content fintech-page reports-hub-page">
      <header className="fintech-page-header">
        <h1>التقارير</h1>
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
            onClick={onOpenSearch}
            aria-label="بحث مخصص"
            title="بحث مخصص"
          >
            <DuoSearch size={20} />
          </button>
        </div>
      </header>

      <section className="fintech-menu-list" aria-label="قائمة التقارير والكشوفات">
        {rows.map((row) => (
          <button
            key={row.id}
            type="button"
            className="fintech-menu-row"
            onClick={row.onClick}
          >
            <span className="fintech-menu-icon" aria-hidden="true">
              {row.icon}
            </span>
            <span className="fintech-menu-copy">
              <strong>{row.title}</strong>
              {row.subtitle && <small>{row.subtitle}</small>}
            </span>
            <ChevronLeft size={19} className="fintech-menu-chevron" aria-hidden="true" />
          </button>
        ))}
      </section>

      <DateRangeInvoiceModal
        open={rangeModalOpen}
        onClose={() => setRangeModalOpen(false)}
        data={data}
        onSaveInvoice={onSaveInvoice}
        onSaveDocument={onSaveDocument}
        onNotify={onNotify}
      />
    </div>
  )
}
