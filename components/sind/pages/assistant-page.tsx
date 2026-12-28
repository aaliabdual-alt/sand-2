'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Bot, CalendarRange, Check,
  CheckCircle2, CircleDollarSign, Copy, Download, FileDown, FileText, Landmark,
  MessageCircle, Mic, MicOff, Printer, Search, SendHorizontal, ShieldAlert, ShieldCheck,
  Trash2, UserRound, UsersRound, WalletCards, WifiOff,
} from 'lucide-react'
import {
  accountCurrency, debtStatus, formatDate, formatMoney, invoiceTotals,
  localIsoDate, remainingDebt, transactionCurrency, transactionDelta,
} from '@/lib/sind/calculations'
import { collectOperationsInDateRange } from '@/lib/sind/batch'
import { renderOperationsPdf, triggerBlobDownload } from '@/lib/sind/invoice-pdf'
import { exportExcel, localToday, printDocument } from '@/lib/sind/browser'
import {
  buildDefaultSuggestions, buildPersonReport, runOfflineAssistantQuery,
  type OfflineAiResponse,
} from '@/lib/sind/offline-ai'
import type { DocumentFile, VaultData } from '@/lib/sind/types'
import type { ViewId } from '../view-types'
import { Button, PageHeading, Panel, StatusBadge } from '../ui'

