'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Clock,
  Download,
  FileText,
  Minus,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
} from 'lucide-react'
import { getItemAvailableQty, getStockBalanceRecord } from '@/lib/sind/business-inventory'
import {
  PAYMENT_METHOD_LABELS,
  applySaleInvoice,
  applySaleReturn,
  calculateSaleTotals,
  getReturnedQtyForLine,
  getSalesSummary,
} from '@/lib/sind/business-sales'
import {
  createBusinessActivity,
  type BusinessDraft,
  type BusinessPaymentMethod,
  type BusinessPriceTierId,
  type BusinessSaleInvoice,
  type BusinessVaultData,
} from '@/lib/sind/business-types'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { escapeHtml, paperWidthCss, printHtmlDocument, shareTextContent } from '@/lib/sind/share-print'
import { formatDate, formatMoney, newId, roundMoney } from '@/lib/sind/calculations'
import { AmountWordsHint, Button, EmptyState, Field, Modal } from '../ui'

type SalesTab = 'pos' | 'invoices' | 'drafts'

interface CartLine {
  itemId: string
  qty: number
  unitPrice: number
  discount: number
}

export function SalesPanel({
  data,
  onCommit,
  onNotify,
  prefill,
  onConsumePrefill,
}: {
  data: BusinessVaultData
  onCommit: (mutate: (draft: BusinessVaultData) => void) => Promise<void>
  onNotify: (message: string) => void
  prefill?: { customerName?: string; note?: string; paidAmount?: string } | null
  onConsumePrefill?: () => void
}) {
  const [tab, setTab] = useState<SalesTab>('pos')

  const activeWarehouses = useMemo(() => data.warehouses.filter((w) => !w.archived), [data.warehouses])
  const activeCashboxes = useMemo(() => data.cashboxes.filter((c) => !c.archived), [data.cashboxes])
  const activeItems = useMemo(() => data.items.filter((i) => !i.archived), [data.items])
  const enabledTiers = useMemo(() => data.priceTiers.filter((t) => t.enabled), [data.priceTiers])

  const activeCustomers = useMemo(
    () => data.parties.filter((p) => !p.archived && (p.role === 'customer' || p.role === 'both')),
    [data.parties],
  )
  const salesInvoicesOnly = useMemo(
    () => data.invoices.filter((inv) => inv.kind === 'sale' || inv.kind === 'sale_return'),
    [data.invoices],
  )

  const defaultWhId = activeWarehouses.find((w) => w.isDefault)?.id ?? activeWarehouses[0]?.id ?? ''
  const defaultCbId = activeCashboxes.find((c) => c.isDefault)?.id ?? activeCashboxes[0]?.id ?? ''
  const defaultTierId = (enabledTiers.find((t) => t.isDefault)?.id ?? enabledTiers[0]?.id ?? 'retail') as BusinessPriceTierId
  const currency = data.settings.baseCurrency
  const nf = data.settings.numberFormat

  // POS Cart state
  const [posWhId, setPosWhId] = useState(defaultWhId)
  const [posCbId, setPosCbId] = useState(defaultCbId)
  const [priceTierId, setPriceTierId] = useState<BusinessPriceTierId>(defaultTierId)
  const [partyId, setPartyId] = useState('')
  const [itemSearch, setItemSearch] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [invoiceDiscount, setInvoiceDiscount] = useState('0')
  const [paymentMethod, setPaymentMethod] = useState<BusinessPaymentMethod>('cash')
  const [paidAmount, setPaidAmount] = useState('')
  const [customerName, setCustomerName] = useState(prefill?.customerName ?? '')
  const [customerPhone, setCustomerPhone] = useState('')
  const [saleNote, setSaleNote] = useState(prefill?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [creditOverrideMessage, setCreditOverrideMessage] = useState<string | null>(null)

  // Invoices list & modals
  const [invSearch, setInvSearch] = useState('')
  const [invFilter, setInvFilter] = useState<'all' | 'sale' | 'sale_return'>('all')
  const [viewingInvoice, setViewingInvoice] = useState<BusinessSaleInvoice | null>(null)
  const [editingInvoiceMeta, setEditingInvoiceMeta] = useState(false)
  const [editInvCustomer, setEditInvCustomer] = useState('')
  const [editInvNote, setEditInvNote] = useState('')
  const [returnInvoice, setReturnInvoice] = useState<BusinessSaleInvoice | null>(null)
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({})
  const [returnNote, setReturnNote] = useState('')

  useEffect(() => {
    if (prefill && onConsumePrefill) {
      onConsumePrefill()
    }
  }, [prefill, onConsumePrefill])

  const effectiveWhId = posWhId || defaultWhId
  const effectiveCbId = posCbId || defaultCbId

  const catalogItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase()
    return activeItems.filter((item) => {
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q)
      )
    })
  }, [activeItems, itemSearch])

  function addItemToCart(itemId: string) {
    const item = activeItems.find((i) => i.id === itemId)
    if (!item || !effectiveWhId) return
    const avail = getItemAvailableQty(data, item.id, effectiveWhId)
    if (avail <= 0) {
      onNotify(`الصنف «${item.name}» غير متوفر في هذا المستودع (الرصيد 0).`)
      return
    }
    const tierPrice = item.prices[priceTierId] ?? item.prices.retail ?? 0
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.itemId === item.id)
      if (idx >= 0) {
        const nextQty = prev[idx].qty + 1
        if (nextQty > avail) {
          onNotify(`أقصى كمية متاحة من «${item.name}» هي ${avail}.`)
          return prev
        }
        return prev.map((l, i) => (i === idx ? { ...l, qty: nextQty } : l))
      }
      return [...prev, { itemId: item.id, qty: 1, unitPrice: tierPrice, discount: 0 }]
    })
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    const q = itemSearch.trim().toLowerCase()
    if (!q) return
    const exact = activeItems.find((i) => i.barcode.toLowerCase() === q || i.code.toLowerCase() === q)
    if (exact) {
      e.preventDefault()
      addItemToCart(exact.id)
      setItemSearch('')
    } else if (catalogItems.length === 1) {
      e.preventDefault()
      addItemToCart(catalogItems[0].id)
      setItemSearch('')
    }
  }

  function switchPriceTier(nextTier: BusinessPriceTierId) {
    setPriceTierId(nextTier)
    setCart((prev) =>
      prev.map((line) => {
        const item = activeItems.find((i) => i.id === line.itemId)
        if (!item) return line
        return { ...line, unitPrice: item.prices[nextTier] ?? item.prices.retail ?? line.unitPrice }
      }),
    )
  }

  const cartTotals = useMemo(() => {
    const detailed = cart.map((line) => {
      const bal = effectiveWhId ? getStockBalanceRecord(data, line.itemId, effectiveWhId) : undefined
      const item = activeItems.find((i) => i.id === line.itemId)
      return {
        qty: line.qty,
        unitPrice: line.unitPrice,
        unitCost: bal?.avgCost ?? item?.defaultCost ?? 0,
        discount: line.discount,
      }
    })
    return calculateSaleTotals({
      lines: detailed,
      discount: Number(invoiceDiscount) || 0,
      taxEnabled: data.settings.tax.enabled,
      taxRate: data.settings.tax.defaultRate,
      taxInclusive: data.settings.tax.inclusive,
    })
  }, [cart, effectiveWhId, data, activeItems, invoiceDiscount])

  function selectLinkedCustomer(nextPartyId: string) {
    setPartyId(nextPartyId)
    if (!nextPartyId) return
    const customer = activeCustomers.find((c) => c.id === nextPartyId)
    if (!customer) return
    setCustomerName(customer.name)
    setCustomerPhone(customer.phone)
    if (enabledTiers.some((t) => t.id === customer.priceTierId)) {
      switchPriceTier(customer.priceTierId)
    }
  }

  async function submitSale(allowCreditOverride = false) {
    if (cart.length === 0) {
      onNotify('أضف صنفاً واحداً على الأقل لإصدار الفاتورة.')
      return
    }
    setBusy(true)
    try {
      let issued: BusinessSaleInvoice | null = null
      await onCommit((draft) => {
        issued = applySaleInvoice(draft, {
          warehouseId: effectiveWhId,
          cashboxId: effectiveCbId,
          partyId: partyId || undefined,
          allowCreditOverride,
          customerName,
          customerPhone,
          priceTierId,
          paymentMethod,
          paidAmount: paymentMethod === 'mixed' ? Number(paidAmount) || 0 : undefined,
          discount: Number(invoiceDiscount) || 0,
          date: localToday(),
          note: saleNote,
          lines: cart,
        })
      })
      setCreditOverrideMessage(null)
      setCart([])
      setInvoiceDiscount('0')
      setPaidAmount('')
      setPartyId('')
      setCustomerName('')
      setCustomerPhone('')
      setSaleNote('')
      if (issued) setViewingInvoice(issued)
      onNotify('تم إصدار الفاتورة وخصم المخزون وتحديث الصندوق بنجاح.')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر إصدار الفاتورة.'
      if (msg.startsWith('CREDIT_LIMIT_EXCEEDED:')) {
        setCreditOverrideMessage(msg.replace('CREDIT_LIMIT_EXCEEDED:', '').trim())
      } else {
        onNotify(msg)
      }
    } finally {
      setBusy(false)
    }
  }

  async function holdDraft() {
    if (cart.length === 0) {
      onNotify('السلة فارغة؛ أضف أصنافاً قبل التعليق.')
      return
    }
    const label = customerName.trim() || `فاتورة معلّقة ${data.drafts.length + 1}`
    await onCommit((draft) => {
      const entry: BusinessDraft = {
        id: newId(),
        label,
        warehouseId: effectiveWhId,
        cashboxId: effectiveCbId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        priceTierId,
        paymentMethod,
        discount: Number(invoiceDiscount) || 0,
        note: saleNote.trim(),
        lines: cart.map((l) => ({ ...l })),
        createdAt: new Date().toISOString(),
      }
      draft.drafts.unshift(entry)
      draft.activityLog.unshift(createBusinessActivity('تعليق فاتورة', 'draft', label, entry.id))
      draft.activityLog = draft.activityLog.slice(0, 300)
    })
    setCart([])
    setInvoiceDiscount('0')
    setPartyId('')
    setCustomerName('')
    setCustomerPhone('')
    setSaleNote('')
    onNotify('تم تعليق الفاتورة في المسودات.')
  }

  async function resumeDraft(d: BusinessDraft) {
    setPosWhId(d.warehouseId || defaultWhId)
    setPosCbId(d.cashboxId || defaultCbId)
    setPriceTierId(d.priceTierId || defaultTierId)
    setPaymentMethod(d.paymentMethod || 'cash')
    setCustomerName(d.customerName)
    setCustomerPhone(d.customerPhone)
    setInvoiceDiscount(String(d.discount || 0))
    setSaleNote(d.note)
    setCart(d.lines.map((l) => ({ ...l })))
    await onCommit((draft) => {
      draft.drafts = draft.drafts.filter((x) => x.id !== d.id)
    })
    setTab('pos')
    onNotify(`تم استرجاع «${d.label}» إلى نقطة البيع.`)
  }

  async function deleteDraft(id: string) {
    await onCommit((draft) => {
      draft.drafts = draft.drafts.filter((x) => x.id !== id)
    })
    onNotify('تم حذف الفاتورة المعلّقة.')
  }

  function openReturnModal(inv: BusinessSaleInvoice) {
    setReturnInvoice(inv)
    setReturnNote('')
    const defaults: Record<string, string> = {}
    for (const line of inv.lines) {
      const returned = getReturnedQtyForLine(data, inv.id, line.itemId, line.variantId)
      const avail = Math.max(0, line.qty - returned)
      defaults[line.itemId] = String(avail)
    }
    setReturnQtys(defaults)
  }

  async function submitReturn() {
    if (!returnInvoice) return
    const items = returnInvoice.lines
      .map((line) => ({ itemId: line.itemId, variantId: line.variantId, qty: Number(returnQtys[line.itemId]) || 0 }))
      .filter((i) => i.qty > 0)
    if (items.length === 0) {
      onNotify('حدّد كمية مرتجعة أكبر من صفر لصنف واحد على الأقل.')
      return
    }
    try {
      await onCommit((draft) => {
        applySaleReturn(draft, {
          originalInvoiceId: returnInvoice.id,
          cashboxId: returnInvoice.cashboxId || defaultCbId,
          date: localToday(),
          note: returnNote.trim(),
          items,
        })
      })
      setReturnInvoice(null)
      onNotify('تم تسجيل مرتجع المبيعات وإرجاع الكميات إلى المستودع.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تسجيل المرتجع.')
    }
  }

  const summary = useMemo(() => getSalesSummary(data), [data])

  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase()
    return salesInvoicesOnly.filter((inv) => {
      if (invFilter !== 'all' && inv.kind !== invFilter) return false
      if (!q) return true
      return (
        inv.number.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.note.toLowerCase().includes(q)
      )
    })
  }, [salesInvoicesOnly, invFilter, invSearch])

  function handleExportInvoicesExcel() {
    const rows = filteredInvoices.map((inv) => ({
      الرقم: inv.number,
      النوع: inv.kind === 'sale' ? 'مبيعات' : 'مرتجع مبيعات',
      التاريخ: inv.date,
      العميل: inv.customerName,
      المستودع: inv.warehouseName,
      الدفع: PAYMENT_METHOD_LABELS[inv.paymentMethod],
      الإجمالي: inv.total,
      المدفوع: inv.paidAmount,
      المتبقي: inv.remainingAmount,
      التكلفة: inv.cogsTotal,
      الربح: inv.grossProfit,
      ملاحظات: inv.note,
    }))
    exportExcel(`sanad-sales-${localToday()}`, 'المبيعات والمرتجعات', rows)
    onNotify('تم تصدير سجل المبيعات إلى Excel.')
  }

  async function shareInvoice(inv: BusinessSaleInvoice) {
    const title = `${inv.kind === 'sale' ? 'فاتورة مبيعات' : 'مرتجع مبيعات'} ${inv.number}`
    const lines = [
      `${data.profile.facilityName} — ${title}`,
      `التاريخ: ${inv.date} ${inv.time}`,
      `العميل: ${inv.customerName}`,
      ...inv.lines.map((l) => `• ${l.itemName}: ${l.qty} × ${l.unitPrice} = ${formatMoney(l.lineTotal, inv.currency, nf)}`),
      `الإجمالي: ${formatMoney(inv.total, inv.currency, nf)}`,
      `المدفوع: ${formatMoney(inv.paidAmount, inv.currency, nf)}`,
      ...(inv.remainingAmount > 0 ? [`المتبقي (آجل): ${formatMoney(inv.remainingAmount, inv.currency, nf)}`] : []),
      ...(inv.note ? [`ملاحظة: ${inv.note}`] : []),
    ]
    const outcome = await shareTextContent({ title, text: lines.join('\n') })
    if (outcome === 'copied') onNotify('تم نسخ تفاصيل الفاتورة للمشاركة.')
    else if (outcome === 'failed') onNotify('تعذرت مشاركة الفاتورة.')
  }

  async function saveInvoiceMeta() {
    if (!viewingInvoice) return
    const nextCustomer = editInvCustomer.trim() || 'عميل نقدي'
    const nextNote = editInvNote.trim()
    const targetId = viewingInvoice.id
    await onCommit((draft) => {
      const target = draft.invoices.find((i) => i.id === targetId)
      if (!target) return
      target.customerName = nextCustomer
      target.note = nextNote
      draft.activityLog.unshift(createBusinessActivity('تعديل بيانات فاتورة', 'sales', `${target.number} · ${nextCustomer}`, target.id))
      draft.activityLog = draft.activityLog.slice(0, 300)
    })
    setViewingInvoice({ ...viewingInvoice, customerName: nextCustomer, note: nextNote })
    setEditingInvoiceMeta(false)
    onNotify('تم تحديث بيانات الفاتورة بنجاح.')
  }

  function printThermalReceipt(inv: BusinessSaleInvoice) {
    const widthCss = paperWidthCss(data.settings.invoice.paperSize)
    const linesHtml = inv.lines
      .map(
        (l) => `
        <tr>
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
      <div style="text-align:center;">
        <h3 style="margin:0;">${escapeHtml(data.profile.facilityName)}</h3>
        ${data.settings.invoice.showPhone && data.profile.phone ? `<div>${escapeHtml(data.profile.phone)}</div>` : ''}
        ${data.settings.invoice.showAddress && data.profile.address ? `<div>${escapeHtml(data.profile.address)}</div>` : ''}
        ${data.settings.invoice.headerNote ? `<div>${escapeHtml(data.settings.invoice.headerNote)}</div>` : ''}
      </div>
      <div class="sep"></div>
      <div class="row"><span>${inv.kind === 'sale' ? 'فاتورة مبيعات' : 'مرتجع مبيعات'}</span><strong>${escapeHtml(inv.number)}</strong></div>
      <div class="row"><span>التاريخ</span><span>${escapeHtml(inv.date)} ${escapeHtml(inv.time)}</span></div>
      <div class="row"><span>العميل</span><span>${escapeHtml(inv.customerName)}</span></div>
      <div class="row"><span>المستودع</span><span>${escapeHtml(inv.warehouseName)}</span></div>
      <table><thead><tr><th>الصنف</th><th style="text-align:center;">ك</th><th style="text-align:center;">سعر</th><th style="text-align:left;">إجمالي</th></tr></thead><tbody>${linesHtml}</tbody></table>
      <div class="sep"></div>
      <div class="row"><span>المجموع الفرعي</span><span>${escapeHtml(formatMoney(inv.subtotal, inv.currency, nf))}</span></div>
      ${inv.discount > 0 ? `<div class="row"><span>الخصم</span><span>-${escapeHtml(formatMoney(inv.discount, inv.currency, nf))}</span></div>` : ''}
      ${inv.taxAmount > 0 ? `<div class="row"><span>الضريبة (${escapeHtml(inv.taxRate)}%)</span><span>${escapeHtml(formatMoney(inv.taxAmount, inv.currency, nf))}</span></div>` : ''}
      <div class="row" style="font-size:14px;"><strong>الإجمالي</strong><strong>${escapeHtml(formatMoney(inv.total, inv.currency, nf))}</strong></div>
      <div class="row"><span>المدفوع</span><span>${escapeHtml(formatMoney(inv.paidAmount, inv.currency, nf))}</span></div>
      ${inv.remainingAmount > 0 ? `<div class="row"><span>المتبقي (آجل)</span><strong>${escapeHtml(formatMoney(inv.remainingAmount, inv.currency, nf))}</strong></div>` : ''}
      ${inv.note ? `<div style="margin-top:6px;">ملاحظة: ${escapeHtml(inv.note)}</div>` : ''}
      <div class="sep"></div>
      <div style="text-align:center;">${escapeHtml(data.settings.invoice.footerNote || 'شكراً لتعاملكم معنا')}</div>
      </body></html>`
    const ok = printHtmlDocument(html)
    if (!ok) onNotify('تعذر فتح نافذة الطباعة.')
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-tabs matching unified SANAD segmented pills */}
      <div
        className="flex gap-1.5 overflow-x-auto rounded-2xl p-1.5 border"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
        role="tablist"
      >
        {([
          { id: 'pos', label: 'نقطة البيع', icon: ShoppingCart },
          { id: 'invoices', label: `الفواتير والمرتجعات (${salesInvoicesOnly.length})`, icon: FileText },
          { id: 'drafts', label: `المعلّقة (${data.drafts.length})`, icon: Clock },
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
              className="flex flex-1 shrink-0 min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap border-0"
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

      {/* TAB 1: POS */}
      {tab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4 items-start">
          {/* Catalog picker */}
          <section className="panel flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Field label="مستودع الصرف">
                <select
                  className="form-input"
                  value={effectiveWhId}
                  onChange={(e) => setPosWhId(e.target.value)}
                >
                  {activeWarehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="فئة التسعير">
                <select
                  className="form-input"
                  value={priceTierId}
                  onChange={(e) => switchPriceTier(e.target.value as BusinessPriceTierId)}
                >
                  {enabledTiers.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="relative">
              <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--muted)' }} />
              <input
                className="form-input pr-9"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="ابحث بالاسم أو امسح الباركود واضغط Enter..."
              />
            </div>

            {activeItems.length === 0 ? (
              <EmptyState
                title="لا توجد أصناف للبيع بعد"
                description="انتقل إلى قسم المخزون لإضافة أصناف وتحديد كمياتها وأسعارها."
                icon={<ShoppingCart size={24} />}
              />
            ) : catalogItems.length === 0 ? (
              <p className="text-xs text-center py-6 m-0" style={{ color: 'var(--muted)' }}>لا توجد أصناف مطابقة للبحث.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[520px] overflow-y-auto">
                {catalogItems.map((item) => {
                  const avail = effectiveWhId ? getItemAvailableQty(data, item.id, effectiveWhId) : 0
                  const price = item.prices[priceTierId] ?? item.prices.retail ?? 0
                  const out = avail <= 0
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={out}
                      onClick={() => addItemToCart(item.id)}
                      className="rounded-xl border p-3 text-right flex flex-col gap-1 transition-colors cursor-pointer"
                      style={{
                        borderColor: out ? 'var(--border)' : 'var(--border-strong)',
                        background: 'var(--surface-soft)',
                        opacity: out ? 0.55 : 1,
                      }}
                    >
                      <strong className="text-xs font-extrabold line-clamp-2">{item.name}</strong>
                      <span className="text-sm font-extrabold tabular-nums" style={{ color: 'var(--color-brand)' }}>
                        {formatMoney(price, currency, nf)}
                      </span>
                      <span className="text-[11px] tabular-nums" style={{ color: out ? 'var(--color-danger)' : 'var(--muted)' }}>
                        {out ? 'نفد المخزون' : `متاح: ${avail}`}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {/* Cart & Checkout */}
          <section className="panel flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold m-0">الفاتورة الحالية ({cart.length})</h2>
              {cart.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => void holdDraft()}>
                  <PauseCircle size={15} /> تعليق
                </Button>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="text-xs py-6 text-center m-0 rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)', color: 'var(--muted)' }}>
                اضغط على أي صنف لإضافته إلى السلة.
              </p>
            ) : (
              <div className="flex flex-col divide-y max-h-[260px] overflow-y-auto" style={{ borderColor: 'var(--border)' }}>
                {cart.map((line) => {
                  const item = activeItems.find((i) => i.id === line.itemId)
                  if (!item) return null
                  const avail = effectiveWhId ? getItemAvailableQty(data, item.id, effectiveWhId) : 0
                  const lineNet = roundMoney(Math.max(0, line.qty * line.unitPrice - line.discount))
                  return (
                    <div key={line.itemId} className="py-2.5 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-xs font-extrabold truncate">{item.name}</strong>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((l) => l.itemId !== line.itemId))}
                          className="cursor-pointer"
                          style={{ color: 'var(--color-danger)' }}
                          aria-label="حذف الصنف"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className="icon-button"
                            style={{ width: 32, height: 32 }}
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((l) => (l.itemId === line.itemId ? { ...l, qty: Math.max(1, l.qty - 1) } : l)),
                              )
                            }
                          >
                            <Minus size={13} />
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={avail}
                            className="form-input w-14 text-center tabular-nums"
                            style={{ minHeight: 32, padding: '2px 4px' }}
                            value={line.qty}
                            onChange={(e) => {
                              const next = Math.max(1, Math.min(avail, Number(e.target.value) || 1))
                              setCart((prev) => prev.map((l) => (l.itemId === line.itemId ? { ...l, qty: next } : l)))
                            }}
                          />
                          <button
                            type="button"
                            className="icon-button"
                            style={{ width: 32, height: 32 }}
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((l) => {
                                  if (l.itemId !== line.itemId) return l
                                  if (l.qty + 1 > avail) {
                                    onNotify(`المتاح فقط ${avail}.`)
                                    return l
                                  }
                                  return { ...l, qty: l.qty + 1 }
                                }),
                              )
                            }
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="form-input w-20 text-center tabular-nums"
                          style={{ minHeight: 32, padding: '2px 4px' }}
                          value={line.unitPrice}
                          onChange={(e) => {
                            const nextPrice = Math.max(0, Number(e.target.value) || 0)
                            setCart((prev) => prev.map((l) => (l.itemId === line.itemId ? { ...l, unitPrice: nextPrice } : l)))
                          }}
                          aria-label="سعر الوحدة"
                        />
                        <strong>{formatMoney(lineNet, currency, nf)}</strong>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {activeCustomers.length > 0 && (
              <Field label="العميل المسجّل (اختياري)">
                <select
                  className="form-input"
                  value={partyId}
                  onChange={(e) => selectLinkedCustomer(e.target.value)}
                >
                  <option value="">— عميل نقدي / غير مسجّل —</option>
                  {activeCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.creditLimit > 0 ? ` (حد ${formatMoney(c.creditLimit, currency, nf)})` : ''}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <div className="form-grid-two">
              <Field label="اسم العميل">
                <input
                  className="form-input"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value)
                    if (partyId) setPartyId('')
                  }}
                  placeholder="عميل نقدي"
                />
              </Field>
              <Field label="طريقة الدفع">
                <select className="form-input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as BusinessPaymentMethod)}>
                  <option value="cash">نقدي</option>
                  <option value="credit">آجل</option>
                  <option value="mixed">دفعة جزئية + آجل</option>
                </select>
              </Field>
            </div>

            <div className="form-grid-two">
              {paymentMethod !== 'credit' && (
                <Field label="الصندوق">
                  <select className="form-input" value={effectiveCbId} onChange={(e) => setPosCbId(e.target.value)}>
                    {activeCashboxes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="خصم إجمالي">
                <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={invoiceDiscount} onChange={(e) => setInvoiceDiscount(e.target.value)} />
              </Field>
            </div>

            {paymentMethod === 'mixed' && (
              <Field label={`المبلغ المدفوع الآن (${currency})`}>
                <input type="number" min="0" max={cartTotals.total} step="0.01" className="form-input tabular-nums" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
              </Field>
            )}

            <Field label="ملاحظة (اختياري)">
              <input className="form-input" value={saleNote} onChange={(e) => setSaleNote(e.target.value)} placeholder="تظهر أسفل الفاتورة" />
            </Field>

            {/* Totals strip */}
            <div className="rounded-xl border p-3.5 text-xs flex flex-col gap-1.5 tabular-nums" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
              <div className="flex justify-between">
                <span style={{ color: 'var(--muted)' }}>المجموع الفرعي</span>
                <strong>{formatMoney(cartTotals.subtotal, currency, nf)}</strong>
              </div>
              {cartTotals.discount > 0 && (
                <div className="flex justify-between">
                  <span style={{ color: 'var(--muted)' }}>الخصم</span>
                  <strong>−{formatMoney(cartTotals.discount, currency, nf)}</strong>
                </div>
              )}
              {cartTotals.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span style={{ color: 'var(--muted)' }}>الضريبة ({data.settings.tax.defaultRate}%)</span>
                  <strong>{formatMoney(cartTotals.taxAmount, currency, nf)}</strong>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold pt-1.5 border-t" style={{ borderColor: 'var(--border)', color: 'var(--color-brand)' }}>
                <span>الإجمالي النهائي</span>
                <span>{formatMoney(cartTotals.total, currency, nf)}</span>
              </div>
              {cartTotals.total > 0 && <AmountWordsHint value={cartTotals.total} currency={currency} />}
              {cart.length > 0 && (
                <div className="text-[11px] flex justify-between pt-1" style={{ color: 'var(--muted)' }}>
                  <span>التكلفة (المتوسط المرجح): {formatMoney(cartTotals.cogsTotal, currency, nf)}</span>
                  <span>مجمل الربح: {formatMoney(cartTotals.grossProfit, currency, nf)}</span>
                </div>
              )}
            </div>

            <Button type="button" onClick={() => void submitSale()} disabled={busy || cart.length === 0}>
              {busy ? 'جارٍ الإصدار...' : 'اعتماد وإصدار الفاتورة'}
            </Button>
          </section>
        </div>
      )}

      {/* TAB 2: INVOICES & RETURNS */}
      {tab === 'invoices' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MiniStat label="صافي المبيعات" value={formatMoney(summary.netSales, currency, nf)} hint={`${summary.salesCount} فاتورة · ${summary.returnsCount} مرتجع`} />
            <MiniStat label="المحصل نقداً" value={formatMoney(summary.collectedCash, currency, nf)} hint="داخل الصناديق" />
            <MiniStat label="الآجل المتبقي" value={formatMoney(summary.creditOutstanding, currency, nf)} hint="ذمم قيد التحصيل" />
            <MiniStat label="مجمل الربح" value={formatMoney(summary.netProfit, currency, nf)} hint={`التكلفة: ${formatMoney(summary.netCogs, currency, nf)}`} />
          </div>

          <section className="panel flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <input
                  className="form-input flex-1 min-w-[180px]"
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="بحث برقم الفاتورة أو اسم العميل..."
                />
                <select className="form-input max-w-[160px]" value={invFilter} onChange={(e) => setInvFilter(e.target.value as 'all' | 'sale' | 'sale_return')}>
                  <option value="all">الكل</option>
                  <option value="sale">مبيعات</option>
                  <option value="sale_return">مرتجعات</option>
                </select>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleExportInvoicesExcel}>
                <Download size={14} /> Excel
              </Button>
            </div>

            {filteredInvoices.length === 0 ? (
              <p className="text-xs text-center py-6 m-0" style={{ color: 'var(--muted)' }}>لا توجد فواتير مسجلة بعد.</p>
            ) : (
              <div className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
                {filteredInvoices.map((inv) => (
                  <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="font-mono text-sm" dir="ltr">{inv.number}</strong>
                        <span style={{ color: inv.kind === 'sale_return' ? 'var(--color-danger)' : 'var(--color-brand)' }} className="font-bold">
                          {inv.kind === 'sale_return' ? 'مرتجع' : 'مبيعات'}
                        </span>
                        {inv.status === 'returned' && <span style={{ color: 'var(--muted)' }}>· مُرتجعة بالكامل</span>}
                      </div>
                      <span className="block mt-0.5" style={{ color: 'var(--muted)' }}>
                        {inv.customerName} · {formatDate(inv.date)} · {PAYMENT_METHOD_LABELS[inv.paymentMethod]} · {inv.warehouseName}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <div className="text-left">
                        <strong className="block text-sm">{formatMoney(inv.total, inv.currency, nf)}</strong>
                        {inv.remainingAmount > 0 && (
                          <span style={{ color: 'var(--color-danger)' }}>متبقي {formatMoney(inv.remainingAmount, inv.currency, nf)}</span>
                        )}
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={() => setViewingInvoice(inv)}>
                        عرض
                      </Button>
                      {inv.kind === 'sale' && inv.status !== 'returned' && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => openReturnModal(inv)}>
                          <RotateCcw size={14} /> مرتجع
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: SUSPENDED DRAFTS */}
      {tab === 'drafts' && (
        <section className="panel flex flex-col gap-3">
          {data.drafts.length === 0 ? (
            <EmptyState
              title="لا توجد فواتير معلّقة"
              description="يمكنك تعليق أي سلة داخل نقطة البيع والعودة لإتمامها لاحقاً."
              icon={<Clock size={24} />}
            />
          ) : (
            <div className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
              {data.drafts.map((d) => (
                <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <strong className="text-sm block">{d.label}</strong>
                    <span style={{ color: 'var(--muted)' }}>{d.lines.length} أصناف · {formatDate(d.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" onClick={() => void resumeDraft(d)}>
                      <Play size={14} /> استرجاع للبيع
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => void deleteDraft(d.id)}>
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* VIEW INVOICE MODAL */}
      <Modal
        open={Boolean(viewingInvoice)}
        onClose={() => { setViewingInvoice(null); setEditingInvoiceMeta(false) }}
        title={viewingInvoice ? `تفاصيل ${viewingInvoice.number}` : 'الفاتورة'}
      >
        {viewingInvoice && (
          <div className="form-stack text-xs">
            <div className="flex flex-wrap justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--border)' }}>
              <div>
                <strong className="block text-sm">{viewingInvoice.customerName}</strong>
                <span style={{ color: 'var(--muted)' }}>{viewingInvoice.date} {viewingInvoice.time} · {viewingInvoice.warehouseName}</span>
                {viewingInvoice.note && <span className="block mt-0.5" style={{ color: 'var(--muted)' }}>ملاحظة: {viewingInvoice.note}</span>}
              </div>
              <strong className="text-base tabular-nums" style={{ color: 'var(--color-brand)' }}>
                {formatMoney(viewingInvoice.total, viewingInvoice.currency, nf)}
              </strong>
            </div>

            {editingInvoiceMeta && (
              <div className="rounded-xl border p-3 flex flex-col gap-2" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
                <Field label="اسم العميل">
                  <input className="form-input" value={editInvCustomer} onChange={(e) => setEditInvCustomer(e.target.value)} />
                </Field>
                <Field label="ملاحظة الفاتورة">
                  <input className="form-input" value={editInvNote} onChange={(e) => setEditInvNote(e.target.value)} />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditingInvoiceMeta(false)}>إلغاء</Button>
                  <Button type="button" size="sm" onClick={() => void saveInvoiceMeta()}>حفظ التعديل</Button>
                </div>
              </div>
            )}

            <div className="flex flex-col divide-y tabular-nums" style={{ borderColor: 'var(--border)' }}>
              {viewingInvoice.lines.map((l, idx) => (
                <div key={idx} className="py-2 flex items-center justify-between gap-2">
                  <span>{l.itemName} ({l.qty} × {formatMoney(l.unitPrice, viewingInvoice.currency, nf)})</span>
                  <strong>{formatMoney(l.lineTotal, viewingInvoice.currency, nf)}</strong>
                </div>
              ))}
            </div>
            <div className="rounded-xl border p-3 flex flex-col gap-1 tabular-nums" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
              <div className="flex justify-between"><span>المدفوع</span><strong>{formatMoney(viewingInvoice.paidAmount, viewingInvoice.currency, nf)}</strong></div>
              <div className="flex justify-between"><span>المتبقي</span><strong>{formatMoney(viewingInvoice.remainingAmount, viewingInvoice.currency, nf)}</strong></div>
              <div className="flex justify-between"><span>التكلفة</span><span>{formatMoney(viewingInvoice.cogsTotal, viewingInvoice.currency, nf)}</span></div>
              <div className="flex justify-between"><span>مجمل الربح</span><strong>{formatMoney(viewingInvoice.grossProfit, viewingInvoice.currency, nf)}</strong></div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditInvCustomer(viewingInvoice.customerName)
                  setEditInvNote(viewingInvoice.note)
                  setEditingInvoiceMeta(true)
                }}
              >
                <Pencil size={14} /> تعديل البيانات
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void shareInvoice(viewingInvoice)}>
                <Share2 size={14} /> مشاركة
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => printThermalReceipt(viewingInvoice)}>
                <Printer size={14} /> طباعة
              </Button>
              <Button type="button" size="sm" onClick={() => { setViewingInvoice(null); setEditingInvoiceMeta(false) }}>إغلاق</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* RETURN MODAL */}
      <Modal open={Boolean(returnInvoice)} onClose={() => setReturnInvoice(null)} title={returnInvoice ? `مرتجع فاتورة ${returnInvoice.number}` : 'مرتجع مبيعات'}>
        {returnInvoice && (
          <div className="form-stack text-xs">
            <p className="m-0" style={{ color: 'var(--muted)' }}>
              تُعاد الكميات المرتجعة تلقائياً إلى {returnInvoice.warehouseName} بنفس تكلفتها الأصلية ويُحدّث الصندوق.
            </p>
            {returnInvoice.lines.map((line) => {
              const returned = getReturnedQtyForLine(data, returnInvoice.id, line.itemId, line.variantId)
              const maxRet = Math.max(0, line.qty - returned)
              return (
                <div key={line.itemId} className="flex items-center justify-between gap-2 py-2 border-b" style={{ borderColor: 'var(--border)' }}>
                  <div>
                    <strong className="block">{line.itemName}</strong>
                    <span style={{ color: 'var(--muted)' }}>مباع {line.qty} · متاح للإرجاع {maxRet}</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={maxRet}
                    step="any"
                    className="form-input w-24 tabular-nums"
                    value={returnQtys[line.itemId] ?? '0'}
                    onChange={(e) => setReturnQtys((prev) => ({ ...prev, [line.itemId]: e.target.value }))}
                  />
                </div>
              )
            })}
            <Field label="سبب المرتجع (اختياري)">
              <input className="form-input" value={returnNote} onChange={(e) => setReturnNote(e.target.value)} placeholder="اختياري" />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReturnInvoice(null)}>إلغاء</Button>
              <Button type="button" onClick={() => void submitReturn()}>
                <RotateCcw size={15} /> اعتماد المرتجع
              </Button>
            </div>
          </div>
        )}
      </Modal>
      {/* CREDIT LIMIT OVERRIDE MODAL */}
      <Modal
        open={Boolean(creditOverrideMessage)}
        onClose={() => setCreditOverrideMessage(null)}
        title="تجاوز الحد الائتماني للعميل"
      >
        <div className="form-stack text-sm">
          <p className="m-0 leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
            {creditOverrideMessage}
          </p>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            وفق سياسة المنشأة الحالية (تحذير وموافقة)، لا تُصدر الفاتورة الآجلة إلا بعد موافقتك الصريحة.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreditOverrideMessage(null)}>
              إلغاء وتعديل الدفع
            </Button>
            <Button type="button" onClick={() => void submitSale(true)} disabled={busy}>
              موافقة وإصدار الفاتورة
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

function MiniStat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border p-4 flex flex-col gap-1" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
      <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>{label}</span>
      <strong className="text-xl font-extrabold tabular-nums truncate">{value}</strong>
      <span className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>{hint}</span>
    </div>
  )
}
