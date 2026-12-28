export type ThemeMode = 'light' | 'dark'
export type AccountType = 'personal' | 'business'
export type DebtDirection = 'receivable' | 'payable'
export type FinancialAccountType = 'cash' | 'box' | 'bank' | 'wallet'
export type TransactionKind =
  | 'income' | 'expense' | 'remittance-in' | 'remittance-out'
  | 'transfer-in' | 'transfer-out' | 'debt-out' | 'debt-in'
  | 'repayment-in' | 'repayment-out' | 'deposit' | 'withdrawal'
  | 'note' | 'other' | 'fee' | 'correction'
export type CashDirection = 'in' | 'out' | 'none'
export type TransactionStatus = 'active' | 'reversed'
export type PaymentMethod = 'cash' | 'transfer' | 'credit'
export type NoteReferenceType = 'none' | 'account' | 'transaction' | 'transfer' | 'debt' | 'invoice'
export type NumberFormat = 'arabic' | 'latin'
export type DateFormat = 'arabic' | 'latin' | 'iso'
export type InvoiceAccent = 'green' | 'blue' | 'violet' | 'amber' | 'rose' | 'teal'
export type InvoiceDocumentType = 'sales' | 'purchase' | 'receipt' | 'payment'
export type FontScale = 'small' | 'normal' | 'large'
export type AppAccentTheme = 'rose' | 'navy' | 'emerald' | 'ocean' | 'teal' | 'indigo' | 'violet' | 'slate' | 'amber' | 'custom'
export type ThermalPrintWidth = 'a4' | '80mm' | '58mm'

export const CURRENCY_OPTIONS = [
  { code: 'YER', name: 'الريال اليمني', symbol: 'ر.ي.' },
  { code: 'SAR', name: 'الريال السعودي', symbol: 'ر.س.' },
  { code: 'USD', name: 'الدولار الأمريكي', symbol: '$' },
  { code: 'AED', name: 'الدرهم الإماراتي', symbol: 'د.إ.' },
  { code: 'EUR', name: 'اليورو', symbol: '€' },
  { code: 'KWD', name: 'الدينار الكويتي', symbol: 'د.ك.' },
  { code: 'BHD', name: 'الدينار البحريني', symbol: 'د.ب.' },
  { code: 'OMR', name: 'الريال العماني', symbol: 'ر.ع.' },
  { code: 'QAR', name: 'الريال القطري', symbol: 'ر.ق.' },
  { code: 'JOD', name: 'الدينار الأردني', symbol: 'د.أ.' },
  { code: 'EGP', name: 'الجنيه المصري', symbol: 'ج.م.' },
  { code: 'IQD', name: 'الدينار العراقي', symbol: 'د.ع.' },
  { code: 'GBP', name: 'الجنيه الإسترليني', symbol: '£' },
  { code: 'CAD', name: 'الدولار الكندي', symbol: '$' },
  { code: 'AUD', name: 'الدولار الأسترالي', symbol: '$' },
  { code: 'TRY', name: 'الليرة التركية', symbol: '₺' },
  { code: 'INR', name: 'الروبية الهندية', symbol: '₹' },
  { code: 'CNY', name: 'اليوان الصيني', symbol: '¥' },
  { code: 'JPY', name: 'الين الياباني', symbol: '¥' },
  { code: 'CHF', name: 'الفرنك السويسري', symbol: 'CHF' },
] as const

export const PERSON_CATEGORIES = ['عميل', 'مورد', 'شريك', 'صديق', 'عائلة', 'موظف', 'أخرى'] as const

export interface Attachment {
  id: string
  name: string
  type: string
  size: number
  dataUrl: string
}

