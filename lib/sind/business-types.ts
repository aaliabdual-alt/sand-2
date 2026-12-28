import type { AccountRecord, AppAccentTheme, DateFormat, NumberFormat, ThemeMode, ThermalPrintWidth } from './types'

export type BusinessActivityType =
  | 'grocery'
  | 'electronics'
  | 'clothing'
  | 'restaurant'
  | 'pharmacy'
  | 'spare_parts'
  | 'wholesale'
  | 'services'
  | 'other'

export const BUSINESS_ACTIVITY_OPTIONS: { id: BusinessActivityType; label: string }[] = [
  { id: 'grocery', label: 'بقالة وتموينات' },
  { id: 'electronics', label: 'إلكترونيات وجوالات' },
  { id: 'clothing', label: 'ملابس وأحذية' },
  { id: 'restaurant', label: 'مطعم أو مقهى' },
  { id: 'pharmacy', label: 'صيدلية ومستلزمات طبية' },
  { id: 'spare_parts', label: 'قطع غيار وصيانة' },
  { id: 'wholesale', label: 'تجارة جملة وتوزيع' },
  { id: 'services', label: 'مكتب أو نشاط خدمي' },
  { id: 'other', label: 'نشاط تجاري آخر' },
]

export type BusinessPriceTierId = 'retail' | 'semi_wholesale' | 'wholesale'

export interface BusinessPriceTier {
  id: BusinessPriceTierId
  label: string
  enabled: boolean
  isDefault: boolean
}

export interface BusinessCurrencyRate {
  code: string
  name: string
  rateToBase: number
}

export interface BusinessWarehouse {
  id: string
  code: string
  name: string
  location: string
  notes: string
  isDefault: boolean
  archived: boolean
  createdAt: string
  updatedAt: string
}

export type BusinessCashboxType = 'cash' | 'safe' | 'bank' | 'wallet'

