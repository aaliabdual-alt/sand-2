import { appendPartyLedger } from './business-parties'
import { getCashboxLiveBalance } from './business-sales'
import {
  createBusinessActivity,
  type BusinessCashClosing,
  type BusinessCashMovement,
  type BusinessVaultData,
  type BusinessVoucherKind,
} from './business-types'

function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function genId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes)
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function isoToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function localTime() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export const VOUCHER_KIND_LABELS: Record<BusinessVoucherKind, string> = {
  receipt: 'سند قبض',
  payment: 'سند صرف',
  income: 'إيراد متنوع',
  expense: 'مصروف تشغيلي',
  transfer: 'تحويل بين صندوقين',
  closing_adjustment: 'تسوية إغلاق صندوق',
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  'إيجار',
  'رواتب وأجور',
  'كهرباء ومياه',
  'نقل وشحن',
  'صيانة',
  'اتصالات وإنترنت',
  'ضيافة ونثريات',
  'دعاية وإعلان',
  'أخرى',
]

export const DEFAULT_INCOME_CATEGORIES = [
  'إيراد خدمات',
  'عمولات',
  'إيجارات مقبوضة',
  'استرداد مصروف',
  'إيرادات أخرى',
]

export interface GeneralVoucherInput {
  kind: 'receipt' | 'payment' | 'income' | 'expense'
  cashboxId: string
  amount: number
  currency?: string
  category?: string
  partyId?: string
  date?: string
  note?: string
}

