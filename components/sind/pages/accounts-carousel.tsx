'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import {
  ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUpRight,
  FileText, Landmark, Palette, PlusCircle,
} from 'lucide-react'
import type { FinancialAccount, TransactionKind, VaultData } from '@/lib/sind/types'
import {
  accountBalance, accountCurrencies, accountMovement, formatDate,
  formatMoney, transactionCurrency, transactionDelta,
} from '@/lib/sind/calculations'
import { Button, Modal } from '../ui'
import { AccountCard } from './account-card'
import { AccountColorPicker } from './account-color-picker'

const txKindLabels: Record<TransactionKind, string> = {
  income: 'إيراد',
  expense: 'مصروف',
  'remittance-in': 'حوالة واردة',
  'remittance-out': 'حوالة صادرة',
  'transfer-in': 'تحويل مستلم',
  'transfer-out': 'تحويل مرسل',
  'debt-out': 'إقراض',
  'debt-in': 'اقتراض',
  'repayment-in': 'سداد وارد',
  'repayment-out': 'سداد صادر',
  deposit: 'إيداع',
  withdrawal: 'سحب',
  note: 'ملاحظة مالية',
  other: 'عملية أخرى',
  fee: 'رسوم',
  correction: 'قيد تصحيحي',
}

export function AccountsCarousel({
  accounts,
  data,
  eyebrow = 'أرصدتك',
  title = 'الحسابات والمحافظ',
  subtitle,
  primaryActionLabel,
  onPrimaryAction,
  secondaryActionLabel,
  onSecondaryAction,
  onStatement,
  onEdit,
  onHide,
  onReorder,
  onSaveAccountColor,
  onAddCustomColor,
  onRemoveCustomColor,
  onActiveAccountChange,
  onTransferFromAccount,
  onQuickTransactionForAccount,
}: {
  accounts: FinancialAccount[]
  data: VaultData
  eyebrow?: string
  title?: string
  subtitle?: string
  primaryActionLabel?: string
  onPrimaryAction?: () => void
  secondaryActionLabel?: string
  onSecondaryAction?: () => void
  onStatement: (accountId: string) => void
  onEdit: (accountId: string) => void
  onHide?: (accountId: string) => void
  onReorder: (fromId: string, toId: string) => void
  onSaveAccountColor?: (account: FinancialAccount, color: string) => Promise<void>
  onAddCustomColor?: (color: string) => Promise<void>
  onRemoveCustomColor?: (color: string) => Promise<void>
  onActiveAccountChange?: (accountId: string) => void
  onTransferFromAccount?: (accountId: string) => void
  onQuickTransactionForAccount?: (accountId: string) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const slotRefs = useRef<(HTMLDivElement | null)[]>([])
  const rafRef = useRef<number | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [colorTarget, setColorTarget] = useState<FinancialAccount | null>(null)
  const [colorDraft, setColorDraft] = useState('')
  const [colorBusy, setColorBusy] = useState(false)

  // Pointer drag state for smooth horizontal swipe with mouse on desktop
  const dragStateRef = useRef<{
    active: boolean
    pointerId: number
    startX: number
    startScrollLeft: number
    moved: boolean
  }>({ active: false, pointerId: -1, startX: 0, startScrollLeft: 0, moved: false })

  useEffect(() => {
    if (activeIndex >= accounts.length && accounts.length > 0) {
      setActiveIndex(accounts.length - 1)
    }
  }, [accounts.length, activeIndex])

  const activeAccount = accounts[activeIndex] ?? accounts[0] ?? null

  useEffect(() => {
    if (activeAccount && onActiveAccountChange) {
      onActiveAccountChange(activeAccount.id)
    }
  }, [activeAccount?.id, onActiveAccountChange])

  // Deterministic RTL & LTR scroll-center detection via requestAnimationFrame
  const syncActiveFromScroll = useCallback(() => {
    const container = trackRef.current
    if (!container || accounts.length === 0) return
    const rect = container.getBoundingClientRect()
    const containerCenter = rect.left + rect.width / 2
    let closestIndex = 0
    let closestDistance = Number.POSITIVE_INFINITY
    for (let i = 0; i < accounts.length; i += 1) {
      const slot = slotRefs.current[i]
      if (!slot) continue
      const slotRect = slot.getBoundingClientRect()
      const slotCenter = slotRect.left + slotRect.width / 2
      const distance = Math.abs(slotCenter - containerCenter)
      if (distance < closestDistance) {
        closestDistance = distance
        closestIndex = i
      }
    }
    setActiveIndex((prev) => (prev === closestIndex ? prev : closestIndex))
  }, [accounts.length])

  useEffect(() => {
    const container = trackRef.current
    if (!container || accounts.length <= 1) return

    const handleScroll = () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        syncActiveFromScroll()
      })
    }

    container.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('resize', handleScroll, { passive: true })
    return () => {
      container.removeEventListener('scroll', handleScroll)
      window.removeEventListener('resize', handleScroll)
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [accounts.length, syncActiveFromScroll])

  const scrollToIndex = useCallback((index: number, smooth = true) => {
    const track = trackRef.current
    if (!track || !accounts.length) return
    const clamped = Math.max(0, Math.min(accounts.length - 1, index))
    setActiveIndex(clamped)
    const slot = slotRefs.current[clamped]
    if (!slot) return
    const trackRect = track.getBoundingClientRect()
    const slotRect = slot.getBoundingClientRect()
    const targetLeft = track.scrollLeft + (slotRect.left - trackRect.left)
    track.scrollTo({ left: targetLeft, behavior: smooth ? 'smooth' : 'auto' })
  }, [accounts.length])

  function stepAccount(offset: -1 | 1) {
    if (!accounts.length) return
    const next = (activeIndex + offset + accounts.length) % accounts.length
    scrollToIndex(next)
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const target = event.target as HTMLElement | null
    if (target?.closest('button, a, input, select, textarea, [draggable="true"]')) return
    const track = trackRef.current
    if (!track) return
    dragStateRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: track.scrollLeft,
      moved: false,
    }
    track.classList.add('is-dragging')
    try {
      track.setPointerCapture(event.pointerId)
    } catch {
      // ignore if capture is unsupported
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = dragStateRef.current
    if (!state.active || state.pointerId !== event.pointerId) return
    const track = trackRef.current
    if (!track) return
    const deltaX = event.clientX - state.startX
    if (Math.abs(deltaX) > 6) state.moved = true
    track.scrollLeft = state.startScrollLeft - deltaX
  }

  function finishPointerDrag(event: PointerEvent<HTMLDivElement>) {
    const state = dragStateRef.current
    if (!state.active || state.pointerId !== event.pointerId) return
    const track = trackRef.current
    dragStateRef.current.active = false
    if (track) {
      track.classList.remove('is-dragging')
      try {
        track.releasePointerCapture(event.pointerId)
      } catch {
        // ignore
      }
    }
    const deltaX = event.clientX - state.startX
    if (Math.abs(deltaX) > 36 && accounts.length > 1) {
      // In RTL: dragging right-to-left (deltaX < 0) advances to next account; left-to-right (deltaX > 0) returns
      if (deltaX < 0 && activeIndex < accounts.length - 1) {
        scrollToIndex(activeIndex + 1)
        return
      }
      if (deltaX > 0 && activeIndex > 0) {
        scrollToIndex(activeIndex - 1)
        return
      }
    }
    if (state.moved) {
      scrollToIndex(activeIndex)
    }
  }

  function reorderByOffset(accountId: string, direction: -1 | 1) {
    const index = accounts.findIndex((account) => account.id === accountId)
    const target = accounts[index + direction]
    if (target) onReorder(accountId, target.id)
  }

  function dropAccount(event: DragEvent<HTMLElement>, targetId: string) {
    event.preventDefault()
    const sourceId = event.dataTransfer.getData('text/plain')
    if (sourceId && sourceId !== targetId) onReorder(sourceId, targetId)
  }

  async function applyQuickColor() {
    if (!colorTarget || !onSaveAccountColor || !colorDraft) return
    setColorBusy(true)
    try {
      await onSaveAccountColor(colorTarget, colorDraft)
      setColorTarget(null)
    } finally {
      setColorBusy(false)
    }
  }

  // Live pulled data for the currently focused/swiped account
  const activeAccountSummary = useMemo(() => {
    if (!activeAccount) return null
    const currencies = accountCurrencies(activeAccount)
    const currencyMetrics = currencies.map((currency) => {
      const balance = accountBalance(data, activeAccount, currency)
      const movement = accountMovement(data, activeAccount.id, '0000-01-01', '9999-12-31', currency)
      return { currency, balance, input: movement.input, output: movement.output }
    })
    const recentTransactions = data.transactions
      .filter((tx) => tx.status !== 'reversed' && (tx.accountId ?? data.accounts[0]?.id) === activeAccount.id)
      .sort((a, b) => `${b.date}${b.time ?? ''}${b.createdAt}`.localeCompare(`${a.date}${a.time ?? ''}${a.createdAt}`))
      .slice(0, 4)
    return { account: activeAccount, currencyMetrics, recentTransactions }
  }, [activeAccount, data])

  const activeAccountCount = data.accounts.filter((account) => !account.archived).length
  const canTransferBetweenAccounts = data.accounts.filter((account) => !account.archived).length >= 2

  return (
    <section
      className={`accounts-overview ${accounts.length === 1 ? 'accounts-overview-single' : ''}`}
      aria-label={title}
    >
      <div className="accounts-overview-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
          <p>{subtitle ?? `${accounts.length} حساب ظاهر · ${activeAccountCount} حساب نشط · اسحب للتبديل السريع وعرض بيانات الحساب فوراً`}</p>
        </div>
        <div className="accounts-overview-actions">
          {accounts.length > 1 && (
            <>
              <button
                type="button"
                aria-label="الحساب السابق"
                onClick={() => stepAccount(-1)}
              >
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                aria-label="الحساب التالي"
                onClick={() => stepAccount(1)}
              >
                <ArrowLeft size={17} />
              </button>
            </>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <Button variant="outline" onClick={onSecondaryAction}>
              <Landmark size={15} /> {secondaryActionLabel}
            </Button>
          )}
          {primaryActionLabel && onPrimaryAction && (
            <Button onClick={onPrimaryAction}>
              <PlusCircle size={15} /> {primaryActionLabel}
            </Button>
          )}
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="accounts-overview-empty">
          <strong>لا توجد بطاقات ظاهرة</strong>
          <span>أظهر حساباً مخفياً أو أضف حساباً جديداً.</span>
          {onSecondaryAction && <Button onClick={onSecondaryAction}>فتح الحسابات</Button>}
        </div>
      ) : (
        <>
          <div
            className="account-cards-scroll"
            ref={trackRef}
            role="list"
            aria-label="بطاقات الحسابات القابلة للسحب والتمرير"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointerDrag}
            onPointerCancel={finishPointerDrag}
          >
            {accounts.map((account, index) => (
              <div
                className={`account-card-slot ${index === activeIndex ? 'account-card-slot-active' : ''}`}
                role="listitem"
                key={account.id}
                data-index={index}
                ref={(el) => { slotRefs.current[index] = el }}
              >
                <AccountCard
                  account={account}
                  data={data}
                  isActive={index === activeIndex}
                  onStatement={() => onStatement(account.id)}
                  onEdit={() => onEdit(account.id)}
                  onColorPick={
                    onSaveAccountColor
                      ? () => {
                          setColorTarget(account)
                          setColorDraft(account.color)
                        }
                      : undefined
                  }
                  onHide={onHide ? () => onHide(account.id) : undefined}
                  onMove={(direction) => reorderByOffset(account.id, direction)}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', account.id)
                  }}
                  onDragOver={(event) => {
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                  }}
                  onDrop={(event) => dropAccount(event, account.id)}
                />
                <span className="account-card-position">{index + 1} / {accounts.length}</span>
              </div>
            ))}
          </div>

          {accounts.length > 1 && (
            <div className="account-carousel-indicators" role="tablist" aria-label="التنقل السريع بين الحسابات">
              {accounts.map((account, index) => (
                <button
                  key={account.id}
                  type="button"
                  role="tab"
                  aria-selected={index === activeIndex}
                  className={`account-carousel-tab ${index === activeIndex ? 'account-carousel-tab-active' : ''}`}
                  onClick={() => scrollToIndex(index)}
                >
                  <span className="account-carousel-swatch" style={{ background: account.color }} />
                  <span>{account.name}</span>
                </button>
              ))}
            </div>
          )}

          {activeAccountSummary && (
            <div className="active-account-live-panel" key={activeAccountSummary.account.id} aria-live="polite">
              <div className="active-account-live-head">
                <div className="active-account-live-title">
                  <span className="account-carousel-swatch" style={{ background: activeAccountSummary.account.color }} />
                  <div>
                    <strong>بيانات الحساب المحدد: {activeAccountSummary.account.name}</strong>
                    <small>
                      {activeAccountSummary.recentTransactions.length > 0
                        ? `يعرض أحدث ${activeAccountSummary.recentTransactions.length} حركات ومجاميع الأرصدة الفورية`
                        : 'لا توجد حركات مسجلة في هذا الحساب بعد'}
                    </small>
                  </div>
                </div>
                <div className="active-account-live-actions">
                  {onQuickTransactionForAccount && (
                    <Button size="sm" variant="outline" onClick={() => onQuickTransactionForAccount(activeAccountSummary.account.id)}>
                      <PlusCircle size={14} /> حركة للحساب
                    </Button>
                  )}
                  {onTransferFromAccount && canTransferBetweenAccounts && (
                    <Button size="sm" variant="outline" onClick={() => onTransferFromAccount(activeAccountSummary.account.id)}>
                      <ArrowLeftRight size={14} /> تحويل من الحساب
                    </Button>
                  )}
                  {onSaveAccountColor && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setColorTarget(activeAccountSummary.account)
                        setColorDraft(activeAccountSummary.account.color)
                      }}
                    >
                      <Palette size={14} /> الألوان
                    </Button>
                  )}
                  <Button size="sm" onClick={() => onStatement(activeAccountSummary.account.id)}>
                    <FileText size={14} /> كشف الحساب
                  </Button>
                </div>
              </div>

              <div className="active-account-metrics-grid">
                {activeAccountSummary.currencyMetrics.map((metric) => (
                  <div className="active-account-metric-card" key={metric.currency}>
                    <div className="active-account-metric-main">
                      <span>الرصيد · {metric.currency}</span>
                      <strong dir="ltr">{formatMoney(metric.balance, metric.currency, data.settings.numberFormat)}</strong>
                    </div>
                    <div className="active-account-metric-flows">
                      <span className="text-green">دخل: +{formatMoney(metric.input, metric.currency, data.settings.numberFormat)}</span>
                      <span className="text-amber">خرج: −{formatMoney(metric.output, metric.currency, data.settings.numberFormat)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {activeAccountSummary.recentTransactions.length > 0 && (
                <div className="active-account-tx-list">
                  {activeAccountSummary.recentTransactions.map((tx) => {
                    const delta = transactionDelta(tx.kind, tx.amount, tx.direction)
                    const incoming = delta > 0
                    const curr = transactionCurrency(data, tx)
                    const relatedName = tx.relatedAccountId
                      ? data.accounts.find((item) => item.id === tx.relatedAccountId)?.name
                      : undefined
                    return (
                      <div className="active-account-tx-row" key={tx.id}>
                        <span className={`transaction-direction ${incoming ? 'direction-in' : 'direction-out'}`}>
                          {incoming ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                        </span>
                        <div className="transaction-copy">
                          <strong>{tx.description || tx.category || txKindLabels[tx.kind]}</strong>
                          <small>
                            {txKindLabels[tx.kind]}
                            {relatedName ? ` · ${relatedName}` : tx.personName ? ` · ${tx.personName}` : ''}
                            {' · '}
                            {formatDate(`${tx.date}T${tx.time ?? '12:00'}`, { year: 'numeric', month: 'short', day: 'numeric' }, data.settings.dateFormat)}
                          </small>
                        </div>
                        <strong className={`transaction-amount ${incoming ? 'amount-in' : delta < 0 ? 'amount-out' : ''}`}>
                          {incoming ? '+' : delta < 0 ? '−' : ''}
                          {formatMoney(tx.amount, curr, data.settings.numberFormat)}
                        </strong>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <Modal
        open={!!colorTarget}
        onClose={() => setColorTarget(null)}
        title={colorTarget ? `تخصيص لون · ${colorTarget.name}` : 'تخصيص لون البطاقة'}
      >
        {colorTarget && (
          <div className="form-stack">
            <AccountColorPicker
              value={colorDraft}
              customColors={data.settings.customAccountColors}
              onChange={setColorDraft}
              onAddCustomColor={onAddCustomColor ? (hex) => void onAddCustomColor(hex) : undefined}
              onRemoveCustomColor={onRemoveCustomColor ? (hex) => void onRemoveCustomColor(hex) : undefined}
              label="اختر لوناً جاهزاً أو أضف لونك الخاص"
            />
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setColorTarget(null)}>إلغاء</Button>
              <Button onClick={() => void applyQuickColor()} disabled={colorBusy}>
                {colorBusy ? 'جارٍ الحفظ...' : 'اعتماد اللون'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