export interface FinancialAccount {
  id: string
  name: string
  type: FinancialAccountType
  currency: string
  currencies?: string[]
  openingBalance: number
  openingBalances?: Record<string, number>
  color: string
  identifier?: string
  order: number
  hidden: boolean
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface Person {
  id: string
  name: string
  phone: string
  address: string
  notes: string
  openingBalance: number
  openingDirection: DebtDirection
  currency?: string
  code?: string
  category?: string
  avatarDataUrl?: string
  pinned?: boolean
  archived?: boolean
  lastUsedAt?: string
  createdAt: string
}

export interface DebtPayment {
  id: string
  amount: number
  date: string
  time?: string
  note: string
  accountId?: string
  transactionId: string
  reversed?: boolean
  reversalTransactionId?: string
}

export interface DebtHistoryEntry {
  id: string
  action: string
  date: string
  detail: string
}

export interface Debt {
  id: string
  personId?: string
  accountId?: string
  currency?: string
  personName: string
  direction: DebtDirection
  originalAmount: number
  date: string
  time?: string
  dueDate: string
  note: string
  attachments: Attachment[]
  payments: DebtPayment[]
  history: DebtHistoryEntry[]
  isOpeningBalance: boolean
  archived?: boolean
  reversed?: boolean
  createdAt: string
  updatedAt: string
}

export interface Transaction {
  id: string
  reference?: string
  kind: TransactionKind
  amount: number
  date: string
  time?: string
  accountId?: string
  relatedAccountId?: string
  transferId?: string
  currency?: string
  exchangeRate?: number
  direction?: CashDirection
  status?: TransactionStatus
  reversalOf?: string
  note?: string
  category: string
  description: string
  method: PaymentMethod
  personId?: string
  personName?: string
  debtId?: string
  invoiceId?: string
  attachments: Attachment[]
  createdAt: string
  updatedAt: string
}

export interface InvoiceLine {
  id: string
  description: string
  quantity: number
  unitPrice: number
}

export interface InvoiceHistoryEntry {
  id: string
  date: string
  summary: string
}

export interface Invoice {
  id: string
  number: string
  documentType?: InvoiceDocumentType
  customer: string
  customerPhone?: string
  accountId?: string
  currency?: string
  customerPersonId?: string
  accent?: InvoiceAccent
  date: string
  time?: string
  lines: InvoiceLine[]
  discount: number
  taxRate: number
  notes: string
  signature: string
  attachments?: Attachment[]
  status: 'draft' | 'issued' | 'paid'
  history: InvoiceHistoryEntry[]
  createdAt: string
  updatedAt: string
}

export interface Reminder {
  id: string
  title: string
  note: string
  dateTime: string
  phone?: string
  repeat?: 'none' | 'daily' | 'weekly' | 'monthly'
  relatedDebtId?: string
  completed: boolean
  notifiedAt?: string
  createdAt: string
}

export interface CustomTableColumn {
  id: string
  name: string
}

export interface CustomTableRow {
  id: string
  cells: Record<string, string>
  createdAt: string
  updatedAt: string
}

export interface CustomTable {
  id: string
  name: string
  columns: CustomTableColumn[]
  rows: CustomTableRow[]
  createdAt: string
  updatedAt: string
}

export interface DocumentFile extends Attachment {
  addedAt: string
  note: string
}

export interface FinancialNoteHistoryEntry {
  id: string
  date: string
  summary: string
}

export interface FinancialNote {
  id: string
  title: string
  body: string
  relatedType: NoteReferenceType
  relatedId?: string
  attachments: Attachment[]
  history: FinancialNoteHistoryEntry[]
  createdAt: string
  updatedAt: string
  archivedAt?: string
}

export interface ActivityLogEntry {
  id: string
  action: string
  entityType: 'account' | 'person' | 'debt' | 'transaction' | 'invoice' | 'reminder' | 'backup' | 'security' | 'system'
  entityId?: string
  detail: string
  createdAt: string
}

export interface SavedSearch {
  id: string
  label: string
  query: string
  entityType?: 'all' | 'person' | 'debt' | 'transaction' | 'invoice' | 'note' | 'document'
}

export interface SindSettings {
  currency: string
  defaultCurrency: string
  numberFormat: NumberFormat
  dateFormat: DateFormat
  openingBalance: number
  theme: ThemeMode
  themePreference?: 'light' | 'dark' | 'auto'
  incomeCategories: string[]
  expenseCategories: string[]
  remindersEnabled: boolean
  nextInvoiceNumber: number
  invoicePrefix: string
  invoiceAccent: InvoiceAccent
  fontScale?: FontScale
  accentTheme?: AppAccentTheme
  customAccentColor?: string
  customAccountColors?: string[]
  autoLockMinutes?: number
  pinHash?: string
  pinSalt?: string
  organizationName?: string
  organizationPhone?: string
  organizationAddress?: string
  organizationLogo?: string
  organizationStamp?: string
  thermalPrintWidth?: ThermalPrintWidth
  savedSearches?: SavedSearch[]
  lastBackupAt?: string
}

export interface VaultData {
  version: 4
  profile: {
    displayName: string
    username: string
    phone?: string
    avatar?: string
  }
  settings: SindSettings
  accounts: FinancialAccount[]
  people: Person[]
  debts: Debt[]
  transactions: Transaction[]
  invoices: Invoice[]
  reminders: Reminder[]
  customTables: CustomTable[]
  documents: DocumentFile[]
  notes: FinancialNote[]
  activityLog?: ActivityLogEntry[]
}

export type PersistedVaultData = Omit<VaultData, 'version' | 'settings' | 'accounts' | 'notes'> & {
  version: 1 | 2 | 3 | 4
  settings: Omit<SindSettings, 'defaultCurrency' | 'numberFormat' | 'dateFormat' | 'invoicePrefix' | 'invoiceAccent'> & Partial<Pick<SindSettings, 'defaultCurrency' | 'numberFormat' | 'dateFormat' | 'invoicePrefix' | 'invoiceAccent'>>
  accounts?: FinancialAccount[]
  notes?: FinancialNote[]
}

export interface AccountRecord {
  id: string
  usernameTag: string
  accountType?: AccountType
  displayLabel?: string
  salt: string
  verifierIv: string
  verifierCiphertext: string
  createdAt: string
  updatedAt: string
}

export interface EncryptedVaultRecord {
  accountId: string
  iv: string
  ciphertext: string
  updatedAt: string
}

export interface AccountSession {
  accountId: string
  accountType?: 'personal'
  displayName: string
  username: string
  key: CryptoKey
  account: AccountRecord
  data: VaultData
}

export interface BackupPayload {
  format: 'sand-backup'
  version: 1
  accountType?: 'personal'
  createdAt: string
  username: string
  displayName: string
  integrityHash?: string
  account: Omit<AccountRecord, 'usernameTag'>
  data: VaultData
}

function safeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes)
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function createEmptyVault(displayName: string, username: string): VaultData {
  const now = new Date().toISOString()
  return {
    version: 4,
    profile: { displayName, username },
    settings: {
      currency: 'YER',
      defaultCurrency: 'YER',
      numberFormat: 'latin',
      dateFormat: 'latin',
      openingBalance: 0,
      theme: 'light',
      incomeCategories: ['راتب', 'مبيعات', 'استثمار', 'أخرى'],
      expenseCategories: ['طعام', 'مواصلات', 'فواتير', 'صحة', 'أخرى'],
      remindersEnabled: true,
      nextInvoiceNumber: 1,
      invoicePrefix: 'SND',
      invoiceAccent: 'rose',
      fontScale: 'normal',
      accentTheme: 'rose',
      autoLockMinutes: 0,
      thermalPrintWidth: 'a4',
      savedSearches: [],
    },
    accounts: [{ id: safeUuid(), name: 'حساب ريال يمني', type: 'cash', currency: 'YER', currencies: ['YER'], openingBalance: 0, openingBalances: { YER: 0 }, color: '#d60f32', order: 0, hidden: false, archived: false, createdAt: now, updatedAt: now }],
    people: [],
    debts: [],
    transactions: [],
    invoices: [],
    reminders: [],
    customTables: [],
    documents: [],
    notes: [],
    activityLog: [],
  }
}

