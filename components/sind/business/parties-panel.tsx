'use client'

import { useMemo, useState } from 'react'
import {
  Archive,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  Users,
  Wallet,
} from 'lucide-react'
import {
  LEDGER_KIND_LABELS,
  PARTY_ROLE_LABELS,
  applyPartyReceiptOrPayment,
  getAllPartiesTotals,
  getPartyBalance,
  upsertBusinessParty,
} from '@/lib/sind/business-parties'
import type {
  BusinessParty,
  BusinessPartyRole,
  BusinessPriceTierId,
  BusinessVaultData,
} from '@/lib/sind/business-types'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { escapeHtml, printHtmlDocument, shareTextContent } from '@/lib/sind/share-print'
import { formatDate, formatMoney } from '@/lib/sind/calculations'
import { Button, EmptyState, Field, Modal } from '../ui'

export function PartiesPanel({
  data,
  onCommit,
  onNotify,
  initialRoleFilter = 'all',
}: {
  data: BusinessVaultData
  onCommit: (mutate: (draft: BusinessVaultData) => void) => Promise<void>
  onNotify: (message: string) => void
  initialRoleFilter?: 'all' | BusinessPartyRole
}) {
  const [roleFilter, setRoleFilter] = useState<'all' | BusinessPartyRole>(initialRoleFilter)
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)

  // Add/Edit party modal
  const [partyModalOpen, setPartyModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pName, setPName] = useState('')
  const [pPhone, setPPhone] = useState('')
  const [pAddress, setPAddress] = useState('')
  const [pRole, setPRole] = useState<BusinessPartyRole>('customer')
  const [pTier, setPTier] = useState<BusinessPriceTierId>('retail')
  const [pCreditLimit, setPCreditLimit] = useState('0')
  const [pOpeningAmt, setPOpeningAmt] = useState('0')
  const [pOpeningDir, setPOpeningDir] = useState<'receivable' | 'payable'>('receivable')
  const [pNotes, setPNotes] = useState('')

  // Receipt / Payment voucher modal
  const [voucherParty, setVoucherParty] = useState<BusinessParty | null>(null)
  const [voucherKind, setVoucherKind] = useState<'receipt' | 'payment'>('receipt')
  const [voucherAmount, setVoucherAmount] = useState('')
  const [voucherCbId, setVoucherCbId] = useState('')
  const [voucherDate, setVoucherDate] = useState(localToday())
  const [voucherNote, setVoucherNote] = useState('')

  // Statement modal
  const [statementParty, setStatementParty] = useState<BusinessParty | null>(null)

  const activeCashboxes = useMemo(() => data.cashboxes.filter((c) => !c.archived), [data.cashboxes])
  const defaultCbId = activeCashboxes.find((c) => c.isDefault)?.id ?? activeCashboxes[0]?.id ?? ''
  const currency = data.settings.baseCurrency
  const nf = data.settings.numberFormat
  const totals = useMemo(() => getAllPartiesTotals(data), [data])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return data.parties.filter((p) => {
      if (!showArchived && p.archived) return false
      if (roleFilter === 'customer' && p.role !== 'customer' && p.role !== 'both') return false
      if (roleFilter === 'supplier' && p.role !== 'supplier' && p.role !== 'both') return false
      if (roleFilter === 'both' && p.role !== 'both') return false
      if (!q) return true
      return p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || p.phone.includes(q)
    })
  }, [data.parties, roleFilter, search, showArchived])

  function openNewParty() {
    setEditingId(null)
    setPName('')
    setPPhone('')
    setPAddress('')
    setPRole(roleFilter === 'supplier' ? 'supplier' : roleFilter === 'both' ? 'both' : 'customer')
    setPTier('retail')
    setPCreditLimit('0')
    setPOpeningAmt('0')
    setPOpeningDir('receivable')
    setPNotes('')
    setPartyModalOpen(true)
  }

  function openEditParty(p: BusinessParty) {
    setEditingId(p.id)
    setPName(p.name)
    setPPhone(p.phone)
    setPAddress(p.address)
    setPRole(p.role)
    setPTier(p.priceTierId)
    setPCreditLimit(String(p.creditLimit || 0))
    setPOpeningAmt(String(Math.abs(p.openingBalance || 0)))
    setPOpeningDir(p.openingBalance < 0 ? 'payable' : 'receivable')
    setPNotes(p.notes)
    setPartyModalOpen(true)
  }

  async function saveParty() {
    const absOpen = Math.max(0, Number(pOpeningAmt) || 0)
    const signedOpening = pOpeningDir === 'payable' ? -absOpen : absOpen
    try {
      await onCommit((draft) => {
        upsertBusinessParty(draft, {
          id: editingId ?? undefined,
          name: pName,
          phone: pPhone,
          address: pAddress,
          role: pRole,
          priceTierId: pTier,
          creditLimit: Number(pCreditLimit) || 0,
          openingBalance: editingId ? undefined : signedOpening,
          notes: pNotes,
        })
      })
      setPartyModalOpen(false)
      onNotify(editingId ? 'تم تحديث بيانات الجهة.' : 'تمت إضافة الجهة وفتح كشف حسابها.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حفظ الجهة.')
    }
  }

  async function toggleArchive(p: BusinessParty) {
    await onCommit((draft) => {
      const target = draft.parties.find((x) => x.id === p.id)
      if (!target) return
      target.archived = !target.archived
      target.updatedAt = new Date().toISOString()
    })
    onNotify(p.archived ? 'تمت استعادة الجهة.' : 'تمت أرشفة الجهة مع بقاء كشفها محفوظاً.')
  }

  function openVoucher(p: BusinessParty, kind: 'receipt' | 'payment') {
    setVoucherParty(p)
    setVoucherKind(kind)
    setVoucherAmount('')
    setVoucherCbId(defaultCbId)
    setVoucherDate(localToday())
    setVoucherNote('')
  }

  async function submitVoucher() {
    if (!voucherParty) return
    try {
      await onCommit((draft) => {
        applyPartyReceiptOrPayment(draft, {
          partyId: voucherParty.id,
          cashboxId: voucherCbId || defaultCbId,
          kind: voucherKind,
          amount: Number(voucherAmount) || 0,
          date: voucherDate || localToday(),
          note: voucherNote,
        })
      })
      setVoucherParty(null)
      onNotify(voucherKind === 'receipt' ? 'تم تسجيل سند القبض وتحديث الرصيد والصندوق.' : 'تم تسجيل سند الصرف وتحديث الرصيد والصندوق.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تسجيل السند.')
    }
  }

  const statementRows = useMemo(() => {
    if (!statementParty) return []
    let running = 0
    return data.partyLedgerEntries
      .filter((e) => e.partyId === statementParty.id)
      .map((e) => {
        running = Math.round((running + (e.debit || 0) - (e.credit || 0)) * 100) / 100
        return { ...e, running }
      })
  }, [statementParty, data.partyLedgerEntries])

  function exportStatementExcel() {
    if (!statementParty) return
    exportExcel(
      `sanad-statement-${statementParty.code}-${localToday()}`,
      'كشف الحساب',
      statementRows.map((r) => ({
        المرجع: r.reference,
        التاريخ: r.date,
        النوع: LEDGER_KIND_LABELS[r.kind],
        'مدين (لنا عليه)': r.debit,
        'دائن (له علينا)': r.credit,
        'الرصيد التراكمي': r.running,
        ملاحظات: r.note,
      })),
    )
    onNotify('تم تصدير كشف الحساب إلى Excel.')
  }

  return (
    <div className="flex flex-col gap-4">
      {/* KPI Strip matching Business Home emerald / soft-rose cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          className="rounded-2xl border p-4 flex items-center justify-between gap-2"
          style={{
            background: 'rgba(16, 185, 129, 0.09)',
            borderColor: 'rgba(16, 185, 129, 0.28)',
          }}
        >
          <div className="min-w-0">
            <span className="text-xs font-extrabold block" style={{ color: '#059669' }}>لنا عند العملاء (مدينون)</span>
            <strong className="text-xl font-black tabular-nums block mt-0.5 truncate" style={{ color: '#059669' }}>
              {formatMoney(totals.totalReceivable, currency, nf)}
            </strong>
          </div>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: '#10b981', color: '#ffffff' }}>
            <Wallet size={18} />
          </span>
        </div>

        <div
          className="rounded-2xl border p-4 flex items-center justify-between gap-2"
          style={{
            background: 'var(--color-brand-soft)',
            borderColor: 'color-mix(in srgb, var(--color-brand) 26%, var(--border))',
          }}
        >
          <div className="min-w-0">
            <span className="text-xs font-extrabold block" style={{ color: 'var(--color-brand)' }}>علينا للموردين (دائنون)</span>
            <strong className="text-xl font-black tabular-nums block mt-0.5 truncate" style={{ color: 'var(--color-brand)' }}>
              {formatMoney(totals.totalPayable, currency, nf)}
            </strong>
          </div>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: 'var(--color-brand)', color: '#ffffff' }}>
            <Wallet size={18} />
          </span>
        </div>

        <div
          className="rounded-2xl border p-4 flex items-center justify-between gap-2"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
        >
          <div className="min-w-0">
            <span className="text-xs font-extrabold block" style={{ color: 'var(--muted)' }}>صافي الذمم التجارية</span>
            <strong className="text-xl font-black tabular-nums block mt-0.5 truncate" style={{ color: 'var(--ink)' }}>
              {formatMoney(totals.netPosition, currency, nf)}
            </strong>
          </div>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: 'var(--surface-soft)', color: 'var(--ink)' }}>
            <Users size={18} />
          </span>
        </div>
      </div>

      {/* Filters & Add */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--muted)' }} />
            <input className="form-input pr-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بالاسم أو الكود أو الهاتف..." />
          </div>
          <select className="form-input max-w-[170px]" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | BusinessPartyRole)}>
            <option value="all">جميع الجهات</option>
            <option value="customer">العملاء</option>
            <option value="supplier">الموردون</option>
            <option value="both">مزدوج (عميل ومورد)</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer" style={{ color: 'var(--muted)' }}>
            <input type="checkbox" className="accent-[var(--color-brand)]" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            المؤرشف
          </label>
        </div>
        <Button type="button" onClick={openNewParty}>
          <Plus size={16} /> إضافة عميل / مورد
        </Button>
      </div>

      {/* Party List */}
      {filtered.length === 0 ? (
        <div className="panel">
          <EmptyState
            title="لا توجد جهات مسجلة"
            description="أضف عملاءك ومورديك لتتبع الذمم والحد الائتماني وسندات القبض والصرف."
            icon={<Users size={24} />}
            action={<Button type="button" onClick={openNewParty}><Plus size={15} /> إضافة أول جهة</Button>}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filtered.map((p) => {
            const bal = getPartyBalance(data, p.id).netBalance
            const overLimit = p.creditLimit > 0 && bal > p.creditLimit
            return (
              <article
                key={p.id}
                className="rounded-2xl border p-4 flex flex-col gap-3"
                style={{
                  background: 'var(--surface)',
                  borderColor: overLimit ? 'var(--color-danger)' : 'var(--border)',
                  opacity: p.archived ? 0.65 : 1,
                  boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl font-black text-base"
                      style={{
                        background: bal > 0 ? 'rgba(16, 185, 129, 0.14)' : bal < 0 ? 'var(--color-brand-soft)' : 'var(--surface-soft)',
                        color: bal > 0 ? '#059669' : bal < 0 ? 'var(--color-brand)' : 'var(--muted)',
                      }}
                    >
                      {p.name.trim().slice(0, 1) || 'ج'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-sm font-black">{p.name}</strong>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{ background: 'var(--surface-soft)', color: 'var(--muted)' }}
                        >
                          {PARTY_ROLE_LABELS[p.role]}
                        </span>
                        {overLimit && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-black"
                            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-danger)' }}
                          >
                            تجاوز الحد
                          </span>
                        )}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                        <span className="font-mono" dir="ltr">{p.code}</span>
                        {p.phone && <> · <span dir="ltr">{p.phone}</span></>}
                        {p.creditLimit > 0 && <> · حد ائتمان: {formatMoney(p.creditLimit, currency, nf)}</>}
                      </div>
                    </div>
                  </div>
                  <div className="text-left tabular-nums shrink-0">
                    <strong
                      className="text-base font-black block"
                      style={{ color: bal > 0 ? '#059669' : bal < 0 ? 'var(--color-brand)' : 'var(--ink)' }}
                    >
                      {formatMoney(Math.abs(bal), currency, nf)}
                    </strong>
                    <span
                      className="text-[11px] font-bold"
                      style={{ color: bal > 0 ? '#059669' : bal < 0 ? 'var(--color-brand)' : 'var(--muted)' }}
                    >
                      {bal > 0 ? 'لنا عنده' : bal < 0 ? 'علينا له' : 'متزن'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                  <Button type="button" size="sm" variant="outline" onClick={() => openVoucher(p, 'receipt')}>
                    <ArrowDownLeft size={14} /> سند قبض
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => openVoucher(p, 'payment')}>
                    <ArrowUpRight size={14} /> سند صرف
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setStatementParty(p)}>
                    <FileText size={14} /> كشف الحساب
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => openEditParty(p)}>
                    <Pencil size={13} /> تعديل
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void toggleArchive(p)}>
                    {p.archived ? <RotateCcw size={13} /> : <Archive size={13} />}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* ADD / EDIT PARTY MODAL */}
      <Modal open={partyModalOpen} onClose={() => setPartyModalOpen(false)} title={editingId ? 'تعديل جهة' : 'إضافة عميل أو مورد'}>
        <div className="form-stack">
          <Field label="الاسم الكامل / اسم الشركة *">
            <input className="form-input" value={pName} onChange={(e) => setPName(e.target.value)} placeholder="مثال: شركة الوادي للتجارة" />
          </Field>
          <div className="form-grid-two">
            <Field label="الصفة">
              <select className="form-input" value={pRole} onChange={(e) => setPRole(e.target.value as BusinessPartyRole)}>
                <option value="customer">عميل</option>
                <option value="supplier">مورد</option>
                <option value="both">عميل ومورد معاً (ذمة مزدوجة)</option>
              </select>
            </Field>
            <Field label="فئة التسعير الافتراضية">
              <select className="form-input" value={pTier} onChange={(e) => setPTier(e.target.value as BusinessPriceTierId)}>
                {data.priceTiers.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="form-grid-two">
            <Field label="رقم الهاتف">
              <input className="form-input" dir="ltr" value={pPhone} onChange={(e) => setPPhone(e.target.value)} />
            </Field>
            <Field label={`الحد الائتماني (${currency}) — 0 مفتوح`}>
              <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={pCreditLimit} onChange={(e) => setPCreditLimit(e.target.value)} />
            </Field>
          </div>
          {!editingId && (
            <div className="form-grid-two">
              <Field label="الرصيد الافتتاحي">
                <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={pOpeningAmt} onChange={(e) => setPOpeningAmt(e.target.value)} />
              </Field>
              <Field label="اتجاه الرصيد الافتتاحي">
                <select className="form-input" value={pOpeningDir} onChange={(e) => setPOpeningDir(e.target.value as 'receivable' | 'payable')}>
                  <option value="receivable">لنا عنده (مدين)</option>
                  <option value="payable">علينا له (دائن)</option>
                </select>
              </Field>
            </div>
          )}
          <Field label="العنوان">
            <input className="form-input" value={pAddress} onChange={(e) => setPAddress(e.target.value)} />
          </Field>
          <Field label="ملاحظات">
            <input className="form-input" value={pNotes} onChange={(e) => setPNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPartyModalOpen(false)}>إلغاء</Button>
            <Button type="button" onClick={() => void saveParty()}>حفظ</Button>
          </div>
        </div>
      </Modal>

      {/* RECEIPT / PAYMENT VOUCHER MODAL */}
      <Modal
        open={Boolean(voucherParty)}
        onClose={() => setVoucherParty(null)}
        title={voucherParty ? `${voucherKind === 'receipt' ? 'سند قبض من' : 'سند صرف إلى'}: ${voucherParty.name}` : 'سند مالي'}
      >
        <div className="form-stack">
          <div className="form-grid-two">
            <Field label={`المبلغ (${currency})`}>
              <input type="number" min="0.01" step="0.01" className="form-input tabular-nums" value={voucherAmount} onChange={(e) => setVoucherAmount(e.target.value)} />
            </Field>
            <Field label="التاريخ">
              <input type="date" className="form-input tabular-nums" value={voucherDate} onChange={(e) => setVoucherDate(e.target.value)} />
            </Field>
          </div>
          <Field label="الصندوق">
            <select className="form-input" value={voucherCbId} onChange={(e) => setVoucherCbId(e.target.value)}>
              {activeCashboxes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="بيان / ملاحظة">
            <input className="form-input" value={voucherNote} onChange={(e) => setVoucherNote(e.target.value)} placeholder="دفعة من الحساب..." />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setVoucherParty(null)}>إلغاء</Button>
            <Button type="button" onClick={() => void submitVoucher()}>اعتماد السند</Button>
          </div>
        </div>
      </Modal>

      {/* PARTY STATEMENT MODAL — matches Bottom-Center reference mockup */}
      <Modal
        open={Boolean(statementParty)}
        onClose={() => setStatementParty(null)}
        title="دفتر الدين وكشف الحساب"
        wide
      >
        {statementParty && (() => {
          const partyBal = getPartyBalance(data, statementParty.id)
          const totalDebit = statementRows.reduce((s, r) => s + (r.debit || 0), 0)
          const totalCredit = statementRows.reduce((s, r) => s + (r.credit || 0), 0)
          const net = partyBal.netBalance
          const handleShareStatement = async () => {
            const lines = [
              `${data.profile.facilityName} — كشف حساب: ${statementParty.name}`,
              `الرمز: ${statementParty.code}${statementParty.phone ? ` | ${statementParty.phone}` : ''}`,
              `عليه لي: ${formatMoney(totalDebit, currency, nf)}`,
              `له عندي: ${formatMoney(totalCredit, currency, nf)}`,
              `صافي الرصيد: ${formatMoney(Math.abs(net), currency, nf)} ${net > 0 ? '(لنا عليه)' : net < 0 ? '(له علينا)' : '(متزن)'}`,
            ]
            const outcome = await shareTextContent({
              title: `كشف حساب ${statementParty.name}`,
              text: lines.join('\n'),
            })
            if (outcome === 'copied') onNotify('تم نسخ ملخص كشف الحساب للمشاركة.')
            else if (outcome === 'failed') onNotify('تعذرت مشاركة كشف الحساب.')
          }
          const handlePrintStatement = () => {
            const rowsHtml = statementRows
              .map(
                (r) => `<tr>
                  <td>${escapeHtml(formatDate(r.date))}</td>
                  <td>${escapeHtml(r.reference)}</td>
                  <td>${escapeHtml(LEDGER_KIND_LABELS[r.kind])}${r.note ? ` — ${escapeHtml(r.note)}` : ''}</td>
                  <td>${r.debit > 0 ? escapeHtml(formatMoney(r.debit, currency, nf)) : '—'}</td>
                  <td>${r.credit > 0 ? escapeHtml(formatMoney(r.credit, currency, nf)) : '—'}</td>
                </tr>`,
              )
              .join('')
            const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>كشف حساب ${escapeHtml(statementParty.name)}</title>
              <style>body{font-family:Cairo,Tahoma,sans-serif;max-width:740px;margin:0 auto;padding:22px;color:#111;font-size:12.5px;}
              h2{margin:0 0 4px;color:#dc0a32;}table{width:100%;border-collapse:collapse;margin-top:14px;}
              th,td{border:1px solid #e5e7eb;padding:8px 10px;text-align:right;}th{background:#f8fafc;}</style></head>
              <body>
              <h2>${escapeHtml(data.profile.facilityName)} — كشف حساب</h2>
              <div>الجهة: <strong>${escapeHtml(statementParty.name)}</strong> (${escapeHtml(statementParty.code)}) ${statementParty.phone ? `· ${escapeHtml(statementParty.phone)}` : ''}</div>
              <div style="margin-top:8px;">عليه لي: <strong>${escapeHtml(formatMoney(totalDebit, currency, nf))}</strong> | له عندي: <strong>${escapeHtml(formatMoney(totalCredit, currency, nf))}</strong> | صافي الرصيد: <strong>${escapeHtml(formatMoney(Math.abs(net), currency, nf))} ${net > 0 ? '(لنا عليه)' : net < 0 ? '(علينا له)' : '(متزن)'}</strong></div>
              <table><thead><tr><th>التاريخ</th><th>المرجع</th><th>البيان</th><th>عليه (مدين)</th><th>له (دائن)</th></tr></thead>
              <tbody>${rowsHtml || '<tr><td colspan="5" style="text-align:center;">لا توجد حركات مسجلة</td></tr>'}</tbody></table>
              </body></html>`
            const ok = printHtmlDocument(html)
            if (!ok) onNotify('تعذر فتح نافذة الطباعة.')
          }
          return (
            <div className="form-stack gap-3">
              {/* Party Header Card */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3.5"
                style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <div className="min-w-0">
                  <strong className="block text-base font-black">{statementParty.name}</strong>
                  <span className="text-xs font-mono" dir="ltr" style={{ color: 'var(--muted)' }}>
                    {statementParty.phone || statementParty.code}
                  </span>
                </div>
                <span
                  className="rounded-xl px-3 py-1.5 text-xs font-extrabold"
                  style={{
                    background: net !== 0 ? 'var(--color-brand-soft)' : 'rgba(5, 150, 105, 0.12)',
                    color: net !== 0 ? 'var(--color-brand)' : '#059669',
                  }}
                >
                  {net === 0 ? 'رصيد متزن' : 'رصيد مستحق'}
                </span>
              </div>

              {/* 2-Column Green / Red Summary Cards */}
              <div className="grid grid-cols-2 gap-2.5">
                <div
                  className="rounded-2xl border p-3.5 text-center"
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                  <span className="block text-xs font-extrabold" style={{ color: 'var(--ink)' }}>
                    عليه لي
                  </span>
                  <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>(مدين لي)</span>
                  <strong className="mt-1.5 block text-lg font-black tabular-nums" style={{ color: '#059669' }}>
                    {formatMoney(totalDebit, currency, nf)}
                  </strong>
                </div>
                <div
                  className="rounded-2xl border p-3.5 text-center"
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                  <span className="block text-xs font-extrabold" style={{ color: 'var(--ink)' }}>
                    له عندي
                  </span>
                  <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>(مدين له)</span>
                  <strong className="mt-1.5 block text-lg font-black tabular-nums" style={{ color: 'var(--color-brand)' }}>
                    {formatMoney(totalCredit, currency, nf)}
                  </strong>
                </div>
              </div>

              {/* Net Balance Strip */}
              <div
                className="rounded-2xl border px-4 py-3 text-center"
                style={{
                  background: 'var(--color-brand-soft)',
                  borderColor: 'color-mix(in srgb, var(--color-brand) 25%, var(--border))',
                }}
              >
                <span className="block text-xs font-bold" style={{ color: 'var(--muted)' }}>
                  صافي الرصيد {net > 0 ? '(لنا عليه)' : net < 0 ? '(علينا له)' : '(متزن)'}
                </span>
                <strong
                  className="mt-0.5 block text-xl font-black tabular-nums"
                  style={{ color: net > 0 ? '#059669' : net < 0 ? 'var(--color-brand)' : 'var(--ink)' }}
                >
                  {formatMoney(Math.abs(net), currency, nf)}
                </strong>
              </div>

              {/* Movements List */}
              <div className="flex items-center justify-between pt-1">
                <strong className="text-sm font-extrabold">سجل الحركات</strong>
                <Button type="button" variant="ghost" size="sm" onClick={exportStatementExcel}>
                  <Download size={14} /> Excel
                </Button>
              </div>
              {statementRows.length === 0 ? (
                <p className="text-center py-6 m-0 text-xs" style={{ color: 'var(--muted)' }}>
                  لا توجد حركات مسجلة لهذه الجهة بعد.
                </p>
              ) : (
                <div className="flex flex-col divide-y rounded-2xl border px-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                  {statementRows.map((row) => {
                    const isDebit = row.debit > 0
                    return (
                      <div key={row.id} className="flex items-center justify-between gap-2 py-3 text-xs">
                        <div className="min-w-0">
                          <strong className="block text-xs sm:text-sm font-extrabold">
                            {LEDGER_KIND_LABELS[row.kind]}
                          </strong>
                          <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>
                            {formatDate(row.date)} · <span className="font-mono">{row.reference}</span>
                            {row.note ? ` · ${row.note}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          {isDebit ? (
                            <ArrowLeft size={16} style={{ color: 'var(--color-brand)' }} />
                          ) : (
                            <ArrowRight size={16} style={{ color: '#059669' }} />
                          )}
                          <strong
                            className="text-sm font-black"
                            style={{ color: isDebit ? 'var(--color-brand)' : '#059669' }}
                          >
                            {formatMoney(isDebit ? row.debit : row.credit, currency, nf)}
                          </strong>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Action Buttons: Add, Print, Share */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                <Button
                  type="button"
                  className="justify-center min-h-[44px] rounded-xl"
                  onClick={() => {
                    const target = statementParty
                    setStatementParty(null)
                    openVoucher(target, net >= 0 ? 'receipt' : 'payment')
                  }}
                >
                  <Plus size={16} /> إضافة حركة
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="justify-center min-h-[44px] rounded-xl"
                  onClick={handlePrintStatement}
                >
                  <Printer size={15} /> طباعة الكشف
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="justify-center min-h-[44px] rounded-xl"
                  onClick={() => void handleShareStatement()}
                >
                  <Share2 size={15} /> مشاركة الكشف
                </Button>
              </div>
            </div>
          )
        })()}
      </Modal>
    </div>
  )
}
