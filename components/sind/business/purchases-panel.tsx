'use client'

import { useEffect, useMemo, useState } from 'react'
import { Download, FileText, Plus, Printer, RotateCcw, Share2, ShoppingBag, Trash2 } from 'lucide-react'
import { computeWeightedAverageCost, getItemAvailableQty, getStockBalanceRecord } from '@/lib/sind/business-inventory'
import { applyPurchaseInvoice, applyPurchaseReturn } from '@/lib/sind/business-parties'
import { PAYMENT_METHOD_LABELS, calculateSaleTotals } from '@/lib/sind/business-sales'
import type {
  BusinessPaymentMethod,
  BusinessSaleInvoice,
  BusinessVaultData,
} from '@/lib/sind/business-types'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { escapeHtml, paperWidthCss, printHtmlDocument, shareTextContent } from '@/lib/sind/share-print'
import { formatDate, formatMoney, roundMoney } from '@/lib/sind/calculations'
import { Button, EmptyState, Field, Modal } from '../ui'

interface PurchaseDraftLine {
  itemId: string
  qty: number
  unitCost: number
  batchNumber: string
  expiryDate: string
}

export function PurchasesPanel({
  data,
  onCommit,
  onNotify,
  prefill,
  onConsumePrefill,
}: {
  data: BusinessVaultData
  onCommit: (mutate: (draft: BusinessVaultData) => void) => Promise<void>
  onNotify: (message: string) => void
  prefill?: { supplierName?: string; note?: string } | null
  onConsumePrefill?: () => void
}) {
  const [tab, setTab] = useState<'new' | 'history'>('new')

  const activeWarehouses = useMemo(() => data.warehouses.filter((w) => !w.archived), [data.warehouses])
  const activeCashboxes = useMemo(() => data.cashboxes.filter((c) => !c.archived), [data.cashboxes])
  const activeItems = useMemo(() => data.items.filter((i) => !i.archived), [data.items])
  const suppliers = useMemo(
    () => data.parties.filter((p) => !p.archived && (p.role === 'supplier' || p.role === 'both')),
    [data.parties],
  )

  const defaultWhId = activeWarehouses.find((w) => w.isDefault)?.id ?? activeWarehouses[0]?.id ?? ''
  const defaultCbId = activeCashboxes.find((c) => c.isDefault)?.id ?? activeCashboxes[0]?.id ?? ''
  const currency = data.settings.baseCurrency
  const nf = data.settings.numberFormat

  const [whId, setWhId] = useState(defaultWhId)
  const [cbId, setCbId] = useState(defaultCbId)
  const [partyId, setPartyId] = useState('')
  const [supplierName, setSupplierName] = useState(prefill?.supplierName ?? '')
  const [paymentMethod, setPaymentMethod] = useState<BusinessPaymentMethod>('cash')
  const [paidAmount, setPaidAmount] = useState('')
  const [discount, setDiscount] = useState('0')
  const [date, setDate] = useState(localToday())
  const [note, setNote] = useState(prefill?.note ?? '')
  const [lines, setLines] = useState<PurchaseDraftLine[]>([])
  const [addItemId, setAddItemId] = useState('')
  const [viewingInvoice, setViewingInvoice] = useState<BusinessSaleInvoice | null>(null)
  const [returnInvoice, setReturnInvoice] = useState<BusinessSaleInvoice | null>(null)
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({})
  const [returnNote, setReturnNote] = useState('')

  useEffect(() => {
    if (prefill && onConsumePrefill) {
      onConsumePrefill()
    }
  }, [prefill, onConsumePrefill])

  const effectiveWhId = whId || defaultWhId
  const effectiveCbId = cbId || defaultCbId
  const selectedAddItem = addItemId || activeItems[0]?.id || ''

  function addLine() {
    const item = activeItems.find((i) => i.id === selectedAddItem)
    if (!item) return
    const bal = effectiveWhId ? getStockBalanceRecord(data, item.id, effectiveWhId) : undefined
    setLines((prev) => [
      ...prev,
      { itemId: item.id, qty: 1, unitCost: bal?.avgCost ?? item.defaultCost ?? 0, batchNumber: '', expiryDate: '' },
    ])
  }

  const totals = useMemo(
    () =>
      calculateSaleTotals({
        lines: lines.map((l) => ({ qty: l.qty, unitPrice: l.unitCost, unitCost: l.unitCost })),
        discount: Number(discount) || 0,
        taxEnabled: data.settings.tax.enabled,
        taxRate: data.settings.tax.defaultRate,
        taxInclusive: data.settings.tax.inclusive,
      }),
    [lines, discount, data.settings.tax],
  )

  async function submitPurchase() {
    if (lines.length === 0) {
      onNotify('أضف صنفاً واحداً على الأقل إلى فاتورة المشتريات.')
      return
    }
    try {
      await onCommit((draft) => {
        applyPurchaseInvoice(draft, {
          warehouseId: effectiveWhId,
          cashboxId: effectiveCbId,
          partyId: partyId || undefined,
          supplierName: partyId ? undefined : supplierName,
          paymentMethod,
          paidAmount: paymentMethod === 'mixed' ? Number(paidAmount) || 0 : undefined,
          discount: Number(discount) || 0,
          date: date || localToday(),
          note,
          lines,
        })
      })
      setLines([])
      setDiscount('0')
      setPaidAmount('')
      setNote('')
      setTab('history')
      onNotify('تم اعتماد فاتورة المشتريات وتحديث المخزون ومتوسط التكلفة.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر اعتماد فاتورة المشتريات.')
    }
  }

  const purchaseHistory = useMemo(
    () => data.invoices.filter((i) => i.kind === 'purchase' || i.kind === 'purchase_return'),
    [data.invoices],
  )

  function exportPurchasesExcel() {
    exportExcel(
      `sanad-purchases-${localToday()}`,
      'المشتريات والمرتجعات',
      purchaseHistory.map((inv) => ({
        الرقم: inv.number,
        النوع: inv.kind === 'purchase' ? 'مشتريات' : 'مرتجع مشتريات',
        التاريخ: inv.date,
        المورد: inv.customerName,
        المستودع: inv.warehouseName,
        الدفع: PAYMENT_METHOD_LABELS[inv.paymentMethod],
        الإجمالي: inv.total,
        المدفوع: inv.paidAmount,
        المتبقي: inv.remainingAmount,
        ملاحظات: inv.note,
      })),
    )
    onNotify('تم تصدير سجل المشتريات إلى Excel.')
  }

  function openReturn(inv: BusinessSaleInvoice) {
    setReturnInvoice(inv)
    setReturnNote('')
    const map: Record<string, string> = {}
    for (const line of inv.lines) {
      const avail = getItemAvailableQty(data, line.itemId, inv.warehouseId, line.variantId)
      map[line.itemId] = String(Math.min(line.qty, avail))
    }
    setReturnQtys(map)
  }

  async function submitReturn() {
    if (!returnInvoice) return
    const items = returnInvoice.lines
      .map((l) => ({ itemId: l.itemId, variantId: l.variantId, qty: Number(returnQtys[l.itemId]) || 0 }))
      .filter((i) => i.qty > 0)
    try {
      await onCommit((draft) => {
        applyPurchaseReturn(draft, {
          originalInvoiceId: returnInvoice.id,
          cashboxId: returnInvoice.cashboxId || defaultCbId,
          date: localToday(),
          note: returnNote,
          items,
        })
      })
      setReturnInvoice(null)
      onNotify('تم تسجيل مرتجع المشتريات وتحديث المخزون والمورد.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تسجيل مرتجع المشتريات.')
    }
  }

  async function sharePurchaseInvoice(inv: BusinessSaleInvoice) {
    const title = `${inv.kind === 'purchase' ? 'فاتورة مشتريات' : 'مرتجع مشتريات'} ${inv.number}`
    const text = [
      `${data.profile.facilityName} — ${title}`,
      `التاريخ: ${inv.date}`,
      `المورد: ${inv.customerName}`,
      ...inv.lines.map((l) => `• ${l.itemName}: ${l.qty} × ${l.unitPrice} = ${formatMoney(l.lineTotal, inv.currency, nf)}`),
      `الإجمالي: ${formatMoney(inv.total, inv.currency, nf)}`,
      `المدفوع: ${formatMoney(inv.paidAmount, inv.currency, nf)}`,
      ...(inv.remainingAmount > 0 ? [`المتبقي: ${formatMoney(inv.remainingAmount, inv.currency, nf)}`] : []),
    ].join('\n')
    const outcome = await shareTextContent({ title, text })
    if (outcome === 'copied') onNotify('تم نسخ فاتورة المشتريات للمشاركة.')
    else if (outcome === 'failed') onNotify('تعذرت مشاركة الفاتورة.')
  }

  function printPurchaseInvoice(inv: BusinessSaleInvoice) {
    const widthCss = paperWidthCss(data.settings.invoice.paperSize)
    const rowsHtml = inv.lines
      .map(
        (l) => `<tr>
          <td style="padding:4px 0;">${escapeHtml(l.itemName)}</td>
          <td style="padding:4px;text-align:center;">${escapeHtml(l.qty)}</td>
          <td style="padding:4px;text-align:center;">${escapeHtml(l.unitPrice)}</td>
          <td style="padding:4px 0;text-align:left;">${escapeHtml(l.lineTotal)}</td>
        </tr>`,
      )
      .join('')
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${escapeHtml(inv.number)}</title>
      <style>body{font-family:Cairo,Tahoma,sans-serif;width:${widthCss};margin:0 auto;padding:10px;color:#111;font-size:12px;}
      table{width:100%;border-collapse:collapse;margin:8px 0;}th{border-bottom:1px dashed #666;padding:4px 0;text-align:right;}
      .row{display:flex;justify-content:space-between;margin:3px 0;}.sep{border-top:1px dashed #888;margin:8px 0;}</style></head>
      <body>
      <div style="text-align:center;"><h3 style="margin:0;">${escapeHtml(data.profile.facilityName)}</h3><div>${inv.kind === 'purchase' ? 'فاتورة مشتريات' : 'مرتجع مشتريات'}</div></div>
      <div class="sep"></div>
      <div class="row"><span>الرقم</span><strong>${escapeHtml(inv.number)}</strong></div>
      <div class="row"><span>التاريخ</span><span>${escapeHtml(inv.date)}</span></div>
      <div class="row"><span>المورد</span><span>${escapeHtml(inv.customerName)}</span></div>
      <div class="row"><span>المستودع</span><span>${escapeHtml(inv.warehouseName)}</span></div>
      <table><thead><tr><th>الصنف</th><th style="text-align:center;">ك</th><th style="text-align:center;">تكلفة</th><th style="text-align:left;">إجمالي</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <div class="sep"></div>
      <div class="row" style="font-size:14px;"><strong>الإجمالي</strong><strong>${escapeHtml(formatMoney(inv.total, inv.currency, nf))}</strong></div>
      <div class="row"><span>المدفوع</span><span>${escapeHtml(formatMoney(inv.paidAmount, inv.currency, nf))}</span></div>
      ${inv.remainingAmount > 0 ? `<div class="row"><span>المتبقي</span><strong>${escapeHtml(formatMoney(inv.remainingAmount, inv.currency, nf))}</strong></div>` : ''}
      ${inv.note ? `<div style="margin-top:6px;">ملاحظة: ${escapeHtml(inv.note)}</div>` : ''}
      </body></html>`
    const ok = printHtmlDocument(html)
    if (!ok) onNotify('تعذر فتح نافذة الطباعة.')
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        className="flex gap-1.5 rounded-2xl p-1.5 border"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
        role="tablist"
      >
        {([
          { id: 'new', label: 'فاتورة مشتريات جديدة', icon: ShoppingBag },
          { id: 'history', label: `السجل والمرتجعات (${purchaseHistory.length})`, icon: FileText },
        ] as const).map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className="flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap border-0"
              style={{
                color: active ? '#ffffff' : 'var(--ink)',
                background: active ? 'var(--color-brand)' : 'transparent',
                boxShadow: active ? '0 4px 10px color-mix(in srgb, var(--color-brand) 28%, transparent)' : 'none',
              }}
            >
              <Icon size={15} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>

      {tab === 'new' && (
        <section className="panel form-stack">
          <div className="form-grid-two">
            <Field label="المورد المسجل">
              <select className="form-input" value={partyId} onChange={(e) => setPartyId(e.target.value)}>
                <option value="">مورد نقدي / بدون ربط</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </Field>
            {!partyId && (
              <Field label="اسم المورد (اختياري)">
                <input className="form-input" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="مورد نقدي" />
              </Field>
            )}
            <Field label="مستودع الاستلام">
              <select className="form-input" value={effectiveWhId} onChange={(e) => setWhId(e.target.value)}>
                {activeWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="form-grid-two">
            <Field label="طريقة الدفع">
              <select className="form-input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as BusinessPaymentMethod)}>
                <option value="cash">نقدي</option>
                <option value="credit">آجل (على حساب المورد)</option>
                <option value="mixed">دفعة جزئية + آجل</option>
              </select>
            </Field>
            <Field label="التاريخ">
              <input type="date" className="form-input tabular-nums" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>

          <div className="form-grid-two">
            {paymentMethod !== 'credit' && (
              <Field label="الصندوق">
                <select className="form-input" value={effectiveCbId} onChange={(e) => setCbId(e.target.value)}>
                  {activeCashboxes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
            )}
            {paymentMethod === 'mixed' && (
              <Field label={`المدفوع الآن (${currency})`}>
                <input type="number" min="0" max={totals.total} step="0.01" className="form-input tabular-nums" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
              </Field>
            )}
          </div>

          {/* Add item picker */}
          <div className="flex flex-wrap gap-2 items-end pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <Field label="إضافة صنف" className="flex-1 min-w-[200px]">
              <select className="form-input" value={selectedAddItem} onChange={(e) => setAddItemId(e.target.value)}>
                {activeItems.length === 0 && <option value="">لا توجد أصناف</option>}
                {activeItems.map((i) => (
                  <option key={i.id} value={i.id}>{i.name} ({i.code})</option>
                ))}
              </select>
            </Field>
            <Button type="button" variant="outline" onClick={addLine} disabled={!selectedAddItem}>
              <Plus size={15} /> إضافة للبند
            </Button>
          </div>

          {lines.length > 0 && (
            <div className="flex flex-col gap-2.5">
              {lines.map((line, idx) => {
                const item = activeItems.find((i) => i.id === line.itemId)
                if (!item) return null
                const bal = effectiveWhId ? getStockBalanceRecord(data, item.id, effectiveWhId) : undefined
                const nextAvg = computeWeightedAverageCost(bal?.qtyOnHand ?? 0, bal?.avgCost ?? item.defaultCost ?? 0, line.qty, line.unitCost)
                return (
                  <div key={`${line.itemId}-${idx}`} className="rounded-xl border p-3 flex flex-col gap-2" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <strong>{item.name}</strong>
                      <button type="button" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="cursor-pointer" style={{ color: 'var(--color-danger)' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <Field label="الكمية">
                        <input type="number" min="0.001" step="any" className="form-input tabular-nums" value={line.qty} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: Math.max(0, Number(e.target.value) || 0) } : l)))} />
                      </Field>
                      <Field label="تكلفة الوحدة">
                        <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={line.unitCost} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, unitCost: Math.max(0, Number(e.target.value) || 0) } : l)))} />
                      </Field>
                      <Field label="الدفعة">
                        <input className="form-input font-mono" dir="ltr" value={line.batchNumber} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, batchNumber: e.target.value } : l)))} placeholder="اختياري" />
                      </Field>
                      <Field label="الصلاحية">
                        <input type="date" className="form-input tabular-nums" value={line.expiryDate} onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, expiryDate: e.target.value } : l)))} />
                      </Field>
                    </div>
                    <div className="text-[11px] tabular-nums flex justify-between" style={{ color: 'var(--muted)' }}>
                      <span>متوسط التكلفة المتوقع: <strong style={{ color: 'var(--color-brand)' }}>{formatMoney(nextAvg, currency, nf)}</strong></span>
                      <span>الإجمالي: <strong>{formatMoney(roundMoney(line.qty * line.unitCost), currency, nf)}</strong></span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="form-grid-two">
            <Field label="خصم إجمالي">
              <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label="ملاحظات">
              <input className="form-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="رقم فاتورة المورد..." />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t tabular-nums" style={{ borderColor: 'var(--border)' }}>
            <div>
              <span className="text-xs block" style={{ color: 'var(--muted)' }}>إجمالي فاتورة المشتريات</span>
              <strong className="text-xl font-extrabold" style={{ color: 'var(--color-brand)' }}>
                {formatMoney(totals.total, currency, nf)}
              </strong>
            </div>
            <Button type="button" onClick={() => void submitPurchase()} disabled={lines.length === 0}>
              اعتماد فاتورة المشتريات
            </Button>
          </div>
        </section>
      )}

      {tab === 'history' && (
        <section className="panel flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold m-0">سجل المشتريات ومرتجعاتها</h2>
            <Button type="button" variant="outline" size="sm" onClick={exportPurchasesExcel}>
              <Download size={14} /> Excel
            </Button>
          </div>
          {purchaseHistory.length === 0 ? (
            <EmptyState title="لا توجد فواتير مشتريات بعد" description="أنشئ أول فاتورة مشتريات لتغذية المخزون وتحديث متوسط التكلفة." icon={<ShoppingBag size={24} />} />
          ) : (
            <div className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
              {purchaseHistory.map((inv) => (
                <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <strong className="font-mono text-sm" dir="ltr">{inv.number}</strong>
                      <span style={{ color: inv.kind === 'purchase_return' ? 'var(--color-danger)' : 'var(--color-brand)' }} className="font-bold">
                        {inv.kind === 'purchase_return' ? 'مرتجع مشتريات' : 'مشتريات'}
                      </span>
                    </div>
                    <span className="block mt-0.5" style={{ color: 'var(--muted)' }}>
                      {inv.customerName} · {formatDate(inv.date)} · {inv.warehouseName} · {PAYMENT_METHOD_LABELS[inv.paymentMethod]}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 tabular-nums">
                    <div className="text-left">
                      <strong className="block text-sm">{formatMoney(inv.total, inv.currency, nf)}</strong>
                      {inv.remainingAmount > 0 && <span style={{ color: 'var(--color-danger)' }}>متبقي {formatMoney(inv.remainingAmount, inv.currency, nf)}</span>}
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => setViewingInvoice(inv)}>
                      عرض
                    </Button>
                    {inv.kind === 'purchase' && inv.status !== 'returned' && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => openReturn(inv)}>
                        <RotateCcw size={14} /> مرتجع
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <Modal open={Boolean(viewingInvoice)} onClose={() => setViewingInvoice(null)} title={viewingInvoice ? `تفاصيل ${viewingInvoice.number}` : 'فاتورة مشتريات'}>
        {viewingInvoice && (
          <div className="form-stack text-xs">
            <div className="flex flex-wrap justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--border)' }}>
              <div>
                <strong className="block text-sm">{viewingInvoice.customerName}</strong>
                <span style={{ color: 'var(--muted)' }}>{formatDate(viewingInvoice.date)} · {viewingInvoice.warehouseName}</span>
                {viewingInvoice.note && <span className="block mt-0.5" style={{ color: 'var(--muted)' }}>ملاحظة: {viewingInvoice.note}</span>}
              </div>
              <strong className="text-base tabular-nums" style={{ color: 'var(--color-brand)' }}>
                {formatMoney(viewingInvoice.total, viewingInvoice.currency, nf)}
              </strong>
            </div>
            <div className="flex flex-col divide-y tabular-nums" style={{ borderColor: 'var(--border)' }}>
              {viewingInvoice.lines.map((l, idx) => (
                <div key={idx} className="py-2 flex items-center justify-between gap-2">
                  <span>{l.itemName} ({l.qty} × {formatMoney(l.unitPrice, viewingInvoice.currency, nf)})</span>
                  <strong>{formatMoney(l.lineTotal, viewingInvoice.currency, nf)}</strong>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void sharePurchaseInvoice(viewingInvoice)}>
                <Share2 size={14} /> مشاركة
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => printPurchaseInvoice(viewingInvoice)}>
                <Printer size={14} /> طباعة
              </Button>
              <Button type="button" size="sm" onClick={() => setViewingInvoice(null)}>إغلاق</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(returnInvoice)} onClose={() => setReturnInvoice(null)} title={returnInvoice ? `مرتجع مشتريات ${returnInvoice.number}` : 'مرتجع مشتريات'}>
        {returnInvoice && (
          <div className="form-stack text-xs">
            <p className="m-0" style={{ color: 'var(--muted)' }}>
              يُخصم المرتجع من {returnInvoice.warehouseName} مع منع الرصيد السالب ويُخفض حساب المورد.
            </p>
            {returnInvoice.lines.map((line) => (
              <div key={line.itemId} className="flex items-center justify-between gap-2 py-2 border-b" style={{ borderColor: 'var(--border)' }}>
                <div>
                  <strong className="block">{line.itemName}</strong>
                  <span style={{ color: 'var(--muted)' }}>مشترى {line.qty}</span>
                </div>
                <input
                  type="number"
                  min="0"
                  max={line.qty}
                  step="any"
                  className="form-input w-24 tabular-nums"
                  value={returnQtys[line.itemId] ?? '0'}
                  onChange={(e) => setReturnQtys((prev) => ({ ...prev, [line.itemId]: e.target.value }))}
                />
              </div>
            ))}
            <Field label="ملاحظة">
              <input className="form-input" value={returnNote} onChange={(e) => setReturnNote(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReturnInvoice(null)}>إلغاء</Button>
              <Button type="button" onClick={() => void submitReturn()}>اعتماد المرتجع</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