export function applyGeneralVoucher(draft: BusinessVaultData, input: GeneralVoucherInput): BusinessCashMovement {
  const amount = roundMoney(Number(input.amount) || 0)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('يجب أن يكون مبلغ السند أكبر من صفر.')
  }
  const cashbox = draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
  if (!cashbox) throw new Error('الصندوق المحدد غير موجود أو مؤرشف.')

  const party = input.partyId ? draft.parties.find((p) => p.id === input.partyId && !p.archived) : undefined
  if (input.partyId && !party) throw new Error('العميل أو المورد المحدد غير موجود أو مؤرشف.')

  const isIn = input.kind === 'receipt' || input.kind === 'income'
  const currency = (input.currency || cashbox.currency || draft.settings.baseCurrency).toUpperCase()
  const date = input.date || isoToday()
  const prefix = input.kind === 'receipt' ? 'RCV' : input.kind === 'payment' ? 'PAY' : input.kind === 'income' ? 'INC' : 'EXP'
  const seq = draft.cashMovements.filter((m) => m.reference.startsWith(`${prefix}-`)).length + 1
  const reference = `${prefix}-${String(seq).padStart(4, '0')}`
  const category = (input.category ?? '').trim() || VOUCHER_KIND_LABELS[input.kind]
  const note = (input.note ?? '').trim() || (party ? `${category} · ${party.name}` : category)

  const movement: BusinessCashMovement = {
    id: genId(),
    reference,
    date,
    cashboxId: cashbox.id,
    cashboxName: cashbox.name,
    direction: isIn ? 'in' : 'out',
    category,
    amount,
    currency,
    partyId: party?.id,
    voucherKind: input.kind,
    note,
    createdAt: new Date().toISOString(),
  }

  draft.cashMovements.unshift(movement)

  if (party && (input.kind === 'receipt' || input.kind === 'payment')) {
    appendPartyLedger(draft, {
      reference,
      date,
      partyId: party.id,
      partyName: party.name,
      kind: input.kind,
      debit: input.kind === 'payment' ? amount : 0,
      credit: input.kind === 'receipt' ? amount : 0,
      currency,
      note,
    })
  }

  draft.activityLog.unshift(
    createBusinessActivity(
      VOUCHER_KIND_LABELS[input.kind],
      'voucher',
      `${reference} · ${cashbox.name} · ${amount} ${currency}${party ? ` · ${party.name}` : ''}`,
      movement.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return movement
}

export interface CashboxTransferInput {
  fromCashboxId: string
  toCashboxId: string
  amount: number
  currency?: string
  date?: string
  note?: string
}

export function applyCashboxTransfer(
  draft: BusinessVaultData,
  input: CashboxTransferInput,
): { reference: string; outMovement: BusinessCashMovement; inMovement: BusinessCashMovement } {
  const amount = roundMoney(Number(input.amount) || 0)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('يجب أن يكون مبلغ التحويل أكبر من صفر.')
  }
  if (input.fromCashboxId === input.toCashboxId) {
    throw new Error('اختر صندوقين مختلفين لإجراء التحويل.')
  }
  const fromBox = draft.cashboxes.find((c) => c.id === input.fromCashboxId && !c.archived)
  const toBox = draft.cashboxes.find((c) => c.id === input.toCashboxId && !c.archived)
  if (!fromBox || !toBox) {
    throw new Error('أحد الصندوقين غير موجود أو مؤرشف.')
  }

  const currency = (input.currency || fromBox.currency || draft.settings.baseCurrency).toUpperCase()
  const date = input.date || isoToday()
  const existingTransfers = new Set(
    draft.cashMovements.filter((m) => m.voucherKind === 'transfer').map((m) => m.reference),
  ).size
  const reference = `TRF-${String(existingTransfers + 1).padStart(4, '0')}`
  const baseNote = (input.note ?? '').trim() || `تحويل من ${fromBox.name} إلى ${toBox.name}`
  const createdAt = new Date().toISOString()

  const outMovement: BusinessCashMovement = {
    id: genId(),
    reference,
    date,
    cashboxId: fromBox.id,
    cashboxName: fromBox.name,
    direction: 'out',
    category: 'تحويل صادر',
    amount,
    currency,
    relatedCashboxId: toBox.id,
    voucherKind: 'transfer',
    note: baseNote,
    createdAt,
  }

  const inMovement: BusinessCashMovement = {
    id: genId(),
    reference,
    date,
    cashboxId: toBox.id,
    cashboxName: toBox.name,
    direction: 'in',
    category: 'تحويل وارد',
    amount,
    currency,
    relatedCashboxId: fromBox.id,
    voucherKind: 'transfer',
    note: baseNote,
    createdAt,
  }

  draft.cashMovements.unshift(inMovement, outMovement)
  draft.activityLog.unshift(
    createBusinessActivity(
      'تحويل بين صندوقين',
      'voucher',
      `${reference} · ${fromBox.name} ← ${toBox.name} · ${amount} ${currency}`,
      outMovement.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return { reference, outMovement, inMovement }
}

export interface CashboxClosingInput {
  cashboxId: string
  currency?: string
  countedAmount: number
  date?: string
  time?: string
  note?: string
  postAdjustment?: boolean
}

export function applyCashboxClosing(draft: BusinessVaultData, input: CashboxClosingInput): BusinessCashClosing {
  const cashbox = draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
  if (!cashbox) throw new Error('الصندوق غير موجود أو مؤرشف.')
  const counted = roundMoney(Number(input.countedAmount))
  if (!Number.isFinite(counted) || counted < 0) {
    throw new Error('المبلغ الفعلي المعدود يجب أن يكون صفراً أو أكثر.')
  }

  const currency = (input.currency || cashbox.currency || draft.settings.baseCurrency).toUpperCase()
  const expectedAmount = getCashboxLiveBalance(draft, cashbox.id, currency)
  const variance = roundMoney(counted - expectedAmount)
  const status: BusinessCashClosing['status'] =
    variance === 0 ? 'balanced' : variance > 0 ? 'overage' : 'shortage'

  const date = input.date || isoToday()
  const time = input.time || localTime()
  const reference = `CLS-${String(draft.cashClosings.length + 1).padStart(4, '0')}`
  const createdAt = new Date().toISOString()

  let adjustmentMovementId: string | undefined
  let adjustmentPosted = false

  if (input.postAdjustment && variance !== 0) {
    const adjMove: BusinessCashMovement = {
      id: genId(),
      reference: `ADJ-${reference}`,
      date,
      cashboxId: cashbox.id,
      cashboxName: cashbox.name,
      direction: variance > 0 ? 'in' : 'out',
      category: variance > 0 ? 'تسوية فائض صندوق' : 'تسوية عجز صندوق',
      amount: Math.abs(variance),
      currency,
      voucherKind: 'closing_adjustment',
      note: (input.note ?? '').trim() || `تسوية إغلاق ${reference} (${variance > 0 ? 'فائض' : 'عجز'})`,
      createdAt,
    }
    draft.cashMovements.unshift(adjMove)
    adjustmentMovementId = adjMove.id
    adjustmentPosted = true
  }

  const closing: BusinessCashClosing = {
    id: genId(),
    reference,
    date,
    time,
    cashboxId: cashbox.id,
    cashboxName: cashbox.name,
    currency,
    expectedAmount,
    countedAmount: counted,
    variance,
    status,
    adjustmentPosted,
    adjustmentMovementId,
    note: (input.note ?? '').trim(),
    createdAt,
  }

  draft.cashClosings.unshift(closing)
  const statusLabel = status === 'balanced' ? 'مطابق' : status === 'overage' ? `فائض +${variance}` : `عجز ${variance}`
  draft.activityLog.unshift(
    createBusinessActivity(
      'إغلاق ومطابقة صندوق',
      'closing',
      `${reference} · ${cashbox.name} (${currency}) · ${statusLabel}${adjustmentPosted ? ' · تمت التسوية' : ''}`,
      closing.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return closing
}

export interface CashMovementSummary {
  totalIn: number
  totalOut: number
  netFlow: number
  count: number
  transfersCount: number
}

export function getCashMovementSummary(
  data: BusinessVaultData,
  filters?: { cashboxId?: string; currency?: string; dateFrom?: string; dateTo?: string },
): CashMovementSummary {
  const rows = data.cashMovements.filter((m) => {
    if (filters?.cashboxId && m.cashboxId !== filters.cashboxId) return false
    if (filters?.currency && m.currency !== filters.currency) return false
    if (filters?.dateFrom && m.date < filters.dateFrom) return false
    if (filters?.dateTo && m.date > filters.dateTo) return false
    return true
  })

  // Exclude internal transfers from net business flow when viewing all cashboxes
  const isAllBoxes = !filters?.cashboxId
  let totalIn = 0
  let totalOut = 0
  const transferRefs = new Set<string>()

  for (const m of rows) {
    if (m.voucherKind === 'transfer') {
      transferRefs.add(m.reference)
      if (isAllBoxes) continue
    }
    if (m.direction === 'in') totalIn = roundMoney(totalIn + m.amount)
    else totalOut = roundMoney(totalOut + m.amount)
  }

  return {
    totalIn,
    totalOut,
    netFlow: roundMoney(totalIn - totalOut),
    count: rows.length,
    transfersCount: transferRefs.size,
  }
}

export function canEditOrDeleteMovement(m: BusinessCashMovement): boolean {
  return Boolean(m.voucherKind && m.voucherKind !== 'closing_adjustment')
}

export function updateBusinessCashMovement(
  draft: BusinessVaultData,
  input: {
    id: string
    cashboxId: string
    amount: number
    category: string
    date: string
    note: string
  },
): BusinessCashMovement {
  const movement = draft.cashMovements.find((m) => m.id === input.id)
  if (!movement) throw new Error('السند المحدد غير موجود.')
  if (!canEditOrDeleteMovement(movement)) {
    throw new Error('لا يمكن تعديل هذه الحركة تلقائياً لأنها مرتبطة بفاتورة أو إغلاق صندوق.')
  }
  const amount = roundMoney(Number(input.amount) || 0)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('يجب أن يكون مبلغ السند أكبر من صفر.')
  }
  const cashbox = draft.cashboxes.find((c) => c.id === input.cashboxId && !c.archived)
  if (!cashbox) throw new Error('الصندوق المحدد غير موجود أو مؤرشف.')

  const cleanCategory = input.category.trim() || movement.category
  const cleanNote = input.note.trim()
  const cleanDate = input.date || movement.date

  if (movement.voucherKind === 'transfer') {
    const legs = draft.cashMovements.filter(
      (m) => m.voucherKind === 'transfer' && m.reference === movement.reference,
    )
    for (const leg of legs) {
      leg.amount = amount
      leg.date = cleanDate
      leg.note = cleanNote || leg.note
    }
  } else {
    movement.cashboxId = cashbox.id
    movement.cashboxName = cashbox.name
    movement.amount = amount
    movement.category = cleanCategory
    movement.date = cleanDate
    movement.note = cleanNote || cleanCategory

    if (movement.partyId && (movement.voucherKind === 'receipt' || movement.voucherKind === 'payment')) {
      const ledgerRow = draft.partyLedgerEntries.find(
        (row) => row.reference === movement.reference && row.partyId === movement.partyId,
      )
      if (ledgerRow) {
        ledgerRow.date = cleanDate
        ledgerRow.debit = movement.voucherKind === 'payment' ? amount : 0
        ledgerRow.credit = movement.voucherKind === 'receipt' ? amount : 0
        ledgerRow.note = cleanNote || cleanCategory
      }
    }
  }

  draft.activityLog.unshift(
    createBusinessActivity(
      'تعديل سند',
      'voucher',
      `${movement.reference} · ${cleanCategory} · ${amount} ${movement.currency}`,
      movement.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
  return movement
}

export function deleteBusinessCashMovement(draft: BusinessVaultData, id: string): void {
  const movement = draft.cashMovements.find((m) => m.id === id)
  if (!movement) throw new Error('السند المحدد غير موجود.')
  if (!canEditOrDeleteMovement(movement)) {
    throw new Error('لا يمكن حذف هذه الحركة لأنها مرتبطة بفاتورة أو إغلاق صندوق.')
  }

  if (movement.voucherKind === 'transfer') {
    draft.cashMovements = draft.cashMovements.filter(
      (m) => !(m.voucherKind === 'transfer' && m.reference === movement.reference),
    )
  } else {
    draft.cashMovements = draft.cashMovements.filter((m) => m.id !== id)
    if (movement.partyId && (movement.voucherKind === 'receipt' || movement.voucherKind === 'payment')) {
      draft.partyLedgerEntries = draft.partyLedgerEntries.filter(
        (row) => !(row.reference === movement.reference && row.partyId === movement.partyId),
      )
    }
  }

  draft.activityLog.unshift(
    createBusinessActivity(
      'حذف سند',
      'voucher',
      `${movement.reference} · ${movement.category} · ${movement.amount} ${movement.currency}`,
      movement.id,
    ),
  )
  draft.activityLog = draft.activityLog.slice(0, 300)
}

