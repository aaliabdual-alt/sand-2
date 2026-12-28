'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, BookmarkPlus,
  CircleDollarSign, FileText, Layers, Mic, Search, ShieldCheck, StickyNote, UsersRound,
  WalletCards, WifiOff, X,
} from 'lucide-react'
import {
  changeAccountPassword, createBackupFile, createLocalAccount, downloadBlob, persistVault,
  rememberAccountSession, restoreBackupAsAccount, restoreBackupIntoSession, restoreRememberedSession, signInLocalAccount,
} from '@/lib/sind/accounts'
import {
  accountCurrencies, accountCurrency, debtStatus, formatDate, formatMoney,
  generateReferenceCode, invoiceTotals, localIsoDate, newId, normalizeArabicText,
  remainingDebt, roundMoney, transactionDelta,
} from '@/lib/sind/calculations'
import { normalizeAppTheme, normalizeHexColor } from '@/lib/sind/colors'
import { applyBatchEntries, applyDebtDeletion, applyDebtUpdate, type BatchEntryInput } from '@/lib/sind/batch'
import { repairIntegrityIssues } from '@/lib/sind/integrity'
import { searchVault, type SearchEntityType, type SearchResultItem } from '@/lib/sind/search'
import {
  createEmptyVault,
  type AccountSession, type ActivityLogEntry, type BackupPayload, type CustomTable,
  type Debt, type DebtPayment, type DocumentFile, type FinancialAccount, type FinancialNote,
  type Invoice, type Person, type Reminder, type SavedSearch, type Transaction, type VaultData,
} from '@/lib/sind/types'
import { clearRememberedSession } from '@/lib/sind/database'
import { dispatchLocalNotification, playGentleReminderChime } from '@/lib/sind/phone'
import {
  isBusinessSession,
  restoreAnyRememberedSession,
  type AnyAccountSession,
} from '@/lib/sind/business-accounts'
import type { BusinessAccountSession } from '@/lib/sind/business-types'
import { AuthScreen } from './auth-screen'
import { AccountSwitcherModal } from './account-switcher-modal'
import { BusinessApp } from './business/business-app'
import { BusinessWizard } from './business/business-wizard'
import { VoiceEntryModal, type ConfirmedVoiceEntryPayload } from './voice-entry-modal'
import type { TransactionPresetKind } from './view-types'
import { ErrorBoundary } from './error-boundary'
import { PinLockScreen } from './pin-lock-screen'
import { PWAInstallControl } from './pwa-install-card'
import { Sidebar, Topbar, MobileNavigation, navigationItems } from './navigation'
import { DashboardPage } from './pages/dashboard-page'
import { ServicesPage } from './pages/services-page'
import { ReportsHubPage } from './pages/reports-hub-page'
import { ProfilePage } from './pages/profile-page'
import { AssistantPage } from './pages/assistant-page'
import { BatchEntryPage } from './pages/batch-entry-page'
import { PeoplePage } from './pages/people-page'
import { DebtsPage } from './pages/debts-page'
import { TransactionsPage } from './pages/transactions-page'
import { InvoicesPage } from './pages/invoices-page'
import { TablesPage } from './pages/tables-page'
import { ReportsPage } from './pages/reports-page'
import { RemindersPage } from './pages/reminders-page'
import { DocumentsPage } from './pages/documents-page'
import { FinancialAccountsPage } from './pages/accounts-page'
import { NotesPage } from './pages/notes-page'
import { SettingsPage, type SettingsTab } from './pages/settings-page'
import { ThemePickerModal, type OfficialAppTheme, type ThemePreference } from './theme-picker-modal'
import type { QuickCreateKind, ViewId } from './view-types'
import { BrandMark, Button, Field, IconButton, Modal, Toast } from './ui'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function appendActivity(
  draft: VaultData,
  action: string,
  entityType: ActivityLogEntry['entityType'],
  detail: string,
  entityId?: string,
) {
  const entry: ActivityLogEntry = {
    id: newId(),
    action,
    entityType,
    entityId,
    detail,
    createdAt: new Date().toISOString(),
  }
  draft.activityLog = [...(draft.activityLog ?? []), entry].slice(-300)
}

