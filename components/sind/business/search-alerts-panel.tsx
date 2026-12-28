'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeft, Bell, Download, Info, Search } from 'lucide-react'
import {
  buildBusinessAlerts,
  searchBusinessVault,
  type BusinessSearchEntity,
} from '@/lib/sind/business-search'
import type { BusinessVaultData } from '@/lib/sind/business-types'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { formatDate, formatMoney } from '@/lib/sind/calculations'
import { Button, EmptyState } from '../ui'

const ENTITY_OPTIONS: { id: BusinessSearchEntity | 'all'; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'item', label: 'الأصناف' },
  { id: 'party', label: 'العملاء والموردين' },
  { id: 'invoice', label: 'الفواتير' },
  { id: 'voucher', label: 'السندات' },
  { id: 'warehouse', label: 'المستودعات' },
  { id: 'cashbox', label: 'الصناديق' },
  { id: 'draft', label: 'المسودات' },
]

export function SearchAlertsPanel({
  data,
  onNavigate,
  onNotify,
}: {
  data: BusinessVaultData
  onNavigate: (view: 'inventory' | 'parties' | 'sales' | 'purchases' | 'vouchers' | 'warehouses' | 'cashboxes' | 'settings') => void
  onNotify: (message: string) => void
}) {
  const [query, setQuery] = useState('')
  const [entityFilter, setEntityFilter] = useState<BusinessSearchEntity | 'all'>('all')

  const nf = data.settings.numberFormat
  const alerts = useMemo(() => buildBusinessAlerts(data, localToday()), [data])
  const results = useMemo(
    () => searchBusinessVault(data, query, entityFilter),
    [data, query, entityFilter],
  )

  const criticalCount = alerts.filter((a) => a.severity === 'critical').length
  const warningCount = alerts.filter((a) => a.severity === 'warning').length

  function exportAlertsExcel() {
    const rows = alerts.map((a) => ({
      الأولوية: a.severity === 'critical' ? 'عاجل' : a.severity === 'warning' ? 'تحذير' : 'تذكير',
      التصنيف: a.category,
      العنوان: a.title,
      التفاصيل: a.detail,
    }))
    exportExcel(`sanad-alerts-${localToday()}`, 'التنبيهات الذكية', rows)
    onNotify('تم تصدير قائمة التنبيهات إلى Excel.')
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Alert Summary Strip */}
      <div className="grid grid-cols-2 gap-3">
        <div
          className="rounded-2xl border p-3.5 flex items-center justify-between gap-2"
          style={{
            background: 'var(--color-brand-soft)',
            borderColor: 'color-mix(in srgb, var(--color-brand) 25%, var(--border))',
          }}
        >
          <div>
            <span className="block text-xs font-extrabold" style={{ color: 'var(--color-brand)' }}>تنبيهات عاجلة</span>
            <strong className="block text-2xl font-black tabular-nums mt-0.5" style={{ color: 'var(--color-brand)' }}>
              {criticalCount}
            </strong>
          </div>
          <span
            className="grid h-10 w-10 place-items-center rounded-full"
            style={{ background: 'var(--color-brand)', color: '#ffffff' }}
          >
            <AlertTriangle size={18} />
          </span>
        </div>

        <div
          className="rounded-2xl border p-3.5 flex items-center justify-between gap-2"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--border)',
            boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
          }}
        >
          <div>
            <span className="block text-xs font-extrabold" style={{ color: 'var(--muted)' }}>تحذيرات ومتابعة</span>
            <strong className="block text-2xl font-black tabular-nums mt-0.5" style={{ color: 'var(--ink)' }}>
              {warningCount}
            </strong>
          </div>
          <span
            className="grid h-10 w-10 place-items-center rounded-full"
            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
          >
            <Bell size={18} />
          </span>
        </div>
      </div>

      {/* Global Offline Search */}
      <section
        className="rounded-2xl border p-4 flex flex-col gap-3"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
      >
        <div className="relative">
          <Search
            size={18}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--muted)' }}
          />
          <input
            className="form-input pr-10"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في كل شيء: صنف، باركود، عميل، مورد، رقم فاتورة، سند، مستودع..."
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {ENTITY_OPTIONS.map((opt) => {
            const active = entityFilter === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEntityFilter(opt.id)}
                className="shrink-0 min-h-[36px] rounded-full border px-3.5 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                style={{
                  borderColor: active ? 'var(--color-brand)' : 'var(--border)',
                  background: active ? 'var(--color-brand)' : 'var(--surface-soft)',
                  color: active ? '#ffffff' : 'var(--ink)',
                }}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        {query.trim() && (
          results.length === 0 ? (
            <p className="text-xs text-center py-6 m-0" style={{ color: 'var(--muted)' }}>
              لا توجد نتائج مطابقة لعبارة «{query.trim()}».
            </p>
          ) : (
            <div className="flex flex-col divide-y max-h-[380px] overflow-y-auto" style={{ borderColor: 'var(--border)' }}>
              {results.map((r) => (
                <button
                  key={`${r.entity}-${r.id}`}
                  type="button"
                  onClick={() => onNavigate(r.targetView)}
                  className="py-3 px-1 flex items-center justify-between gap-3 text-right cursor-pointer bg-transparent border-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                      style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                    >
                      <Search size={15} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm font-black truncate" style={{ color: 'var(--ink)' }}>{r.title}</strong>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                        >
                          {r.entityLabel}
                        </span>
                      </div>
                      <span className="block text-xs mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                        {r.detail}{r.date ? ` · ${formatDate(r.date)}` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {r.amount !== undefined && r.currency && (
                      <strong className="text-xs" style={{ color: 'var(--ink)' }}>{formatMoney(r.amount, r.currency, nf)}</strong>
                    )}
                    <ArrowLeft size={15} style={{ color: 'var(--muted)' }} />
                  </div>
                </button>
              ))}
            </div>
          )
        )}
      </section>

      {/* Smart Offline Alerts */}
      <section
        className="rounded-2xl border p-4 flex flex-col gap-3"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black m-0 flex items-center gap-2">
              <Bell size={18} style={{ color: 'var(--color-brand)' }} />
              التنبيهات الذكية ({alerts.length})
            </h2>
            <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>
              {criticalCount} عاجل · {warningCount} تحذير · تُحسب محلياً لحظياً دون إنترنت.
            </p>
          </div>
          {alerts.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={exportAlertsExcel}>
              <Download size={14} /> Excel
            </Button>
          )}
        </div>

        {alerts.length === 0 ? (
          <EmptyState
            title="كل شيء على ما يرام"
            description="لا توجد تنبيهات مخزون أو صلاحية أو ائتمان أو نسخ احتياطي حالياً."
            icon={<Bell size={24} />}
          />
        ) : (
          <div className="flex flex-col gap-2.5">
            {alerts.map((alert) => {
              const Icon = alert.severity === 'info' ? Info : AlertTriangle
              const accentColor =
                alert.severity === 'critical'
                  ? 'var(--color-danger)'
                  : alert.severity === 'warning'
                    ? 'var(--color-brand)'
                    : 'var(--muted)'
              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onNavigate(alert.targetView)}
                  className="rounded-2xl border p-3.5 text-right flex items-center justify-between gap-3 cursor-pointer"
                  style={{
                    borderColor: alert.severity === 'critical' ? 'var(--color-danger)' : alert.severity === 'warning' ? 'color-mix(in srgb, var(--color-brand) 35%, var(--border))' : 'var(--border)',
                    background: alert.severity === 'info' ? 'var(--surface-soft)' : 'var(--color-brand-soft)',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
                      style={{ background: 'var(--surface)', color: accentColor }}
                    >
                      <Icon size={17} />
                    </span>
                    <div className="min-w-0">
                      <strong className="block text-sm font-black" style={{ color: 'var(--ink)' }}>{alert.title}</strong>
                      <span className="block text-xs mt-0.5" style={{ color: 'var(--muted)' }}>{alert.detail}</span>
                    </div>
                  </div>
                  <ArrowLeft size={16} className="shrink-0" style={{ color: accentColor }} />
                </button>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
