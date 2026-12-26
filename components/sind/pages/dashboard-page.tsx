'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react'
import {
  DuoAccounts,
  DuoArrowIn,
  DuoArrowOut,
  DuoBell,
  DuoBot,
  DuoDebts,
  DuoExpense,
  DuoIncome,
  DuoInvoices,
  DuoMoon,
  DuoNotes,
  DuoSearch,
  DuoStatement,
  DuoSun,
  DuoTransfer,
  DuoWallets,
} from '../duotone-icons'
import type { FinancialAccount, Transaction, TransactionKind, VaultData } from '@/lib/sind/types'
import {
  accountBalance,
  accountCurrencies,
  formatDate,
  formatMoney,
  transactionCurrency,
  transactionDelta,
} from '@/lib/sind/calculations'
import {
  canEditOrDeleteOperation,
  exportOperationPdf,
  operationLinkedHint,
  shareOperation,
} from '@/lib/sind/operation-actions'
import { Button, Modal } from '../ui'
import { PromoBannerCarousel } from '../promo-banner-carousel'
import { CardArcPattern } from './card-arc-pattern'
import type { QuickCreateKind, TransactionPresetKind, ViewId } from '../view-types'

function shortCurrencySymbol(code: string) {
  if (code === 'YER') return 'ر.ي'
  if (code === 'SAR') return 'ر.س'
  if (code === 'USD') return '$'
  if (code === 'AED') return 'د.إ'
  if (code === 'EUR') return '€'
  return code
}