export function AssistantPage({
  data,
  onNavigate,
  onNotify,
  onBack,
  onSaveDocument,
}: {
  data: VaultData
  onNavigate: (view: ViewId) => void
  onNotify: (message: string) => void
  onBack?: () => void
  onSaveDocument?: (file: DocumentFile) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [quickPersonId, setQuickPersonId] = useState('')
  const [quickFrom, setQuickFrom] = useState('')
  const [quickTo, setQuickTo] = useState(localToday())
  const [copiedId, setCopiedId] = useState('')
  const [pdfBusyId, setPdfBusyId] = useState('')
  const [listening, setListening] = useState(false)
  const [history, setHistory] = useState<OfflineAiResponse[]>(() => [
    runOfflineAssistantQuery(data, ''),
  ])
  const feedEndRef = useRef<HTMLDivElement>(null)
  const mountedRef = useRef(false)
  const recRef = useRef<{ stop: () => void } | null>(null)

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [history.length])

  const activePeople = useMemo(
    () => [...data.people].filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    [data.people],
  )

  const defaultSuggestions = useMemo(() => buildDefaultSuggestions(data), [data])

  function submitQueryText(text: string) {
    const clean = text.trim()
    if (!clean) return
    const response = runOfflineAssistantQuery(data, clean)
    setHistory((prev) => [...prev, response])
    setQuery('')
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submitQueryText(query)
  }

  function toggleVoiceQuery() {
    if (listening) {
      try { recRef.current?.stop() } catch { /* ignore */ }
      setListening(false)
      return
    }
    type SpeechCtor = new () => {
      lang: string
      continuous: boolean
      interimResults: boolean
      onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null
      onerror: (() => void) | null
      onend: (() => void) | null
      start: () => void
      stop: () => void
    }
    const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!Ctor) {
      onNotify('متصفحك لا يدعم الإملاء المباشر؛ اكتب سؤالك وسيُنفّذ فوراً دون نت.')
      return
    }
    try {
      const rec = new Ctor()
      rec.lang = 'ar-SA'
      rec.continuous = false
      rec.interimResults = false
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript?.trim() ?? ''
        if (text) submitQueryText(text)
      }
      rec.onerror = () => {
        setListening(false)
        onNotify('تعذر التقاط الصوت؛ جرّب التحدث مجدداً أو اكتب السؤال.')
      }
      rec.onend = () => {
        setListening(false)
        recRef.current = null
      }
      recRef.current = rec
      setListening(true)
      rec.start()
    } catch {
      setListening(false)
    }
  }

  function handleQuickStatement() {
    const person = data.people.find((p) => p.id === quickPersonId)
    if (!person) {
      onNotify('اختر شخصاً أولاً لاستخراج كشفه السريع.')
      return
    }
    const prompt = quickFrom && quickTo
      ? `أرسل لي بيانات وحساب الشخص ${person.name} من تاريخ ${quickFrom} إلى تاريخ ${quickTo}`
      : quickFrom
      ? `أرسل لي بيانات وحساب الشخص ${person.name} من تاريخ ${quickFrom} إلى تاريخ ${localToday()}`
      : `أرسل لي بيانات وحساب الشخص ${person.name}`
    submitQueryText(prompt)
  }

  async function copyShareText(responseId: string, text: string) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text)
      } else {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopiedId(responseId)
      onNotify('تم نسخ الكشف النصي جاهزاً للإرسال.')
      window.setTimeout(() => setCopiedId((curr) => (curr === responseId ? '' : curr)), 2200)
    } catch {
      onNotify('تعذر النسخ التلقائي إلى الحافظة في هذا المتصفح.')
    }
  }

  async function exportPersonStatementPdf(response: OfflineAiResponse) {
    const report = response.personReport
    if (!report) return
    setPdfBusyId(response.id)
    try {
      const currency = report.summaries[0]?.currency ?? report.person.currency ?? data.settings.defaultCurrency
      const ops = collectOperationsInDateRange(data, {
        dateFrom: report.dateFrom,
        dateTo: report.dateTo,
        personId: report.person.id,
        currency,
        category: 'all',
        includeTransfers: true,
      })
      if (!ops.length) {
        onNotify('لا توجد عمليات مالية مسجلة لهذا الشخص في هذه الفترة لتصديرها.')
        return
      }
      const { blob, filename, documentFile } = await renderOperationsPdf(data, {
        operations: ops,
        title: `كشف حساب · ${report.person.name}`,
        partyName: report.person.name,
        dateFrom: report.dateFrom,
        dateTo: report.dateTo,
        currency,
        accent: data.settings.invoiceAccent ?? 'rose',
      })
      triggerBlobDownload(blob, filename)
      if (onSaveDocument) {
        await onSaveDocument(documentFile).catch(() => undefined)
      }
      onNotify(`تم تصدير كشف حساب ${report.person.name} (${ops.length} عملية) بصيغة PDF.`)
    } catch (caught) {
      onNotify(caught instanceof Error ? caught.message : 'تعذر تصدير ملف PDF.')
    } finally {
      setPdfBusyId('')
    }
  }

  function buildWhatsappHref(phone: string, text: string) {
    const digits = phone.replace(/[^\d]/g, '')
    const encoded = encodeURIComponent(text)
    return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`
  }

  function exportPersonStatementExcel(response: OfflineAiResponse) {
    const report = response.personReport
    if (!report) return
    const rows = report.transactions.map((tx) => ({
      'المرجع': tx.reference ?? tx.id.slice(0, 8),
      'التاريخ': tx.date,
      'النوع': tx.kind,
      'التصنيف': tx.category,
      'الوصف': tx.description,
      'المبلغ': tx.amount,
      'العملة': transactionCurrency(data, tx),
      'الأثر': transactionDelta(tx.kind, tx.amount, tx.direction),
      'الحالة': tx.status === 'reversed' ? 'معكوسة' : 'نشطة',
    }))
    exportExcel(
      `sind-person-${report.person.name}-${report.dateFrom ?? 'all'}`,
      'كشف الشخص',
      rows.length ? rows : [{ 'ملاحظة': 'لا توجد حركات مالية في الفترة المحددة', 'الاسم': report.person.name }],
    )
    onNotify('تم تصدير كشف الشخص بصيغة Excel محلياً.')
  }

  function selectAlternativePerson(personName: string, originalResponse: OfflineAiResponse) {
    const person = data.people.find((p) => p.name === personName)
    if (!person) return
    const report = buildPersonReport(data, person, originalResponse.dateRange?.from, originalResponse.dateRange?.to, originalResponse.dateRange?.label)
    const primary = report.summaries[0]
    const balText = primary
      ? primary.currentNetBalance > 0
        ? `رصيده الحالي: مستحق لك عليه ${formatMoney(primary.currentNetBalance, primary.currency, data.settings.numberFormat)}`
        : primary.currentNetBalance < 0
        ? `رصيده الحالي: مستحق له عليك ${formatMoney(Math.abs(primary.currentNetBalance), primary.currency, data.settings.numberFormat)}`
        : 'رصيده الحالي متصفر'
      : ''

    const next: OfflineAiResponse = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      query: `كشف حساب: ${person.name}${originalResponse.dateRange?.label ? ` (${originalResponse.dateRange.label})` : ''}`,
      kind: 'person_statement',
      title: `كشف حساب وبيانات: ${person.name}`,
      summary: `${report.rangeLabel} · ${report.transactions.length} حركة و${report.debts.length} دين و${report.invoices.length} مستند${balText ? ` · ${balText}` : ''}.`,
      dateRange: originalResponse.dateRange,
      personReport: report,
      createdAt: new Date().toISOString(),
    }
    setHistory((prev) => [...prev, next])
  }

  return (
    <div className="page-content assistant-page">
      <div className="fintech-subpage-bar">
        <div className="fintech-header-title-row">
          {onBack && (
            <button type="button" className="fintech-back-btn" onClick={onBack} aria-label="العودة">
              <ArrowRight size={20} />
            </button>
          )}
          <PageHeading
            eyebrow="مساعد محلي"
            title="روبوت سند الذكي"
            description="اسأل عن أي شخص أو رصيد أو دين أو مصروف — يعمل محلياً 100% دون إنترنت."
            action={
              <div className="heading-actions">
                <span className="assistant-offline-pill">
                  <WifiOff size={14} /> أوفلاين 100%
                </span>
                {history.length > 1 && (
                  <Button variant="outline" size="sm" onClick={() => setHistory([runOfflineAssistantQuery(data, '')])}>
                    <Trash2 size={14} /> مسح
                  </Button>
                )}
              </div>
            }
          />
        </div>
      </div>

      <Panel
        className="assistant-quick-builder"
        title="استخراج سريع لحساب شخص خلال فترة"
        description="أو اكتب طلبك بصيغة طبيعية في مربع المحادثة أدناه مثل: أرسل لي بيانات وحساب الشخص فلان من تاريخ كذا إلى تاريخ كذا."
      >
        <div className="assistant-builder-grid">
          <label className="field">
            <span className="field-label">الشخص</span>
            <select
              className="form-input"
              value={quickPersonId}
              onChange={(e) => setQuickPersonId(e.target.value)}
            >
              <option value="">اختر شخصاً ({activePeople.length})</option>
              {activePeople.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}{p.code ? ` · ${p.code}` : ''}{p.phone ? ` · ${p.phone}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">من تاريخ</span>
            <input className="form-input" type="date" value={quickFrom} onChange={(e) => setQuickFrom(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">إلى تاريخ</span>
            <input className="form-input" type="date" value={quickTo} onChange={(e) => setQuickTo(e.target.value)} />
          </label>
          <div className="assistant-builder-action">
            <Button onClick={handleQuickStatement} disabled={!activePeople.length}>
              <Search size={16} /> إظهار الكشف الآن
            </Button>
          </div>
        </div>
      </Panel>

      <div className="assistant-feed" aria-live="polite">
        {history.map((item) => (
          <div className="assistant-turn" key={item.id}>
            {item.query && (
              <div className="assistant-user-bubble">
                <span>{item.query}</span>
              </div>
            )}

            <article className="assistant-bot-card">
              <header className="assistant-bot-header">
                <span className="assistant-bot-avatar" aria-hidden="true">
                  <Bot size={18} />
                </span>
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.summary}</p>
                </div>
                {item.dateRange?.label && (
                  <StatusBadge tone="info">
                    <CalendarRange size={12} /> {item.dateRange.label}
                  </StatusBadge>
                )}
              </header>

              {/* Person Statement Result */}
              {item.kind === 'person_statement' && item.personReport && (
                <div className="assistant-report-box">
                  <div className="assistant-person-meta">
                    <div>
                      <strong>{item.personReport.person.name}</strong>
                      <small>
                        {[
                          item.personReport.person.code,
                          item.personReport.person.phone,
                          item.personReport.person.category,
                          item.personReport.person.address,
                        ].filter(Boolean).join(' · ') || 'سجل شخصي محلي'}
                      </small>
                    </div>
                    <div className="assistant-actions-row">
                      <Button
                        size="sm"
                        onClick={() => void exportPersonStatementPdf(item)}
                        disabled={pdfBusyId === item.id}
                      >
                        <FileDown size={14} /> {pdfBusyId === item.id ? 'جارٍ...' : 'PDF مجدولة'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void copyShareText(item.id, item.personReport!.shareText)}
                      >
                        {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === item.id ? 'تم النسخ' : 'نسخ'}
                      </Button>
                      <a
                        className="button button-outline button-sm"
                        href={buildWhatsappHref(item.personReport.person.phone || '', item.personReport.shareText)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MessageCircle size={14} /> واتساب
                      </a>
                      <Button variant="outline" size="sm" onClick={() => exportPersonStatementExcel(item)}>
                        <Download size={14} /> Excel
                      </Button>
                      <Button variant="outline" size="sm" onClick={printDocument}>
                        <Printer size={14} /> طباعة
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => onNavigate('people')}>
                        الأشخاص <ArrowLeft size={14} />
                      </Button>
                    </div>
                  </div>

                  <div className="assistant-summary-grid">
                    {item.personReport.summaries.map((s) => (
                      <div className="assistant-currency-summary" key={s.currency}>
                        <div className="assistant-mini-stat">
                          <span>الرصيد الصافي ({s.currency})</span>
                          <strong className={s.currentNetBalance > 0 ? 'text-green' : s.currentNetBalance < 0 ? 'text-danger' : ''}>
                            {s.currentNetBalance > 0
                              ? `لك: ${formatMoney(s.currentNetBalance, s.currency, data.settings.numberFormat)}`
                              : s.currentNetBalance < 0
                              ? `عليك: ${formatMoney(Math.abs(s.currentNetBalance), s.currency, data.settings.numberFormat)}`
                              : formatMoney(0, s.currency, data.settings.numberFormat)}
                          </strong>
                        </div>
                        <div className="assistant-mini-stat">
                          <span>وارد الفترة</span>
                          <strong>{formatMoney(s.inflow, s.currency, data.settings.numberFormat)}</strong>
                        </div>
                        <div className="assistant-mini-stat">
                          <span>صادر الفترة</span>
                          <strong>{formatMoney(s.outflow, s.currency, data.settings.numberFormat)}</strong>
                        </div>
                        <div className="assistant-mini-stat">
                          <span>سدادات الفترة</span>
                          <strong>
                            {formatMoney(s.paymentsReceived + s.paymentsMade, s.currency, data.settings.numberFormat)}
                          </strong>
                        </div>
                      </div>
                    ))}
                  </div>

                  {item.personReport.transactions.length > 0 && (
                    <div className="assistant-sublist">
                      <h4>الحركات المالية في الفترة ({item.personReport.transactions.length})</h4>
                      <div className="transaction-list">
                        {item.personReport.transactions.slice(0, 15).map((tx) => {
                          const curr = transactionCurrency(data, tx)
                          const delta = transactionDelta(tx.kind, tx.amount, tx.direction)
                          const incoming = delta > 0
                          return (
                            <div className="transaction-row" key={tx.id}>
                              <span className={`transaction-direction ${incoming ? 'direction-in' : 'direction-out'}`}>
                                {incoming ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                              </span>
                              <span className="transaction-copy">
                                <strong>{tx.description || tx.category}</strong>
                                <small>
                                  {tx.reference ? `${tx.reference} · ` : ''}
                                  {formatDate(tx.date, undefined, data.settings.dateFormat)}
                                  {tx.status === 'reversed' ? ' · معكوسة بقيد تصحيحي' : ''}
                                </small>
                              </span>
                              <span className={`transaction-amount ${incoming ? 'amount-in' : delta < 0 ? 'amount-out' : ''}`}>
                                {incoming ? '+' : delta < 0 ? '−' : ''}
                                {formatMoney(tx.amount, curr, data.settings.numberFormat)}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {item.personReport.debts.length > 0 && (
                    <div className="assistant-sublist">
                      <h4>سجلات الديون في الفترة ({item.personReport.debts.length})</h4>
                      <div className="assistant-debt-chips">
                        {item.personReport.debts.map((debt) => {
                          const curr = debt.currency ?? accountCurrency(data, debt.accountId)
                          const rem = remainingDebt(debt)
                          const status = debtStatus(debt, localIsoDate(new Date()))
                          return (
                            <div className="assistant-debt-item" key={debt.id}>
                              <div>
                                <strong>{debt.direction === 'receivable' ? 'دين مستحق لي' : 'دين مستحق عليّ'}</strong>
                                <small>{formatDate(debt.date, undefined, data.settings.dateFormat)} · أصل {formatMoney(debt.originalAmount, curr, data.settings.numberFormat)}</small>
                              </div>
                              <StatusBadge tone={status === 'paid' ? 'success' : status === 'overdue' ? 'danger' : 'warning'}>
                                متبقي {formatMoney(rem, curr, data.settings.numberFormat)}
                              </StatusBadge>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {item.personReport.invoices.length > 0 && (
                    <div className="assistant-sublist">
                      <h4>الفواتير والسندات ({item.personReport.invoices.length})</h4>
                      <div className="assistant-debt-chips">
                        {item.personReport.invoices.map((inv) => (
                          <div className="assistant-debt-item" key={inv.id}>
                            <div>
                              <strong>{inv.number}</strong>
                              <small>{formatDate(inv.date, undefined, data.settings.dateFormat)}</small>
                            </div>
                            <StatusBadge tone={inv.status === 'paid' ? 'success' : 'warning'}>
                              {formatMoney(invoiceTotals(inv).total, inv.currency ?? data.settings.defaultCurrency, data.settings.numberFormat)}
                            </StatusBadge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {item.alternativePeople && item.alternativePeople.length > 0 && (
                    <div className="assistant-disambiguation">
                      <span>أسماء أخرى متقاربة:</span>
                      {item.alternativePeople.map((alt) => (
                        <button
                          key={alt.id}
                          type="button"
                          className="filter-pill"
                          onClick={() => selectAlternativePerson(alt.name, item)}
                        >
                          <UserRound size={12} /> {alt.name}{alt.phone ? ` (${alt.phone})` : ''}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Person not found with helpful list */}
              {item.kind === 'person_not_found' && item.alternativePeople && item.alternativePeople.length > 0 && (
                <div className="assistant-disambiguation">
                  <span>الأشخاص المسجلون حالياً:</span>
                  {item.alternativePeople.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="filter-pill"
                      onClick={() => selectAlternativePerson(p.name, item)}
                    >
                      <UsersRound size={12} /> {p.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Account Balances */}
              {item.kind === 'balances' && item.accountsBreakdown && (
                <div className="assistant-sublist">
                  <div className="assistant-debt-chips">
                    {item.accountsBreakdown.map(({ account, balances }) => (
                      <div className="assistant-debt-item" key={account.id}>
                        <div>
                          <strong><Landmark size={14} style={{ display: 'inline', marginInlineEnd: 6 }} />{account.name}</strong>
                          <small>{account.type === 'bank' ? 'بنكي' : account.type === 'wallet' ? 'محفظة' : account.type === 'box' ? 'صندوق' : 'نقدي'}</small>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {balances.map((b) => (
                            <StatusBadge key={b.currency} tone={b.balance < 0 ? 'danger' : 'success'}>
                              {formatMoney(b.balance, b.currency, data.settings.numberFormat)}
                            </StatusBadge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="assistant-actions-row" style={{ marginTop: 10 }}>
                    <Button variant="outline" size="sm" onClick={() => onNavigate('accounts')}>
                      فتح إدارة الحسابات <ArrowLeft size={14} />
                    </Button>
                  </div>
                </div>
              )}

              {/* Debts Summary */}
              {item.kind === 'debts_summary' && item.debtsBreakdown && (
                <div className="assistant-report-box">
                  <div className="assistant-currency-summary">
                    <div className="assistant-mini-stat">
                      <span>لك عند الناس</span>
                      <strong className="text-green">{formatMoney(item.debtsBreakdown.receivable, item.debtsBreakdown.currency, data.settings.numberFormat)}</strong>
                    </div>
                    <div className="assistant-mini-stat">
                      <span>عليك للناس</span>
                      <strong className="text-danger">{formatMoney(item.debtsBreakdown.payable, item.debtsBreakdown.currency, data.settings.numberFormat)}</strong>
                    </div>
                    <div className="assistant-mini-stat">
                      <span>الصافي</span>
                      <strong>{formatMoney(item.debtsBreakdown.net, item.debtsBreakdown.currency, data.settings.numberFormat)}</strong>
                    </div>
                    <div className="assistant-mini-stat">
                      <span>ديون مفتوحة</span>
                      <strong>{item.debtsBreakdown.openDebts.length}</strong>
                    </div>
                  </div>
                  {item.debtsBreakdown.openDebts.length > 0 && (
                    <div className="assistant-debt-chips">
                      {item.debtsBreakdown.openDebts.slice(0, 10).map((d) => {
                        const curr = d.currency ?? accountCurrency(data, d.accountId)
                        return (
                          <button
                            type="button"
                            className="assistant-debt-item"
                            key={d.id}
                            style={{ textAlign: 'right', cursor: 'pointer', width: '100%' }}
                            onClick={() => selectAlternativePerson(d.personName, item)}
                          >
                            <div>
                              <strong>{d.personName}</strong>
                              <small>{d.direction === 'receivable' ? 'مستحق لك عليه' : 'مستحق له عليك'} · اضغط لكشفه</small>
                            </div>
                            <StatusBadge tone={d.direction === 'receivable' ? 'success' : 'danger'}>
                              {formatMoney(remainingDebt(d), curr, data.settings.numberFormat)}
                            </StatusBadge>
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <div className="assistant-actions-row">
                    <Button variant="outline" size="sm" onClick={() => onNavigate('debts')}>
                      فتح الديون والسداد <ArrowLeft size={14} />
                    </Button>
                  </div>
                </div>
              )}

              {/* Recent Transactions */}
              {item.kind === 'recent_transactions' && item.recentTransactions && (
                <div className="assistant-sublist">
                  {item.recentTransactions.length > 0 ? (
                    <div className="transaction-list">
                      {item.recentTransactions.map((tx) => {
                        const curr = transactionCurrency(data, tx)
                        const delta = transactionDelta(tx.kind, tx.amount, tx.direction)
                        const incoming = delta > 0
                        return (
                          <div className="transaction-row" key={tx.id}>
                            <span className={`transaction-direction ${incoming ? 'direction-in' : 'direction-out'}`}>
                              {incoming ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                            </span>
                            <span className="transaction-copy">
                              <strong>{tx.description || tx.category}</strong>
                              <small>{tx.personName ? `${tx.personName} · ` : ''}{formatDate(tx.date, undefined, data.settings.dateFormat)}</small>
                            </span>
                            <span className={`transaction-amount ${incoming ? 'amount-in' : delta < 0 ? 'amount-out' : ''}`}>
                              {incoming ? '+' : delta < 0 ? '−' : ''}
                              {formatMoney(tx.amount, curr, data.settings.numberFormat)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                  <div className="assistant-actions-row" style={{ marginTop: 10 }}>
                    <Button variant="outline" size="sm" onClick={() => onNavigate('transactions')}>
                      عرض كل العمليات <ArrowLeft size={14} />
                    </Button>
                  </div>
                </div>
              )}

              {/* Overdue Debts */}
              {item.kind === 'overdue_debts' && item.overdueDebts && (
                <div className="assistant-sublist">
                  {item.overdueDebts.length > 0 && (
                    <div className="assistant-debt-chips">
                      {item.overdueDebts.map((d) => {
                        const curr = d.currency ?? accountCurrency(data, d.accountId)
                        return (
                          <div className="assistant-debt-item" key={d.id}>
                            <div>
                              <strong>{d.personName}</strong>
                              <small>استحقاق {formatDate(d.dueDate, undefined, data.settings.dateFormat)} · {d.direction === 'receivable' ? 'مستحق لك' : 'مستحق عليك'}</small>
                            </div>
                            <StatusBadge tone="danger">{formatMoney(remainingDebt(d), curr, data.settings.numberFormat)}</StatusBadge>
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <div className="assistant-actions-row" style={{ marginTop: 10 }}>
                    <Button variant="outline" size="sm" onClick={() => onNavigate('debts')}>
                      فتح الديون والسداد <ArrowLeft size={14} />
                    </Button>
                  </div>
                </div>
              )}

              {/* Period Financial Summary */}
              {item.kind === 'period_summary' && item.periodStats && (
                <div className="assistant-report-box">
                  <div className="assistant-currency-summary">
                    <div className="assistant-mini-stat">
                      <span>إجمالي الوارد</span>
                      <strong className="text-green">{formatMoney(item.periodStats.input, item.periodStats.currency, data.settings.numberFormat)}</strong>
                    </div>
                    <div className="assistant-mini-stat">
                      <span>إجمالي الصادر</span>
                      <strong className="text-danger">{formatMoney(item.periodStats.output, item.periodStats.currency, data.settings.numberFormat)}</strong>
                    </div>
                    <div className="assistant-mini-stat">
                      <span>الصافي</span>
                      <strong>{formatMoney(item.periodStats.net, item.periodStats.currency, data.settings.numberFormat)}</strong>
                    </div>
                    <div className="assistant-mini-stat">
                      <span>عدد الحركات</span>
                      <strong>{item.periodStats.count}</strong>
                    </div>
                  </div>
                  {item.periodStats.topCategories.length > 0 && (
                    <div className="assistant-disambiguation">
                      <span>أبرز التصنيفات:</span>
                      {item.periodStats.topCategories.map((c) => (
                        <StatusBadge key={c.category} tone="neutral">
                          {c.category}: {formatMoney(c.amount, item.periodStats!.currency, data.settings.numberFormat)}
                        </StatusBadge>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Unpaid Invoices */}
              {item.kind === 'unpaid_invoices' && item.unpaidInvoices && (
                <div className="assistant-sublist">
                  {item.unpaidInvoices.length > 0 && (
                    <div className="assistant-debt-chips">
                      {item.unpaidInvoices.slice(0, 12).map((inv) => (
                        <div className="assistant-debt-item" key={inv.id}>
                          <div>
                            <strong>{inv.number} · {inv.customer}</strong>
                            <small>{formatDate(inv.date, undefined, data.settings.dateFormat)}</small>
                          </div>
                          <StatusBadge tone="warning">
                            {formatMoney(invoiceTotals(inv).total, inv.currency ?? data.settings.defaultCurrency, data.settings.numberFormat)}
                          </StatusBadge>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="assistant-actions-row" style={{ marginTop: 10 }}>
                    <Button variant="outline" size="sm" onClick={() => onNavigate('invoices')}>
                      فتح الفواتير والسندات <ArrowLeft size={14} />
                    </Button>
                  </div>
                </div>
              )}

              {/* Integrity Audit */}
              {item.kind === 'integrity_audit' && item.integrityReport && (
                <div className="assistant-sublist">
                  <div className="assistant-debt-chips">
                    {item.integrityReport.findings.map((finding) => (
                      <div className="assistant-debt-item" key={finding.id}>
                        <div>
                          <strong>
                            {finding.severity === 'ok'
                              ? <CheckCircle2 size={14} style={{ display: 'inline', marginInlineEnd: 6 }} />
                              : <ShieldAlert size={14} style={{ display: 'inline', marginInlineEnd: 6 }} />}
                            {finding.title}
                          </strong>
                          <small>{finding.detail}</small>
                        </div>
                        <StatusBadge tone={finding.severity === 'ok' ? 'success' : finding.severity === 'error' ? 'danger' : 'warning'}>
                          {finding.severity === 'ok' ? 'سليم' : finding.severity === 'error' ? 'تعارض' : 'تنبيه'}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                  {!item.integrityReport.healthy && (
                    <div className="assistant-actions-row" style={{ marginTop: 10 }}>
                      <Button variant="outline" size="sm" onClick={() => onNavigate('settings')}>
                        <ShieldCheck size={14} /> الانتقال للإصلاح التلقائي
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* General Search Results */}
              {item.kind === 'search_results' && item.searchResults && item.searchResults.length > 0 && (
                <div className="assistant-sublist">
                  {item.searchResults.slice(0, 12).map((res) => (
                    <button
                      type="button"
                      className="search-result"
                      key={`${res.entityType}-${res.id}`}
                      onClick={() => onNavigate(res.view)}
                    >
                      <span className="search-result-icon">
                        {res.view === 'people' ? <UsersRound size={16} /> : res.view === 'debts' ? <CircleDollarSign size={16} /> : res.view === 'invoices' ? <FileText size={16} /> : <WalletCards size={16} />}
                      </span>
                      <span className="search-result-copy">
                        <strong>{res.title}</strong>
                        <small>{res.kindLabel} · {res.detail}</small>
                      </span>
                      {res.amount !== undefined && (
                        <strong className="search-result-amount">
                          {formatMoney(res.amount, res.currency ?? data.settings.defaultCurrency, data.settings.numberFormat)}
                        </strong>
                      )}
                      <ArrowLeft size={14} />
                    </button>
                  ))}
                </div>
              )}

              {/* Clickable suggestions */}
              {item.suggestions && item.suggestions.length > 0 && (
                <div className="assistant-suggestions">
                  {item.suggestions.map((suggestion) => (
                    <button
                      type="button"
                      key={suggestion}
                      className="assistant-suggestion-chip"
                      onClick={() => submitQueryText(suggestion)}
                    >
                      <Bot size={13} /> {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </article>
          </div>
        ))}
        <div ref={feedEndRef} aria-hidden="true" />
      </div>

      <form className="assistant-composer" onSubmit={handleSubmit}>
        <div className="assistant-composer-chips">
          {defaultSuggestions.slice(0, 3).map((s) => (
            <button type="button" key={s} className="filter-pill" onClick={() => submitQueryText(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="assistant-input-row">
          <button
            type="button"
            onClick={toggleVoiceQuery}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border-0 cursor-pointer"
            style={{
              background: listening ? 'var(--color-brand)' : 'var(--color-brand-soft)',
              color: listening ? '#ffffff' : 'var(--color-brand)',
            }}
            aria-label={listening ? 'إيقاف الصوت' : 'اسأل بالصوت'}
            title="اسأل بالصوت"
          >
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <input
            className="form-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="مثال: أرسل لي بيانات وحساب الشخص أحمد محمد من تاريخ 2026-01-01 إلى تاريخ 2026-12-08"
            aria-label="اسأل مساعد سند الذكي"
          />
          <Button type="submit" disabled={!query.trim()}>
            <SendHorizontal size={16} /> تنفيذ
          </Button>
        </div>
      </form>
    </div>
  )
}
