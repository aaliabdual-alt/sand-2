'use client'

import { useMemo, useState } from 'react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Pencil,
  Play,
  Printer,
  ReceiptText,
  Share2,
  Trash2,
} from 'lucide-react'
import { getCashboxLiveBalance } from '@/lib/sind/business-sales'
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  VOUCHER_KIND_LABELS,
  applyCashboxClosing,
  applyCashboxTransfer,
  applyGeneralVoucher,
  canEditOrDeleteMovement,
  deleteBusinessCashMovement,
  getCashMovementSummary,
  updateBusinessCashMovement,
} from '@/lib/sind/business-vouchers'
import type { BusinessCashMovement, BusinessDraft, BusinessVaultData } from '@/lib/sind/business-types'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { escapeHtml, paperWidthCss, printHtmlDocument, shareTextContent } from '@/lib/sind/share-print'
import { formatDate, formatMoney, roundMoney } from '@/lib/sind/calculations'
import { AmountWordsHint, Button, EmptyState, Field, Modal } from '../ui'

type VouchersTab = 'vouchers' | 'closing' | 'drafts'

export function VouchersPanel({
  data,
  onCommit,
  onNotify,
  onResumeDraftToPos,
}: {
  data: BusinessVaultData
  onCommit: (mutate: (draft: BusinessVaultData) => void) => Promise<void>
  onNotify: (message: string) => void
  onResumeDraftToPos?: (draft: BusinessDraft) => void
}) {
  const [tab, setTab] = useState<VouchersTab>('vouchers')

  const activeCashboxes = useMemo(() => data.cashboxes.filter((c) => !c.archived), [data.cashboxes])
  const activeParties = useMemo(() => data.parties.filter((p) => !p.archived), [data.parties])
  const defaultCbId = activeCashboxes.find((c) => c.isDefault)?.id ?? activeCashboxes[0]?.id ?? ''
  const currency = data.settings.baseCurrency
  const nf = data.settings.numberFormat

  // Filters
  const [search, setSearch] = useState('')
  const [filterBoxId, setFilterBoxId] = useState('')
  const [filterDir, setFilterDir] = useState<'all' | 'in' | 'out'>('all')

  // Voucher Modal
  const [voucherModalKind, setVoucherModalKind] = useState<'receipt' | 'payment' | 'income' | 'expense' | null>(null)
  const [vBoxId, setVBoxId] = useState(defaultCbId)
  const [vAmount, setVAmount] = useState('')
  const [vCategory, setVCategory] = useState('')
  const [vPartyId, setVPartyId] = useState('')
  const [vDate, setVDate] = useState(localToday())
  const [vNote, setVNote] = useState('')

  // Transfer Modal
  const [transferOpen, setTransferOpen] = useState(false)
  const [tFromId, setTFromId] = useState(defaultCbId)
  const [tToId, setTToId] = useState(activeCashboxes[1]?.id ?? defaultCbId)
  const [tAmount, setTAmount] = useState('')
  const [tDate, setTDate] = useState(localToday())
  const [tNote, setTNote] = useState('')

  // Closing state
  const [cBoxId, setCBoxId] = useState(defaultCbId)
  const [cCurrency, setCCurrency] = useState(currency)
  const [cCounted, setCCounted] = useState('')
  const [cNote, setCNote] = useState('')
  const [cPostAdj, setCPostAdj] = useState(true)

  // Edit / Delete movement state
  const [editingMovement, setEditingMovement] = useState<BusinessCashMovement | null>(null)
  const [editBoxId, setEditBoxId] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editCategory, setEditCategory] = useState('')
  const [editDate, setEditDate] = useState('')
  const [editNote, setEditNote] = useState('')
  const [deletingMovement, setDeletingMovement] = useState<BusinessCashMovement | null>(null)

  const summary = useMemo(
    () => getCashMovementSummary(data, { cashboxId: filterBoxId || undefined }),
    [data, filterBoxId],
  )

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase()
    return data.cashMovements.filter((m) => {
      if (filterBoxId && m.cashboxId !== filterBoxId) return false
      if (filterDir !== 'all' && m.direction !== filterDir) return false
      if (!q) return true
      return (
        m.reference.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.cashboxName.toLowerCase().includes(q) ||
        m.note.toLowerCase().includes(q)
      )
    })
  }, [data.cashMovements, filterBoxId, filterDir, search])

  const effectiveCloseBoxId = cBoxId || defaultCbId
  const effectiveCloseBox = activeCashboxes.find((c) => c.id === effectiveCloseBoxId)
  const closeCurrencies = useMemo(() => {
    if (!effectiveCloseBox) return [currency]
    return Array.from(new Set([...(effectiveCloseBox.currencies ?? []), effectiveCloseBox.currency, currency]))
  }, [effectiveCloseBox, currency])
  const effectiveCloseCurr = closeCurrencies.includes(cCurrency) ? cCurrency : (effectiveCloseBox?.currency ?? currency)
  const expectedCloseBalance = effectiveCloseBoxId
    ? getCashboxLiveBalance(data, effectiveCloseBoxId, effectiveCloseCurr)
    : 0
  const parsedCounted = cCounted.trim() === '' ? expectedCloseBalance : Math.max(0, roundMoney(Number(cCounted) || 0))
  const closeVariance = roundMoney(parsedCounted - expectedCloseBalance)

  function openVoucherModal(kind: 'receipt' | 'payment' | 'income' | 'expense') {
    setVoucherModalKind(kind)
    setVBoxId(defaultCbId)
    setVAmount('')
    setVCategory(
      kind === 'expense'
        ? DEFAULT_EXPENSE_CATEGORIES[0]
        : kind === 'income'
          ? DEFAULT_INCOME_CATEGORIES[0]
          : VOUCHER_KIND_LABELS[kind],
    )
    setVPartyId('')
    setVDate(localToday())
    setVNote('')
  }

  async function submitVoucher() {
    if (!voucherModalKind) return
    try {
      await onCommit((draft) => {
        applyGeneralVoucher(draft, {
          kind: voucherModalKind,
          cashboxId: vBoxId || defaultCbId,
          amount: Number(vAmount) || 0,
          category: vCategory,
          partyId: vPartyId || undefined,
          date: vDate || localToday(),
          note: vNote,
        })
      })
      const label = VOUCHER_KIND_LABELS[voucherModalKind]
      setVoucherModalKind(null)
      onNotify(`تم تسجيل ${label} وتحديث رصيد الصندوق بنجاح.`)
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تسجيل السند.')
    }
  }

  function openTransferModal() {
    setTFromId(defaultCbId)
    const second = activeCashboxes.find((c) => c.id !== defaultCbId)?.id ?? defaultCbId
    setTToId(second)
    setTAmount('')
    setTDate(localToday())
    setTNote('')
    setTransferOpen(true)
  }

  async function submitTransfer() {
    try {
      await onCommit((draft) => {
        applyCashboxTransfer(draft, {
          fromCashboxId: tFromId,
          toCashboxId: tToId,
          amount: Number(tAmount) || 0,
          date: tDate || localToday(),
          note: tNote,
        })
      })
      setTransferOpen(false)
      onNotify('تم تنفيذ التحويل بين الصندوقين بنجاح.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تنفيذ التحويل.')
    }
  }

  async function submitClosing() {
    if (!effectiveCloseBoxId) {
      onNotify('لا يوجد صندوق نشط للإغلاق.')
      return
    }
    try {
      await onCommit((draft) => {
        applyCashboxClosing(draft, {
          cashboxId: effectiveCloseBoxId,
          currency: effectiveCloseCurr,
          countedAmount: parsedCounted,
          date: localToday(),
          note: cNote,
          postAdjustment: cPostAdj,
        })
      })
      setCCounted('')
      setCNote('')
      onNotify('تم حفظ إغلاق ومطابقة الصندوق بنجاح.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر إغلاق الصندوق.')
    }
  }

  async function deleteDraft(id: string) {
    await onCommit((draft) => {
      draft.drafts = draft.drafts.filter((d) => d.id !== id)
    })
    onNotify('تم حذف المسودة المعلّقة.')
  }

  function handleExportExcel() {
    const rows = filteredMovements.map((m) => ({
      المرجع: m.reference,
      التاريخ: m.date,
      الصندوق: m.cashboxName,
      النوع: m.direction === 'in' ? 'وارد' : 'صادر',
      التصنيف: m.category,
      المبلغ: m.amount,
      العملة: m.currency,
      ملاحظة: m.note,
    }))
    exportExcel(`sanad-vouchers-${localToday()}`, 'السندات وحركات الصناديق', rows)
    onNotify('تم تصدير سجل السندات إلى Excel.')
  }

  function openEditMovement(m: BusinessCashMovement) {
    setEditingMovement(m)
    setEditBoxId(m.cashboxId)
    setEditAmount(String(m.amount))
    setEditCategory(m.category)
    setEditDate(m.date)
    setEditNote(m.note)
  }

  async function saveEditMovement() {
    if (!editingMovement) return
    try {
      await onCommit((draft) => {
        updateBusinessCashMovement(draft, {
          id: editingMovement.id,
          cashboxId: editBoxId || editingMovement.cashboxId,
          amount: Number(editAmount) || 0,
          category: editCategory,
          date: editDate || editingMovement.date,
          note: editNote,
        })
      })
      setEditingMovement(null)
      onNotify('تم تعديل السند وتحديث الرصيد بنجاح.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تعديل السند.')
    }
  }

  async function confirmDeleteMovement() {
    if (!deletingMovement) return
    try {
      await onCommit((draft) => {
        deleteBusinessCashMovement(draft, deletingMovement.id)
      })
      setDeletingMovement(null)
      onNotify('تم حذف السند وتحديث الأرصدة بنجاح.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حذف السند.')
    }
  }

  async function shareVoucher(m: BusinessCashMovement) {
    const title = `${m.direction === 'in' ? 'سند قبض' : 'سند صرف'} ${m.reference}`
    const text = [
      `${data.profile.facilityName} — ${title}`,
      `التاريخ: ${m.date}`,
      `الصندوق: ${m.cashboxName}`,
      `البند: ${m.category}`,
      `المبلغ: ${formatMoney(m.amount, m.currency, nf)}`,
      ...(m.note ? [`ملاحظة: ${m.note}`] : []),
    ].join('\n')
    const outcome = await shareTextContent({ title, text })
    if (outcome === 'copied') onNotify('تم نسخ تفاصيل السند للمشاركة.')
    else if (outcome === 'failed') onNotify('تعذرت مشاركة السند.')
  }

  function printVoucher(m: BusinessCashMovement) {
    const widthCss = paperWidthCss(data.settings.invoice.paperSize)
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${escapeHtml(m.reference)}</title>
      <style>body{font-family:Cairo,Tahoma,sans-serif;width:${widthCss};margin:0 auto;padding:12px;color:#111;font-size:12px;}
      .row{display:flex;justify-content:space-between;margin:5px 0;}.sep{border-top:1px dashed #777;margin:10px 0;}</style></head>
      <body>
      <div style="text-align:center;"><h3 style="margin:0;">${escapeHtml(data.profile.facilityName)}</h3><div>${m.direction === 'in' ? 'سند قبض / وارد' : 'سند صرف / صادر'}</div></div>
      <div class="sep"></div>
      <div class="row"><span>المرجع</span><strong>${escapeHtml(m.reference)}</strong></div>
      <div class="row"><span>التاريخ</span><span>${escapeHtml(m.date)}</span></div>
      <div class="row"><span>الصندوق</span><span>${escapeHtml(m.cashboxName)}</span></div>
      <div class="row"><span>البند</span><span>${escapeHtml(m.category)}</span></div>
      <div class="sep"></div>
      <div class="row" style="font-size:15px;"><strong>المبلغ</strong><strong>${escapeHtml(formatMoney(m.amount, m.currency, nf))}</strong></div>
      ${m.note ? `<div style="margin-top:8px;">ملاحظة: ${escapeHtml(m.note)}</div>` : ''}
      <div class="sep"></div>
      <div style="text-align:center;">${escapeHtml(data.settings.invoice.footerNote || 'شكراً لتعاملكم')}</div>
      </body></html>`
    const ok = printHtmlDocument(html)
    if (!ok) onNotify('تعذر فتح نافذة الطباعة.')
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-tabs */}
      <div
        className="flex gap-1.5 overflow-x-auto rounded-2xl p-1.5 border"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
        role="tablist"
      >
        {([
          { id: 'vouchers', label: `السندات والحركات (${data.cashMovements.length})`, icon: ReceiptText },
          { id: 'closing', label: `إغلاق الصناديق (${data.cashClosings.length})`, icon: Lock },
          { id: 'drafts', label: `المسودات المعلّقة (${data.drafts.length})`, icon: Clock },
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

      {/* TAB 1: VOUCHERS & CASH MOVEMENTS */}
      {tab === 'vouchers' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MiniStat label="إجمالي الوارد" value={formatMoney(summary.totalIn, currency, nf)} hint="مبيعات + قبض + إيرادات" tone="success" />
            <MiniStat label="إجمالي الصادر" value={formatMoney(summary.totalOut, currency, nf)} hint="مشتريات + صرف + مصروفات" tone="brand" />
            <MiniStat label="صافي التدفق" value={formatMoney(summary.netFlow, currency, nf)} hint={`${summary.count} حركة مسجلة`} />
            <MiniStat label="التحويلات الداخلية" value={String(summary.transfersCount)} hint="بين الصناديق والخزائن" />
          </div>

          <section className="panel flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" onClick={() => openVoucherModal('receipt')}>
                  <ArrowDownLeft size={15} /> سند قبض
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => openVoucherModal('income')}>
                  إيراد متنوع
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => openVoucherModal('payment')}>
                  <ArrowUpRight size={15} /> سند صرف
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => openVoucherModal('expense')}>
                  مصروف تشغيلي
                </Button>
                {activeCashboxes.length >= 2 && (
                  <Button type="button" variant="ghost" size="sm" onClick={openTransferModal}>
                    <ArrowLeftRight size={15} /> تحويل بين صندوقين
                  </Button>
                )}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleExportExcel}>
                <Download size={14} /> Excel
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                className="form-input flex-1 min-w-[180px]"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالمرجع أو البند أو الصندوق أو الملاحظة..."
              />
              <select className="form-input max-w-[170px]" value={filterBoxId} onChange={(e) => setFilterBoxId(e.target.value)}>
                <option value="">كل الصناديق</option>
                {activeCashboxes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select className="form-input max-w-[130px]" value={filterDir} onChange={(e) => setFilterDir(e.target.value as 'all' | 'in' | 'out')}>
                <option value="all">الكل</option>
                <option value="in">وارد</option>
                <option value="out">صادر</option>
              </select>
            </div>

            {filteredMovements.length === 0 ? (
              <EmptyState
                title="لا توجد سندات أو حركات نقدية"
                description="أضف سند قبض أو صرف أو مصروف تشغيلي أو تحويلاً بين الصناديق."
                icon={<ReceiptText size={24} />}
              />
            ) : (
              <div className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
                {filteredMovements.slice(0, 100).map((m) => (
                  <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          background: m.direction === 'in' ? 'rgba(16, 185, 129, 0.14)' : 'var(--color-brand-soft)',
                          color: m.direction === 'in' ? '#059669' : 'var(--color-brand)',
                        }}
                      >
                        {m.direction === 'in' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm font-black">{m.category}</strong>
                          <span className="font-mono text-[11px]" dir="ltr" style={{ color: 'var(--muted)' }}>{m.reference}</span>
                        </div>
                        <span className="block mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                          {m.cashboxName} · {formatDate(m.date)}{m.note ? ` · ${m.note}` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 tabular-nums">
                      <strong
                        className="text-sm font-black ml-1"
                        style={{ color: m.direction === 'in' ? '#059669' : 'var(--color-brand)' }}
                      >
                        {m.direction === 'in' ? '+' : '−'}{formatMoney(m.amount, m.currency, nf)}
                      </strong>
                      {canEditOrDeleteMovement(m) && (
                        <>
                          <Button type="button" variant="ghost" size="sm" onClick={() => openEditMovement(m)} aria-label="تعديل السند">
                            <Pencil size={14} />
                          </Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setDeletingMovement(m)} aria-label="حذف السند">
                            <Trash2 size={14} style={{ color: 'var(--color-danger)' }} />
                          </Button>
                        </>
                      )}
                      <Button type="button" variant="ghost" size="sm" onClick={() => void shareVoucher(m)} aria-label="مشاركة السند">
                        <Share2 size={14} />
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => printVoucher(m)} aria-label="طباعة السند">
                        <Printer size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: CASHBOX CLOSING / RECONCILIATION */}
      {tab === 'closing' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.1fr] gap-4 items-start">
          <section className="panel form-stack">
            <h2 className="text-base font-extrabold m-0">إغلاق ومطابقة صندوق</h2>
            <div className="form-grid-two">
              <Field label="الصندوق">
                <select className="form-input" value={effectiveCloseBoxId} onChange={(e) => setCBoxId(e.target.value)}>
                  {activeCashboxes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="العملة">
                <select className="form-input" value={effectiveCloseCurr} onChange={(e) => setCCurrency(e.target.value)}>
                  {closeCurrencies.map((curr) => (
                    <option key={curr} value={curr}>{curr}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="rounded-xl border p-3.5 text-xs flex justify-between items-center tabular-nums" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
              <span style={{ color: 'var(--muted)' }}>الرصيد الدفتري المتوقع</span>
              <strong className="text-base">{formatMoney(expectedCloseBalance, effectiveCloseCurr, nf)}</strong>
            </div>

            <Field label={`المبلغ الفعلي المعدود (${effectiveCloseCurr})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                className="form-input tabular-nums"
                value={cCounted}
                onChange={(e) => setCCounted(e.target.value)}
                placeholder={String(expectedCloseBalance)}
              />
            </Field>

            <div
              className="rounded-xl border p-3 text-xs flex justify-between items-center tabular-nums"
              style={{
                borderColor: closeVariance === 0 ? 'var(--border)' : closeVariance > 0 ? 'var(--color-brand)' : 'var(--color-danger)',
                background: closeVariance === 0 ? 'var(--surface-soft)' : closeVariance > 0 ? 'var(--color-brand-soft)' : 'var(--surface-soft)',
              }}
            >
              <span>الفرق (الفعلي − الدفتري)</span>
              <strong style={{ color: closeVariance === 0 ? 'var(--ink)' : closeVariance > 0 ? 'var(--color-brand)' : 'var(--color-danger)' }}>
                {closeVariance === 0
                  ? 'مطابق تماماً (0)'
                  : closeVariance > 0
                    ? `فائض +${formatMoney(closeVariance, effectiveCloseCurr, nf)}`
                    : `عجز ${formatMoney(closeVariance, effectiveCloseCurr, nf)}`}
              </strong>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                className="accent-[var(--color-brand)]"
                checked={cPostAdj}
                onChange={(e) => setCPostAdj(e.target.checked)}
              />
              تسوية الرصيد الدفتري تلقائياً ليطابق المبلغ الفعلي عند وجود فرق
            </label>

            <Field label="ملاحظة الإغلاق (اختياري)">
              <input className="form-input" value={cNote} onChange={(e) => setCNote(e.target.value)} placeholder="مثال: إغلاق وردية المساء" />
            </Field>

            <Button type="button" onClick={() => void submitClosing()}>
              <CheckCircle2 size={15} /> اعتماد إغلاق الصندوق
            </Button>
          </section>

          <section className="panel flex flex-col gap-3">
            <h2 className="text-base font-extrabold m-0">سجل الإغلاقات السابقة ({data.cashClosings.length})</h2>
            {data.cashClosings.length === 0 ? (
              <p className="text-xs text-center py-6 m-0" style={{ color: 'var(--muted)' }}>
                لم تُسجّل أي عمليات إغلاق صندوق بعد.
              </p>
            ) : (
              <div className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
                {data.cashClosings.map((cls) => (
                  <div key={cls.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <div>
                      <strong className="block text-sm">{cls.cashboxName} · <span className="font-mono text-xs" dir="ltr">{cls.reference}</span></strong>
                      <span style={{ color: 'var(--muted)' }}>
                        {formatDate(cls.date)} {cls.time} · الدفتري {formatMoney(cls.expectedAmount, cls.currency, nf)} · الفعلي {formatMoney(cls.countedAmount, cls.currency, nf)}
                        {cls.adjustmentPosted ? ' · تمت التسوية' : ''}
                      </span>
                    </div>
                    <strong
                      style={{
                        color: cls.status === 'balanced' ? 'var(--muted)' : cls.status === 'overage' ? 'var(--color-brand)' : 'var(--color-danger)',
                      }}
                    >
                      {cls.status === 'balanced'
                        ? 'مطابق'
                        : cls.status === 'overage'
                          ? `فائض +${formatMoney(cls.variance, cls.currency, nf)}`
                          : `عجز ${formatMoney(cls.variance, cls.currency, nf)}`}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: CENTRALIZED DRAFTS */}
      {tab === 'drafts' && (
        <section className="panel flex flex-col gap-3">
          {data.drafts.length === 0 ? (
            <EmptyState
              title="لا توجد مسودات أو فواتير معلّقة"
              description="أي فاتورة تعلّقها داخل نقطة البيع تظهر هنا لاسترجاعها أو حذفها في أي وقت."
              icon={<Clock size={24} />}
            />
          ) : (
            <div className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
              {data.drafts.map((d) => (
                <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <strong className="text-sm block">{d.label}</strong>
                    <span style={{ color: 'var(--muted)' }}>
                      {d.lines.length} أصناف · {formatDate(d.createdAt)}{d.customerName ? ` · ${d.customerName}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {onResumeDraftToPos && (
                      <Button type="button" size="sm" onClick={() => onResumeDraftToPos(d)}>
                        <Play size={14} /> استكمال في نقطة البيع
                      </Button>
                    )}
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

      {/* GENERAL VOUCHER MODAL */}
      <Modal
        open={Boolean(voucherModalKind)}
        onClose={() => setVoucherModalKind(null)}
        title={voucherModalKind ? VOUCHER_KIND_LABELS[voucherModalKind] : 'سند جديد'}
      >
        {voucherModalKind && (
          <div className="form-stack">
            <div className="form-grid-two">
              <Field label="الصندوق">
                <select className="form-input" value={vBoxId} onChange={(e) => setVBoxId(e.target.value)}>
                  {activeCashboxes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="التاريخ">
                <input type="date" className="form-input" value={vDate} onChange={(e) => setVDate(e.target.value)} />
              </Field>
            </div>
            <Field label={`المبلغ (${currency}) *`}>
              <input type="number" min="0.01" step="0.01" className="form-input tabular-nums" value={vAmount} onChange={(e) => setVAmount(e.target.value)} placeholder="0" />
            </Field>
            {Number(vAmount) > 0 && <AmountWordsHint value={Number(vAmount)} currency={currency} />}
            <Field label="البند / التصنيف">
              {voucherModalKind === 'expense' ? (
                <select className="form-input" value={vCategory} onChange={(e) => setVCategory(e.target.value)}>
                  {DEFAULT_EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              ) : voucherModalKind === 'income' ? (
                <select className="form-input" value={vCategory} onChange={(e) => setVCategory(e.target.value)}>
                  {DEFAULT_INCOME_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              ) : (
                <input className="form-input" value={vCategory} onChange={(e) => setVCategory(e.target.value)} />
              )}
            </Field>
            {(voucherModalKind === 'receipt' || voucherModalKind === 'payment') && activeParties.length > 0 && (
              <Field label="ربط بعميل أو مورد (اختياري)">
                <select className="form-input" value={vPartyId} onChange={(e) => setVPartyId(e.target.value)}>
                  <option value="">— سند عام دون ربط بحساب —</option>
                  {activeParties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="ملاحظة / بيان">
              <input className="form-input" value={vNote} onChange={(e) => setVNote(e.target.value)} placeholder="اختياري" />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setVoucherModalKind(null)}>إلغاء</Button>
              <Button type="button" onClick={() => void submitVoucher()}>اعتماد السند</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* TRANSFER BETWEEN CASHBOXES MODAL */}
      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="تحويل نقدي بين صندوقين">
        <div className="form-stack">
          <div className="form-grid-two">
            <Field label="من صندوق">
              <select className="form-input" value={tFromId} onChange={(e) => setTFromId(e.target.value)}>
                {activeCashboxes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="إلى صندوق">
              <select className="form-input" value={tToId} onChange={(e) => setTToId(e.target.value)}>
                {activeCashboxes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="form-grid-two">
            <Field label={`المبلغ (${currency}) *`}>
              <input type="number" min="0.01" step="0.01" className="form-input tabular-nums" value={tAmount} onChange={(e) => setTAmount(e.target.value)} placeholder="0" />
            </Field>
            <Field label="التاريخ">
              <input type="date" className="form-input" value={tDate} onChange={(e) => setTDate(e.target.value)} />
            </Field>
          </div>
          {Number(tAmount) > 0 && <AmountWordsHint value={Number(tAmount)} currency={currency} />}
          <Field label="ملاحظة (اختياري)">
            <input className="form-input" value={tNote} onChange={(e) => setTNote(e.target.value)} placeholder="مثال: توريد اليومية للخزينة الرئيسية" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>إلغاء</Button>
            <Button type="button" onClick={() => void submitTransfer()}>
              <ArrowLeftRight size={15} /> تنفيذ التحويل
            </Button>
          </div>
        </div>
      </Modal>

      {/* EDIT VOUCHER MODAL */}
      <Modal open={Boolean(editingMovement)} onClose={() => setEditingMovement(null)} title={editingMovement ? `تعديل ${editingMovement.reference}` : 'تعديل سند'}>
        {editingMovement && (
          <div className="form-stack">
            {editingMovement.voucherKind !== 'transfer' && (
              <Field label="الصندوق">
                <select className="form-input" value={editBoxId} onChange={(e) => setEditBoxId(e.target.value)}>
                  {activeCashboxes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
            )}
            <div className="form-grid-two">
              <Field label={`المبلغ (${editingMovement.currency}) *`}>
                <input type="number" min="0.01" step="0.01" className="form-input tabular-nums" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} />
              </Field>
              <Field label="التاريخ">
                <input type="date" className="form-input" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
              </Field>
            </div>
            <Field label="البند / التصنيف">
              <input className="form-input" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
            </Field>
            <Field label="ملاحظة / بيان">
              <input className="form-input" value={editNote} onChange={(e) => setEditNote(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingMovement(null)}>إلغاء</Button>
              <Button type="button" onClick={() => void saveEditMovement()}>حفظ التعديلات</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* DELETE VOUCHER CONFIRM MODAL */}
      <Modal open={Boolean(deletingMovement)} onClose={() => setDeletingMovement(null)} title="تأكيد حذف السند">
        {deletingMovement && (
          <div className="form-stack text-sm">
            <p className="m-0 leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              هل أنت متأكد من حذف <strong>{deletingMovement.category}</strong> ({deletingMovement.reference}) بمبلغ{' '}
              <strong>{formatMoney(deletingMovement.amount, deletingMovement.currency, nf)}</strong>؟
              {deletingMovement.voucherKind === 'transfer' && ' سيُحذف طرفا التحويل معاً.'}
              {deletingMovement.partyId && ' سيُزال القيد المرتبط من كشف حساب الجهة أيضاً.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDeletingMovement(null)}>إلغاء</Button>
              <Button type="button" variant="danger" onClick={() => void confirmDeleteMovement()}>حذف نهائي</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function MiniStat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: string
  hint: string
  tone?: 'default' | 'success' | 'brand'
}) {
  const isSuccess = tone === 'success'
  const isBrand = tone === 'brand'
  return (
    <div
      className="rounded-2xl border p-4 flex flex-col gap-1"
      style={{
        background: isSuccess
          ? 'rgba(16, 185, 129, 0.08)'
          : isBrand
            ? 'var(--color-brand-soft)'
            : 'var(--surface)',
        borderColor: isSuccess
          ? 'rgba(16, 185, 129, 0.28)'
          : isBrand
            ? 'color-mix(in srgb, var(--color-brand) 26%, var(--border))'
            : 'var(--border)',
        boxShadow: '0 4px 14px rgba(15, 23, 42, .035)',
      }}
    >
      <span
        className="text-xs font-extrabold"
        style={{ color: isSuccess ? '#059669' : isBrand ? 'var(--color-brand)' : 'var(--muted)' }}
      >
        {label}
      </span>
      <strong
        className="text-xl font-black tabular-nums truncate"
        style={{ color: isSuccess ? '#059669' : isBrand ? 'var(--color-brand)' : 'var(--ink)' }}
      >
        {value}
      </strong>
      <span className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>{hint}</span>
    </div>
  )
}