export function SindApp() {
  const [session, setSession] = useState<AccountSession | null>(null)
  const [businessSession, setBusinessSession] = useState<BusinessAccountSession | null>(null)
  const [accountSwitcherOpen, setAccountSwitcherOpen] = useState(false)
  const [businessWizardOpen, setBusinessWizardOpen] = useState(false)
  const sessionRef = useRef<AccountSession | null>(null)
  const [restoringSession, setRestoringSession] = useState(true)
  const [pinLocked, setPinLocked] = useState(false)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const [view, setView] = useState<ViewId>('home')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedResult, setSelectedResult] = useState<SearchResultItem | null>(null)
  const [advancedSearchOpen, setAdvancedSearchOpen] = useState(false)
  const [advQuery, setAdvQuery] = useState('')
  const [advType, setAdvType] = useState<SearchEntityType>('all')
  const [advAccountId, setAdvAccountId] = useState('')
  const [advDateFrom, setAdvDateFrom] = useState('')
  const [advDateTo, setAdvDateTo] = useState('')
  const [advMinAmount, setAdvMinAmount] = useState('')
  const [advMaxAmount, setAdvMaxAmount] = useState('')
  const [advSortOrder, setAdvSortOrder] = useState<'desc' | 'asc'>('desc')
  const [quickMenuOpen, setQuickMenuOpen] = useState(false)
  const [voiceModalOpen, setVoiceModalOpen] = useState(false)
  const [createRequest, setCreateRequest] = useState<{ kind: QuickCreateKind; id: number } | null>(null)
  const createRequestCounter = useRef(0)
  const [accountEditRequest, setAccountEditRequest] = useState<{ accountId: string; id: number } | null>(null)
  const [accountStatementRequest, setAccountStatementRequest] = useState<{ accountId: string; id: number } | null>(null)
  const accountRequestCounter = useRef(0)
  const [initialDebtPerson, setInitialDebtPerson] = useState<Person | null>(null)
  const [initialTransactionPerson, setInitialTransactionPerson] = useState<Person | null>(null)
  const [initialTransactionAccountId, setInitialTransactionAccountId] = useState('')
  const [initialTransactionPreset, setInitialTransactionPreset] = useState<TransactionPresetKind | undefined>(undefined)
  const [returnAfterQuickTx, setReturnAfterQuickTx] = useState(false)
  const viewHistoryRef = useRef<ViewId[]>([])
  const viewRef = useRef<ViewId>('home')
  const [transferFromRequest, setTransferFromRequest] = useState<{ accountId: string; id: number } | null>(null)
  const [transactionEditRequest, setTransactionEditRequest] = useState<{ transactionId: string; id: number } | null>(null)
  const transactionEditRequestCounter = useRef(0)
  const [initialDebtId, setInitialDebtId] = useState('')
  const [toast, setToast] = useState('')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [online, setOnline] = useState(true)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance')
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const [accountsFilter, setAccountsFilter] = useState<'all' | 'cash' | 'wallet' | 'hidden' | 'archived'>('all')
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)

  useEffect(() => {
    viewRef.current = view
  }, [view])

  const navigateTo = useCallback((nextView: ViewId, options?: { replace?: boolean; resetStack?: boolean }) => {
    const current = viewRef.current
    if (options?.resetStack) {
      viewHistoryRef.current = []
    } else if (!options?.replace && current !== nextView) {
      const stack = viewHistoryRef.current
      if (stack[stack.length - 1] !== current) {
        stack.push(current)
        if (stack.length > 24) stack.shift()
      }
      if (typeof window !== 'undefined') {
        try {
          window.history.pushState({ sindView: nextView }, '')
        } catch {
          // ignore history errors inside restricted webviews
        }
      }
    }
    setView(nextView)
  }, [])

  const goBack = useCallback(() => {
    const prev = viewHistoryRef.current.pop()
    setReturnAfterQuickTx(false)
    setView(prev ?? 'home')
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handlePopState = () => {
      if (viewHistoryRef.current.length > 0) {
        const prev = viewHistoryRef.current.pop()
        setReturnAfterQuickTx(false)
        setView(prev ?? 'home')
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const clearToast = useCallback(() => setToast(''), [])

  const commitData = useCallback(async (mutate: (draft: VaultData) => void) => {
    const task = queueRef.current.then(async () => {
      const current = sessionRef.current
      if (!current) throw new Error('الحساب مقفل. سجّل الدخول مجدداً.')
      const nextData = structuredClone(current.data) as VaultData
      mutate(nextData)
      await persistVault(current.accountId, current.key, nextData)
      const nextSession: AccountSession = {
        ...current,
        data: nextData,
        displayName: nextData.profile.displayName,
        username: nextData.profile.username,
      }
      sessionRef.current = nextSession
      setSession(nextSession)
    })
    queueRef.current = task.then(() => undefined, () => undefined)
    return task
  }, [])

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine)
    updateOnline()
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        document.querySelector<HTMLInputElement>('.global-search input')?.focus()
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => {
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
      window.removeEventListener('keydown', focusSearch)
    }
  }, [])

  useEffect(() => {
    if ('storage' in navigator && 'persist' in navigator.storage) {
      void navigator.storage.persist().catch(() => false)
    }
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
        .catch(() => setToast('تعذر تفعيل التخزين المؤقت للنسخة المتصفحية. بياناتك المحلية لا تتأثر.'))
    } else if (process.env.NODE_ENV !== 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistrations()
        .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
        .catch(() => undefined)
      if ('caches' in window) {
        void window.caches.keys()
          .then((keys) => Promise.all(keys.filter((key) => key.startsWith('sind-')).map((key) => window.caches.delete(key))))
          .catch(() => undefined)
      }
    }
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleAppInstalled = () => {
      setInstallPrompt(null)
      setToast('تم تثبيت تطبيق سند على جهازك بنجاح.')
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  useEffect(() => {
    const activeTheme = session?.data.settings.theme
    if (!activeTheme) return
    try {
      window.localStorage.setItem('sind-ui-theme-pref', activeTheme)
    } catch {
      // Ignore storage failures
    }
  }, [session?.data.settings.theme])

  // Handle Android home-screen app shortcut deep links (?action=expense|income, ?page=debts|invoices)
  useEffect(() => {
    if (!session || typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const action = params.get('action')
    const page = params.get('page')
    if (!action && !page) return
    if (action === 'expense' || action === 'income') {
      setView('transactions')
      setCreateRequest({ kind: 'transaction', id: ++createRequestCounter.current })
    } else if (page === 'debts' || page === 'invoices' || page === 'accounts' || page === 'reports') {
      setView(page)
    }
    window.history.replaceState({}, '', window.location.pathname)
  }, [session?.accountId])

  // One-time upgrade of legacy blue ('ocean') vault accent to crimson ('rose')
  useEffect(() => {
    if (!session || typeof window === 'undefined') return
    const key = 'sind-accent-crimson-migrated-v1'
    try {
      if (window.localStorage.getItem(key) === '1') return
      window.localStorage.setItem(key, '1')
    } catch {
      return
    }
    if (session.data.settings.accentTheme === 'ocean' || !session.data.settings.accentTheme) {
      void commitData((draft) => {
        draft.settings.accentTheme = 'rose'
      }).catch(() => undefined)
    }
  }, [session?.accountId, session?.data.settings.accentTheme, commitData])

  // Keep theme in sync with OS color scheme when user selects 'auto'
  useEffect(() => {
    const pref = session?.data.settings.themePreference
    if (pref !== 'auto' || typeof window === 'undefined') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = (matches: boolean) => {
      const nextTheme = matches ? 'dark' : 'light'
      if (sessionRef.current && sessionRef.current.data.settings.theme !== nextTheme) {
        void commitData((draft) => {
          draft.settings.theme = nextTheme
        }).catch(() => undefined)
      }
    }
    sync(mq.matches)
    const onChange = (event: MediaQueryListEvent) => sync(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [session?.data.settings.themePreference, commitData])

  // Auto-lock by inactivity when PIN is enabled
  useEffect(() => {
    if (!session || pinLocked) return
    const hasPin = Boolean(session.data.settings.pinHash && session.data.settings.pinSalt)
    const minutes = session.data.settings.autoLockMinutes ?? 0
    if (!hasPin || minutes <= 0) return

    let timer: number | undefined
    const resetTimer = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(() => setPinLocked(true), minutes * 60_000)
    }
    resetTimer()
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart']
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }))
    return () => {
      if (timer) window.clearTimeout(timer)
      events.forEach((ev) => window.removeEventListener(ev, resetTimer))
    }
  }, [session?.accountId, session?.data.settings.pinHash, session?.data.settings.pinSalt, session?.data.settings.autoLockMinutes, pinLocked])

  useEffect(() => {
    if (!session || !session.data.settings.remindersEnabled) return
    const checkReminders = () => {
      const now = Date.now()
      const due = session.data.reminders.filter((reminder) => !reminder.completed && !reminder.notifiedAt && new Date(reminder.dateTime).getTime() <= now)
      if (!due.length) return
      const first = due[0]
      playGentleReminderChime()
      void dispatchLocalNotification(
        `سند · ${first.title}`,
        first.note || 'حان موعد تذكيرك.',
      )
      setToast(`حان موعد: ${first.title}${due.length > 1 ? ` (+${due.length - 1} تذكيرات أخرى)` : ''}`)
      const notifiedAt = new Date().toISOString()
      void commitData((draft) => {
        due.forEach((item) => {
          const reminder = draft.reminders.find((entry) => entry.id === item.id)
          if (!reminder || reminder.notifiedAt || reminder.completed) return
          if (reminder.repeat && reminder.repeat !== 'none') {
            const nextDate = new Date(reminder.dateTime)
            while (nextDate.getTime() <= now) {
              if (reminder.repeat === 'daily') nextDate.setDate(nextDate.getDate() + 1)
              else if (reminder.repeat === 'weekly') nextDate.setDate(nextDate.getDate() + 7)
              else nextDate.setMonth(nextDate.getMonth() + 1)
            }
            reminder.dateTime = nextDate.toISOString()
            reminder.notifiedAt = undefined
          } else {
            reminder.notifiedAt = notifiedAt
          }
        })
      }).catch(() => undefined)
    }
    checkReminders()
    const timer = window.setInterval(checkReminders, 20_000)
    return () => window.clearInterval(timer)
  }, [session?.accountId, session?.data.reminders, session?.data.settings.remindersEnabled, commitData])

  async function authenticate(nextSession: AnyAccountSession) {
    let rememberFailed = false
    try {
      await rememberAccountSession(nextSession)
    } catch {
      rememberFailed = true
    }
    setAccountSwitcherOpen(false)
    setBusinessWizardOpen(false)
    if (isBusinessSession(nextSession)) {
      sessionRef.current = null
      setSession(null)
      setBusinessSession(nextSession)
      setPinLocked(false)
      setSearchQuery('')
      setSelectedResult(null)
      setView('home')
      setToast(rememberFailed ? 'تم فتح النشاط التجاري، لكن تعذر حفظ الجلسة على هذا الجهاز.' : '')
      queueRef.current = Promise.resolve()
      return
    }
    setBusinessSession(null)
    sessionRef.current = nextSession
    setSession(nextSession)
    setPinLocked(false)
    setView('home')
    setSearchQuery('')
    setToast(rememberFailed ? 'تم تسجيل الدخول، لكن تعذر حفظه على هذا الجهاز.' : '')
    queueRef.current = Promise.resolve()
  }

  async function lockAccount() {
    await queueRef.current
    try {
      await clearRememberedSession()
    } catch {
      setToast('تعذر إزالة الدخول المحفوظ. تحقق من مساحة التخزين ثم أعد المحاولة.')
      return
    }
    sessionRef.current = null
    setSession(null)
    setBusinessSession(null)
    setAccountSwitcherOpen(false)
    setBusinessWizardOpen(false)
    setPinLocked(false)
    setSearchQuery('')
    setSelectedResult(null)
    setView('home')
    setToast('')
    queueRef.current = Promise.resolve()
  }

  useEffect(() => {
    let active = true
    const timeoutId = window.setTimeout(() => {
      if (active) setRestoringSession(false)
    }, 1500)

    void Promise.race([
      restoreAnyRememberedSession(),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1450)),
    ])
      .then(async (remembered) => {
        if (active && remembered) await authenticate(remembered)
      })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timeoutId)
        if (active) setRestoringSession(false)
      })
    return () => {
      active = false
      window.clearTimeout(timeoutId)
    }
  }, [])

  function openQuickCreate(kind: QuickCreateKind, personOrPreset?: Person | TransactionPresetKind) {
    setQuickMenuOpen(false)
    const isPreset = typeof personOrPreset === 'string'
    const person = isPreset ? undefined : personOrPreset
    const preset = isPreset ? personOrPreset : undefined
    if (kind === 'debt' && person) setInitialDebtPerson(person)
    if (kind === 'transaction') {
      setInitialTransactionPerson(person ?? null)
      setInitialTransactionPreset(preset)
      setReturnAfterQuickTx(viewRef.current !== 'transactions')
    }
    const destinations: Record<QuickCreateKind, ViewId> = {
      transaction: 'transactions', debt: 'debts', person: 'people', invoice: 'invoices', transfer: 'accounts', note: 'notes', batch: 'batch',
    }
    navigateTo(destinations[kind])
    setCreateRequest({ kind, id: ++createRequestCounter.current })
  }

  function requestAccountEdit(accountId: string) {
    setAccountEditRequest({ accountId, id: ++accountRequestCounter.current })
    navigateTo('accounts')
  }

  function requestAccountStatement(accountId: string) {
    setAccountStatementRequest({ accountId, id: ++accountRequestCounter.current })
    navigateTo('accounts')
  }

  function requestTransferFromAccount(accountId: string) {
    setTransferFromRequest({ accountId, id: ++accountRequestCounter.current })
    navigateTo('accounts')
  }

  function requestTransactionForAccount(accountId: string) {
    setInitialTransactionPerson(null)
    setInitialTransactionPreset('expense')
    setInitialTransactionAccountId(accountId)
    setReturnAfterQuickTx(viewRef.current !== 'transactions')
    navigateTo('transactions')
    setCreateRequest({ kind: 'transaction', id: ++createRequestCounter.current })
  }

  function requestTransactionEdit(transactionId: string) {
    setReturnAfterQuickTx(viewRef.current !== 'transactions')
    setTransactionEditRequest({ transactionId, id: ++transactionEditRequestCounter.current })
    navigateTo('transactions')
    setSearchQuery('')
  }

  function consumeTransactionEditRequest(id: number) {
    setTransactionEditRequest((request) => request?.id === id ? null : request)
  }

  function consumeAccountEditRequest(id: number) {
    setAccountEditRequest((current) => current?.id === id ? null : current)
  }

  function consumeAccountStatementRequest(id: number) {
    setAccountStatementRequest((current) => current?.id === id ? null : current)
  }

  function consumeTransferFromRequest(id: number) {
    setTransferFromRequest((current) => current?.id === id ? null : current)
  }

  function consumeCreateRequest(kind: QuickCreateKind, id: number) {
    setCreateRequest((current) => current?.kind === kind && current.id === id ? null : current)
  }

  async function savePerson(person: Person, openingDebt: Debt | null) {
    await commitData((draft) => {
      const index = draft.people.findIndex((item) => item.id === person.id)
      if (index === -1) {
        draft.people.push({ ...person, lastUsedAt: person.lastUsedAt ?? new Date().toISOString() })
        appendActivity(draft, 'إضافة شخص', 'person', `تم تسجيل ${person.name}${person.code ? ` (${person.code})` : ''}.`, person.id)
      } else {
        const previousName = draft.people[index].name
        draft.people[index] = person
        if (previousName !== person.name) {
          draft.debts.forEach((debt) => { if (debt.personId === person.id) debt.personName = person.name })
          draft.transactions.forEach((transaction) => { if (transaction.personId === person.id) transaction.personName = person.name })
          draft.invoices.forEach((invoice) => { if (invoice.customerPersonId === person.id) invoice.customer = person.name })
        }
        appendActivity(draft, 'تعديل بيانات شخص', 'person', `تم تحديث سجل ${person.name}.`, person.id)
      }
      if (openingDebt) draft.debts.push(openingDebt)
    })
    setToast(openingDebt ? 'تم حفظ الشخص ورصيده الافتتاحي.' : 'تم حفظ بيانات الشخص.')
  }

  async function saveFinancialAccount(account: FinancialAccount) {
    await commitData((draft) => {
      const existingIndex = draft.accounts.findIndex((item) => item.id === account.id)
      if (draft.accounts.some((item) => item.id !== account.id && !item.archived && item.name.trim().toLocaleLowerCase('ar') === account.name.trim().toLocaleLowerCase('ar'))) {
        throw new Error('يوجد حساب نشط بهذا الاسم بالفعل.')
      }
      if (existingIndex >= 0) {
        const existing = draft.accounts[existingIndex]
        const removedCurrencyHasHistory = draft.transactions.some((transaction) =>
          (transaction.accountId ?? draft.accounts[0]?.id) === account.id && !accountCurrencies(account).includes(transaction.currency ?? existing.currency),
        ) || draft.debts.some((debt) => debt.accountId === account.id && !accountCurrencies(account).includes(debt.currency ?? existing.currency))
          || draft.invoices.some((invoice) => invoice.accountId === account.id && !accountCurrencies(account).includes(invoice.currency ?? existing.currency))
        if (removedCurrencyHasHistory) throw new Error('لا يمكن إزالة عملة مرتبطة بحركات مالية محفوظة.')
        draft.accounts[existingIndex] = { ...existing, ...account }
        appendActivity(draft, 'تحديث حساب مالي', 'account', `تم تحديث ${account.name}.`, account.id)
      } else {
        draft.accounts.push(account)
        appendActivity(draft, 'إنشاء حساب مالي', 'account', `تمت إضافة حساب ${account.name}.`, account.id)
      }
    })
    setToast('تم حفظ الحساب. بقيت أرصدته منفصلة حسب العملة.')
  }

  async function reorderFinancialAccounts(fromId: string, toId: string) {
    await commitData((draft) => {
      const active = draft.accounts.filter((account) => !account.archived).sort((a, b) => a.order - b.order)
      const fromIndex = active.findIndex((account) => account.id === fromId)
      const toIndex = active.findIndex((account) => account.id === toId)
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return
      active.splice(toIndex, 0, active.splice(fromIndex, 1)[0])
      active.forEach((account, index) => {
        const stored = draft.accounts.find((item) => item.id === account.id)
        if (stored) stored.order = index
      })
    })
  }

  async function createTransfer(transactions: Transaction[]) {
    await commitData((draft) => {
      const outgoing = transactions.filter((transaction) => transaction.kind === 'transfer-out')
      const incoming = transactions.filter((transaction) => transaction.kind === 'transfer-in')
      const fees = transactions.filter((transaction) => transaction.kind === 'fee')
      if (outgoing.length !== 1 || incoming.length !== 1 || fees.length > 1 || transactions.length !== 2 + fees.length) {
        throw new Error('بيانات الحوالة غير مكتملة. لم يتم تنفيذ أي خصم.')
      }
      const [out, incomingEntry] = [outgoing[0], incoming[0]]
      const from = draft.accounts.find((account) => account.id === out.accountId && !account.archived)
      const to = draft.accounts.find((account) => account.id === incomingEntry.accountId && !account.archived)
      if (!from || !to || from.id === to.id || out.relatedAccountId !== to.id || incomingEntry.relatedAccountId !== from.id) {
        throw new Error('الحساب المرسل أو المستلم غير صالح.')
      }
      if (!out.transferId || incomingEntry.transferId !== out.transferId || fees.some((fee) => fee.transferId !== out.transferId)) {
        throw new Error('معرّف ربط الحوالة غير صالح.')
      }
      if (draft.transactions.some((transaction) => transaction.transferId === out.transferId) || transactions.some((transaction) => draft.transactions.some((stored) => stored.id === transaction.id))) {
        throw new Error('تم تسجيل هذه الحوالة من قبل.')
      }
      if (out.amount <= 0 || incomingEntry.amount <= 0 || !Number.isFinite(out.amount) || !Number.isFinite(incomingEntry.amount)) throw new Error('مبلغ الحوالة غير صالح.')
      const fromCurrency = out.currency ?? from.currency
      const toCurrency = incomingEntry.currency ?? to.currency
      if (!accountCurrencies(from).includes(fromCurrency) || !accountCurrencies(to).includes(toCurrency)) throw new Error('عملة الحوالة غير مضافة إلى الحساب المحدد.')
      if (fromCurrency === toCurrency) {
        if (roundMoney(out.amount) !== roundMoney(incomingEntry.amount)) throw new Error('يجب أن يتطابق المبلغ المرسل والمستلم في العملة نفسها.')
      } else {
        const rate = Number(out.exchangeRate)
        if (!Number.isFinite(rate) || rate <= 0 || roundMoney(out.amount * rate) !== roundMoney(incomingEntry.amount)) throw new Error('يلزم سعر صرف صريح ومطابق للمبلغ المستلم.')
      }
      if (fees.some((fee) => fee.accountId !== from.id || fee.currency !== fromCurrency || fee.amount < 0)) throw new Error('رسوم التحويل غير مرتبطة بحساب الإرسال.')
      const baseIndex = draft.transactions.length
      const enriched = transactions.map((tx, idx) => ({
        ...tx,
        reference: tx.reference || generateReferenceCode('TR', baseIndex + idx),
      }))
      draft.transactions.push(...enriched)
      appendActivity(draft, 'حوالة داخلية متوازنة', 'transaction', `من ${from.name} إلى ${to.name} (${out.amount} ${fromCurrency}).`, out.transferId)
    })
    setToast('تم تسجيل الحوالة في الحسابين معاً. لم تُحتسب إيراداً أو مصروفاً.')
  }

  async function deletePerson(personId: string) {
    await commitData((draft) => {
      if (draft.debts.some((debt) => debt.personId === personId) || draft.transactions.some((transaction) => transaction.personId === personId) || draft.invoices.some((invoice) => invoice.customerPersonId === personId)) {
        throw new Error('لا يمكن حذف حساب مرتبط بسجل مالي أو فاتورة.')
      }
      const target = draft.people.find((p) => p.id === personId)
      draft.people = draft.people.filter((person) => person.id !== personId)
      if (target) appendActivity(draft, 'حذف شخص', 'person', `تم حذف ${target.name}.`, personId)
    })
    setToast('تم حذف الحساب.')
  }

  async function createDebt(debt: Debt, transaction: Transaction) {
    await commitData((draft) => {
      const account = draft.accounts.find((item) => item.id === debt.accountId && !item.archived)
      const currency = debt.currency ?? account?.currency
      if (!account || !currency || !accountCurrencies(account).includes(currency) || transaction.accountId !== account.id || transaction.currency !== currency) throw new Error('الحساب النقدي أو العملة المرتبطة بالدين غير صالحة.')
      if (draft.debts.some((item) => item.id === debt.id) || draft.transactions.some((item) => item.id === transaction.id)) throw new Error('تعذر حفظ الدين بسبب تعارض في المعرف.')
      if (transaction.debtId !== debt.id || transaction.transferId) throw new Error('قيد الدين غير مرتبط بالسجل الصحيح.')
      const now = new Date().toISOString()
      if (debt.personId) {
        const linked = draft.people.find((p) => p.id === debt.personId)
        if (linked) linked.lastUsedAt = now
      }
      draft.debts.push(debt)
      draft.transactions.push({
        ...transaction,
        reference: transaction.reference || generateReferenceCode('DB', draft.transactions.length),
      })
      appendActivity(draft, 'تسجيل دين', 'debt', `${debt.personName} · ${debt.originalAmount} ${currency}`, debt.id)
    })
    setToast('تم تسجيل الدين مرة واحدة وتحديث الحساب النقدي.')
  }

  async function updateDebt(debt: Debt) {
    await commitData((draft) => {
      applyDebtUpdate(draft, debt)
      appendActivity(draft, 'تعديل دين', 'debt', `تم تعديل سجل ${debt.personName} (${debt.date}).`, debt.id)
    })
    setToast('تم تحديث بيانات وتاريخ الدين وتحديث السجل المالي المرتبط.')
  }

  async function deleteDebt(debtId: string) {
    await commitData((draft) => {
      const removed = applyDebtDeletion(draft, debtId)
      appendActivity(draft, 'حذف سجل دين', 'debt', `${removed.personName} · ${removed.originalAmount}`, debtId)
    })
    setToast('تم حذف الدين وتحديث رصيد الحساب.')
  }

  async function saveBatchEntries(entries: BatchEntryInput[]) {
    let summary = { savedCount: 0, createdTransactions: 0, createdDebts: 0, createdPeople: 0 }
    await commitData((draft) => {
      summary = applyBatchEntries(draft, entries)
      appendActivity(
        draft,
        'تسجيل متعدد للعمليات',
        'transaction',
        `تم حفظ ${summary.savedCount} عملية (${summary.createdTransactions} حركة${summary.createdDebts ? ` و ${summary.createdDebts} دين` : ''}).`,
      )
    })
    setToast(`تم حفظ ${summary.savedCount} عملية دفعة واحدة وتحديث الأرصدة.`)
    return summary
  }

  async function addDebtPayment(debtId: string, payment: DebtPayment, transaction: Transaction) {
    await commitData((draft) => {
      const debt = draft.debts.find((item) => item.id === debtId)
      if (!debt) throw new Error('لم يتم العثور على الدين.')
      if (debt.reversed) throw new Error('لا يمكن تسجيل سداد على دين معكوس.')
      const currency = debt.currency ?? accountCurrency(draft, debt.accountId)
      const account = draft.accounts.find((item) => item.id === payment.accountId && !item.archived)
      if (!account || !accountCurrencies(account).includes(currency) || transaction.accountId !== account.id || transaction.currency !== currency) throw new Error('يجب اختيار حساب نشط بعملة الدين نفسها.')
      if (debt.payments.some((item) => item.id === payment.id || item.transactionId === payment.transactionId) || draft.transactions.some((item) => item.id === transaction.id)) throw new Error('تم تسجيل هذا السداد بالفعل.')
      if (transaction.debtId !== debt.id || payment.transactionId !== transaction.id) throw new Error('قيد السداد غير مرتبط بالدين الصحيح.')
      if (payment.amount <= 0 || !Number.isFinite(payment.amount) || remainingDebt(debt) < payment.amount) throw new Error('مبلغ السداد يتجاوز المتبقي أو غير صالح.')
      const now = new Date().toISOString()
      debt.payments.push(payment)
      debt.history.push({ id: newId(), action: 'تسجيل سداد', date: now, detail: `تم تسجيل دفعة بقيمة ${formatMoney(payment.amount, currency, draft.settings.numberFormat)}.` })
      debt.updatedAt = now
      if (debt.personId) {
        const linked = draft.people.find((p) => p.id === debt.personId)
        if (linked) linked.lastUsedAt = now
      }
      draft.transactions.push({
        ...transaction,
        reference: transaction.reference || generateReferenceCode('RP', draft.transactions.length),
      })
      appendActivity(draft, 'سداد دين', 'debt', `${debt.personName} · ${payment.amount} ${currency}`, debt.id)
    })
    setToast('تم تسجيل السداد مرة واحدة وتحديث الدين والحساب.')
  }

  async function reverseDebt(debtId: string) {
    await commitData((draft) => {
      const debt = draft.debts.find((item) => item.id === debtId)
      if (!debt) throw new Error('لم يتم العثور على الدين.')
      if (debt.reversed) throw new Error('تم عكس هذا الدين بالفعل.')
      if (debt.payments.some((p) => !p.reversed)) {
        throw new Error('اعكس الدفعات النشطة على هذا الدين أولاً قبل عكس أصل الدين.')
      }
      const now = new Date()
      const nowIso = now.toISOString()
      const paymentTxIds = new Set(debt.payments.map((p) => p.transactionId))
      const initialTx = draft.transactions.find(
        (tx) => tx.debtId === debt.id && !paymentTxIds.has(tx.id) && !tx.reversalOf && tx.status !== 'reversed',
      )
      if (initialTx) {
        const delta = transactionDelta(initialTx.kind, initialTx.amount, initialTx.direction)
        if (delta !== 0) {
          const reversalTx: Transaction = {
            id: newId(),
            reference: generateReferenceCode('REV', draft.transactions.length),
            kind: 'correction',
            amount: roundMoney(Math.abs(delta)),
            date: localIsoDate(now),
            time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
            accountId: initialTx.accountId,
            currency: initialTx.currency ?? debt.currency,
            direction: delta > 0 ? 'out' : 'in',
            status: 'active',
            category: 'قيد عكسي لدين',
            description: `عكس دين: ${debt.personName}`,
            note: `قيد عكسي لإلغاء أثر الدين ${debt.id}`,
            reversalOf: initialTx.id,
            method: 'transfer',
            personId: debt.personId,
            personName: debt.personName,
            debtId: debt.id,
            attachments: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          }
          draft.transactions.push(reversalTx)
        }
      }
      debt.reversed = true
      debt.updatedAt = nowIso
      debt.history.push({ id: newId(), action: 'قيد عكسي للدين', date: nowIso, detail: 'تم عكس أصل الدين وإلغاء أثره المحاسبي بقيد عكسي.' })
      appendActivity(draft, 'عكس دين بقيد تصحيحي', 'debt', `${debt.personName} · ${debt.originalAmount}`, debt.id)
    })
    setToast('تم عكس الدين وإنشاء قيد تصحيحي يوازن الرصيد.')
  }

  async function reverseDebtPayment(debtId: string, paymentId: string) {
    await commitData((draft) => {
      const debt = draft.debts.find((item) => item.id === debtId)
      if (!debt) throw new Error('لم يتم العثور على الدين.')
      const payment = debt.payments.find((p) => p.id === paymentId)
      if (!payment) throw new Error('لم يتم العثور على دفعة السداد.')
      if (payment.reversed) throw new Error('تم عكس هذه الدفعة من قبل.')
      const originalTx = draft.transactions.find((tx) => tx.id === payment.transactionId)
      const now = new Date()
      const nowIso = now.toISOString()
      const currency = debt.currency ?? accountCurrency(draft, debt.accountId)
      const reversalId = newId()
      if (originalTx) {
        const delta = transactionDelta(originalTx.kind, originalTx.amount, originalTx.direction)
        const reversalTx: Transaction = {
          id: reversalId,
          reference: generateReferenceCode('REV', draft.transactions.length),
          kind: 'correction',
          amount: roundMoney(Math.abs(delta || payment.amount)),
          date: localIsoDate(now),
          time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          accountId: originalTx.accountId,
          currency: originalTx.currency ?? currency,
          direction: delta > 0 ? 'out' : 'in',
          status: 'active',
          category: 'قيد عكسي لسداد',
          description: `عكس دفعة سداد: ${debt.personName}`,
          note: `قيد عكسي للدفعة بتاريخ ${payment.date}`,
          reversalOf: originalTx.id,
          method: 'transfer',
          personId: debt.personId,
          personName: debt.personName,
          debtId: debt.id,
          attachments: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        }
        draft.transactions.push(reversalTx)
      }
      payment.reversed = true
      payment.reversalTransactionId = reversalId
      debt.updatedAt = nowIso
      debt.history.push({ id: newId(), action: 'عكس دفعة سداد', date: nowIso, detail: `تم عكس دفعة بقيمة ${formatMoney(payment.amount, currency, draft.settings.numberFormat)} وإعادة إضافتها للمتبقي.` })
      appendActivity(draft, 'عكس دفعة سداد', 'debt', `${debt.personName} · ${payment.amount} ${currency}`, debt.id)
    })
    setToast('تم عكس الدفعة وإعادة تحديث المتبقي ورصيد الحساب.')
  }

  async function archiveDebt(debtId: string, archived: boolean) {
    await commitData((draft) => {
      const debt = draft.debts.find((item) => item.id === debtId)
      if (!debt) throw new Error('لم يتم العثور على الدين.')
      const nowIso = new Date().toISOString()
      debt.archived = archived
      debt.updatedAt = nowIso
      debt.history.push({ id: newId(), action: archived ? 'أرشفة الدين' : 'استعادة من الأرشيف', date: nowIso, detail: archived ? 'تم نقل الدين إلى الأرشيف.' : 'تمت استعادة الدين إلى القائمة النشطة.' })
      appendActivity(draft, archived ? 'أرشفة دين' : 'استعادة دين', 'debt', debt.personName, debt.id)
    })
    setToast(archived ? 'تمت أرشفة الدين.' : 'تمت استعادة الدين.')
  }

  async function saveTransaction(transaction: Transaction, editId?: string) {
    await commitData((draft) => {
      const account = draft.accounts.find((item) => item.id === transaction.accountId && !item.archived)
      if (!account) throw new Error('الحساب أو العملة المرتبطة بالحركة غير صالحة.')
      const currency = transaction.currency ?? account.currency
      if (!accountCurrencies(account).includes(currency)) throw new Error('الحساب أو العملة المرتبطة بالحركة غير صالحة.')
      if (!Number.isFinite(transaction.amount) || transaction.amount < 0 || (transaction.kind !== 'note' && transaction.amount <= 0)) throw new Error('مبلغ الحركة غير صالح.')
      if (transaction.kind === 'transfer-in' || transaction.kind === 'transfer-out' || transaction.kind === 'fee') throw new Error('سجّل التحويل من قسم الحسابات لضمان توازن القيدين.')

      const typedName = transaction.personName?.trim()
      const normalizedName = typedName ? normalizeArabicText(typedName) : ''
      const now = new Date().toISOString()
      let person = transaction.personId ? draft.people.find((item) => item.id === transaction.personId) : undefined
      if (!person && !transaction.personId && normalizedName) {
        person = draft.people.find((item) => normalizeArabicText(item.name) === normalizedName)
      }
      if (typedName && !person) {
        person = {
          id: newId(),
          name: typedName,
          phone: '',
          address: '',
          notes: '',
          openingBalance: 0,
          openingDirection: 'receivable',
          currency,
          code: `P-${String(draft.people.length + 1).padStart(3, '0')}`,
          lastUsedAt: now,
          createdAt: now,
        }
        draft.people.push(person)
      } else if (person) {
        person.lastUsedAt = now
      }

      const savedTransaction: Transaction = {
        ...transaction,
        reference: transaction.reference || generateReferenceCode('TX', draft.transactions.length),
        currency,
        personId: person?.id,
        personName: typedName ? person?.name ?? typedName : undefined,
      }

      if (editId) {
        const index = draft.transactions.findIndex((item) => item.id === editId)
        if (index < 0) throw new Error('لم يتم العثور على الحركة.')
        const previous = draft.transactions[index]
        if (draft.transactions.some((item) => item.reversalOf === previous.id)) throw new Error('لا يمكن تعديل حركة تم عكسها بقيد تصحيحي.')
        if (previous.debtId || previous.invoiceId || previous.transferId || previous.reversalOf) throw new Error('هذه الحركة مرتبطة بسجل مالي ولا يمكن تعديلها مباشرة.')
        draft.transactions[index] = { ...savedTransaction, id: editId, createdAt: previous.createdAt }
        appendActivity(draft, 'تعديل حركة مالية', 'transaction', `${savedTransaction.description || savedTransaction.category} (${savedTransaction.amount} ${currency})`, editId)
      } else {
        if (draft.transactions.some((item) => item.id === transaction.id)) throw new Error('هذه الحركة مسجلة بالفعل.')
        draft.transactions.push({ ...savedTransaction, status: 'active' })
        appendActivity(draft, 'تسجيل حركة مالية', 'transaction', `${savedTransaction.description || savedTransaction.category} (${savedTransaction.amount} ${currency})`, savedTransaction.id)
      }
    })
    setToast(editId ? 'تم تحديث الحركة.' : 'تم حفظ الحركة وتحديث رصيد الحساب.')
  }

  async function deleteTransaction(transactionId: string) {
    await commitData((draft) => {
      const existing = draft.transactions.find((item) => item.id === transactionId)
      const deletableKinds = ['income', 'expense', 'remittance-in', 'remittance-out', 'deposit', 'withdrawal', 'correction', 'note', 'other']
      if (!existing || !deletableKinds.includes(existing.kind) || existing.debtId || existing.invoiceId || existing.transferId || existing.reversalOf || existing.status === 'reversed') {
        throw new Error('لا يمكن حذف هذه الحركة مباشرة من السجل.')
      }
      if (draft.transactions.some((item) => item.reversalOf === existing.id)) throw new Error('لا يمكن حذف حركة سبق عكسها بقيد تصحيحي.')
      draft.transactions = draft.transactions.filter((item) => item.id !== transactionId)
      appendActivity(draft, 'حذف سجل حركة', 'transaction', existing.description || existing.category, transactionId)
    })
    setToast('تم حذف السجل وتحديث رصيد الحساب.')
  }

  async function clearOperations(scope: 'account' | 'all', accountId?: string) {
    await commitData((draft) => {
      const now = new Date().toISOString()
      if (scope === 'account' && accountId) {
        const target = draft.accounts.find((item) => item.id === accountId)
        if (!target) throw new Error('لم يتم العثور على الحساب المحدد.')
        draft.transactions = draft.transactions.filter((item) => (item.accountId ?? draft.accounts[0]?.id) !== accountId)
        target.openingBalance = 0
        target.openingBalances = Object.fromEntries(accountCurrencies(target).map((curr) => [curr, 0]))
        target.updatedAt = now
        appendActivity(draft, 'تصفير عمليات حساب', 'system', `تم تصفير حركات ورصيد ${target.name}.`, accountId)
        return
      }
      draft.transactions = []
      draft.debts = []
      draft.invoices = []
      draft.settings.nextInvoiceNumber = 1
      draft.accounts = draft.accounts.map((acc) => ({
        ...acc,
        openingBalance: 0,
        openingBalances: Object.fromEntries(accountCurrencies(acc).map((curr) => [curr, 0])),
        updatedAt: now,
      }))
      draft.people = draft.people.map((person) => ({ ...person, openingBalance: 0 }))
      draft.activityLog = []
    })
    setToast(scope === 'account' ? 'تم تصفير عمليات الحساب وتحديث رصيده إلى الصفر.' : 'تم تصفير جميع العمليات والأرصدة بنجاح.')
  }

  async function reverseTransaction(transactionId: string) {
    await commitData((draft) => {
      const existing = draft.transactions.find((item) => item.id === transactionId)
      if (!existing) throw new Error('لم يتم العثور على الحركة.')
      if (existing.status === 'reversed' || draft.transactions.some((item) => item.reversalOf === existing.id)) throw new Error('سبق عكس هذه الحركة بقيد تصحيحي.')
      if (existing.debtId || existing.invoiceId || existing.transferId || existing.kind === 'note' || existing.kind === 'correction') throw new Error('عكس هذه الحركة يتم من سجلها المرتبط، ولا يمكن حذفها من السجل العام.')
      const delta = transactionDelta(existing.kind, existing.amount, existing.direction)
      if (!delta) throw new Error('هذه الملاحظة لا تغيّر الرصيد ولا تحتاج إلى قيد عكسي.')
      const accountId = existing.accountId ?? draft.accounts[0]?.id
      const account = draft.accounts.find((item) => item.id === accountId)
      if (!account) throw new Error('تعذر تحديد الحساب المرتبط بالحركة.')
      const now = new Date()
      const reversed: Transaction = {
        id: newId(),
        reference: generateReferenceCode('REV', draft.transactions.length),
        kind: 'correction',
        amount: roundMoney(Math.abs(delta)),
        date: localIsoDate(now),
        time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        accountId: account.id,
        currency: existing.currency ?? account.currency,
        direction: delta > 0 ? 'out' : 'in',
        status: 'active',
        category: 'قيد تصحيحي',
        description: `عكس حركة: ${existing.description || existing.category || existing.id.slice(0, 8)}`,
        note: `قيد معاكس للحركة ${existing.id}`,
        reversalOf: existing.id,
        method: 'transfer',
        personId: existing.personId,
        personName: existing.personName,
        attachments: [],
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }
      draft.transactions.push(reversed)
      appendActivity(draft, 'عكس حركة مالية', 'transaction', reversed.description, existing.id)
    })
    setToast('تم الاحتفاظ بالحركة الأصلية وإضافة قيد تصحيحي معاكس.')
  }

  async function saveInvoice(invoice: Invoice, editId?: string) {
    let finalNumber = invoice.number
    await commitData((draft) => {
      const account = draft.accounts.find((item) => item.id === invoice.accountId && !item.archived)
      const currency = invoice.currency ?? account?.currency
      if (!account || !currency || !accountCurrencies(account).includes(currency)) throw new Error('اختر حساباً نشطاً يدعم عملة المستند.')
      if (invoice.customerPersonId) {
        const linked = draft.people.find((p) => p.id === invoice.customerPersonId)
        if (linked) linked.lastUsedAt = new Date().toISOString()
      }
      if (editId) {
        const index = draft.invoices.findIndex((item) => item.id === editId)
        if (index < 0) throw new Error('لم يتم العثور على المستند.')
        if (draft.invoices[index].status === 'paid') throw new Error('لا يمكن تعديل مستند تم سداده أو تحصيله.')
        draft.invoices[index] = { ...invoice, id: editId }
        appendActivity(draft, 'تعديل مستند', 'invoice', `${invoice.number} · ${invoice.customer}`, editId)
      } else {
        const existingNumbers = new Set(draft.invoices.map((item) => item.number))
        let seq = draft.settings.nextInvoiceNumber
        if (existingNumbers.has(finalNumber)) {
          const prefixMatch = /^(.*-)(\d+)$/.exec(finalNumber)
          const stem = prefixMatch ? prefixMatch[1] : `${finalNumber}-`
          while (existingNumbers.has(`${stem}${String(seq).padStart(4, '0')}`)) {
            seq += 1
          }
          finalNumber = `${stem}${String(seq).padStart(4, '0')}`
        }
        draft.invoices.push({ ...invoice, number: finalNumber })
        draft.settings.nextInvoiceNumber = Math.max(draft.settings.nextInvoiceNumber, seq) + 1
        appendActivity(draft, 'إنشاء مستند', 'invoice', `${finalNumber} · ${invoice.customer}`, invoice.id)
      }
    })
    setToast(editId ? 'تم حفظ التعديل في سجل المستند.' : `تم إنشاء المستند ${finalNumber}.`)
  }

  async function markInvoicePaid(invoice: Invoice, transaction: Transaction) {
    await commitData((draft) => {
      const index = draft.invoices.findIndex((item) => item.id === invoice.id)
      if (index < 0) throw new Error('لم يتم العثور على المستند.')
      if (draft.invoices[index].status === 'paid' || draft.transactions.some((item) => item.invoiceId === invoice.id)) throw new Error('تم تنفيذ القيد المالي لهذا المستند بالفعل.')
      const savedInvoice = draft.invoices[index]
      const currency = savedInvoice.currency ?? accountCurrency(draft, savedInvoice.accountId)
      const account = draft.accounts.find((item) => item.id === savedInvoice.accountId && !item.archived)
      if (!account || !accountCurrencies(account).includes(currency) || transaction.accountId !== account.id || transaction.currency !== currency || invoice.accountId !== savedInvoice.accountId || (invoice.currency ?? currency) !== currency) {
        throw new Error('حساب الدفع أو عملة المستند غير صالحين.')
      }
      const expectedAmount = Math.round(invoiceTotals(savedInvoice).total * 100) / 100
      if (expectedAmount <= 0) throw new Error('لا يمكن تسجيل سداد مستند بإجمالي صفر.')
      draft.invoices[index] = invoice
      draft.transactions.push({
        ...transaction,
        reference: transaction.reference || generateReferenceCode('INV', draft.transactions.length),
        amount: expectedAmount,
        invoiceId: invoice.id,
        personId: draft.invoices[index].customerPersonId,
        personName: draft.invoices[index].customer,
      })
      appendActivity(draft, 'إتمام سداد مستند', 'invoice', `${invoice.number} · ${expectedAmount} ${currency}`, invoice.id)
    })
    setToast('تم تسجيل القيد المالي للمستند وتحديث الرصيد.')
  }

  async function deleteInvoice(invoiceId: string) {
    await commitData((draft) => {
      const invoice = draft.invoices.find((item) => item.id === invoiceId)
      if (!invoice || invoice.status !== 'draft') throw new Error('يمكن حذف المسودات فقط.')
      draft.invoices = draft.invoices.filter((item) => item.id !== invoiceId)
      appendActivity(draft, 'حذف مسودة مستند', 'invoice', invoice.number, invoiceId)
    })
    setToast('تم حذف مسودة المستند.')
  }

  async function saveTable(table: CustomTable) {
    await commitData((draft) => {
      const index = draft.customTables.findIndex((item) => item.id === table.id)
      if (index < 0) draft.customTables.push(table)
      else draft.customTables[index] = table
    })
  }

  async function deleteTable(tableId: string) {
    await commitData((draft) => { draft.customTables = draft.customTables.filter((table) => table.id !== tableId) })
    setToast('تم حذف الجدول.')
  }

  async function saveReminder(reminder: Reminder) {
    await commitData((draft) => {
      draft.reminders.push(reminder)
      appendActivity(draft, 'إضافة تذكير', 'reminder', reminder.title, reminder.id)
    })
    setToast('تم حفظ التذكير محلياً.')
  }

  async function toggleReminder(reminderId: string) {
    await commitData((draft) => {
      const reminder = draft.reminders.find((item) => item.id === reminderId)
      if (!reminder) throw new Error('لم يتم العثور على التذكير.')
      reminder.completed = !reminder.completed
      if (!reminder.completed) reminder.notifiedAt = undefined
    })
  }

  async function deleteReminder(reminderId: string) {
    await commitData((draft) => { draft.reminders = draft.reminders.filter((reminder) => reminder.id !== reminderId) })
    setToast('تم حذف التذكير.')
  }

  async function saveDocument(document: DocumentFile) {
    await commitData((draft) => { draft.documents.push(document) })
    setToast('تم حفظ الملف داخل الخزنة المشفّرة.')
  }

  async function saveNote(note: FinancialNote) {
    await commitData((draft) => {
      if (note.relatedType === 'account' && !draft.accounts.some((account) => account.id === note.relatedId)) throw new Error('الحساب المرتبط بالملاحظة غير موجود.')
      if (note.relatedType === 'debt' && !draft.debts.some((debt) => debt.id === note.relatedId)) throw new Error('الدين المرتبط بالملاحظة غير موجود.')
      if (note.relatedType === 'invoice' && !draft.invoices.some((invoice) => invoice.id === note.relatedId)) throw new Error('المستند المرتبط بالملاحظة غير موجود.')
      if (note.relatedType === 'transaction' && !draft.transactions.some((transaction) => transaction.id === note.relatedId)) throw new Error('الحركة المرتبطة بالملاحظة غير موجودة.')
      if (note.relatedType === 'transfer' && !draft.transactions.some((transaction) => transaction.transferId === note.relatedId)) throw new Error('الحوالة المرتبطة بالملاحظة غير موجودة.')
      const index = draft.notes.findIndex((item) => item.id === note.id)
      if (index < 0) draft.notes.push(note)
      else draft.notes[index] = note
    })
    setToast('تم حفظ الملاحظة ومرفقاتها داخل الخزنة المشفّرة.')
  }

  async function archiveNote(noteId: string, archived: boolean) {
    await commitData((draft) => {
      const note = draft.notes.find((item) => item.id === noteId)
      if (!note) throw new Error('لم يتم العثور على الملاحظة.')
      const now = new Date().toISOString()
      note.archivedAt = archived ? now : undefined
      note.updatedAt = now
      note.history.push({ id: newId(), date: now, summary: archived ? 'تمت أرشفة الملاحظة.' : 'تمت استعادة الملاحظة من الأرشيف.' })
    })
  }

  async function deleteNote(noteId: string) {
    await commitData((draft) => {
      if (!draft.notes.some((note) => note.id === noteId)) throw new Error('لم يتم العثور على الملاحظة.')
      draft.notes = draft.notes.filter((note) => note.id !== noteId)
    })
    setToast('تم حذف الملاحظة ومرفقاتها من الخزنة.')
  }

  async function deleteDocument(documentId: string) {
    await commitData((draft) => { draft.documents = draft.documents.filter((document) => document.id !== documentId) })
    setToast('تم حذف الملف.')
  }

  async function handlePasswordChange(currentPassword: string, newPassword: string) {
    await queueRef.current
    const current = sessionRef.current
    if (!current) throw new Error('الحساب مقفل.')
    const nextSession = await changeAccountPassword(current, currentPassword, newPassword)
    try {
      await rememberAccountSession(nextSession)
    } catch {
      await clearRememberedSession().catch(() => undefined)
      setToast('تم تغيير كلمة المرور. سجّل الدخول مجدداً بعد قفل الحساب.')
    }
    sessionRef.current = nextSession
    setSession(nextSession)
  }

  async function handleRestore(payload: BackupPayload, backupPassword: string) {
    await queueRef.current
    const current = sessionRef.current
    if (!current) throw new Error('الحساب مقفل.')
    const previousBackup = await createBackupFile(current, backupPassword)
    downloadBlob(previousBackup, `sind-before-restore-${new Date().toISOString().slice(0, 10)}.sind`)
    const nextSession = await restoreBackupIntoSession(payload, current)
    await rememberAccountSession(nextSession).catch(() => undefined)
    sessionRef.current = nextSession
    setSession(nextSession)
  }

  async function handleRepairIntegrity() {
    let fixedCount = 0
    await commitData((draft) => {
      fixedCount = repairIntegrityIssues(draft)
      if (fixedCount > 0) {
        appendActivity(draft, 'إصلاح سلامة البيانات', 'system', `تم إصلاح ${fixedCount} نقطة ربط تلقائياً.`)
      }
    })
    return fixedCount
  }

  async function handleSafeReset(backupPassword?: string) {
    await queueRef.current
    const current = sessionRef.current
    if (!current) throw new Error('الحساب مقفل.')
    if (backupPassword) {
      const preResetBackup = await createBackupFile(current, backupPassword)
      downloadBlob(preResetBackup, `sind-before-reset-${new Date().toISOString().slice(0, 10)}.sind`)
    }
    await commitData((draft) => {
      const fresh = createEmptyVault(draft.profile.displayName, draft.profile.username)
      fresh.settings = { ...draft.settings, nextInvoiceNumber: 1, savedSearches: [] }
      Object.assign(draft, fresh)
      appendActivity(draft, 'إعادة ضبط آمنة للبيانات', 'system', 'تم تفريغ السجلات المالية والبدء بصندوق جديد.')
    })
    setView('home')
  }

  async function saveSearchPreset() {
    if (!session) return
    const label = advQuery.trim() || `بحث (${advType === 'all' ? 'الكل' : advType})`
    const preset: SavedSearch = {
      id: newId(),
      label: label.slice(0, 32),
      query: advQuery.trim(),
      entityType: advType,
    }
    await commitData((draft) => {
      draft.settings.savedSearches = [preset, ...(draft.settings.savedSearches ?? [])].slice(0, 8)
    })
    setToast('تم حفظ معيار البحث.')
  }

  async function saveAccountColor(account: FinancialAccount, color: string) {
    const normalized = normalizeHexColor(color) ?? account.color
    await commitData((draft) => {
      const target = draft.accounts.find((item) => item.id === account.id)
      if (!target) return
      target.color = normalized
      target.updatedAt = new Date().toISOString()
    })
    setToast(`تم تحديث لون ${account.name}.`)
  }

  async function addCustomAccountColor(color: string) {
    const normalized = normalizeHexColor(color)
    if (!normalized) return
    await commitData((draft) => {
      const current = draft.settings.customAccountColors ?? []
      if (!current.some((item) => item.toLowerCase() === normalized)) {
        draft.settings.customAccountColors = [normalized, ...current].slice(0, 16)
      }
    })
    setToast('تمت إضافة اللون المخصص إلى قائمة الألوان.')
  }

  async function removeCustomAccountColor(color: string) {
    const normalized = color.toLowerCase()
    await commitData((draft) => {
      draft.settings.customAccountColors = (draft.settings.customAccountColors ?? []).filter(
        (item) => item.toLowerCase() !== normalized,
      )
    })
  }

  async function deleteSavedSearch(id: string) {
    await commitData((draft) => {
      draft.settings.savedSearches = (draft.settings.savedSearches ?? []).filter((item) => item.id !== id)
    })
  }

  async function requestNotifications(): Promise<NotificationPermission | 'unsupported'> {
    if (!('Notification' in window)) return 'unsupported'
    try { return await Notification.requestPermission() } catch { return 'default' }
  }

  async function installApp() {
    if (!installPrompt) return
    await installPrompt.prompt()
    const result = await installPrompt.userChoice
    setInstallPrompt(null)
    setToast(result.outcome === 'accepted' ? 'تم بدء تثبيت سند.' : 'يمكنك تثبيت سند لاحقاً من قائمة المتصفح.')
  }

  const globalResults = useMemo(() => {
    if (!session || searchQuery.trim().length < 1) return []
    return searchVault(session.data, { query: searchQuery, limit: 12 })
  }, [session, searchQuery])

  const advancedResults = useMemo(() => {
    if (!session || !advancedSearchOpen) return []
    return searchVault(session.data, {
      query: advQuery,
      entityType: advType,
      accountId: advAccountId || undefined,
      dateFrom: advDateFrom || undefined,
      dateTo: advDateTo || undefined,
      minAmount: advMinAmount ? Number(advMinAmount) : undefined,
      maxAmount: advMaxAmount ? Number(advMaxAmount) : undefined,
      sortOrder: advSortOrder,
      limit: 50,
    })
  }, [session, advancedSearchOpen, advQuery, advType, advAccountId, advDateFrom, advDateTo, advMinAmount, advMaxAmount, advSortOrder])

  if (!session && !businessSession && restoringSession) {
    return (
      <main className="auth-restoring auth-restoring-minimal" dir="rtl" aria-live="polite" aria-label="جارٍ التحميل">
        <span className="startup-spinner" aria-hidden="true" />
      </main>
    )
  }
  if (businessSession) {
    return (
      <BusinessApp
        key={businessSession.accountId}
        initialSession={businessSession}
        onSwitchSession={authenticate}
        onLock={lockAccount}
      />
    )
  }
  if (!session) return <AuthScreen onAuthenticated={authenticate} />
  if (businessWizardOpen) {
    return (
      <BusinessWizard
        theme={session.data.settings.theme}
        accentTheme={normalizeAppTheme(session.data.settings.accentTheme)}
        onCancel={() => setBusinessWizardOpen(false)}
        onCreated={authenticate}
      />
    )
  }
  if (pinLocked) {
    return (
      <PinLockScreen
        session={session}
        onUnlock={() => setPinLocked(false)}
        onFullSignOut={() => void lockAccount()}
      />
    )
  }

  const overdueCount = session.data.debts.filter((debt) => !debt.reversed && debtStatus(debt) === 'overdue').length
  const title = navigationItems.find((item) => item.id === view)?.label ?? 'الرئيسية'

  const activeAppTheme = normalizeAppTheme(session.data.settings.accentTheme)
  const activeThemePref: ThemePreference = session.data.settings.themePreference ?? session.data.settings.theme

  async function applyAppAppearance(nextMode: ThemePreference, nextTheme: OfficialAppTheme) {
    const resolved =
      nextMode === 'auto'
        ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : nextMode
    await commitData((draft) => {
      draft.settings.themePreference = nextMode
      draft.settings.theme = resolved
      draft.settings.accentTheme = nextTheme
    })
    const themeLabel = nextTheme === 'navy' ? 'الكحلي الملكي' : 'الأحمر القرمزي'
    const modeLabel = nextMode === 'auto' ? 'تلقائي' : nextMode === 'dark' ? 'ليلي' : 'نهاري'
    setToast(`تم تطبيق ${themeLabel} · الوضع ${modeLabel}`)
  }

  return (
    <div
      className={`app-shell ${session.data.settings.theme === 'dark' ? 'theme-dark' : ''}`}
      data-accent={activeAppTheme}
      data-font-scale={session.data.settings.fontScale ?? 'normal'}
      data-print-width={session.data.settings.thermalPrintWidth ?? 'a4'}
      dir="rtl"
    >
      <Sidebar
        active={view}
        displayName={session.displayName}
        username={session.username}
        overdueCount={overdueCount}
        onNavigate={(nextView) => { setView(nextView); setSearchQuery('') }}
        onLock={lockAccount}
        onOpenAccountSwitcher={() => setAccountSwitcherOpen(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((value) => !value)}
      />
      <div className="main-column">
        {!online && (
          <div className="offline-banner">
            <WifiOff size={15} />
            <span>أنت غير متصل بالإنترنت. يعمل سند بالكامل من بيانات هذا الجهاز.</span>
          </div>
        )}
        <Topbar
          title={title}
          theme={session.data.settings.theme}
          query={searchQuery}
          onQueryChange={setSearchQuery}
          onOpenAdvancedSearch={() => setAdvancedSearchOpen(true)}
          onOpenAssistant={() => setView('assistant')}
          onOpenVoice={() => setVoiceModalOpen(true)}
          onThemeToggle={() => void commitData((draft) => { const next = draft.settings.theme === 'dark' ? 'light' : 'dark'; draft.settings.theme = next; draft.settings.themePreference = next }).catch((error) => setToast(error instanceof Error ? error.message : 'تعذر تغيير المظهر.'))}
          onCreate={() => setQuickMenuOpen(true)}
          onNotificationClick={() => setView('reminders')}
          onBackHome={() => setView('home')}
          hasPin={Boolean(session.data.settings.pinHash && session.data.settings.pinSalt)}
          onQuickPinLock={() => setPinLocked(true)}
          overdueCount={overdueCount}
          hideOnMobileHub={view === 'home' || view === 'services' || view === 'reports' || view === 'profile'}
        />

        {searchQuery.trim() && (
          <div className="global-search-popover" role="listbox" aria-label="نتائج البحث">
            <div className="search-popover-heading">
              <span>نتائج البحث</span>
              <small>{globalResults.length} نتيجة</small>
              <IconButton label="إغلاق نتائج البحث" onClick={() => setSearchQuery('')}>
                <X size={16} />
              </IconButton>
            </div>
            {globalResults.length === 0 ? (
              <p className="search-no-results">لم نجد نتائج مطابقة. جرّب البحث المتقدم أو عبارة مختلفة.</p>
            ) : (
              globalResults.map((result) => (
                <button
                  type="button"
                  className="search-result"
                  key={`${result.view}-${result.id}`}
                  role="option"
                  onClick={() => { setSelectedResult(result); setSearchQuery('') }}
                >
                  <span className="search-result-icon">
                    {result.view === 'people' ? <UsersRound size={17} /> : result.view === 'debts' ? <CircleDollarSign size={17} /> : result.view === 'invoices' ? <FileText size={17} /> : <WalletCards size={17} />}
                  </span>
                  <span className="search-result-copy">
                    <strong>{result.title}</strong>
                    <small>{result.kindLabel} · {result.detail}</small>
                  </span>
                  {result.amount !== undefined && (
                    <strong className="search-result-amount">
                      {formatMoney(result.amount, result.currency ?? session.data.settings.defaultCurrency, session.data.settings.numberFormat)}
                    </strong>
                  )}
                  <ArrowLeft size={15} />
                </button>
              ))
            )}
            <div className="search-popover-footer">
              <Search size={13} />
              <span>بحث محلي داخل الخزنة</span>
              <button type="button" className="text-button" onClick={() => { setAdvQuery(searchQuery); setSearchQuery(''); setAdvancedSearchOpen(true) }}>
                فتح البحث المتقدم
              </button>
            </div>
          </div>
        )}

        <main className="main-content" id="main-content">
          <ErrorBoundary onResetView={() => setView('home')}>
          {view === 'home' && (
            <DashboardPage
              data={session.data}
              theme={session.data.settings.theme}
              appTheme={activeAppTheme}
              overdueCount={overdueCount}
              onNavigate={setView}
              onQuickCreate={openQuickCreate}
              onOpenSearch={() => setAdvancedSearchOpen(true)}
              onThemeToggle={() => void commitData((draft) => { const next = draft.settings.theme === 'dark' ? 'light' : 'dark'; draft.settings.theme = next; draft.settings.themePreference = next }).catch((error) => setToast(error instanceof Error ? error.message : 'تعذر تغيير المظهر.'))}
              onOpenAccountsFilter={(filter) => { setAccountsFilter(filter); navigateTo('accounts') }}
              onOpenAccountStatement={requestAccountStatement}
              onEditAccount={requestAccountEdit}
              onHideAccount={(accountId) => {
                const account = session.data.accounts.find((item) => item.id === accountId)
                if (account) void saveFinancialAccount({ ...account, hidden: true, updatedAt: new Date().toISOString() })
              }}
              onReorderAccounts={(fromId, toId) => void reorderFinancialAccounts(fromId, toId)}
              onSaveAccountColor={saveAccountColor}
              onAddCustomColor={addCustomAccountColor}
              onRemoveCustomColor={removeCustomAccountColor}
              onTransferFromAccount={requestTransferFromAccount}
              onQuickTransactionForAccount={requestTransactionForAccount}
              onEditTransaction={requestTransactionEdit}
              onDeleteTransaction={deleteTransaction}
            />
          )}
          {view === 'services' && (
            <ServicesPage
              theme={session.data.settings.theme}
              onThemeToggle={() => void commitData((draft) => { const next = draft.settings.theme === 'dark' ? 'light' : 'dark'; draft.settings.theme = next; draft.settings.themePreference = next }).catch((error) => setToast(error instanceof Error ? error.message : 'تعذر تغيير المظهر.'))}
              onNavigate={(nextView) => navigateTo(nextView)}
              onOpenSettingsTab={(tab) => { setSettingsTab(tab); navigateTo('settings') }}
              onOpenAccountsFilter={(filter) => { setAccountsFilter(filter); navigateTo('accounts') }}
              onQuickCreate={openQuickCreate}
              onOpenStatement={() => navigateTo('reports')}
            />
          )}
          {view === 'profile' && (
            <ProfilePage
              session={session}
              onCommit={commitData}
              onNavigate={(nextView) => navigateTo(nextView)}
              onOpenSettingsTab={(tab) => { setSettingsTab(tab); navigateTo('settings') }}
              onOpenThemePicker={() => setThemePickerOpen(true)}
              onOpenAccountSwitcher={() => setAccountSwitcherOpen(true)}
              onLock={() => void lockAccount()}
              onNotify={setToast}
            />
          )}
          {view === 'assistant' && (
            <AssistantPage
              data={session.data}
              onNavigate={setView}
              onNotify={setToast}
              onBack={goBack}
              onSaveDocument={saveDocument}
            />
          )}
          {view === 'batch' && (
            <BatchEntryPage
              data={session.data}
              onBack={goBack}
              onSaveBatch={saveBatchEntries}
              onUpdateTransaction={saveTransaction}
              onDeleteTransaction={deleteTransaction}
              onReverseTransaction={reverseTransaction}
              onUpdateDebt={updateDebt}
              onDeleteDebt={deleteDebt}
              onSaveInvoice={(inv) => saveInvoice(inv)}
              onSaveDocument={saveDocument}
              onNotify={setToast}
            />
          )}
          {view === 'accounts' && (
            <FinancialAccountsPage
              data={session.data}
              onBack={goBack}
              onSaveAccount={saveFinancialAccount}
              onReorder={(fromId, toId) => reorderFinancialAccounts(fromId, toId)}
              onTransfer={createTransfer}
              onSaveAccountColor={saveAccountColor}
              onAddCustomColor={addCustomAccountColor}
              onRemoveCustomColor={removeCustomAccountColor}
              editRequest={accountEditRequest}
              onEditRequestHandled={consumeAccountEditRequest}
              statementRequest={accountStatementRequest}
              onStatementRequestHandled={consumeAccountStatementRequest}
              transferRequestId={createRequest?.kind === 'transfer' ? createRequest.id : 0}
              onTransferRequestHandled={(id) => consumeCreateRequest('transfer', id)}
              transferFromRequest={transferFromRequest}
              onTransferFromRequestHandled={consumeTransferFromRequest}
              onQuickTransactionForAccount={requestTransactionForAccount}
              onSaveDocument={saveDocument}
              onNotify={setToast}
              initialFilter={accountsFilter}
            />
          )}
          {view === 'people' && (
            <PeoplePage
              data={session.data}
              onSavePerson={savePerson}
              onDeletePerson={deletePerson}
              onCreateDebt={(person) => openQuickCreate('debt', person)}
              onCreateExpense={(person) => openQuickCreate('transaction', person)}
              onEditTransaction={requestTransactionEdit}
              onDeleteTransaction={deleteTransaction}
              createRequestId={createRequest?.kind === 'person' ? createRequest.id : 0}
              onCreateRequestHandled={(id) => consumeCreateRequest('person', id)}
            />
          )}
          {view === 'debts' && (
            <DebtsPage
              data={session.data}
              onCreateDebt={createDebt}
              onUpdateDebt={updateDebt}
              onDeleteDebt={deleteDebt}
              onAddPayment={addDebtPayment}
              onReverseDebt={reverseDebt}
              onReversePayment={reverseDebtPayment}
              onArchiveDebt={archiveDebt}
              onOpenBatchEntry={() => setView('batch')}
              initialPerson={initialDebtPerson}
              onInitialPersonUsed={() => setInitialDebtPerson(null)}
              initialDebtId={initialDebtId}
              onInitialDebtUsed={() => setInitialDebtId('')}
              createRequestId={createRequest?.kind === 'debt' ? createRequest.id : 0}
              onCreateRequestHandled={(id) => consumeCreateRequest('debt', id)}
            />
          )}
          {view === 'transactions' && (
            <TransactionsPage
              data={session.data}
              onBack={goBack}
              returnOnClose={returnAfterQuickTx}
              onSave={saveTransaction}
              onReverse={reverseTransaction}
              onDelete={deleteTransaction}
              onClearOperations={clearOperations}
              onOpenBatchEntry={() => navigateTo('batch')}
              initialKind={initialTransactionPreset}
              onInitialKindUsed={() => setInitialTransactionPreset(undefined)}
              initialPerson={initialTransactionPerson}
              onInitialPersonUsed={() => setInitialTransactionPerson(null)}
              initialAccountId={initialTransactionAccountId}
              onInitialAccountUsed={() => setInitialTransactionAccountId('')}
              editRequest={transactionEditRequest}
              onEditRequestHandled={consumeTransactionEditRequest}
              createRequestId={createRequest?.kind === 'transaction' ? createRequest.id : 0}
              onCreateRequestHandled={(id) => consumeCreateRequest('transaction', id)}
            />
          )}
          {view === 'invoices' && (
            <InvoicesPage
              data={session.data}
              onSave={saveInvoice}
              onMarkPaid={markInvoicePaid}
              onDelete={deleteInvoice}
              onSaveDocument={saveDocument}
              onNotify={setToast}
              createRequestId={createRequest?.kind === 'invoice' ? createRequest.id : 0}
              onCreateRequestHandled={(id) => consumeCreateRequest('invoice', id)}
            />
          )}
          {view === 'tables' && <TablesPage data={session.data} onSaveTable={saveTable} onDeleteTable={deleteTable} />}
          {view === 'reports' && (
            <ReportsHubPage
              data={session.data}
              theme={session.data.settings.theme}
              onThemeToggle={() => void commitData((draft) => { const next = draft.settings.theme === 'dark' ? 'light' : 'dark'; draft.settings.theme = next; draft.settings.themePreference = next }).catch((error) => setToast(error instanceof Error ? error.message : 'تعذر تغيير المظهر.'))}
              onNavigate={setView}
              onOpenSearch={() => setAdvancedSearchOpen(true)}
              onSaveInvoice={(inv) => saveInvoice(inv)}
              onSaveDocument={saveDocument}
              onNotify={setToast}
            />
          )}
          {view === 'analytics' && <ReportsPage data={session.data} />}
          {view === 'reminders' && (
            <RemindersPage
              data={session.data}
              onSave={saveReminder}
              onToggle={toggleReminder}
              onDelete={deleteReminder}
              onOpenDebt={(debt) => { setInitialDebtId(debt.id); setView('debts') }}
              onToggleRemindersEnabled={async (enabled) => {
                await commitData((draft) => { draft.settings.remindersEnabled = enabled })
                setToast(enabled ? 'تم تفعيل تذكيرات التطبيق.' : 'تم إيقاف تذكيرات التطبيق.')
              }}
              onRequestNotifications={requestNotifications}
              onNotify={setToast}
            />
          )}
          {view === 'documents' && <DocumentsPage data={session.data} onSave={saveDocument} onDelete={deleteDocument} />}
          {view === 'notes' && <NotesPage data={session.data} onSave={saveNote} onArchive={archiveNote} onDelete={deleteNote} createRequestId={createRequest?.kind === 'note' ? createRequest.id : 0} onCreateRequestHandled={(id) => consumeCreateRequest('note', id)} />}
          {view === 'settings' && (
            <SettingsPage
              session={session}
              initialTab={settingsTab}
              onCommit={commitData}
              onPasswordChange={handlePasswordChange}
              onRestore={handleRestore}
              onRepairIntegrity={handleRepairIntegrity}
              onSafeReset={handleSafeReset}
              onRequestNotifications={requestNotifications}
              canInstall={!!installPrompt}
              onInstall={installApp}
              onOpenThemePicker={() => setThemePickerOpen(true)}
              onLock={lockAccount}
              onQuickPinLock={Boolean(session.data.settings.pinHash && session.data.settings.pinSalt) ? () => setPinLocked(true) : undefined}
            />
          )}
          </ErrorBoundary>
        </main>

        <footer className="app-footer">
          <span>سند · حساباتك أوضح، وقراراتك أهدأ.</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <PWAInstallControl canInstall={!!installPrompt} onInstall={installApp} compact />
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={14} /> بياناتك محفوظة محلياً ومشفّرة
            </span>
          </span>
        </footer>
      </div>

      <MobileNavigation
        active={view}
        onNavigate={(nextView) => {
          setReturnAfterQuickTx(false)
          if (nextView === 'home' || nextView === 'services' || nextView === 'reports' || nextView === 'profile') {
            navigateTo(nextView, { resetStack: true })
          } else {
            navigateTo(nextView)
          }
          setSearchQuery('')
        }}
        onOpenQuickCreate={() => setQuickMenuOpen(true)}
      />

      <Modal open={quickMenuOpen} onClose={() => setQuickMenuOpen(false)} title="إضافة جديدة">
        <div className="quick-create-grid">
          <QuickCreateOption icon={<Mic size={19} />} title="التسجيل بالصوت (بدون نت)" description="تكلّم بالعربية وسيسجّل سند العملية أو الدين محلياً." onClick={() => { setQuickMenuOpen(false); setVoiceModalOpen(true) }} />
          <QuickCreateOption icon={<Layers size={19} />} title="تسجيل متعدد وجرد" description="سجّل عدة مصاريف أو ديون بتواريخ مختلفة دفعة واحدة." onClick={() => openQuickCreate('batch')} />
          <QuickCreateOption icon={<ArrowDownLeft size={19} />} title="حركة مالية" description="سجّل إيراداً أو مصروفاً." onClick={() => openQuickCreate('transaction')} />
          <QuickCreateOption icon={<CircleDollarSign size={19} />} title="دين جديد" description="سجّل ديناً لك أو عليك." onClick={() => openQuickCreate('debt')} />
          <QuickCreateOption icon={<UsersRound size={19} />} title="شخص جديد" description="أنشئ حساب شخص مستقل." onClick={() => openQuickCreate('person')} />
          <QuickCreateOption icon={<FileText size={19} />} title="فاتورة أو سند" description="أنشئ فاتورة أو سند قبض/صرف." onClick={() => openQuickCreate('invoice')} />
          <QuickCreateOption icon={<ArrowLeftRight size={19} />} title="حوالة داخلية" description="انقل مبلغاً بين حسابين بقيد متوازن." onClick={() => openQuickCreate('transfer')} />
          <QuickCreateOption icon={<StickyNote size={19} />} title="ملاحظة مالية" description="اربط ملاحظة بحساب أو عملية." onClick={() => openQuickCreate('note')} />
        </div>
      </Modal>

      <Modal open={advancedSearchOpen} onClose={() => setAdvancedSearchOpen(false)} title="البحث المتقدم الشامل" wide>
        <div className="form-stack">
          <div className="search-explorer-filters">
            <div className="form-grid-two">
              <Field label="كلمة أو رقم البحث">
                <input className="form-input" value={advQuery} onChange={(event) => setAdvQuery(event.target.value)} placeholder="الاسم، المرجع، الملاحظة، رقم الفاتورة..." />
              </Field>
              <Field label="الحساب">
                <select className="form-input" value={advAccountId} onChange={(event) => setAdvAccountId(event.target.value)}>
                  <option value="">جميع الحسابات</option>
                  {session.data.accounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="filter-pills">
              {([
                ['all', 'الكل'], ['person', 'الأشخاص'], ['debt', 'الديون'],
                ['transaction', 'الحركات'], ['invoice', 'الفواتير والسندات'], ['note', 'الملاحظات'], ['document', 'المستندات'],
              ] as const).map(([value, label]) => (
                <button key={value} type="button" className={advType === value ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setAdvType(value)}>{label}</button>
              ))}
            </div>
            <div className="form-grid-two">
              <div className="form-grid-two">
                <Field label="من تاريخ"><input className="form-input" type="date" value={advDateFrom} onChange={(event) => setAdvDateFrom(event.target.value)} /></Field>
                <Field label="إلى تاريخ"><input className="form-input" type="date" value={advDateTo} onChange={(event) => setAdvDateTo(event.target.value)} /></Field>
              </div>
              <div className="form-grid-three">
                <Field label="أقل مبلغ"><input className="form-input" type="number" min="0" step="0.01" value={advMinAmount} onChange={(event) => setAdvMinAmount(event.target.value)} placeholder="0" /></Field>
                <Field label="أعلى مبلغ"><input className="form-input" type="number" min="0" step="0.01" value={advMaxAmount} onChange={(event) => setAdvMaxAmount(event.target.value)} placeholder="—" /></Field>
                <Field label="الترتيب">
                  <select className="form-input" value={advSortOrder} onChange={(event) => setAdvSortOrder(event.target.value as 'desc' | 'asc')}>
                    <option value="desc">الأحدث</option>
                    <option value="asc">الأقدم</option>
                  </select>
                </Field>
              </div>
            </div>
            <div className="search-saved-chips">
              <Button variant="outline" size="sm" onClick={() => void saveSearchPreset()}>
                <BookmarkPlus size={14} /> حفظ البحث الحالي
              </Button>
              {(session.data.settings.savedSearches ?? []).map((saved) => (
                <span className="search-saved-chip" key={saved.id}>
                  <button type="button" style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, fontWeight: 700 }} onClick={() => { setAdvQuery(saved.query); setAdvType(saved.entityType ?? 'all') }}>
                    {saved.label}
                  </button>
                  <button type="button" aria-label="حذف البحث المحفوظ" style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 }} onClick={() => void deleteSavedSearch(saved.id)}>
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="search-explorer-results">
            {advancedResults.length === 0 ? (
              <p className="search-no-results">لا توجد نتائج مطابقة لشروط البحث الحالية.</p>
            ) : (
              advancedResults.map((result) => (
                <button
                  type="button"
                  className="search-result"
                  key={`${result.entityType}-${result.id}`}
                  onClick={() => { setView(result.view); setAdvancedSearchOpen(false) }}
                >
                  <span className="search-result-icon">
                    {result.view === 'people' ? <UsersRound size={17} /> : result.view === 'debts' ? <CircleDollarSign size={17} /> : result.view === 'invoices' ? <FileText size={17} /> : <WalletCards size={17} />}
                  </span>
                  <span className="search-result-copy">
                    <strong>{result.title}</strong>
                    <small>{result.kindLabel} · {result.detail}</small>
                  </span>
                  {result.amount !== undefined && (
                    <strong className="search-result-amount">
                      {formatMoney(result.amount, result.currency ?? session.data.settings.defaultCurrency, session.data.settings.numberFormat)}
                    </strong>
                  )}
                  <ArrowLeft size={15} />
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      <Modal open={!!selectedResult} onClose={() => setSelectedResult(null)} title={selectedResult?.kindLabel ?? 'نتيجة البحث'}>
        {selectedResult && (
          <div className="search-result-detail">
            <span className="search-result-icon search-result-icon-large">
              {selectedResult.view === 'people' ? <UsersRound size={20} /> : selectedResult.view === 'debts' ? <CircleDollarSign size={20} /> : selectedResult.view === 'invoices' ? <FileText size={20} /> : <WalletCards size={20} />}
            </span>
            <h3>{selectedResult.title}</h3>
            <p>{selectedResult.detail}</p>
            {selectedResult.date && <span className="search-result-date">{formatDate(selectedResult.date)}</span>}
            {selectedResult.amount !== undefined && (
              <strong className="search-result-total">
                {formatMoney(selectedResult.amount, selectedResult.currency ?? session.data.settings.defaultCurrency, session.data.settings.numberFormat)}
              </strong>
            )}
            <Button onClick={() => { setView(selectedResult.view); setSelectedResult(null) }}>
              فتح القسم <ArrowLeft size={16} />
            </Button>
          </div>
        )}
      </Modal>
      <ThemePickerModal
        open={themePickerOpen}
        value={activeThemePref}
        appTheme={activeAppTheme}
        onClose={() => setThemePickerOpen(false)}
        onApply={applyAppAppearance}
      />
      <AccountSwitcherModal
        open={accountSwitcherOpen}
        currentAccountId={session.accountId}
        currentAccountType="personal"
        onClose={() => setAccountSwitcherOpen(false)}
        onSwitchAuthenticated={authenticate}
        onLaunchBusinessWizard={() => setBusinessWizardOpen(true)}
        onLockCurrent={lockAccount}
      />
      <VoiceEntryModal
        open={voiceModalOpen}
        mode="personal"
        defaultCurrency={session.data.settings.defaultCurrency}
        defaultAccountId={session.data.accounts.find((a) => !a.archived)?.id ?? ''}
        accounts={session.data.accounts
          .filter((a) => !a.archived)
          .map((a) => ({
            id: a.id,
            label: `${a.name} (${a.currency || session.data.settings.defaultCurrency})`,
            currency: a.currency || session.data.settings.defaultCurrency,
          }))}
        onClose={() => setVoiceModalOpen(false)}
        onConfirm={async (payload: ConfirmedVoiceEntryPayload) => {
          const entryType: BatchEntryInput['entryType'] =
            payload.intent === 'income'
              ? 'income'
              : payload.intent === 'debt-receivable'
                ? 'debt-receivable'
                : payload.intent === 'debt-payable'
                  ? 'debt-payable'
                  : 'expense'
          await commitData((draft) => {
            applyBatchEntries(draft, [{
              entryType,
              accountId: payload.accountOrCashboxId,
              currency: payload.currency,
              amount: payload.amount,
              date: payload.date,
              time: new Date().toTimeString().slice(0, 5),
              category: payload.category,
              description: payload.note,
              method: entryType === 'debt-receivable' || entryType === 'debt-payable' ? 'credit' : 'cash',
              personName: payload.partyName || undefined,
            }])
          })
          setToast(`تم تسجيل «${payload.category}» (${formatMoney(payload.amount, payload.currency, session.data.settings.numberFormat)}) بنجاح.`)
        }}
      />
      <Toast message={toast} onClose={clearToast} />
    </div>
  )
}

function QuickCreateOption({ icon, title, description, onClick }: { icon: React.ReactNode; title: string; description: string; onClick: () => void }) {
  return <button type="button" className="quick-create-option" onClick={onClick}><span>{icon}</span><strong>{title}</strong><small>{description}</small><ArrowLeft size={15} /></button>
}