export function normalizeUsername(username: string) {
  return username.trim().toLocaleLowerCase('ar')
}

export function isVaultData(value: unknown): value is PersistedVaultData {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<PersistedVaultData>
  return (data.version === 1 || data.version === 2 || data.version === 3 || data.version === 4) &&
    !!data.profile && typeof data.profile.username === 'string' &&
    !!data.settings && typeof data.settings.currency === 'string' &&
    Array.isArray(data.people) && Array.isArray(data.debts) &&
    Array.isArray(data.transactions) && Array.isArray(data.invoices) &&
    Array.isArray(data.reminders) && Array.isArray(data.customTables) &&
    Array.isArray(data.documents) &&
    (data.accounts === undefined || Array.isArray(data.accounts)) &&
    (data.notes === undefined || Array.isArray(data.notes))
}

export function migrateVaultData(value: PersistedVaultData): VaultData {
  const now = new Date().toISOString()
  const legacyCurrency = value.settings.currency || 'YER'
  const hasStoredAccounts = Array.isArray(value.accounts) && value.accounts.length > 0
  const accounts: FinancialAccount[] = hasStoredAccounts
    ? value.accounts!.map((account, index) => {
        const currency = account.currency || legacyCurrency
        const currencies = Array.from(new Set([currency, ...(Array.isArray(account.currencies) ? account.currencies : [])].filter((item): item is string => typeof item === 'string' && item.length > 0)))
        const openingBalances: Record<string, number> = Object.fromEntries(currencies.map((item) => {
          const storedBalance = account.openingBalances?.[item]
          const opening: number = typeof storedBalance === 'number' && Number.isFinite(storedBalance)
            ? storedBalance
            : item === currency && Number.isFinite(account.openingBalance)
              ? account.openingBalance
              : 0
          return [item, opening] as const
        }))
        return {
          ...account,
          name: account.name?.trim() || `حساب ${index + 1}`,
          type: ['cash', 'box', 'bank', 'wallet'].includes(account.type) ? account.type : 'cash',
          currency,
          currencies,
          openingBalance: openingBalances[currency] ?? 0,
          openingBalances,
          color: account.color || '#145c45',
          order: Number.isFinite(account.order) ? account.order : index,
          hidden: Boolean(account.hidden),
          archived: Boolean(account.archived),
          createdAt: account.createdAt || now,
          updatedAt: account.updatedAt || account.createdAt || now,
        }
      })
    : [{
        id: 'legacy-main-account',
        name: 'الصندوق الرئيسي',
        type: 'cash',
        currency: legacyCurrency,
        currencies: [legacyCurrency],
        openingBalance: Number.isFinite(value.settings.openingBalance) ? value.settings.openingBalance : 0,
        openingBalances: { [legacyCurrency]: Number.isFinite(value.settings.openingBalance) ? value.settings.openingBalance : 0 },
        color: '#145c45',
        order: 0,
        hidden: false,
        archived: false,
        createdAt: now,
        updatedAt: now,
      }]
  const fallbackAccount = accounts[0]
  const accountById = new Map(accounts.map((account) => [account.id, account]))
  const resolveAccountId = (accountId?: string) => accountId && accountById.has(accountId) ? accountId : fallbackAccount.id
  const currencyFor = (accountId?: string) => accountById.get(resolveAccountId(accountId))?.currency ?? legacyCurrency
  return {
    ...value,
    version: 4,
    settings: {
      ...value.settings,
      currency: legacyCurrency,
      defaultCurrency: value.settings.defaultCurrency || legacyCurrency,
      numberFormat: value.version < 3 ? 'latin' : value.settings.numberFormat || 'latin',
      dateFormat: value.version < 3 && value.settings.dateFormat === 'arabic' ? 'latin' : value.settings.dateFormat || 'latin',
      invoicePrefix: value.settings.invoicePrefix && /^[A-Za-z0-9]{1,8}$/.test(value.settings.invoicePrefix) ? value.settings.invoicePrefix.toUpperCase() : 'SND',
      invoiceAccent: ['green', 'blue', 'violet', 'amber', 'rose', 'teal'].includes(value.settings.invoiceAccent ?? '') ? value.settings.invoiceAccent as InvoiceAccent : 'green',
      openingBalance: 0,
      incomeCategories: Array.isArray(value.settings.incomeCategories) ? value.settings.incomeCategories : ['راتب', 'مبيعات', 'استثمار', 'أخرى'],
      expenseCategories: Array.isArray(value.settings.expenseCategories) ? value.settings.expenseCategories : ['طعام', 'مواصلات', 'فواتير', 'صحة', 'أخرى'],
      remindersEnabled: value.settings.remindersEnabled !== false,
      nextInvoiceNumber: Number.isInteger(value.settings.nextInvoiceNumber) && value.settings.nextInvoiceNumber > 0 ? value.settings.nextInvoiceNumber : 1,
      fontScale: value.settings.fontScale || 'normal',
      accentTheme: value.settings.accentTheme || 'rose',
      autoLockMinutes: Number.isFinite(value.settings.autoLockMinutes) ? value.settings.autoLockMinutes : 0,
      thermalPrintWidth: value.settings.thermalPrintWidth || 'a4',
      savedSearches: Array.isArray(value.settings.savedSearches) ? value.settings.savedSearches : [],
    },
    accounts,
    people: value.people.map((person, index) => ({
      ...person,
      currency: person.currency || legacyCurrency,
      code: person.code || `P-${String(index + 1).padStart(3, '0')}`,
      pinned: Boolean(person.pinned),
      archived: Boolean(person.archived),
    })),
    debts: value.debts.map((debt) => {
      const accountId = resolveAccountId(debt.accountId)
      return {
        ...debt,
        accountId,
        currency: debt.currency || currencyFor(accountId),
        payments: debt.payments.map((payment) => ({ ...payment, accountId: resolveAccountId(payment.accountId) })),
      }
    }),
    transactions: value.transactions.map((transaction, index) => {
      const accountId = resolveAccountId(transaction.accountId)
      return {
        ...transaction,
        reference: transaction.reference || `TX-${String(index + 1).padStart(4, '0')}`,
        accountId,
        currency: transaction.currency || currencyFor(accountId),
        status: transaction.status || 'active',
      }
    }),
    invoices: value.invoices.map((invoice) => ({
      ...invoice,
      documentType: invoice.documentType || 'sales',
      accountId: resolveAccountId(invoice.accountId),
      currency: invoice.currency || legacyCurrency,
    })),
    notes: value.notes ?? [],
    activityLog: Array.isArray(value.activityLog) ? value.activityLog : [],
  }
}