function formatBareNumber(amount: number, numberFormat: 'arabic' | 'latin') {
  return new Intl.NumberFormat(numberFormat === 'arabic' ? 'ar-YE' : 'en-US', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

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

export function DashboardPage({
  data,
  theme = 'light',
  appTheme = 'rose',
  overdueCount = 0,
  onNavigate,
  onQuickCreate,
  onOpenSearch,
  onThemeToggle,
  onOpenAccountsFilter,
  onOpenAccountStatement,
  onEditTransaction,
  onDeleteTransaction,
}: {
  data: VaultData
  theme?: 'light' | 'dark'
  appTheme?: 'rose' | 'navy'
  overdueCount?: number
  onNavigate: (view: ViewId) => void
  onQuickCreate: (kind: QuickCreateKind, preset?: TransactionPresetKind) => void
  onOpenSearch?: () => void
  onThemeToggle?: () => void
  onOpenAccountsFilter?: (filter: 'all' | 'wallet') => void
  onOpenAccountStatement: (accountId: string) => void
  onEditAccount?: (accountId: string) => void
  onHideAccount?: (accountId: string) => void
  onReorderAccounts?: (fromId: string, toId: string) => void
  onSaveAccountColor?: (account: FinancialAccount, color: string) => Promise<void>
  onAddCustomColor?: (color: string) => Promise<void>
  onRemoveCustomColor?: (color: string) => Promise<void>
  onTransferFromAccount?: (accountId: string) => void
  onQuickTransactionForAccount?: (accountId: string) => void
  onEditTransaction?: (transactionId: string) => void
  onDeleteTransaction?: (transactionId: string) => Promise<void>
}) {
  const [greeting, setGreeting] = useState('مساء الخير')
  const [balanceHidden, setBalanceHidden] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null)
  const [confirmDeleteTx, setConfirmDeleteTx] = useState(false)
  const [opBusy, setOpBusy] = useState(false)
  const [opFeedback, setOpFeedback] = useState('')
  const [opError, setOpError] = useState('')

  const trackRef = useRef<HTMLDivElement>(null)
  const slotRefs = useRef<(HTMLDivElement | null)[]>([])
  const rafRef = useRef<number | null>(null)
  const dragStateRef = useRef<{
    active: boolean
    pointerId: number
    startX: number
    startScrollLeft: number
    moved: boolean
  }>({ active: false, pointerId: -1, startX: 0, startScrollLeft: 0, moved: false })

  useEffect(() => {
    const h = new Date().getHours()
    setGreeting(h < 12 ? 'صباح الخير' : 'مساء الخير')
  }, [])

  const visibleAccounts = useMemo(
    () => data.accounts.filter((account) => !account.hidden && !account.archived).sort((a, b) => a.order - b.order),
    [data.accounts],
  )

  useEffect(() => {
    if (activeIndex >= visibleAccounts.length && visibleAccounts.length > 0) {
      setActiveIndex(visibleAccounts.length - 1)
    }
  }, [visibleAccounts.length, activeIndex])

  const syncActiveFromScroll = useCallback(() => {
    const container = trackRef.current
    if (!container || visibleAccounts.length === 0) return
    const rect = container.getBoundingClientRect()
    const containerCenter = rect.left + rect.width / 2
    let closestIndex = 0
    let closestDistance = Number.POSITIVE_INFINITY
    for (let i = 0; i < visibleAccounts.length; i += 1) {
      const slot = slotRefs.current[i]
      if (!slot) continue
      const slotRect = slot.getBoundingClientRect()
      const distance = Math.abs(slotRect.left + slotRect.width / 2 - containerCenter)
      if (distance < closestDistance) {
        closestDistance = distance
        closestIndex = i
      }
    }
    setActiveIndex((prev) => (prev === closestIndex ? prev : closestIndex))
  }, [visibleAccounts.length])

  useEffect(() => {
    const container = trackRef.current
    if (!container || visibleAccounts.length <= 1) return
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
  }, [visibleAccounts.length, syncActiveFromScroll])

  const scrollToIndex = useCallback(
    (index: number, smooth = true) => {
      const track = trackRef.current
      if (!track || !visibleAccounts.length) return
      const clamped = Math.max(0, Math.min(visibleAccounts.length - 1, index))
      setActiveIndex(clamped)
      const slot = slotRefs.current[clamped]
      if (!slot) return
      const trackRect = track.getBoundingClientRect()
      const slotRect = slot.getBoundingClientRect()
      const targetCenter = slotRect.left + slotRect.width / 2
      const trackCenter = trackRect.left + trackRect.width / 2
      track.scrollTo({
        left: track.scrollLeft + (targetCenter - trackCenter),
        behavior: smooth ? 'smooth' : 'auto',
      })
    },
    [visibleAccounts.length],
  )

  useEffect(() => {
    if (visibleAccounts.length > 1) {
      const id = window.requestAnimationFrame(() => scrollToIndex(activeIndex, false))
      return () => window.cancelAnimationFrame(id)
    }
  }, [visibleAccounts.length])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const target = event.target as HTMLElement | null
    if (target?.closest('button, a')) return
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
      // ignore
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
    if (Math.abs(deltaX) > 36 && visibleAccounts.length > 1) {
      // RTL-safe: compare direction to next/prev slot visually on screen
      const currSlot = slotRefs.current[activeIndex]
      const nextSlot = slotRefs.current[activeIndex + 1]
      const prevSlot = slotRefs.current[activeIndex - 1]
      const currCenter = currSlot ? currSlot.getBoundingClientRect().left + currSlot.getBoundingClientRect().width / 2 : 0
      const swipeLeft = deltaX < 0
      if (nextSlot) {
        const nextCenter = nextSlot.getBoundingClientRect().left + nextSlot.getBoundingClientRect().width / 2
        if ((swipeLeft && nextCenter < currCenter) || (!swipeLeft && nextCenter > currCenter)) {
          scrollToIndex(activeIndex + 1)
          return
        }
      }
      if (prevSlot) {
        const prevCenter = prevSlot.getBoundingClientRect().left + prevSlot.getBoundingClientRect().width / 2
        if ((swipeLeft && prevCenter < currCenter) || (!swipeLeft && prevCenter > currCenter)) {
          scrollToIndex(activeIndex - 1)
          return
        }
      }
    }
    if (state.moved) scrollToIndex(activeIndex)
  }

  const hasMultipleCards = visibleAccounts.length > 1

  const recentTransactions = [...data.transactions]
    .filter((tx) => tx.status !== 'reversed')
    .sort((a, b) => `${b.date}${b.time ?? ''}${b.createdAt}`.localeCompare(`${a.date}${a.time ?? ''}${a.createdAt}`))
    .slice(0, 5)

  const quickTiles = [
    { id: 'income', label: 'دخل', icon: <DuoIncome size={30} />, onClick: () => onQuickCreate('transaction', 'income') },
    { id: 'expense', label: 'مصروف', icon: <DuoExpense size={30} />, onClick: () => onQuickCreate('transaction', 'expense') },
    { id: 'transfer', label: 'تحويل', icon: <DuoTransfer size={30} />, onClick: () => onQuickCreate('transfer') },
    { id: 'accounts', label: 'الحسابات', icon: <DuoAccounts size={30} />, onClick: () => (onOpenAccountsFilter ? onOpenAccountsFilter('all') : onNavigate('accounts')) },
    { id: 'wallets', label: 'المحافظ', icon: <DuoWallets size={30} />, onClick: () => (onOpenAccountsFilter ? onOpenAccountsFilter('wallet') : onNavigate('accounts')) },
    { id: 'debts', label: 'الديون', icon: <DuoDebts size={30} />, onClick: () => onNavigate('debts') },
    { id: 'invoices', label: 'الفواتير', icon: <DuoInvoices size={30} />, onClick: () => onNavigate('invoices') },
    { id: 'statement', label: 'كشف حساب', icon: <DuoStatement size={30} />, onClick: () => onNavigate('reports') },
    { id: 'notes', label: 'الملاحظات', icon: <DuoNotes size={30} />, onClick: () => onNavigate('notes') },
  ]

  return (
    <div className="page-content fintech-home">
      {/* Clean new greeting header matching video + Dark/Light toggle */}
      <header className="fintech-home-header">
        <div className="fintech-home-greeting">
          <strong>{greeting}</strong>
          <span>{data.profile.displayName}</span>
        </div>
        <div className="fintech-home-header-actions">
          {onThemeToggle && (
            <button
              type="button"
              className="fintech-icon-square"
              onClick={onThemeToggle}
              aria-label={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
              title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {theme === 'dark' ? <DuoSun size={22} /> : <DuoMoon size={22} />}
            </button>
          )}
          {onOpenSearch && (
            <button
              type="button"
              className="fintech-icon-square"
              onClick={onOpenSearch}
              aria-label="البحث الشامل"
              title="بحث شامل"
            >
              <DuoSearch size={21} />
            </button>
          )}
          <button
            type="button"
            className="fintech-icon-square"
            onClick={() => onNavigate('assistant')}
            aria-label="المساعد الذكي أوفلاين"
            title="مساعد سند الذكي"
          >
            <DuoBot size={22} />
          </button>
          <button
            type="button"
            className="fintech-icon-square fintech-icon-square-bell"
            onClick={() => onNavigate('reminders')}
            aria-label={`التنبيهات${overdueCount ? `، ${overdueCount} متأخرة` : ''}`}
            title="التنبيهات"
          >
            <DuoBell size={22} />
            {overdueCount > 0 && <span className="fintech-bell-badge">{overdueCount}</span>}
          </button>
        </div>
      </header>

      {/* Center-focused swipeable card carousel matching video: active crimson red, peeking dark charcoal sides */}
      <section
        className={`fintech-hero-cards ${hasMultipleCards ? 'has-multiple' : 'has-single'}`}
        aria-label="بطاقات الحسابات"
      >
        {visibleAccounts.length === 0 ? (
          <div className="fintech-card-empty">
            <strong>لا توجد حسابات ظاهرة</strong>
            <Button onClick={() => onNavigate('accounts')}>إضافة أو إظهار حساب</Button>
          </div>
        ) : (
          <>
            <div
              className="fintech-cards-track"
              ref={trackRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointerDrag}
              onPointerCancel={finishPointerDrag}
            >
              {visibleAccounts.map((account, index) => {
                const balance = accountBalance(data, account)
                const otherCurrencies = accountCurrencies(account).filter((c) => c !== account.currency)
                const isActive = index === activeIndex
                return (
                  <div
                    key={account.id}
                    className={`fintech-card-slot ${isActive ? 'is-active' : 'is-side'}`}
                    ref={(el) => {
                      slotRefs.current[index] = el
                    }}
                    onClick={() => {
                      if (!isActive) scrollToIndex(index)
                    }}
                  >
                    <article
                      className={`fintech-account-card ${isActive ? 'is-active-card' : 'is-side-card'}`}
                    >
                      <CardArcPattern className="fintech-card-pattern" />
                      <div className="fintech-card-body-row">
                        <div className="fintech-card-main-stack">
                          <span className="fintech-card-kicker">حساب</span>
                          <strong className="fintech-card-title">{account.name}</strong>

                          <div className="fintech-card-balance-row" dir="auto">
                            {balanceHidden ? (
                              <span className="fintech-card-dots-mask" aria-label="الرصيد مخفي">
                                <span />
                                <span />
                                <span />
                                <span />
                                <span />
                              </span>
                            ) : (
                              <>
                                <strong className="fintech-card-amount">
                                  {formatBareNumber(balance, data.settings.numberFormat)}
                                </strong>
                                <span className="fintech-card-currency">{shortCurrencySymbol(account.currency)}</span>
                              </>
                            )}
                          </div>

                          {!balanceHidden && otherCurrencies.length > 0 && (
                            <div className="fintech-card-sub-balances" dir="auto">
                              {otherCurrencies.map((c) => {
                                const secBal = accountBalance(data, account, c)
                                return (
                                  <span key={c}>
                                    {secBal < 0 ? '− ' : ''}
                                    {formatBareNumber(Math.abs(secBal), data.settings.numberFormat)}{' '}
                                    {shortCurrencySymbol(c)}
                                  </span>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="fintech-card-glass-actions">
                        <button
                          type="button"
                          className="fintech-card-eye"
                          onClick={(e) => {
                            e.stopPropagation()
                            setBalanceHidden((v) => !v)
                          }}
                          aria-label={balanceHidden ? 'إظهار الرصيد' : 'إخفاء الرصيد'}
                        >
                          {balanceHidden ? <EyeOff size={22} /> : <Eye size={22} />}
                        </button>
                      </div>
                    </article>
                  </div>
                )
              })}
            </div>

            {hasMultipleCards && (
              <div className="fintech-cards-dots" role="tablist" aria-label="التبديل بين البطاقات">
                {visibleAccounts.map((acc, idx) => (
                  <button
                    key={acc.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeIndex}
                    aria-label={acc.name}
                    className={idx === activeIndex ? 'fintech-dot fintech-dot-active' : 'fintech-dot'}
                    onClick={() => scrollToIndex(idx)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Swipeable promotional banners carousel (auto-advances every 30s) */}
      <PromoBannerCarousel onNavigate={onNavigate} appTheme={appTheme} />

      {/* 3x2 Quick Action Tile Grid */}
      <section className="fintech-home-tiles" aria-label="الخدمات السريعة">
        {quickTiles.map((tile) => (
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

      {/* Recent transactions feed */}
      <section className="fintech-home-lower">
        <div className="fintech-lower-card">
          <div className="fintech-lower-head">
            <h2>العمليات</h2>
            <div className="fintech-lower-head-actions">
              {visibleAccounts[activeIndex] && (
                <button
                  type="button"
                  className="fintech-link-btn"
                  onClick={() => onOpenAccountStatement(visibleAccounts[activeIndex].id)}
                >
                  كشف حساب
                </button>
              )}
              <button type="button" className="fintech-link-btn" onClick={() => onNavigate('transactions')}>
                الكل
              </button>
            </div>
          </div>
          {recentTransactions.length === 0 ? (
            <div className="fintech-empty-inline">
              <p>لا عمليات بعد. سجّل أول حركة من الزر الدائري في الأسفل.</p>
            </div>
          ) : (
            <div className="fintech-recent-list">
              {recentTransactions.map((tx) => {
                const delta = transactionDelta(tx.kind, tx.amount, tx.direction)
                const incoming = delta > 0
                return (
                  <button
                    key={tx.id}
                    type="button"
                    className="fintech-recent-row"
                    onClick={() => {
                      setOpFeedback('')
                      setOpError('')
                      setConfirmDeleteTx(false)
                      setSelectedTx(tx)
                    }}
                  >
                    <span className={`fintech-recent-dir ${incoming ? 'in' : 'out'}`}>
                      {incoming ? <DuoArrowIn size={26} /> : <DuoArrowOut size={26} />}
                    </span>
                    <span className="fintech-recent-copy">
                      <strong>{tx.description || tx.category || txKindLabels[tx.kind]}</strong>
                      <small>
                        {tx.personName || txKindLabels[tx.kind]} · {formatDate(tx.date, { month: 'short', day: 'numeric' }, data.settings.dateFormat)}
                      </small>
                    </span>
                    <strong className={`fintech-recent-amount ${incoming ? 'in' : delta < 0 ? 'out' : ''}`}>
                      {incoming ? '+' : delta < 0 ? '−' : ''}
                      {formatMoney(tx.amount, tx.currency ?? data.settings.defaultCurrency, data.settings.numberFormat)}
                    </strong>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <Modal
        open={Boolean(selectedTx)}
        onClose={() => {
          if (opBusy) return
          setSelectedTx(null)
          setConfirmDeleteTx(false)
        }}
        title={selectedTx ? `تفاصيل العملية · ${txKindLabels[selectedTx.kind]}` : 'تفاصيل العملية'}
      >
        {selectedTx && (() => {
          const txDelta = transactionDelta(selectedTx.kind, selectedTx.amount, selectedTx.direction)
          const txCur = transactionCurrency(data, selectedTx)
          const txAccName = data.accounts.find((a) => a.id === (selectedTx.accountId ?? data.accounts[0]?.id))?.name ?? 'الحساب الرئيسي'
          const canModify = canEditOrDeleteOperation(data, selectedTx)
          const linkHint = operationLinkedHint(selectedTx)
          return (
            <div className="op-detail-card">
              <div className="op-detail-hero">
                <span className={`kind-chip ${txDelta > 0 ? 'kind-in' : txDelta < 0 ? 'kind-out' : ''}`}>
                  {txKindLabels[selectedTx.kind]}
                </span>
                <strong className={`op-detail-amount ${txDelta > 0 ? 'is-in' : txDelta < 0 ? 'is-out' : ''}`} dir="ltr">
                  {txDelta > 0 ? '+' : txDelta < 0 ? '−' : ''}
                  {formatMoney(selectedTx.amount, txCur, data.settings.numberFormat)}
                </strong>
                {selectedTx.description && <strong>{selectedTx.description}</strong>}
              </div>

              <div className="op-detail-meta">
                <div>
                  <small>الحساب</small>
                  <strong>{txAccName}</strong>
                </div>
                <div>
                  <small>التاريخ</small>
                  <strong>
                    {formatDate(
                      `${selectedTx.date}T${selectedTx.time ?? '12:00'}`,
                      { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
                      data.settings.dateFormat,
                    )}
                  </strong>
                </div>
                {selectedTx.personName && (
                  <div>
                    <small>الشخص / الطرف</small>
                    <strong>{selectedTx.personName}</strong>
                  </div>
                )}
                <div>
                  <small>طريقة الدفع</small>
                  <strong>{selectedTx.method === 'cash' ? 'نقداً' : selectedTx.method === 'transfer' ? 'تحويل' : 'آجل'}</strong>
                </div>
              </div>

              {selectedTx.note && <div className="op-detail-note">{selectedTx.note}</div>}
              {linkHint && <span className="tx-link-hint">{linkHint}</span>}
              {opFeedback && (
                <div className="batch-success-banner" role="status">
                  <CheckCircle2 size={16} />
                  <span>{opFeedback}</span>
                </div>
              )}
              {opError && <div className="form-error" role="alert">{opError}</div>}

              {confirmDeleteTx ? (
                <div className="duplicate-warning" role="alert">
                  <strong>تأكيد حذف العملية</strong>
                  <span>سيُحذف هذا السجل نهائياً ويُحدّث رصيد الحساب.</span>
                  <div>
                    <Button variant="outline" disabled={opBusy} onClick={() => setConfirmDeleteTx(false)}>إلغاء</Button>
                    <Button
                      variant="danger"
                      disabled={opBusy}
                      onClick={() => {
                        if (!onDeleteTransaction) return
                        setOpBusy(true)
                        setOpError('')
                        void onDeleteTransaction(selectedTx.id)
                          .then(() => {
                            setSelectedTx(null)
                            setConfirmDeleteTx(false)
                          })
                          .catch((err) => setOpError(err instanceof Error ? err.message : 'تعذر حذف العملية.'))
                          .finally(() => setOpBusy(false))
                      }}
                    >
                      {opBusy ? 'جارٍ الحذف...' : 'حذف نهائي'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="op-detail-actions-grid">
                  {canModify && onEditTransaction && (
                    <button
                      type="button"
                      className="op-detail-action-btn is-primary"
                      disabled={opBusy}
                      onClick={() => {
                        const id = selectedTx.id
                        setSelectedTx(null)
                        onEditTransaction(id)
                      }}
                    >
                      <Pencil size={16} /> تعديل
                    </button>
                  )}
                  {canModify && onDeleteTransaction && (
                    <button
                      type="button"
                      className="op-detail-action-btn is-danger"
                      disabled={opBusy}
                      onClick={() => setConfirmDeleteTx(true)}
                    >
                      <Trash2 size={16} /> حذف
                    </button>
                  )}
                  <button
                    type="button"
                    className="op-detail-action-btn"
                    disabled={opBusy}
                    onClick={() => {
                      setOpBusy(true)
                      setOpError('')
                      setOpFeedback('')
                      void shareOperation(data, selectedTx)
                        .then((res) => {
                          if (res === 'copied') setOpFeedback('تم نسخ تفاصيل العملية للمشاركة.')
                          else if (res === 'shared') setOpFeedback('تمت مشاركة تفاصيل العملية.')
                        })
                        .catch((err) => setOpError(err instanceof Error ? err.message : 'تعذرت المشاركة.'))
                        .finally(() => setOpBusy(false))
                    }}
                  >
                    <Share2 size={16} /> مشاركة
                  </button>
                  <button
                    type="button"
                    className="op-detail-action-btn"
                    disabled={opBusy}
                    onClick={() => {
                      setOpBusy(true)
                      setOpError('')
                      setOpFeedback('')
                      void exportOperationPdf(data, selectedTx, { accent: appTheme === 'navy' ? 'blue' : 'rose' })
                        .then((res) => {
                          if (res === 'downloaded') setOpFeedback('تم حفظ إيصال PDF للعملية.')
                          else if (res === 'shared') setOpFeedback('تمت مشاركة ملف PDF.')
                        })
                        .catch((err) => setOpError(err instanceof Error ? err.message : 'تعذر تصدير PDF.'))
                        .finally(() => setOpBusy(false))
                    }}
                  >
                    <FileText size={16} /> طباعة PDF
                  </button>
                </div>
              )}
            </div>
          )
        })()}
      </Modal>
    </div>
  )
}
