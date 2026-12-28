'use client'

import { useMemo, useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  Coins,
  Download,
  FileText,
  Package,
  Printer,
  Share2,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react'
import { getExecutiveBusinessSnapshot, getTopSellingItems } from '@/lib/sind/business-reports'
import { sanadLogoForTheme } from '@/lib/sind/branding'
import type { BusinessVaultData } from '@/lib/sind/business-types'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { escapeHtml, printHtmlDocument, shareTextContent } from '@/lib/sind/share-print'
import { formatMoney } from '@/lib/sind/calculations'
import { normalizeAppTheme } from '@/lib/sind/colors'
import type { ThermalPrintWidth } from '@/lib/sind/types'
import { Button, Field } from '../ui'

type ReportRange = 'all' | 'today' | 'month' | 'custom'
type ReportGroup = 'finance' | 'ops'
export type ReportDetail = 'hub' | 'pnl' | 'sales' | 'purchases' | 'items' | 'parties' | 'template'

function monthStart(iso: string) {
  return `${iso.slice(0, 7)}-01`
}

export function ReportsPanel({
  data,
  onCommit,
  onNotify,
  onNavigate,
  initialDetail = 'hub',
}: {
  data: BusinessVaultData
  onCommit: (mutate: (draft: BusinessVaultData) => void) => Promise<void>
  onNotify: (message: string) => void
  onNavigate?: (target: 'inventory' | 'parties' | 'sales' | 'purchases') => void
  initialDetail?: ReportDetail
}) {
  const [group, setGroup] = useState<ReportGroup>('finance')
  const [detail, setDetail] = useState<ReportDetail>(initialDetail)
  const [range, setRange] = useState<ReportRange>('all')
  const today = localToday()
  const [customFrom, setCustomFrom] = useState(monthStart(today))
  const [customTo, setCustomTo] = useState(today)

  const activeTheme = normalizeAppTheme(data.settings.accentTheme)
  const currency = data.settings.baseCurrency
  const nf = data.settings.numberFormat

  const { dateFrom, dateTo } = useMemo(() => {
    if (range === 'today') return { dateFrom: today, dateTo: today }
    if (range === 'month') return { dateFrom: monthStart(today), dateTo: today }
    if (range === 'custom') return { dateFrom: customFrom || undefined, dateTo: customTo || undefined }
    return { dateFrom: undefined, dateTo: undefined }
  }, [range, today, customFrom, customTo])

  const snapshot = useMemo(
    () => getExecutiveBusinessSnapshot(data, dateFrom, dateTo),
    [data, dateFrom, dateTo],
  )
  const topItems = useMemo(
    () => getTopSellingItems(data, dateFrom, dateTo, 12),
    [data, dateFrom, dateTo],
  )

  function exportSummaryExcel() {
    const rows = [
      { البند: 'إجمالي المبيعات', القيمة: snapshot.pnl.grossSales, العملة: currency },
      { البند: 'مرتجعات المبيعات', القيمة: -snapshot.pnl.salesReturns, العملة: currency },
      { البند: 'صافي المبيعات', القيمة: snapshot.pnl.netSales, العملة: currency },
      { البند: 'تكلفة البضاعة المباعة', القيمة: snapshot.pnl.cogs, العملة: currency },
      { البند: 'مجمل الربح', القيمة: snapshot.pnl.grossProfit, العملة: currency },
      { البند: 'إيرادات متنوعة', القيمة: snapshot.pnl.otherIncome, العملة: currency },
      { البند: 'مصروفات تشغيلية', القيمة: snapshot.pnl.operatingExpenses, العملة: currency },
      { البند: 'صافي الربح النهائي', القيمة: snapshot.pnl.netProfit, العملة: currency },
      { البند: 'صافي المشتريات', القيمة: snapshot.purchases.netPurchases, العملة: currency },
      { البند: 'قيمة المخزون بالتكلفة', القيمة: snapshot.inventory.totalCostValue, العملة: currency },
      { البند: 'لنا عند العملاء', القيمة: snapshot.parties.totalReceivable, العملة: currency },
      { البند: 'علينا للموردين', القيمة: snapshot.parties.totalPayable, العملة: currency },
    ]
    exportExcel(`sanad-business-report-${today}`, 'التقرير المالي الشامل', rows)
    onNotify('تم تصدير التقرير المالي الشامل إلى Excel.')
  }

  async function shareSummaryReport() {
    const text = [
      `${data.profile.facilityName} — التقرير المالي`,
      `الفترة: ${dateFrom || 'البداية'} إلى ${dateTo || today}`,
      `صافي المبيعات: ${formatMoney(snapshot.pnl.netSales, currency, nf)} (${snapshot.pnl.salesCount} فاتورة)`,
      `تكلفة المبيعات: ${formatMoney(snapshot.pnl.cogs, currency, nf)}`,
      `مجمل الربح: ${formatMoney(snapshot.pnl.grossProfit, currency, nf)}`,
      `صافي الربح النهائي: ${formatMoney(snapshot.pnl.netProfit, currency, nf)}`,
      `قيمة المخزون: ${formatMoney(snapshot.inventory.totalCostValue, currency, nf)}`,
      `لنا عند العملاء: ${formatMoney(snapshot.parties.totalReceivable, currency, nf)}`,
      `علينا للموردين: ${formatMoney(snapshot.parties.totalPayable, currency, nf)}`,
    ].join('\n')
    const outcome = await shareTextContent({ title: `تقرير ${data.profile.facilityName}`, text })
    if (outcome === 'copied') onNotify('تم نسخ ملخص التقرير للمشاركة.')
    else if (outcome === 'failed') onNotify('تعذرت مشاركة التقرير حالياً.')
  }

  function printSummaryReport() {
    const facility = escapeHtml(data.profile.facilityName)
    const fromLabel = escapeHtml(dateFrom || 'البداية')
    const toLabel = escapeHtml(dateTo || today)
    const currEsc = escapeHtml(currency)
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تقرير ${facility}</title>
      <style>body{font-family:Cairo,Tahoma,sans-serif;max-width:740px;margin:0 auto;padding:24px;color:#111;font-size:13px;}
      h1{margin:0 0 4px;font-size:20px;color:#dc0a32;}table{width:100%;border-collapse:collapse;margin-top:16px;}
      th,td{border:1px solid #e5e7eb;padding:10px 12px;text-align:right;}th{background:#f8fafc;}</style></head>
      <body>
      <h1>${facility} — التقرير المالي الشامل</h1>
      <div>الفترة: ${fromLabel} إلى ${toLabel} · العملة: ${currEsc}</div>
      <table><thead><tr><th>البند</th><th>المبلغ</th></tr></thead><tbody>
        <tr><td>صافي المبيعات (${snapshot.pnl.salesCount} فاتورة)</td><td>${escapeHtml(formatMoney(snapshot.pnl.netSales, currency, nf))}</td></tr>
        <tr><td>تكلفة البضاعة المباعة</td><td>${escapeHtml(formatMoney(snapshot.pnl.cogs, currency, nf))}</td></tr>
        <tr><td>مجمل الربح</td><td><strong>${escapeHtml(formatMoney(snapshot.pnl.grossProfit, currency, nf))}</strong></td></tr>
        <tr><td>إيرادات متنوعة</td><td>${escapeHtml(formatMoney(snapshot.pnl.otherIncome, currency, nf))}</td></tr>
        <tr><td>مصروفات تشغيلية</td><td>${escapeHtml(formatMoney(snapshot.pnl.operatingExpenses, currency, nf))}</td></tr>
        <tr><td><strong>صافي الربح النهائي</strong></td><td><strong>${escapeHtml(formatMoney(snapshot.pnl.netProfit, currency, nf))}</strong></td></tr>
        <tr><td>صافي المشتريات</td><td>${escapeHtml(formatMoney(snapshot.purchases.netPurchases, currency, nf))}</td></tr>
        <tr><td>قيمة المخزون بالتكلفة</td><td>${escapeHtml(formatMoney(snapshot.inventory.totalCostValue, currency, nf))}</td></tr>
        <tr><td>لنا عند العملاء</td><td>${escapeHtml(formatMoney(snapshot.parties.totalReceivable, currency, nf))}</td></tr>
        <tr><td>علينا للموردين</td><td>${escapeHtml(formatMoney(snapshot.parties.totalPayable, currency, nf))}</td></tr>
      </tbody></table>
      </body></html>`
    const ok = printHtmlDocument(html)
    if (!ok) onNotify('تعذر فتح نافذة الطباعة.')
  }

  const financeTiles: { id: ReportDetail; label: string; subtitle: string; icon: typeof BarChart3 }[] = [
    { id: 'pnl', label: 'الأرباح والخسائر', subtitle: formatMoney(snapshot.pnl.netProfit, currency, nf), icon: TrendingUp },
    { id: 'sales', label: 'المبيعات والمرتجعات', subtitle: `${snapshot.pnl.salesCount} فاتورة`, icon: BarChart3 },
    { id: 'purchases', label: 'المشتريات', subtitle: formatMoney(snapshot.purchases.netPurchases, currency, nf), icon: ShoppingBag },
    { id: 'parties', label: 'الديون والذمم', subtitle: `${snapshot.topParties.length} جهة نشطة`, icon: Users },
    { id: 'items', label: 'الأكثر مبيعاً', subtitle: `${topItems.length} صنف`, icon: Coins },
    { id: 'template', label: 'قالب الفاتورة', subtitle: data.settings.invoice.paperSize.toUpperCase(), icon: FileText },
  ]

  const opsTiles: { id: string; label: string; subtitle: string; icon: typeof Package; action: () => void }[] = [
    { id: 'inv', label: 'تقييم المخزون', subtitle: `${snapshot.inventory.totalItems} صنف نشط`, icon: Package, action: () => onNavigate?.('inventory') },
    { id: 'tpl', label: 'تخصيص الفواتير', subtitle: `بادئة ${data.settings.invoice.prefix}`, icon: FileText, action: () => setDetail('template') },
    { id: 'excel', label: 'تصدير Excel شامل', subtitle: 'ملف محلي فوري', icon: Download, action: exportSummaryExcel },
    { id: 'print', label: 'طباعة التقرير', subtitle: 'حراري أو A4', icon: Printer, action: printSummaryReport },
    { id: 'parties-go', label: 'كشوف العملاء والموردين', subtitle: 'أرصدة وذمم', icon: Users, action: () => onNavigate?.('parties') },
    { id: 'sales-go', label: 'نقطة البيع', subtitle: 'إصدار فاتورة', icon: ShoppingBag, action: () => onNavigate?.('sales') },
  ]

  return (
    <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
      {/* Curved Brand Hero matching Top-Center Reports mockup */}
      <section className="profile-v3-hero" style={{ borderBottomLeftRadius: 26, borderBottomRightRadius: 26, paddingBottom: 18 }}>
        <div className="profile-v3-hero-pattern" aria-hidden="true" />
        <div className="profile-v3-topbar">
          <div className="flex items-center gap-2.5">
            {detail !== 'hub' ? (
              <button
                type="button"
                className="profile-v3-icon-btn"
                onClick={() => setDetail('hub')}
                aria-label="العودة للتقارير"
              >
                <ArrowRight size={20} />
              </button>
            ) : (
              <span
                className="grid h-10 w-10 place-items-center rounded-xl"
                style={{ background: 'rgba(255,255,255,0.18)', color: '#ffffff' }}
              >
                <BarChart3 size={22} />
              </span>
            )}
            <strong className="text-lg font-black text-white">
              {detail === 'hub'
                ? 'التقارير'
                : financeTiles.find((t) => t.id === detail)?.label ?? 'التقرير'}
            </strong>
          </div>
          <img src={sanadLogoForTheme(activeTheme)} alt="سند" className="profile-v3-brand-logo" />
        </div>
      </section>

      <div className="px-4 py-4 flex flex-col gap-4" style={{ maxWidth: 960, width: '100%', marginInline: 'auto' }}>
        {/* HUB VIEW — clean 2-tab pill + 2×3 white rounded tile grid */}
        {detail === 'hub' && (
          <>
            <div
              className="grid grid-cols-2 gap-1.5 rounded-2xl border p-1.5"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
              role="tablist"
            >
              {([
                { id: 'finance', label: 'التقارير المالية' },
                { id: 'ops', label: 'التصدير والقوالب' },
              ] as const).map((t) => {
                const active = group === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setGroup(t.id)}
                    className="min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold border-0 cursor-pointer transition-colors"
                    style={{
                      background: active ? 'var(--color-brand)' : 'transparent',
                      color: active ? '#ffffff' : 'var(--ink)',
                    }}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>

            {group === 'finance' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {financeTiles.map((tile) => {
                  const Icon = tile.icon
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => setDetail(tile.id)}
                      className="flex flex-col items-center justify-center gap-2 rounded-2xl border py-5 px-3 text-center cursor-pointer transition-transform active:scale-[0.98]"
                      style={{
                        background: 'var(--surface)',
                        borderColor: 'var(--border)',
                        boxShadow: '0 3px 12px rgba(15, 23, 42, .04)',
                      }}
                    >
                      <span
                        className="grid h-12 w-12 place-items-center rounded-2xl"
                        style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                      >
                        <Icon size={24} />
                      </span>
                      <strong className="text-sm font-black" style={{ color: 'var(--ink)' }}>{tile.label}</strong>
                      <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--muted)' }}>{tile.subtitle}</span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {opsTiles.map((tile) => {
                  const Icon = tile.icon
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={tile.action}
                      className="flex flex-col items-center justify-center gap-2 rounded-2xl border py-5 px-3 text-center cursor-pointer transition-transform active:scale-[0.98]"
                      style={{
                        background: 'var(--surface)',
                        borderColor: 'var(--border)',
                        boxShadow: '0 3px 12px rgba(15, 23, 42, .04)',
                      }}
                    >
                      <span
                        className="grid h-12 w-12 place-items-center rounded-2xl"
                        style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                      >
                        <Icon size={24} />
                      </span>
                      <strong className="text-sm font-black" style={{ color: 'var(--ink)' }}>{tile.label}</strong>
                      <span className="text-[11px] font-bold" style={{ color: 'var(--muted)' }}>{tile.subtitle}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {/* Compact Executive Summary Card below the grid */}
            <section
              className="rounded-2xl border p-4 flex flex-col gap-2.5"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 3px 12px rgba(15, 23, 42, .04)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm font-black">الملخص السريع</strong>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" variant="outline" size="sm" onClick={() => void shareSummaryReport()}>
                    <Share2 size={13} /> مشاركة
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={printSummaryReport}>
                    <Printer size={13} /> طباعة
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={exportSummaryExcel}>
                    <Download size={13} /> Excel
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="rounded-xl p-2.5" style={{ background: 'var(--surface-soft)' }}>
                  <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>صافي المبيعات</span>
                  <strong className="block text-sm font-black" style={{ color: 'var(--color-brand)' }}>
                    {formatMoney(snapshot.pnl.netSales, currency, nf)}
                  </strong>
                </div>
                <div className="rounded-xl p-2.5" style={{ background: 'rgba(5,150,105,0.08)' }}>
                  <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>صافي الربح</span>
                  <strong className="block text-sm font-black" style={{ color: '#059669' }}>
                    {formatMoney(snapshot.pnl.netProfit, currency, nf)}
                  </strong>
                </div>
                <div className="rounded-xl p-2.5" style={{ background: 'var(--surface-soft)' }}>
                  <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>قيمة المخزون</span>
                  <strong className="block text-sm font-black">
                    {formatMoney(snapshot.inventory.totalCostValue, currency, nf)}
                  </strong>
                </div>
              </div>
            </section>
          </>
        )}

        {/* Period Filter bar on detail reports */}
        {detail !== 'hub' && detail !== 'template' && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all', label: 'الكل' },
                { id: 'today', label: 'اليوم' },
                { id: 'month', label: 'هذا الشهر' },
                { id: 'custom', label: 'مخصص' },
              ] as const).map((opt) => {
                const active = range === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRange(opt.id)}
                    className="min-h-[36px] px-3 rounded-xl border text-xs font-extrabold cursor-pointer"
                    style={{
                      borderColor: active ? 'var(--color-brand)' : 'var(--border)',
                      background: active ? 'var(--color-brand)' : 'var(--surface)',
                      color: active ? '#ffffff' : 'var(--ink)',
                    }}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" variant="outline" size="sm" onClick={() => void shareSummaryReport()}>
                <Share2 size={13} /> مشاركة
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={printSummaryReport}>
                <Printer size={13} /> طباعة
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={exportSummaryExcel}>
                <Download size={13} /> Excel
              </Button>
            </div>
          </div>
        )}

        {detail !== 'hub' && detail !== 'template' && range === 'custom' && (
          <div className="form-grid-two">
            <Field label="من تاريخ">
              <input type="date" className="form-input" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
            </Field>
            <Field label="إلى تاريخ">
              <input type="date" className="form-input" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
            </Field>
          </div>
        )}

        {/* DETAIL: P&L */}
        {(detail === 'pnl' || detail === 'sales') && (
          <section className="rounded-2xl border p-4 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <h2 className="text-base font-black m-0">
              {detail === 'sales' ? 'ملخص المبيعات والمرتجعات' : 'قائمة الأرباح والخسائر'}
            </h2>
            <div className="flex flex-col divide-y text-sm tabular-nums" style={{ borderColor: 'var(--border)' }}>
              <Row label={`إجمالي المبيعات (${snapshot.pnl.salesCount} فاتورة)`} value={formatMoney(snapshot.pnl.grossSales, currency, nf)} />
              <Row label={`مرتجعات المبيعات (${snapshot.pnl.returnsCount})`} value={`−${formatMoney(snapshot.pnl.salesReturns, currency, nf)}`} danger />
              <Row label="صافي المبيعات" value={formatMoney(snapshot.pnl.netSales, currency, nf)} highlight />
              <Row label="تكلفة البضاعة المباعة" value={`−${formatMoney(snapshot.pnl.cogs, currency, nf)}`} />
              <Row label="مجمل الربح" value={formatMoney(snapshot.pnl.grossProfit, currency, nf)} green />
              <Row label="إيرادات متنوعة" value={`+${formatMoney(snapshot.pnl.otherIncome, currency, nf)}`} />
              <Row label="مصروفات تشغيلية" value={`−${formatMoney(snapshot.pnl.operatingExpenses, currency, nf)}`} danger />
            </div>
            <div className="rounded-2xl p-4 flex items-center justify-between tabular-nums" style={{ background: 'var(--color-brand-soft)' }}>
              <strong className="text-sm" style={{ color: 'var(--color-brand)' }}>صافي الربح النهائي</strong>
              <strong className="text-xl font-black" style={{ color: snapshot.pnl.netProfit >= 0 ? '#059669' : 'var(--color-danger)' }}>
                {formatMoney(snapshot.pnl.netProfit, currency, nf)}
              </strong>
            </div>
          </section>
        )}

        {/* DETAIL: PURCHASES */}
        {detail === 'purchases' && (
          <section className="rounded-2xl border p-4 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <h2 className="text-base font-black m-0">تقرير المشتريات</h2>
            <div className="flex flex-col divide-y text-sm tabular-nums" style={{ borderColor: 'var(--border)' }}>
              <Row label={`إجمالي المشتريات (${snapshot.purchases.purchaseCount})`} value={formatMoney(snapshot.purchases.grossPurchases, currency, nf)} />
              <Row label={`مرتجعات المشتريات (${snapshot.purchases.returnCount})`} value={`−${formatMoney(snapshot.purchases.returnsTotal, currency, nf)}`} danger />
              <Row label="صافي المشتريات" value={formatMoney(snapshot.purchases.netPurchases, currency, nf)} highlight />
              <Row label="المدفوع نقداً" value={formatMoney(snapshot.purchases.paidCash, currency, nf)} green />
              <Row label="المتبقي آجل للموردين" value={formatMoney(snapshot.purchases.creditRemaining, currency, nf)} danger />
            </div>
          </section>
        )}

        {/* DETAIL: PARTIES / DEBTS */}
        {detail === 'parties' && (
          <section className="rounded-2xl border p-4 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <h2 className="text-base font-black m-0">الديون والذمم التجارية</h2>
            <div className="grid grid-cols-2 gap-2.5 tabular-nums">
              <div className="rounded-2xl p-3.5 text-center" style={{ background: 'rgba(5,150,105,0.09)' }}>
                <span className="block text-xs font-bold" style={{ color: '#059669' }}>لنا عند العملاء</span>
                <strong className="block text-lg font-black mt-1" style={{ color: '#059669' }}>
                  {formatMoney(snapshot.parties.totalReceivable, currency, nf)}
                </strong>
              </div>
              <div className="rounded-2xl p-3.5 text-center" style={{ background: 'var(--color-brand-soft)' }}>
                <span className="block text-xs font-bold" style={{ color: 'var(--color-brand)' }}>علينا للموردين</span>
                <strong className="block text-lg font-black mt-1" style={{ color: 'var(--color-brand)' }}>
                  {formatMoney(snapshot.parties.totalPayable, currency, nf)}
                </strong>
              </div>
            </div>
            {snapshot.topParties.length > 0 && (
              <div className="flex flex-col divide-y text-xs tabular-nums" style={{ borderColor: 'var(--border)' }}>
                {snapshot.topParties.map((row) => (
                  <div key={row.party.id} className="flex items-center justify-between py-2.5">
                    <strong className="text-sm">{row.party.name}</strong>
                    <strong style={{ color: row.balance > 0 ? '#059669' : 'var(--color-brand)' }}>
                      {formatMoney(Math.abs(row.balance), currency, nf)} {row.balance > 0 ? 'لنا' : 'علينا'}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* DETAIL: TOP ITEMS */}
        {detail === 'items' && (
          <section className="rounded-2xl border p-4 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <h2 className="text-base font-black m-0">أكثر الأصناف مبيعاً وربحية</h2>
            {topItems.length === 0 ? (
              <p className="text-xs text-center py-8 m-0" style={{ color: 'var(--muted)' }}>
                لا توجد مبيعات في الفترة المحددة بعد.
              </p>
            ) : (
              <div className="flex flex-col divide-y text-xs tabular-nums" style={{ borderColor: 'var(--border)' }}>
                {topItems.map((item, idx) => (
                  <div key={item.itemId} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center font-black shrink-0"
                        style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-sm truncate">{item.itemName}</strong>
                        <span style={{ color: 'var(--muted)' }}>الكمية المباعة: {item.qtySold}</span>
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <strong className="block text-sm">{formatMoney(item.revenue, currency, nf)}</strong>
                      <span style={{ color: '#059669' }}>ربح {formatMoney(item.profit, currency, nf)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* DETAIL: INVOICE TEMPLATE */}
        {detail === 'template' && (
          <section className="rounded-2xl border p-4 form-stack" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <h2 className="text-base font-black m-0">تخصيص قوالب الفواتير والطباعة</h2>
            <div className="form-grid-two">
              <Field label="مقاس الورق الافتراضي">
                <select
                  className="form-input"
                  value={data.settings.invoice.paperSize}
                  onChange={(e) => {
                    const next = e.target.value as ThermalPrintWidth
                    void onCommit((draft) => { draft.settings.invoice.paperSize = next })
                    onNotify('تم حفظ مقاس الفاتورة.')
                  }}
                >
                  <option value="80mm">حراري 80مم</option>
                  <option value="58mm">حراري 58مم</option>
                  <option value="a4">صفحة A4 كاملة</option>
                </select>
              </Field>
              <Field label="بادئة ترقيم الفواتير">
                <input
                  className="form-input font-mono"
                  dir="ltr"
                  value={data.settings.invoice.prefix}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
                    void onCommit((draft) => { draft.settings.invoice.prefix = val || 'INV' })
                  }}
                />
              </Field>
            </div>
            <Field label="نص الترويسة أعلى الفاتورة">
              <input
                className="form-input"
                value={data.settings.invoice.headerNote}
                onChange={(e) => {
                  const val = e.target.value
                  void onCommit((draft) => { draft.settings.invoice.headerNote = val })
                }}
                placeholder="مثال: أهلاً بكم في منشأتنا"
              />
            </Field>
            <Field label="نص التذييل أسفل الفاتورة">
              <input
                className="form-input"
                value={data.settings.invoice.footerNote}
                onChange={(e) => {
                  const val = e.target.value
                  void onCommit((draft) => { draft.settings.invoice.footerNote = val })
                }}
                placeholder="مثال: شكراً لتعاملكم معنا"
              />
            </Field>
            <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
              {([
                ['showLogo', 'إظهار شعار المنشأة'],
                ['showPhone', 'إظهار رقم الهاتف'],
                ['showAddress', 'إظهار العنوان'],
                ['showTax', 'إظهار الرقم الضريبي'],
              ] as const).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 cursor-pointer rounded-xl border p-2.5"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}
                >
                  <input
                    type="checkbox"
                    className="accent-[var(--color-brand)]"
                    checked={data.settings.invoice[key]}
                    onChange={(e) => {
                      const checked = e.target.checked
                      void onCommit((draft) => { draft.settings.invoice[key] = checked })
                    }}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function Row({
  label,
  value,
  highlight,
  green,
  danger,
}: {
  label: string
  value: string
  highlight?: boolean
  green?: boolean
  danger?: boolean
}) {
  return (
    <div className="py-2.5 flex items-center justify-between gap-2">
      <span style={{ color: highlight ? 'var(--ink)' : 'var(--muted)', fontWeight: highlight ? 800 : 600 }}>{label}</span>
      <strong
        style={{
          color: green ? '#059669' : danger ? 'var(--color-danger)' : highlight ? 'var(--color-brand)' : 'var(--ink)',
        }}
      >
        {value}
      </strong>
    </div>
  )
}
