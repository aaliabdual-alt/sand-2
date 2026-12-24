'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  Eye,
  EyeOff,
  Palette,
} from 'lucide-react'
import {
  DuoAccounts,
  DuoArrowIn,
  DuoArrowOut,
  DuoBatch,
  DuoBell,
  DuoBot,
  DuoDebts,
  DuoExpense,
  DuoIncome,
  DuoInvoices,
  DuoMoon,
  DuoSearch,
  DuoSun,
  DuoTransfer,
  DuoWallets,
} from '../duotone-icons'
import type { FinancialAccount, TransactionKind, VaultData } from '@/lib/sind/types'
import {
  accountBalance,
  accountCurrencies,
  debtTotals,
  formatDate,
  formatMoney,
  transactionDelta,
} from '@/lib/sind/calculations'
import { Modal, Button } from '../ui'
import { AccountColorPicker } from './account-color-picker'
import type { QuickCreateKind, ViewId } from '../view-types'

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
  overdueCount = 0,
  onNavigate,
  onQuickCreate,
  onOpenSearch,
  onThemeToggle,
  onOpenAccountStatement,
  onEditAccount,
  onSaveAccountColor,
  onAddCustomColor,
  onRemoveCustomColor,
}: {
  data: VaultData
  theme?: 'light' | 'dark'
  overdueCount?: number
  onNavigate: (view: ViewId) => void
  onQuickCreate: (kind: QuickCreateKind) => void
  onOpenSearch?: () => void
  onThemeToggle?: () => void
  onOpenAccountStatement: (accountId: string) => void
  onEditAccount: (accountId: string) => void
  onHideAccount?: (accountId: string) => void
  onReorderAccounts?: (fromId: string, toId: string) => void
  onSaveAccountColor: (account: FinancialAccount, color: string) => Promise<void>
  onAddCustomColor: (color: string) => Promise<void>
  onRemoveCustomColor: (color: string) => Promise<void>
  onTransferFromAccount?: (accountId: string) => void
  onQuickTransactionForAccount?: (accountId: string) => void
}) {
  const [greeting, setGreeting] = useState('مساء الخير')
  const [balanceHidden, setBalanceHidden] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [colorTarget, setColorTarget] = useState<FinancialAccount | null>(null)
  const [colorDraft, setColorDraft] = useState('')
  const [colorBusy, setColorBusy] = useState(false)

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

  async function applyQuickColor() {
    if (!colorTarget || !colorDraft) return
    setColorBusy(true)
    try {
      await onSaveAccountColor(colorTarget, colorDraft)
      setColorTarget(null)
    } finally {
      setColorBusy(false)
    }
  }

  const activeAccount = visibleAccounts[activeIndex] ?? visibleAccounts[0] ?? null
  const debtsCurrency = activeAccount?.currency ?? data.settings.defaultCurrency
  const debtSummary = debtTotals(data, debtsCurrency)
  const hasMultipleCards = visibleAccounts.length > 1

  const recentTransactions = [...data.transactions]
    .filter((tx) => tx.status !== 'reversed')
    .sort((a, b) => `${b.date}${b.time ?? ''}${b.createdAt}`.localeCompare(`${a.date}${a.time ?? ''}${a.createdAt}`))
    .slice(0, 5)

  const quickTiles = [
    { id: 'income', label: 'دخل', icon: <DuoIncome size={34} />, onClick: () => onQuickCreate('transaction') },
    { id: 'expense', label: 'مصروف', icon: <DuoExpense size={34} />, onClick: () => onQuickCreate('transaction') },
    { id: 'transfer', label: 'تحويل', icon: <DuoTransfer size={34} />, onClick: () => onQuickCreate('transfer') },
    { id: 'accounts', label: 'الحسابات', icon: <DuoAccounts size={34} />, onClick: () => onNavigate('accounts') },
    { id: 'wallets', label: 'المحافظ', icon: <DuoWallets size={34} />, onClick: () => onNavigate('accounts') },
    { id: 'debts', label: 'الديون', icon: <DuoDebts size={34} />, onClick: () => onNavigate('debts') },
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
                // Default legacy deep navy to video's vibrant crimson when active
                const activeColor =
                  !account.color || account.color.toLowerCase() === '#0a1f4c'
                    ? '#d60f32'
                    : account.color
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
                      style={{ '--card-color': activeColor } as CSSProperties}
                    >
                      <span className="fintech-card-pattern" aria-hidden="true" />
                      <div className="fintech-card-top">
                        <div className="fintech-card-account-meta">
                          <span className="fintech-card-kicker">حساب</span>
                          <strong className="fintech-card-title">{account.name}</strong>
                        </div>
                        <img
                          src="/assets/aistudio/________________cc9ee62a.png"
                          alt="سند"
                          className="fintech-card-logo-img"
                          draggable={false}
                        />
                      </div>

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
                        <div className="fintech-card-sub-balances">
                          {otherCurrencies.map((c) => (
                            <span key={c}>
                              {formatBareNumber(accountBalance(data, account, c), data.settings.numberFormat)}{' '}
                              {shortCurrencySymbol(c)}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="fintech-card-bottom">
                        <button
                          type="button"
                          className="fintech-card-eye"
                          onClick={(e) => {
                            e.stopPropagation()
                            setBalanceHidden((v) => !v)
                          }}
                          aria-label={balanceHidden ? 'إظهار الرصيد' : 'إخفاء الرصيد'}
                        >
                          {balanceHidden ? <EyeOff size={20} /> : <Eye size={20} />}
                        </button>
                        <div className="fintech-card-mini-actions">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setColorTarget(account)
                              setColorDraft(activeColor)
                            }}
                            aria-label={`تغيير لون ${account.name}`}
                            title="تغيير لون البطاقة"
                          >
                            <Palette size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onEditAccount(account.id)
                            }}
                            aria-label={`تعديل ${account.name}`}
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onOpenAccountStatement(account.id)
                            }}
                            aria-label={`كشف حساب ${account.name}`}
                          >
                            كشف
                          </button>
                        </div>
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

      {/* Crimson Debt Summary Banner */}
      <button
        type="button"
        className="fintech-debt-banner"
        onClick={() => onNavigate('debts')}
        aria-label="ملخص الديون، فتح صفحة الديون"
      >
        <div className="fintech-debt-col">
          <span>لي عند الناس</span>
          <strong>
            {balanceHidden
              ? '••••'
              : `${formatBareNumber(debtSummary.receivable, data.settings.numberFormat)} ${shortCurrencySymbol(debtsCurrency)}`}
          </strong>
        </div>
        <span className="fintech-debt-divider" aria-hidden="true" />
        <div className="fintech-debt-col">
          <span>عليّ للناس</span>
          <strong>
            {balanceHidden
              ? '••••'
              : `${formatBareNumber(debtSummary.payable, data.settings.numberFormat)} ${shortCurrencySymbol(debtsCurrency)}`}
          </strong>
        </div>
        <ChevronLeft size={19} className="fintech-debt-chevron" aria-hidden="true" />
      </button>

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

      {/* Secondary quick utilities & recent feed */}
      <section className="fintech-home-lower">
        <div className="fintech-lower-card">
          <div className="fintech-lower-head">
            <h2>أدوات سريعة</h2>
            <button type="button" className="fintech-link-btn" onClick={() => onNavigate('services')}>
              كل الخدمات <ArrowLeft size={14} />
            </button>
          </div>
          <div className="fintech-utility-list">
            <button type="button" className="fintech-utility-row" onClick={() => onNavigate('batch')}>
              <span className="fintech-utility-icon"><DuoBatch size={26} /></span>
              <span>
                <strong>التسجيل المتعدد والجرد</strong>
                <small>سجّل عدة عمليات وديون بتواريخ مختلفة دفعة واحدة</small>
              </span>
              <ChevronLeft size={17} className="fintech-menu-chevron" />
            </button>
            <button type="button" className="fintech-utility-row" onClick={() => onNavigate('assistant')}>
              <span className="fintech-utility-icon"><DuoBot size={26} /></span>
              <span>
                <strong>المساعد الذكي أوفلاين</strong>
                <small>ابحث عن حساب أي شخص بين تاريخين فوراً</small>
              </span>
              <ChevronLeft size={17} className="fintech-menu-chevron" />
            </button>
            <button type="button" className="fintech-utility-row" onClick={() => onNavigate('invoices')}>
              <span className="fintech-utility-icon"><DuoInvoices size={26} /></span>
              <span>
                <strong>الفواتير وتصدير PDF</strong>
                <small>فواتير ملونة حسب التاريخ قابلة للتنزيل</small>
              </span>
              <ChevronLeft size={17} className="fintech-menu-chevron" />
            </button>
          </div>
        </div>

        <div className="fintech-lower-card">
          <div className="fintech-lower-head">
            <h2>أحدث العمليات</h2>
            <button type="button" className="fintech-link-btn" onClick={() => onNavigate('transactions')}>
              عرض الكل <ArrowLeft size={14} />
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <div className="fintech-empty-inline">
              <p>لا توجد عمليات مسجلة بعد.</p>
              <Button size="sm" onClick={() => onQuickCreate('batch')}>ابدأ بالتسجيل المتعدد</Button>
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
                    onClick={() => onNavigate('transactions')}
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
        open={!!colorTarget}
        onClose={() => setColorTarget(null)}
        title={colorTarget ? `لون البطاقة · ${colorTarget.name}` : 'لون البطاقة'}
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
    </div>
  )
}