export interface BusinessCashbox {
  id: string
  name: string
  type: BusinessCashboxType
  currency: string
  currencies: string[]
  openingBalances: Record<string, number>
  isDefault: boolean
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface BusinessInvoiceSettings {
  prefix: string
  nextNumber: number
  paperSize: ThermalPrintWidth
  headerNote: string
  footerNote: string
  showLogo: boolean
  showTax: boolean
  showPhone: boolean
  showAddress: boolean
}

export interface BusinessTaxSettings {
  enabled: boolean
  defaultRate: number
  inclusive: boolean
  taxNumber: string
}

export type BusinessCreditPolicy = 'warn_override' | 'block'

export interface BusinessProfile {
  facilityName: string
  activityType: BusinessActivityType
  activityLabel: string
  ownerName: string
  username: string
  phone: string
  altPhone: string
  email: string
  city: string
  region: string
  address: string
  logoDataUrl?: string
}

export interface BusinessSettings {
  baseCurrency: string
  multiCurrencyEnabled: boolean
  numberFormat: NumberFormat
  dateFormat: DateFormat
  theme: ThemeMode
  themePreference?: 'light' | 'dark' | 'auto'
  accentTheme: AppAccentTheme
  creditPolicy: BusinessCreditPolicy
  allowNegativeStock: false
  costingMethod: 'weighted_average_per_warehouse'
  invoice: BusinessInvoiceSettings
  tax: BusinessTaxSettings
  pinHash?: string
  pinSalt?: string
  autoLockMinutes: number
  lastBackupAt?: string
}

export interface BusinessActivityLogEntry {
  id: string
  action: string
  entityType: 'system' | 'warehouse' | 'cashbox' | 'currency' | 'settings' | 'backup' | 'security' | 'inventory' | 'sales' | 'purchase' | 'party' | 'draft' | 'voucher' | 'closing'
  entityId?: string
  detail: string
  createdAt: string
}

export interface BusinessCategory {
  id: string
  name: string
  notes: string
  archived: boolean
  createdAt: string
}

export interface BusinessUnit {
  id: string
  name: string
  shortCode: string
  conversionFactor: number
  archived: boolean
  createdAt: string
}

export interface BusinessItemVariant {
  id: string
  label: string
  sku: string
  barcode: string
  priceAdjust: number
}

export interface BusinessItem {
  id: string
  code: string
  barcode: string
  name: string
  categoryId: string
  unitId: string
  description: string
  defaultCost: number
  prices: Record<BusinessPriceTierId, number>
  reorderPoint: number
  trackExpiry: boolean
  hasVariants: boolean
  variants: BusinessItemVariant[]
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface BusinessItemBatch {
  id: string
  batchNumber: string
  expiryDate: string
  qty: number
  unitCost: number
}

export interface BusinessStockBalance {
  id: string
  itemId: string
  variantId?: string
  warehouseId: string
  qtyOnHand: number
  qtyReserved: number
  avgCost: number
  batches: BusinessItemBatch[]
  updatedAt: string
}

export type BusinessStockMovementType =
  | 'opening'
  | 'purchase_in'
  | 'sale_out'
  | 'return_in'
  | 'return_out'
  | 'transfer_out'
  | 'transfer_in'
  | 'adjustment_in'
  | 'adjustment_out'

export interface BusinessStockMovement {
  id: string
  reference: string
  type: BusinessStockMovementType
  date: string
  itemId: string
  itemName: string
  variantId?: string
  warehouseId: string
  warehouseName: string
  relatedWarehouseId?: string
  qtyChange: number
  qtyBefore: number
  qtyAfter: number
  unitCost: number
  avgCostAfter: number
  totalCost: number
  batchNumber?: string
  expiryDate?: string
  note: string
  createdAt: string
}

export interface BusinessStockTransfer {
  id: string
  reference: string
  date: string
  fromWarehouseId: string
  fromWarehouseName: string
  toWarehouseId: string
  toWarehouseName: string
  itemId: string
  itemName: string
  variantId?: string
  qty: number
  unitCost: number
  note: string
  createdAt: string
}

export interface BusinessStocktakeLine {
  itemId: string
  itemName: string
  variantId?: string
  systemQty: number
  countedQty: number
  diffQty: number
  unitCost: number
  diffValue: number
}

export interface BusinessStocktake {
  id: string
  reference: string
  date: string
  warehouseId: string
  warehouseName: string
  status: 'posted'
  lines: BusinessStocktakeLine[]
  totalVarianceValue: number
  note: string
  createdAt: string
}

export type BusinessInvoiceKind = 'sale' | 'sale_return' | 'purchase' | 'purchase_return'
export type BusinessPaymentMethod = 'cash' | 'credit' | 'mixed'
export type BusinessPartyRole = 'customer' | 'supplier' | 'both'

export interface BusinessParty {
  id: string
  code: string
  name: string
  phone: string
  altPhone: string
  address: string
  role: BusinessPartyRole
  priceTierId: BusinessPriceTierId
  creditLimit: number
  openingBalance: number
  notes: string
  archived: boolean
  createdAt: string
  updatedAt: string
}

export type BusinessPartyLedgerKind =
  | 'opening'
  | 'sale'
  | 'sale_return'
  | 'purchase'
  | 'purchase_return'
  | 'receipt'
  | 'payment'
  | 'adjustment'

export interface BusinessPartyLedgerEntry {
  id: string
  reference: string
  date: string
  partyId: string
  partyName: string
  kind: BusinessPartyLedgerKind
  debit: number
  credit: number
  currency: string
  invoiceId?: string
  note: string
  createdAt: string
}

export interface BusinessSaleLine {
  itemId: string
  itemName: string
  code: string
  variantId?: string
  qty: number
  unitPrice: number
  unitCost: number
  discount: number
  lineTotal: number
  batchNumber?: string
  expiryDate?: string
}

export interface BusinessSaleInvoice {
  id: string
  number: string
  kind: BusinessInvoiceKind
  date: string
  time: string
  warehouseId: string
  warehouseName: string
  cashboxId?: string
  cashboxName?: string
  partyId?: string
  customerName: string
  customerPhone: string
  priceTierId: BusinessPriceTierId
  currency: string
  exchangeRateToBase: number
  paymentMethod: BusinessPaymentMethod
  subtotal: number
  discount: number
  taxRate: number
  taxAmount: number
  taxInclusive: boolean
  total: number
  paidAmount: number
  remainingAmount: number
  cogsTotal: number
  grossProfit: number
  status: 'posted' | 'returned'
  relatedInvoiceId?: string
  note: string
  lines: BusinessSaleLine[]
  createdAt: string
}

export type BusinessVoucherKind = 'receipt' | 'payment' | 'income' | 'expense' | 'transfer' | 'closing_adjustment'

export interface BusinessCashMovement {
  id: string
  reference: string
  date: string
  cashboxId: string
  cashboxName: string
  direction: 'in' | 'out'
  category: string
  amount: number
  currency: string
  invoiceId?: string
  partyId?: string
  relatedCashboxId?: string
  voucherKind?: BusinessVoucherKind
  note: string
  createdAt: string
}

export interface BusinessCashClosing {
  id: string
  reference: string
  date: string
  time: string
  cashboxId: string
  cashboxName: string
  currency: string
  expectedAmount: number
  countedAmount: number
  variance: number
  status: 'balanced' | 'overage' | 'shortage'
  adjustmentPosted: boolean
  adjustmentMovementId?: string
  note: string
  createdAt: string
}

export interface BusinessDraftLine {
  itemId: string
  qty: number
  unitPrice: number
  discount: number
}

export interface BusinessDraft {
  id: string
  label: string
  warehouseId: string
  cashboxId: string
  customerName: string
  customerPhone: string
  priceTierId: BusinessPriceTierId
  paymentMethod: BusinessPaymentMethod
  discount: number
  note: string
  lines: BusinessDraftLine[]
  createdAt: string
}

export interface BusinessVaultData {
  version: 1
  accountType: 'business'
  profile: BusinessProfile
  settings: BusinessSettings
  warehouses: BusinessWarehouse[]
  cashboxes: BusinessCashbox[]
  currencies: BusinessCurrencyRate[]
  priceTiers: BusinessPriceTier[]
  categories: BusinessCategory[]
  units: BusinessUnit[]
  items: BusinessItem[]
  stockBalances: BusinessStockBalance[]
  stockMovements: BusinessStockMovement[]
  transfers: BusinessStockTransfer[]
  stocktakes: BusinessStocktake[]
  invoices: BusinessSaleInvoice[]
  drafts: BusinessDraft[]
  cashMovements: BusinessCashMovement[]
  parties: BusinessParty[]
  partyLedgerEntries: BusinessPartyLedgerEntry[]
  // Reserved normalized collections for Phases 5–8 (strictly isolated from Personal vaults)
  cashClosings: BusinessCashClosing[]
  notifications: unknown[]
  activityLog: BusinessActivityLogEntry[]
  createdAt: string
  updatedAt: string
}

export interface BusinessAccountSession {
  accountId: string
  accountType: 'business'
  displayName: string
  username: string
  key: CryptoKey
  account: AccountRecord
  data: BusinessVaultData
}

export interface BusinessBackupPayload {
  format: 'sand-backup'
  version: 2
  accountType: 'business'
  createdAt: string
  username: string
  displayName: string
  integrityHash?: string
  account: Omit<AccountRecord, 'usernameTag'>
  data: BusinessVaultData
}

export interface BusinessWizardWarehouseInput {
  name: string
  location: string
  isDefault: boolean
}

export interface BusinessWizardCashboxInput {
  name: string
  type: BusinessCashboxType
  currency: string
  openingBalance: number
  isDefault: boolean
}

export interface BusinessWizardInput {
  facilityName: string
  logoDataUrl?: string
  activityType: BusinessActivityType
  activityCustomLabel?: string
  ownerName: string
  phone: string
  altPhone?: string
  email?: string
  city: string
  region?: string
  address: string
  baseCurrency: string
  multiCurrencyEnabled: boolean
  extraCurrencies: BusinessCurrencyRate[]
  warehouses: BusinessWizardWarehouseInput[]
  cashboxes: BusinessWizardCashboxInput[]
  priceTiers: BusinessPriceTier[]
  invoice: BusinessInvoiceSettings
  tax: BusinessTaxSettings
  creditPolicy?: BusinessCreditPolicy
  accentTheme?: AppAccentTheme
  theme?: ThemeMode
  username: string
  password: string
  pin?: string
}

function safeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes)
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function activityLabelForType(type: BusinessActivityType, custom?: string) {
  if (type === 'other' && custom?.trim()) return custom.trim()
  return BUSINESS_ACTIVITY_OPTIONS.find((item) => item.id === type)?.label ?? 'نشاط تجاري'
}

export function createEmptyBusinessVault(
  input: BusinessWizardInput,
  normalizedUsername: string,
  pinCredentials?: { hash: string; salt: string },
): BusinessVaultData {
  const now = new Date().toISOString()
  const baseCurrency = input.baseCurrency || 'YER'
  const warehouses: BusinessWarehouse[] = (input.warehouses.length > 0 ? input.warehouses : [{ name: 'المستودع الرئيسي', location: input.city || '', isDefault: true }]).map((item, idx) => ({
    id: safeId(),
    code: `WH-${String(idx + 1).padStart(2, '0')}`,
    name: item.name.trim() || `مستودع ${idx + 1}`,
    location: item.location.trim(),
    notes: '',
    isDefault: item.isDefault || idx === 0,
    archived: false,
    createdAt: now,
    updatedAt: now,
  }))
  if (!warehouses.some((w) => w.isDefault) && warehouses[0]) warehouses[0].isDefault = true

  const cashboxes: BusinessCashbox[] = (input.cashboxes.length > 0
    ? input.cashboxes
    : [{ name: 'الصندوق الرئيسي', type: 'cash' as const, currency: baseCurrency, openingBalance: 0, isDefault: true }]
  ).map((item, idx) => {
    const curr = item.currency || baseCurrency
    const opening = Number.isFinite(item.openingBalance) ? Math.max(0, Math.round(item.openingBalance * 100) / 100) : 0
    return {
      id: safeId(),
      name: item.name.trim() || `صندوق ${idx + 1}`,
      type: item.type,
      currency: curr,
      currencies: input.multiCurrencyEnabled
        ? Array.from(new Set([curr, baseCurrency, ...input.extraCurrencies.map((c) => c.code)]))
        : [curr],
      openingBalances: { [curr]: opening },
      isDefault: item.isDefault || idx === 0,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
  })
  if (!cashboxes.some((c) => c.isDefault) && cashboxes[0]) cashboxes[0].isDefault = true

  const uniqueCurrencies = new Map<string, BusinessCurrencyRate>()
  uniqueCurrencies.set(baseCurrency, { code: baseCurrency, name: baseCurrency, rateToBase: 1 })
  if (input.multiCurrencyEnabled) {
    for (const rate of input.extraCurrencies) {
      const code = rate.code.trim().toUpperCase()
      if (!code || code === baseCurrency || !Number.isFinite(rate.rateToBase) || rate.rateToBase <= 0) continue
      uniqueCurrencies.set(code, { code, name: rate.name.trim() || code, rateToBase: rate.rateToBase })
    }
  }

  const normalizedTiers: BusinessPriceTier[] = input.priceTiers.length === 3
    ? input.priceTiers.map((tier) => ({ ...tier }))
    : [
        { id: 'retail', label: 'سعر التجزئة', enabled: true, isDefault: true },
        { id: 'semi_wholesale', label: 'سعر نصف الجملة', enabled: true, isDefault: false },
        { id: 'wholesale', label: 'سعر الجملة', enabled: true, isDefault: false },
      ]
  if (!normalizedTiers.some((t) => t.enabled)) normalizedTiers[0].enabled = true
  if (!normalizedTiers.some((t) => t.enabled && t.isDefault)) {
    const firstEnabled = normalizedTiers.find((t) => t.enabled) ?? normalizedTiers[0]
    normalizedTiers.forEach((t) => { t.isDefault = t.id === firstEnabled.id })
  }

  return {
    version: 1,
    accountType: 'business',
    profile: {
      facilityName: input.facilityName.trim(),
      activityType: input.activityType,
      activityLabel: activityLabelForType(input.activityType, input.activityCustomLabel),
      ownerName: input.ownerName.trim() || input.facilityName.trim(),
      username: normalizedUsername,
      phone: input.phone.trim(),
      altPhone: (input.altPhone ?? '').trim(),
      email: (input.email ?? '').trim(),
      city: input.city.trim(),
      region: (input.region ?? '').trim(),
      address: input.address.trim(),
      logoDataUrl: input.logoDataUrl,
    },
    settings: {
      baseCurrency,
      multiCurrencyEnabled: input.multiCurrencyEnabled,
      numberFormat: 'latin',
      dateFormat: 'latin',
      theme: input.theme ?? 'light',
      themePreference: input.theme ?? 'light',
      accentTheme: input.accentTheme ?? 'rose',
      creditPolicy: input.creditPolicy ?? 'warn_override',
      allowNegativeStock: false,
      costingMethod: 'weighted_average_per_warehouse',
      invoice: {
        prefix: /^[A-Za-z0-9]{1,8}$/.test(input.invoice.prefix.trim()) ? input.invoice.prefix.trim().toUpperCase() : 'INV',
        nextNumber: Math.max(1, Math.floor(input.invoice.nextNumber || 1)),
        paperSize: input.invoice.paperSize || '80mm',
        headerNote: input.invoice.headerNote.trim(),
        footerNote: input.invoice.footerNote.trim(),
        showLogo: input.invoice.showLogo !== false,
        showTax: Boolean(input.tax.enabled && input.invoice.showTax),
        showPhone: input.invoice.showPhone !== false,
        showAddress: input.invoice.showAddress !== false,
      },
      tax: {
        enabled: Boolean(input.tax.enabled),
        defaultRate: input.tax.enabled ? Math.max(0, Math.min(100, Number(input.tax.defaultRate) || 0)) : 0,
        inclusive: Boolean(input.tax.inclusive),
        taxNumber: input.tax.taxNumber.trim(),
      },
      pinHash: pinCredentials?.hash,
      pinSalt: pinCredentials?.salt,
      autoLockMinutes: 0,
    },
    warehouses,
    cashboxes,
    currencies: Array.from(uniqueCurrencies.values()),
    priceTiers: normalizedTiers,
    categories: [],
    units: [],
    items: [],
    stockBalances: [],
    stockMovements: [],
    parties: [],
    partyLedgerEntries: [],
    invoices: [],
    drafts: [],
    cashMovements: [],
    cashClosings: [],
    stocktakes: [],
    transfers: [],
    notifications: [],
    activityLog: [
      {
        id: safeId(),
        action: 'تأسيس النشاط التجاري',
        entityType: 'system',
        detail: `تم إنشاء منشأة «${input.facilityName.trim()}» بعدد ${warehouses.length} مستودع و${cashboxes.length} صندوق بعملة أساسية ${baseCurrency}.`,
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  }
}

export function isBusinessVaultData(value: unknown): value is BusinessVaultData {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<BusinessVaultData>
  return (
    candidate.version === 1 &&
    candidate.accountType === 'business' &&
    !!candidate.profile &&
    typeof candidate.profile.facilityName === 'string' &&
    typeof candidate.profile.username === 'string' &&
    !!candidate.settings &&
    typeof candidate.settings.baseCurrency === 'string' &&
    Array.isArray(candidate.warehouses) &&
    Array.isArray(candidate.cashboxes) &&
    Array.isArray(candidate.currencies) &&
    Array.isArray(candidate.priceTiers)
  )
}

export function normalizeBusinessVaultData(value: BusinessVaultData): BusinessVaultData {
  const now = new Date().toISOString()
  return {
    ...value,
    version: 1,
    accountType: 'business',
    settings: {
      ...value.settings,
      allowNegativeStock: false,
      costingMethod: 'weighted_average_per_warehouse',
      creditPolicy: value.settings.creditPolicy === 'block' ? 'block' : 'warn_override',
      autoLockMinutes: Number.isFinite(value.settings.autoLockMinutes) ? value.settings.autoLockMinutes : 0,
    },
    categories: Array.isArray(value.categories) ? value.categories : [],
    units: Array.isArray(value.units) ? value.units : [],
    items: Array.isArray(value.items) ? value.items : [],
    stockBalances: Array.isArray(value.stockBalances) ? value.stockBalances : [],
    stockMovements: Array.isArray(value.stockMovements) ? value.stockMovements : [],
    parties: Array.isArray(value.parties) ? value.parties : [],
    partyLedgerEntries: Array.isArray(value.partyLedgerEntries) ? value.partyLedgerEntries : [],
    invoices: Array.isArray(value.invoices) ? value.invoices : [],
    drafts: Array.isArray(value.drafts) ? value.drafts : [],
    cashMovements: Array.isArray(value.cashMovements) ? value.cashMovements : [],
    cashClosings: Array.isArray(value.cashClosings) ? value.cashClosings : [],
    stocktakes: Array.isArray(value.stocktakes) ? value.stocktakes : [],
    transfers: Array.isArray(value.transfers) ? value.transfers : [],
    notifications: Array.isArray(value.notifications) ? value.notifications : [],
    activityLog: Array.isArray(value.activityLog) ? value.activityLog : [],
    createdAt: value.createdAt || now,
    updatedAt: value.updatedAt || now,
  }
}

export function createBusinessActivity(
  action: string,
  entityType: BusinessActivityLogEntry['entityType'],
  detail: string,
  entityId?: string,
): BusinessActivityLogEntry {
  return {
    id: safeId(),
    action,
    entityType,
    entityId,
    detail,
    createdAt: new Date().toISOString(),
  }
}
