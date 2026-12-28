'use client'

import { useCallback, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Camera,
  Check,
  ChevronLeft,
  CloudUpload,
  Coins,
  Download,
  Info,
  Landmark,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Mic,
  Moon,
  Package,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Sun,
  Trash2,
  Truck,
  Upload,
  UserRound,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { saveBlobWithPicker } from '@/lib/sind/accounts'
import {
  changeBusinessAccountPassword,
  createBusinessBackupFile,
  persistBusinessVault,
  readBusinessBackupFile,
  restoreBusinessBackupIntoSession,
  type AnyAccountSession,
} from '@/lib/sind/business-accounts'
import { sanadLogoForTheme } from '@/lib/sind/branding'
import {
  BUSINESS_ACTIVITY_OPTIONS,
  activityLabelForType,
  createBusinessActivity,
  type BusinessAccountSession,
  type BusinessActivityType,
  type BusinessCashbox,
  type BusinessCashboxType,
  type BusinessCreditPolicy,
  type BusinessVaultData,
  type BusinessWarehouse,
} from '@/lib/sind/business-types'
import { localToday } from '@/lib/sind/browser'
import { formatDate, formatMoney, newId, roundMoney } from '@/lib/sind/calculations'
import { normalizeAppTheme } from '@/lib/sind/colors'
import { CURRENCY_OPTIONS } from '@/lib/sind/types'
import { getInventoryValuation } from '@/lib/sind/business-inventory'
import { getAllPartiesTotals, upsertBusinessParty } from '@/lib/sind/business-parties'
import { getExecutiveBusinessSnapshot, getProfitAndLossReport } from '@/lib/sind/business-reports'
import { getCashboxLiveBalance, getSalesSummary } from '@/lib/sind/business-sales'
import { buildBusinessAlerts } from '@/lib/sind/business-search'
import { applyGeneralVoucher } from '@/lib/sind/business-vouchers'
import { AccountSwitcherModal } from '../account-switcher-modal'
import {
  DuoAccounts,
  DuoBackup,
  DuoBell,
  DuoBot,
  DuoCategories,
  DuoExpense,
  DuoIncome,
  DuoInvoices,
  DuoNewInvoice,
  DuoPalette,
  DuoPeople,
  DuoPrinter,
  DuoRates,
  DuoReports,
  DuoSecurity,
  DuoSettings,
  DuoStatement,
  DuoWallets,
} from '../duotone-icons'
import {
  ThemePickerModal,
  type OfficialAppTheme,
  type ThemePreference,
} from '../theme-picker-modal'
import { VoiceEntryModal, type ConfirmedVoiceEntryPayload } from '../voice-entry-modal'
import { BusinessAssistantPanel } from './business-assistant-panel'
import { BusinessSectionHero } from './business-section-hero'
import { BusinessWizard } from './business-wizard'
import { InventoryPanel } from './inventory-panel'
import { PartiesPanel } from './parties-panel'
import { PurchasesPanel } from './purchases-panel'
import { ReportsPanel, type ReportDetail } from './reports-panel'
import { SalesPanel } from './sales-panel'
import { SearchAlertsPanel } from './search-alerts-panel'
import { VouchersPanel } from './vouchers-panel'
import { BrandMark, Button, Field, Modal, Toast } from '../ui'

type BusinessView = 'overview' | 'services' | 'reports' | 'assistant' | 'profile' | 'sales' | 'purchases' | 'parties' | 'inventory' | 'vouchers' | 'search' | 'warehouses' | 'cashboxes' | 'currencies' | 'settings'
type SettingsSection = 'hub' | 'facility' | 'backup' | 'security' | 'activity' | 'about'

const CASHBOX_LABELS: Record<BusinessCashboxType, string> = {
  cash: 'صندوق نقدي',
  safe: 'خزينة رئيسية',
  bank: 'حساب بنكي',
  wallet: 'محفظة إلكترونية',
}

export function BusinessApp({
  initialSession,
  onSwitchSession,
  onLock,
}: {
  initialSession: BusinessAccountSession
  onSwitchSession: (session: AnyAccountSession) => void | Promise<void>
  onLock: () => void | Promise<void>
}) {
  const [session, setSession] = useState<BusinessAccountSession>(initialSession)
  const sessionRef = useRef<BusinessAccountSession>(initialSession)
  const queueRef = useRef<Promise<void>>(Promise.resolve())

  const [view, setView] = useState<BusinessView>('overview')
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('hub')
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [switcherTab, setSwitcherTab] = useState<'manage' | 'switch-personal' | 'switch-business' | 'create-personal'>('manage')
  const [wizardOpen, setWizardOpen] = useState(false)
  const [voiceModalOpen, setVoiceModalOpen] = useState(false)
  const [quickMenuOpen, setQuickMenuOpen] = useState(false)
  const [partiesRoleFilter, setPartiesRoleFilter] = useState<'all' | 'customer' | 'supplier'>('all')
  const [partiesMountKey, setPartiesMountKey] = useState(0)
  const [reportsInitialDetail, setReportsInitialDetail] = useState<ReportDetail>('hub')
  const [reportsMountKey, setReportsMountKey] = useState(0)
  const [salesPrefill, setSalesPrefill] = useState<{ customerName?: string; note?: string } | null>(null)
  const [salesMountKey, setSalesMountKey] = useState(0)
  const [purchasesPrefill, setPurchasesPrefill] = useState<{ supplierName?: string; note?: string } | null>(null)
  const [purchasesMountKey, setPurchasesMountKey] = useState(0)
  const logoInputRef = useRef<HTMLInputElement | null>(null)

  // Warehouse modal state
  const [warehouseModalOpen, setWarehouseModalOpen] = useState(false)
  const [editingWarehouseId, setEditingWarehouseId] = useState<string | null>(null)
  const [whName, setWhName] = useState('')
  const [whLocation, setWhLocation] = useState('')
  const [whNotes, setWhNotes] = useState('')
  const [whDefault, setWhDefault] = useState(false)

  // Cashbox modal state
  const [cashboxModalOpen, setCashboxModalOpen] = useState(false)
  const [editingCashboxId, setEditingCashboxId] = useState<string | null>(null)
  const [cbName, setCbName] = useState('')
  const [cbType, setCbType] = useState<BusinessCashboxType>('cash')
  const [cbCurrency, setCbCurrency] = useState(initialSession.data.settings.baseCurrency)
  const [cbOpening, setCbOpening] = useState('0')
  const [cbDefault, setCbDefault] = useState(false)

  // Currencies state
  const [newCurrCode, setNewCurrCode] = useState('SAR')
  const [newCurrRate, setNewCurrRate] = useState('1')

  // Settings / Backup state
  const [backupPassword, setBackupPassword] = useState('')
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [restorePassword, setRestorePassword] = useState('')
  const [currentPwd, setCurrentPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [busy, setBusy] = useState(false)

  const commit = useCallback(async (mutate: (draft: BusinessVaultData) => void) => {
    const task = queueRef.current.then(async () => {
      const current = sessionRef.current
      const nextData = structuredClone(current.data) as BusinessVaultData
      mutate(nextData)
      nextData.updatedAt = new Date().toISOString()
      await persistBusinessVault(current.accountId, current.key, nextData)
      const nextSession: BusinessAccountSession = {
        ...current,
        data: nextData,
        displayName: nextData.profile.facilityName,
        username: nextData.profile.username,
      }
      sessionRef.current = nextSession
      setSession(nextSession)
    })
    queueRef.current = task.then(() => undefined, () => undefined)
    return task
  }, [])

  const { data } = session
  const activeTheme = normalizeAppTheme(data.settings.accentTheme)
  const activeThemePref: ThemePreference = data.settings.themePreference ?? data.settings.theme
  const isDark = data.settings.theme === 'dark'
  const todayIso = localToday()

  const activeWarehouses = useMemo(() => data.warehouses.filter((w) => !w.archived), [data.warehouses])
  const activeCashboxes = useMemo(() => data.cashboxes.filter((c) => !c.archived), [data.cashboxes])
  const enabledTiers = useMemo(() => data.priceTiers.filter((t) => t.enabled), [data.priceTiers])
  const inventoryValuation = useMemo(() => getInventoryValuation(data), [data])
  const todaySalesSummary = useMemo(() => getSalesSummary(data, todayIso, todayIso), [data, todayIso])
  const todayPnl = useMemo(() => getProfitAndLossReport(data, todayIso, todayIso), [data, todayIso])
  const execSnapshot = useMemo(() => getExecutiveBusinessSnapshot(data), [data])
  const partiesTotals = useMemo(() => getAllPartiesTotals(data), [data])
  const smartAlerts = useMemo(() => buildBusinessAlerts(data), [data])

  const openingTotalsByCurrency = useMemo(() => {
    const map = new Map<string, number>()
    for (const box of activeCashboxes) {
      const currencies = new Set([...Object.keys(box.openingBalances ?? {}), box.currency])
      for (const curr of currencies) {
        const live = getCashboxLiveBalance(data, box.id, curr)
        map.set(curr, roundMoney((map.get(curr) ?? 0) + live))
      }
    }
    return Array.from(map.entries()).map(([currency, total]) => ({ currency, total }))
  }, [activeCashboxes, data])

  const lastBackupDays = useMemo(() => {
    if (!data.settings.lastBackupAt) return null
    const ms = Date.parse(data.settings.lastBackupAt)
    if (!Number.isFinite(ms)) return null
    return Math.floor((Date.now() - ms) / 86_400_000)
  }, [data.settings.lastBackupAt])

  function openSwitcher(tab: 'manage' | 'switch-personal' | 'switch-business' | 'create-personal' = 'manage') {
    setSwitcherTab(tab)
    setSwitcherOpen(true)
  }

  function openSettingsSection(section: SettingsSection = 'hub') {
    setSettingsSection(section)
    setView('settings')
  }

  function openPartiesWithRole(role: 'all' | 'customer' | 'supplier') {
    setPartiesRoleFilter(role)
    setPartiesMountKey((k) => k + 1)
    setView('parties')
  }

  function openReportsDetail(detail: ReportDetail) {
    setReportsInitialDetail(detail)
    setReportsMountKey((k) => k + 1)
    setView('reports')
  }

  async function toggleLightDark() {
    const next = isDark ? 'light' : 'dark'
    await commit((draft) => {
      draft.settings.theme = next
      draft.settings.themePreference = next
    })
    setToast(next === 'dark' ? 'تم تفعيل الوضع الليلي.' : 'تم تفعيل الوضع النهاري.')
  }

  async function applyAppAppearance(nextMode: ThemePreference, nextTheme: OfficialAppTheme) {
    const resolved =
      nextMode === 'auto'
        ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : nextMode
    await commit((draft) => {
      draft.settings.themePreference = nextMode
      draft.settings.theme = resolved
      draft.settings.accentTheme = nextTheme
    })
    const themeLabel = nextTheme === 'navy' ? 'الكحلي الملكي' : 'الأحمر القرمزي'
    const modeLabel = nextMode === 'auto' ? 'تلقائي' : nextMode === 'dark' ? 'ليلي' : 'نهاري'
    setToast(`تم تطبيق ${themeLabel} · الوضع ${modeLabel}`)
  }

  function openNewWarehouse() {
    setEditingWarehouseId(null)
    setWhName('')
    setWhLocation('')
    setWhNotes('')
    setWhDefault(false)
    setWarehouseModalOpen(true)
  }

  function openEditWarehouse(wh: BusinessWarehouse) {
    setEditingWarehouseId(wh.id)
    setWhName(wh.name)
    setWhLocation(wh.location)
    setWhNotes(wh.notes)
    setWhDefault(wh.isDefault)
    setWarehouseModalOpen(true)
  }

  async function saveWarehouse() {
    if (whName.trim().length < 2) {
      setToast('أدخل اسم المستودع (حرفان على الأقل).')
      return
    }
    const now = new Date().toISOString()
    await commit((draft) => {
      if (whDefault) {
        draft.warehouses.forEach((w) => { w.isDefault = false })
      }
      if (editingWarehouseId) {
        const target = draft.warehouses.find((w) => w.id === editingWarehouseId)
        if (!target) return
        target.name = whName.trim()
        target.location = whLocation.trim()
        target.notes = whNotes.trim()
        if (whDefault) target.isDefault = true
        target.updatedAt = now
        draft.activityLog.unshift(createBusinessActivity('تحديث مستودع', 'warehouse', `تم تعديل المستودع: ${target.name}`, target.id))
      } else {
        const created: BusinessWarehouse = {
          id: newId(),
          code: `WH-${String(draft.warehouses.length + 1).padStart(2, '0')}`,
          name: whName.trim(),
          location: whLocation.trim(),
          notes: whNotes.trim(),
          isDefault: whDefault || !draft.warehouses.some((w) => !w.archived),
          archived: false,
          createdAt: now,
          updatedAt: now,
        }
        draft.warehouses.push(created)
        draft.activityLog.unshift(createBusinessActivity('إضافة مستودع', 'warehouse', `تم إنشاء المستودع: ${created.name}`, created.id))
      }
      draft.activityLog = draft.activityLog.slice(0, 300)
    })
    setWarehouseModalOpen(false)
    setToast(editingWarehouseId ? 'تم تحديث المستودع.' : 'تمت إضافة المستودع بنجاح.')
  }

  async function toggleArchiveWarehouse(id: string) {
    await commit((draft) => {
      const target = draft.warehouses.find((w) => w.id === id)
      if (!target) return
      if (!target.archived && draft.warehouses.filter((w) => !w.archived).length <= 1) {
        throw new Error('يجب الإبقاء على مستودع نشط واحد على الأقل.')
      }
      target.archived = !target.archived
      target.updatedAt = new Date().toISOString()
      if (target.archived && target.isDefault) {
        target.isDefault = false
        const nextActive = draft.warehouses.find((w) => !w.archived)
        if (nextActive) nextActive.isDefault = true
      }
      draft.activityLog.unshift(
        createBusinessActivity(
          target.archived ? 'أرشفة مستودع' : 'استعادة مستودع',
          'warehouse',
          target.name,
          target.id,
        ),
      )
    }).catch((err) => setToast(err instanceof Error ? err.message : 'تعذر تعديل حالة المستودع.'))
  }

  function openNewCashbox() {
    setEditingCashboxId(null)
    setCbName('')
    setCbType('cash')
    setCbCurrency(data.settings.baseCurrency)
    setCbOpening('0')
    setCbDefault(false)
    setCashboxModalOpen(true)
  }

  function openEditCashbox(box: BusinessCashbox) {
    setEditingCashboxId(box.id)
    setCbName(box.name)
    setCbType(box.type)
    setCbCurrency(box.currency)
    setCbOpening(String(box.openingBalances?.[box.currency] ?? 0))
    setCbDefault(box.isDefault)
    setCashboxModalOpen(true)
  }

  async function saveCashbox() {
    if (cbName.trim().length < 2) {
      setToast('أدخل اسم الصندوق (حرفان على الأقل).')
      return
    }
    const openingVal = Math.max(0, roundMoney(Number(cbOpening) || 0))
    const now = new Date().toISOString()
    await commit((draft) => {
      if (cbDefault) draft.cashboxes.forEach((c) => { c.isDefault = false })
      if (editingCashboxId) {
        const target = draft.cashboxes.find((c) => c.id === editingCashboxId)
        if (!target) return
        target.name = cbName.trim()
        target.type = cbType
        target.currency = cbCurrency
        if (!target.currencies.includes(cbCurrency)) target.currencies.push(cbCurrency)
        target.openingBalances = { ...target.openingBalances, [cbCurrency]: openingVal }
        if (cbDefault) target.isDefault = true
        target.updatedAt = now
        draft.activityLog.unshift(createBusinessActivity('تحديث صندوق', 'cashbox', `تم تعديل ${target.name}`, target.id))
      } else {
        const created: BusinessCashbox = {
          id: newId(),
          name: cbName.trim(),
          type: cbType,
          currency: cbCurrency,
          currencies: [cbCurrency],
          openingBalances: { [cbCurrency]: openingVal },
          isDefault: cbDefault || !draft.cashboxes.some((c) => !c.archived),
          archived: false,
          createdAt: now,
          updatedAt: now,
        }
        draft.cashboxes.push(created)
        draft.activityLog.unshift(createBusinessActivity('إضافة صندوق', 'cashbox', `تم إنشاء ${created.name} برصيد افتتاحي ${openingVal} ${cbCurrency}`, created.id))
      }
      draft.activityLog = draft.activityLog.slice(0, 300)
    })
    setCashboxModalOpen(false)
    setToast(editingCashboxId ? 'تم تحديث الصندوق.' : 'تمت إضافة الصندوق بنجاح.')
  }

  async function toggleArchiveCashbox(id: string) {
    await commit((draft) => {
      const target = draft.cashboxes.find((c) => c.id === id)
      if (!target) return
      if (!target.archived && draft.cashboxes.filter((c) => !c.archived).length <= 1) {
        throw new Error('يجب الإبقاء على صندوق نشط واحد على الأقل.')
      }
      target.archived = !target.archived
      target.updatedAt = new Date().toISOString()
      if (target.archived && target.isDefault) {
        target.isDefault = false
        const nextActive = draft.cashboxes.find((c) => !c.archived)
        if (nextActive) nextActive.isDefault = true
      }
      draft.activityLog.unshift(
        createBusinessActivity(
          target.archived ? 'أرشفة صندوق' : 'استعادة صندوق',
          'cashbox',
          target.name,
          target.id,
        ),
      )
    }).catch((err) => setToast(err instanceof Error ? err.message : 'تعذر تعديل حالة الصندوق.'))
  }

  async function addCurrencyRate() {
    if (newCurrCode === data.settings.baseCurrency) {
      setToast('هذه هي العملة الأساسية بالفعل.')
      return
    }
    const rate = Number(newCurrRate)
    if (!Number.isFinite(rate) || rate <= 0) {
      setToast('أدخل سعر صرف موجباً صحيحاً.')
      return
    }
    const meta = CURRENCY_OPTIONS.find((c) => c.code === newCurrCode)
    await commit((draft) => {
      draft.settings.multiCurrencyEnabled = true
      draft.currencies = [
        ...draft.currencies.filter((c) => c.code !== newCurrCode),
        { code: newCurrCode, name: meta?.name ?? newCurrCode, rateToBase: rate },
      ]
      draft.activityLog.unshift(
        createBusinessActivity('تحديث عملة وسعر صرف', 'currency', `1 ${newCurrCode} = ${rate} ${draft.settings.baseCurrency}`),
      )
    })
    setToast(`تم اعتماد سعر صرف ${newCurrCode}.`)
  }

  async function handleExportBackup() {
    if (backupPassword.length < 8) {
      setToast('كلمة مرور النسخة يجب ألا تقل عن 8 أحرف.')
      return
    }
    setBusy(true)
    try {
      const blob = await createBusinessBackupFile(sessionRef.current, backupPassword)
      const safeName = sessionRef.current.username.replace(/[^a-zA-Z0-9._-]/g, '-') || 'business'
      const filename = `sanad-business-${safeName}-${new Date().toISOString().slice(0, 10)}.sind`
      const result = await saveBlobWithPicker(blob, filename)
      if (result === 'cancelled') {
        setToast('تم إلغاء حفظ النسخة الاحتياطية.')
        return
      }
      await commit((draft) => {
        draft.settings.lastBackupAt = new Date().toISOString()
        draft.activityLog.unshift(createBusinessActivity('تصدير نسخة احتياطية تجارية', 'backup', filename))
      })
      setBackupPassword('')
      setToast('تم حفظ النسخة الاحتياطية التجارية المشفّرة بنجاح.')
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.')
    } finally {
      setBusy(false)
    }
  }

  async function handleRestoreBackup() {
    if (!restoreFile) {
      setToast('اختر ملف النسخة الاحتياطية أولاً.')
      return
    }
    if (restorePassword.length < 8) {
      setToast('أدخل كلمة مرور النسخة (8 أحرف على الأقل).')
      return
    }
    setBusy(true)
    try {
      const payload = await readBusinessBackupFile(restoreFile, restorePassword)
      const nextSession = await restoreBusinessBackupIntoSession(payload, sessionRef.current)
      sessionRef.current = nextSession
      setSession(nextSession)
      setRestoreFile(null)
      setRestorePassword('')
      setToast('تمت استعادة النسخة التجارية بنجاح بعد التحقق من النوع والبصمة.')
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية.')
    } finally {
      setBusy(false)
    }
  }

  async function handleChangePassword() {
    if (!currentPwd || newPwd.length < 8) {
      setToast('أدخل كلمة المرور الحالية وكلمة مرور جديدة من 8 أحرف على الأقل.')
      return
    }
    setBusy(true)
    try {
      const updated = await changeBusinessAccountPassword(sessionRef.current, currentPwd, newPwd)
      sessionRef.current = updated
      setSession(updated)
      setCurrentPwd('')
      setNewPwd('')
      setToast('تم تغيير كلمة مرور النشاط التجاري وإعادة تشفير الخزنة بنجاح.')
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور.')
    } finally {
      setBusy(false)
    }
  }

  function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1_200_000) {
      setToast('حجم الصورة كبير. اختر صورة أصغر من 1.2 ميجابايت.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!dataUrl) return
      void commit((draft) => {
        draft.profile.logoDataUrl = dataUrl
      }).then(() => setToast('تم تحديث شعار المنشأة بنجاح.'))
    }
    reader.readAsDataURL(file)
  }

  if (wizardOpen) {
    return (
      <BusinessWizard
        theme={data.settings.theme}
        accentTheme={activeTheme}
        onCancel={() => setWizardOpen(false)}
        onCreated={async (nextSession) => {
          setWizardOpen(false)
          await onSwitchSession(nextSession)
        }}
      />
    )
  }

  const navItems: { id: BusinessView; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'services', label: 'الخدمات', icon: Briefcase },
    { id: 'sales', label: 'نقطة البيع', icon: ShoppingCart },
    { id: 'purchases', label: 'المشتريات', icon: ShoppingBag },
    { id: 'parties', label: 'العملاء والموردين', icon: Users },
    { id: 'inventory', label: 'المخزون', icon: Package },
    { id: 'vouchers', label: 'السندات والخزنة', icon: ReceiptText },
    { id: 'reports', label: 'التقارير والفواتير', icon: BarChart3 },
    { id: 'assistant', label: 'المساعد الذكي', icon: Bot },
    { id: 'search', label: 'البحث والتنبيهات', icon: Search },
    { id: 'warehouses', label: 'المستودعات', icon: Warehouse },
    { id: 'cashboxes', label: 'الصناديق', icon: Landmark },
    { id: 'currencies', label: 'العملات', icon: Coins },
    { id: 'profile', label: 'الملف الشخصي', icon: UserRound },
    { id: 'settings', label: 'الإعدادات', icon: Settings },
  ]

  const currentTitle = navItems.find((item) => item.id === view)?.label ?? 'الرئيسية'

  return (
    <div
      className={`app-shell ${isDark ? 'theme-dark' : ''}`}
      data-accent={activeTheme}
      dir="rtl"
    >
      {/* Desktop Sidebar — matches original SANAD sidebar */}
      <aside className="sidebar" aria-label="التنقل التجاري">
        <div className="sidebar-top">
          <button
            className="brand-lockup sidebar-brand"
            type="button"
            onClick={() => setView('overview')}
            aria-label="سند التجاري"
          >
            <BrandMark />
            <span className="brand-name">سند</span>
          </button>
        </div>

        <div className="sidebar-account">
          <div className="profile-avatar" style={{ overflow: 'hidden' }}>
            {data.profile.logoDataUrl ? (
              <img src={data.profile.logoDataUrl} alt={data.profile.facilityName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              data.profile.facilityName.trim().slice(0, 1) || 'س'
            )}
          </div>
          <div className="sidebar-account-copy">
            <strong>{data.profile.facilityName}</strong>
            <span dir="auto">تجاري · @{data.profile.username}</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-group">
            <span className="nav-group-label">النظام التجاري</span>
            {navItems.map((item) => {
              const Icon = item.icon
              const active = view === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`nav-item ${active ? 'nav-item-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="nav-item-icon"><Icon size={18} /></span>
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>
        </nav>

        <div className="sidebar-bottom">
          <div className="offline-chip" title="خزنة تجارية محلية مشفّرة">
            <ShieldCheck size={15} />
            <span>خزنة تجارية مشفّرة</span>
          </div>
          <button className="nav-item" type="button" onClick={() => openSwitcher('switch-personal')}>
            <span className="nav-item-icon"><ArrowLeftRight size={18} /></span>
            <span>تبديل الحسابات (شخصي / تجاري)</span>
          </button>
          <button className="nav-item logout-item" type="button" onClick={() => void onLock()}>
            <span className="nav-item-icon"><LogOut size={18} /></span>
            <span>قفل الحساب</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="workspace" style={{ minWidth: 0, maxWidth: '100%', overflowX: 'clip', display: 'flex', flexDirection: 'column', paddingBottom: 88 }}>

        {/* Desktop Topbar — matches original SANAD topbar */}
        <header className="topbar topbar-desktop-only">
          <div className="topbar-title">
            <span className="eyebrow">سند التجاري · {data.profile.activityLabel}</span>
            <strong>{currentTitle}</strong>
          </div>
          <div className="topbar-actions">
            <button className="button button-secondary topbar-add" type="button" onClick={() => setVoiceModalOpen(true)} title="التسجيل بالصوت (بدون نت)">
              <Mic size={16} /> <span>تسجيل صوتي</span>
            </button>
            <button className="button button-primary topbar-add" type="button" onClick={() => setView('sales')}>
              <ShoppingCart size={16} /> <span>فاتورة بيع جديدة</span>
            </button>
            <button className="button button-secondary topbar-add" type="button" onClick={() => openSwitcher('manage')}>
              <ArrowLeftRight size={16} /> <span>الحسابات</span>
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => setView('search')}
              aria-label="البحث والتنبيهات"
              title="البحث والتنبيهات"
            >
              <Search size={18} />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => void toggleLightDark()}
              aria-label={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main
          className="page-content"
          style={{
            maxWidth: 'none',
            width: '100%',
            marginInline: 'auto',
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 0,
          }}
        >
          {/* OVERVIEW — Curved Hero + Floating KPI Summary matching mockup */}
          {view === 'overview' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <section
                className="profile-v3-hero"
                style={{ borderBottomLeftRadius: 30, borderBottomRightRadius: 30, paddingBottom: 56 }}
              >
                <div className="profile-v3-hero-pattern" aria-hidden="true" />
                <div className="profile-v3-topbar" style={{ alignItems: 'center' }}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={sanadLogoForTheme(activeTheme)}
                      alt="سند"
                      className="profile-v3-brand-logo"
                    />
                    <div className="min-w-0">
                      <strong className="block text-sm font-black truncate" style={{ color: '#ffffff' }}>
                        مرحباً بمنشأتك
                      </strong>
                      <span className="block text-[11px] opacity-90 truncate" style={{ color: '#ffffff' }}>
                        {data.profile.facilityName}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      className="profile-v3-icon-btn"
                      onClick={() => setVoiceModalOpen(true)}
                      aria-label="التسجيل بالصوت بدون نت"
                      title="التسجيل بالصوت"
                    >
                      <Mic size={18} />
                    </button>
                    <button
                      type="button"
                      className="profile-v3-icon-btn relative"
                      onClick={() => setView('search')}
                      aria-label="التنبيهات والبحث"
                      title="التنبيهات والبحث"
                    >
                      <Bell size={18} />
                      {smartAlerts.length > 0 && (
                        <span
                          className="absolute -top-1 -left-1 grid h-4 min-w-[16px] place-items-center rounded-full px-1 text-[10px] font-black"
                          style={{ background: '#ffffff', color: 'var(--color-brand)' }}
                        >
                          {smartAlerts.length}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="profile-v3-icon-btn"
                      onClick={() => setView('assistant')}
                      aria-label="المساعد الذكي"
                      title="مساعد سند الذكي"
                    >
                      <Bot size={18} />
                    </button>
                  </div>
                </div>
              </section>

              <div
                className="px-4 pb-6 flex flex-col gap-4"
                style={{ maxWidth: 920, width: '100%', marginInline: 'auto', marginTop: -36, position: 'relative', zIndex: 2 }}
              >
                {/* Floating Overlapping Today KPI Summary Card */}
                <section
                  className="rounded-3xl border p-4 sm:p-5"
                  style={{
                    background: 'var(--surface)',
                    borderColor: 'var(--border)',
                    boxShadow: '0 10px 28px rgba(15, 23, 42, 0.08)',
                  }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_auto_1fr] gap-3 sm:gap-4 items-stretch">
                    {/* Sales Column */}
                    <div className="min-w-0 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-full"
                            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                          >
                            <BarChart3 size={17} />
                          </span>
                          <span className="text-xs sm:text-sm font-extrabold truncate" style={{ color: 'var(--muted)' }}>
                            مبيعات اليوم
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openReportsDetail('hub')}
                          className="sm:hidden inline-flex items-center gap-0.5 text-xs font-extrabold cursor-pointer bg-transparent border-0 p-0 shrink-0"
                          style={{ color: 'var(--color-brand)' }}
                        >
                          <span>التفاصيل</span>
                          <ChevronLeft size={14} />
                        </button>
                      </div>
                      <strong className="text-2xl sm:text-3xl font-black tabular-nums leading-tight break-words" style={{ color: 'var(--ink)' }}>
                        {formatMoney(todaySalesSummary.netSales, data.settings.baseCurrency, data.settings.numberFormat)}
                      </strong>
                      <span className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                        {todaySalesSummary.salesCount > 0
                          ? `اليوم ${todayIso} · ${todaySalesSummary.salesCount} فاتورة بيع`
                          : `إجمالي المبيعات: ${formatMoney(execSnapshot.pnl.netSales, data.settings.baseCurrency, data.settings.numberFormat)}`}
                      </span>
                    </div>

                    <span className="hidden sm:block w-px my-1" style={{ background: 'var(--border)' }} aria-hidden="true" />
                    <span className="block sm:hidden h-px w-full" style={{ background: 'var(--border)' }} aria-hidden="true" />

                    {/* Profit Column */}
                    <div className="min-w-0 flex sm:flex-col items-center sm:items-end justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openReportsDetail('hub')}
                        className="hidden sm:inline-flex items-center gap-0.5 text-xs font-extrabold cursor-pointer bg-transparent border-0 p-0"
                        style={{ color: 'var(--color-brand)' }}
                      >
                        <span>التفاصيل</span>
                        <ChevronLeft size={14} />
                      </button>

                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg"
                          style={{ background: 'rgba(5, 150, 105, 0.14)', color: '#059669' }}
                        >
                          <Coins size={16} />
                        </span>
                        <div className="min-w-0 sm:text-left">
                          <span className="block text-xs font-bold" style={{ color: 'var(--muted)' }}>أرباح اليوم</span>
                          <strong
                            className="block sm:hidden text-base font-black tabular-nums leading-tight"
                            style={{ color: todayPnl.netProfit >= 0 ? '#059669' : 'var(--color-danger)' }}
                          >
                            {formatMoney(todayPnl.netProfit, data.settings.baseCurrency, data.settings.numberFormat)}
                          </strong>
                        </div>
                      </div>

                      <strong
                        className="hidden sm:block text-xl font-black tabular-nums leading-none"
                        style={{ color: todayPnl.netProfit >= 0 ? '#059669' : 'var(--color-danger)' }}
                      >
                        {formatMoney(todayPnl.netProfit, data.settings.baseCurrency, data.settings.numberFormat)}
                      </strong>

                      <span
                        className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums shrink-0"
                        style={{
                          background: todayPnl.netProfit >= 0 ? 'rgba(5, 150, 105, 0.12)' : 'var(--color-brand-soft)',
                          color: todayPnl.netProfit >= 0 ? '#059669' : 'var(--color-brand)',
                        }}
                      >
                        {todayPnl.salesCount > 0
                          ? `${todayPnl.salesCount} فاتورة اليوم`
                          : `الصافي: ${formatMoney(execSnapshot.pnl.netProfit, data.settings.baseCurrency, data.settings.numberFormat)}`}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Soft-rose Backup Reminder Banner */}
                <div
                  className="flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--color-brand) 22%, var(--border))',
                    background: 'var(--color-brand-soft)',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full"
                      style={{ background: 'color-mix(in srgb, var(--color-brand) 16%, transparent)', color: 'var(--color-brand)' }}
                    >
                      <CloudUpload size={20} />
                    </span>
                    <div className="min-w-0">
                      <strong className="block text-sm font-black truncate" style={{ color: 'var(--ink)' }}>
                        احفظ نسخة احتياطية
                      </strong>
                      <span className="block text-xs truncate" style={{ color: 'var(--muted)' }}>
                        {lastBackupDays === null
                          ? 'بياناتك آمنة ومحفوظة دائماً'
                          : lastBackupDays === 0
                          ? 'تم الحفظ اليوم · بياناتك محمية محلياً'
                          : `مرّ ${lastBackupDays} يوم على آخر نسخة احتياطية`}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSettingsSection('backup')}
                    className="shrink-0 rounded-full px-4 py-2 text-xs font-black cursor-pointer border-0 transition-transform active:scale-[0.97]"
                    style={{ background: 'var(--color-brand)', color: '#ffffff' }}
                  >
                    حفظ الآن
                  </button>
                </div>

                {/* Smart Alert slim row when active alerts exist */}
                {smartAlerts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setView('search')}
                    className="flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-right cursor-pointer"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full"
                        style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                      >
                        <AlertTriangle size={15} />
                      </span>
                      <span className="text-xs font-bold truncate" style={{ color: 'var(--ink)' }}>
                        {smartAlerts[0].title} ({smartAlerts.length} تنبيهات نشطة)
                      </span>
                    </div>
                    <ChevronLeft size={16} style={{ color: 'var(--color-brand)', flexShrink: 0 }} />
                  </button>
                )}

                {/* 3×2 Shortcuts Grid matching mockup */}
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="m-0 text-base font-black" style={{ color: 'var(--ink)' }}>الاختصارات</h2>
                    <button
                      type="button"
                      onClick={() => setView('services')}
                      className="inline-flex items-center gap-0.5 text-xs font-extrabold cursor-pointer bg-transparent border-0"
                      style={{ color: 'var(--color-brand)' }}
                    >
                      <span>عرض الكل</span>
                      <ChevronLeft size={14} />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { label: 'نقطة البيع', icon: ShoppingCart, onClick: () => setView('sales') },
                      { label: 'المشتريات', icon: ShoppingBag, onClick: () => setView('purchases') },
                      { label: 'المخزون', icon: Package, onClick: () => setView('inventory') },
                      { label: 'العملاء', icon: Users, onClick: () => openPartiesWithRole('customer') },
                      { label: 'الموردون', icon: Truck, onClick: () => openPartiesWithRole('supplier') },
                      { label: 'التقارير', icon: BarChart3, onClick: () => openReportsDetail('hub') },
                    ].map((tile) => {
                      const Icon = tile.icon
                      return (
                        <button
                          key={tile.label}
                          type="button"
                          onClick={tile.onClick}
                          className="flex flex-col items-center justify-center gap-2 rounded-2xl border py-3.5 px-2 text-center cursor-pointer transition-transform active:scale-[0.98]"
                          style={{
                            background: 'var(--surface)',
                            borderColor: 'var(--border)',
                            boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
                          }}
                        >
                          <span
                            className="grid h-11 w-11 sm:h-12 sm:w-12 place-items-center rounded-full"
                            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                          >
                            <Icon size={22} strokeWidth={2.15} />
                          </span>
                          <span className="text-xs font-extrabold leading-tight" style={{ color: 'var(--ink)' }}>
                            {tile.label}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>

                {/* 2-Column Colored Receivable / Payable Cards matching mockup */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div
                    className="rounded-2xl border p-3 sm:p-4 flex flex-col gap-2 min-w-0"
                    style={{
                      background: isDark ? 'rgba(5, 150, 105, 0.14)' : '#ecfdf5',
                      borderColor: isDark ? 'rgba(5, 150, 105, 0.35)' : '#bbf7d0',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] sm:text-sm font-extrabold leading-tight" style={{ color: isDark ? '#6ee7b7' : '#065f46' }}>
                        لنا عند العملاء
                      </span>
                      <span
                        className="grid h-8 w-8 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-full"
                        style={{ background: '#10b981', color: '#ffffff' }}
                      >
                        <Wallet size={16} />
                      </span>
                    </div>
                    <strong className="text-base sm:text-2xl font-black tabular-nums break-words leading-tight" style={{ color: isDark ? '#34d399' : '#047857' }}>
                      {formatMoney(partiesTotals.totalReceivable, data.settings.baseCurrency, data.settings.numberFormat)}
                    </strong>
                    <button
                      type="button"
                      onClick={() => openPartiesWithRole('customer')}
                      className="self-start inline-flex items-center gap-0.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold cursor-pointer bg-transparent"
                      style={{
                        borderColor: isDark ? 'rgba(52, 211, 153, 0.45)' : '#6ee7b7',
                        color: isDark ? '#6ee7b7' : '#047857',
                      }}
                    >
                      <span>عرض التفاصيل</span>
                      <ChevronLeft size={13} />
                    </button>
                  </div>

                  <div
                    className="rounded-2xl border p-3 sm:p-4 flex flex-col gap-2 min-w-0"
                    style={{
                      background: 'var(--color-brand-soft)',
                      borderColor: 'color-mix(in srgb, var(--color-brand) 25%, var(--border))',
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] sm:text-sm font-extrabold leading-tight" style={{ color: 'var(--color-brand)' }}>
                        علينا للموردين
                      </span>
                      <span
                        className="grid h-8 w-8 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-full"
                        style={{ background: 'var(--color-brand)', color: '#ffffff' }}
                      >
                        <Wallet size={16} />
                      </span>
                    </div>
                    <strong className="text-base sm:text-2xl font-black tabular-nums break-words leading-tight" style={{ color: 'var(--color-brand)' }}>
                      {formatMoney(partiesTotals.totalPayable, data.settings.baseCurrency, data.settings.numberFormat)}
                    </strong>
                    <button
                      type="button"
                      onClick={() => openPartiesWithRole('supplier')}
                      className="self-start inline-flex items-center gap-0.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold cursor-pointer bg-transparent"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--color-brand) 40%, var(--border))',
                        color: 'var(--color-brand)',
                      }}
                    >
                      <span>عرض التفاصيل</span>
                      <ChevronLeft size={13} />
                    </button>
                  </div>
                </div>

                {/* Recent Activities Feed matching mockup */}
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="m-0 text-base font-black" style={{ color: 'var(--ink)' }}>آخر الأنشطة</h2>
                    <button
                      type="button"
                      onClick={() => openSettingsSection('activity')}
                      className="inline-flex items-center gap-0.5 text-xs font-extrabold cursor-pointer bg-transparent border-0"
                      style={{ color: 'var(--color-brand)' }}
                    >
                      <span>عرض الكل</span>
                      <ChevronLeft size={14} />
                    </button>
                  </div>
                  <div
                    className="rounded-2xl border overflow-hidden divide-y"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                  >
                    {data.activityLog.length === 0 ? (
                      <p className="text-sm text-center py-6 m-0" style={{ color: 'var(--muted)' }}>
                        لا توجد أنشطة مسجلة بعد. ابدأ بإصدار فاتورة أو إضافة صنف.
                      </p>
                    ) : (
                      data.activityLog.slice(0, 4).map((entry, idx) => {
                        const isPositive = idx % 2 === 0
                        return (
                          <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                                style={{
                                  background: isPositive ? 'rgba(16, 185, 129, 0.14)' : 'var(--color-brand-soft)',
                                  color: isPositive ? '#059669' : 'var(--color-brand)',
                                }}
                              >
                                {isPositive ? <ReceiptText size={18} /> : <Package size={18} />}
                              </span>
                              <div className="min-w-0">
                                <strong className="block text-sm font-extrabold truncate" style={{ color: 'var(--ink)' }}>
                                  {entry.action}
                                </strong>
                                <span className="block text-xs truncate" style={{ color: 'var(--muted)' }}>
                                  {entry.detail} · {formatDate(entry.createdAt)}
                                </span>
                              </div>
                            </div>
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ background: isPositive ? '#10b981' : 'var(--color-brand)' }}
                              aria-hidden="true"
                            />
                          </div>
                        )
                      })
                    )}
                  </div>
                </section>

              </div>
            </div>
          )}

          {/* SERVICES — Curved Hero + 12 unique operational modules (no Settings/Backup duplication) */}
          {view === 'services' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="الخدمات التجارية"
                subtitle={`${data.profile.facilityName} · ${data.profile.activityLabel}`}
                icon={<Briefcase size={28} />}
                actions={
                  <>
                    <button
                      type="button"
                      className="profile-v3-icon-btn"
                      onClick={() => setVoiceModalOpen(true)}
                      aria-label="التسجيل بالصوت"
                      title="التسجيل بالصوت"
                    >
                      <Mic size={18} />
                    </button>
                    <button
                      type="button"
                      className="profile-v3-icon-btn"
                      onClick={() => setQuickMenuOpen(true)}
                      aria-label="إجراء سريع"
                      title="إجراء سريع"
                    >
                      <Plus size={19} />
                    </button>
                  </>
                }
              />
              <div className="px-4 py-4 flex flex-col gap-4" style={{ maxWidth: 960, width: '100%', marginInline: 'auto' }}>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {[
                    { label: 'نقطة البيع', icon: <DuoNewInvoice size={30} />, onClick: () => setView('sales') },
                    { label: 'المشتريات', icon: <DuoInvoices size={30} />, onClick: () => setView('purchases') },
                    { label: 'المخزون', icon: <DuoCategories size={30} />, onClick: () => setView('inventory') },
                    { label: 'المستودعات', icon: <DuoWallets size={30} />, onClick: () => setView('warehouses') },
                    { label: 'العملاء والموردون', icon: <DuoPeople size={30} />, onClick: () => openPartiesWithRole('all') },
                    { label: 'السندات والخزنة', icon: <DuoIncome size={30} />, onClick: () => setView('vouchers') },
                    { label: 'الصناديق', icon: <DuoAccounts size={30} />, onClick: () => setView('cashboxes') },
                    { label: 'العملات والصرف', icon: <DuoRates size={30} />, onClick: () => setView('currencies') },
                    { label: 'التقارير والأرباح', icon: <DuoReports size={30} />, onClick: () => openReportsDetail('hub') },
                    { label: 'البحث والتنبيهات', icon: <DuoBell size={30} />, onClick: () => setView('search') },
                    { label: 'مساعد سند الذكي', icon: <DuoBot size={30} />, onClick: () => setView('assistant') },
                    { label: 'التسجيل بالصوت', icon: <DuoStatement size={30} />, onClick: () => setVoiceModalOpen(true) },
                  ].map((tile) => (
                    <button
                      key={tile.label}
                      type="button"
                      onClick={tile.onClick}
                      className="flex flex-col items-center justify-center gap-2 rounded-2xl border py-4 px-2 text-center cursor-pointer transition-transform active:scale-[0.98]"
                      style={{
                        background: 'var(--surface)',
                        borderColor: 'var(--border)',
                        boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
                      }}
                    >
                      <span
                        className="grid h-12 w-12 place-items-center rounded-full"
                        style={{ background: 'var(--color-brand-soft)' }}
                      >
                        {tile.icon}
                      </span>
                      <span className="text-xs font-extrabold leading-tight" style={{ color: 'var(--ink)' }}>
                        {tile.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* REPORTS & INVOICE TEMPLATES (Phase 7) */}
          {view === 'reports' && (
            <ReportsPanel
              key={reportsMountKey}
              data={data}
              onCommit={commit}
              onNotify={setToast}
              initialDetail={reportsInitialDetail}
              onNavigate={(target) => setView(target)}
            />
          )}

          {/* SMART ASSISTANT (Phase 8 — 100% Offline) */}
          {view === 'assistant' && (
            <BusinessAssistantPanel
              data={data}
              onNavigate={(target) => setView(target)}
              onNotify={setToast}
            />
          )}

          {/* PROFILE — Focused account identity screen with zero duplication of Settings */}
          {view === 'profile' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleLogoChange}
              />
              <section className="profile-v3-hero">
                <div className="profile-v3-hero-pattern" aria-hidden="true" />
                <div className="profile-v3-topbar">
                  <img
                    src={sanadLogoForTheme(activeTheme)}
                    alt="سند"
                    className="profile-v3-brand-logo"
                  />
                  <button
                    type="button"
                    className="profile-v3-icon-btn"
                    onClick={() => void toggleLightDark()}
                    aria-label={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
                  >
                    {isDark ? <Sun size={20} /> : <Moon size={20} />}
                  </button>
                </div>

                <div className="profile-v3-hero-body">
                  <div className="profile-v3-avatar-wrap">
                    <div className="profile-v3-avatar">
                      {data.profile.logoDataUrl ? (
                        <img src={data.profile.logoDataUrl} alt={data.profile.facilityName} />
                      ) : (
                        <Store size={38} style={{ color: 'var(--color-brand)' }} />
                      )}
                    </div>
                    <button
                      type="button"
                      className="profile-v3-avatar-cam"
                      onClick={() => logoInputRef.current?.click()}
                      aria-label="تغيير شعار المنشأة"
                      title="تغيير شعار المنشأة"
                    >
                      <Camera size={15} />
                    </button>
                  </div>

                  <div className="profile-v3-identity">
                    <span className="profile-v3-welcome">مرحباً</span>
                    <strong className="profile-v3-name">{data.profile.ownerName || data.profile.facilityName}</strong>
                    <div className="profile-v3-meta-row">
                      <div className="profile-v3-meta-col">
                        <small>اسم المستخدم</small>
                        <strong dir="ltr">@{data.profile.username}</strong>
                      </div>
                      <span className="profile-v3-meta-sep" aria-hidden="true" />
                      <div className="profile-v3-meta-col">
                        <small>الرقم</small>
                        <strong dir="ltr">{data.profile.phone || 'غير محدد'}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <div className="profile-v3-body px-4 pb-6" style={{ maxWidth: 680, width: '100%', marginInline: 'auto' }}>
                <div className="profile-v3-pills" role="list">
                  {[
                    { label: 'بيانات المنشأة والنشاط', icon: <Store size={20} style={{ color: 'var(--color-brand)' }} />, onClick: () => openSettingsSection('facility') },
                    { label: 'تبديل الحسابات (شخصي / تجاري)', icon: <DuoExpense size={24} />, onClick: () => openSwitcher('switch-personal') },
                    { label: 'إعدادات النظام والمظهر', icon: <DuoSettings size={24} />, onClick: () => openSettingsSection('hub') },
                  ].map((row) => (
                    <button
                      key={row.label}
                      type="button"
                      role="listitem"
                      className="profile-v3-pill-row"
                      onClick={row.onClick}
                    >
                      <span className="profile-v3-pill-icon">{row.icon}</span>
                      <span className="profile-v3-pill-label">{row.label}</span>
                      <ChevronLeft size={18} className="profile-v3-pill-chevron" />
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="profile-v3-logout"
                  onClick={() => void onLock()}
                >
                  <LogOut size={18} />
                  <span>قفل الحساب التجاري</span>
                </button>
              </div>
            </div>
          )}

          {/* SALES & POS (Phase 3) */}
          {view === 'sales' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="نقطة البيع والمبيعات"
                subtitle={`${todaySalesSummary.salesCount} فاتورة اليوم · ${formatMoney(todaySalesSummary.netSales, data.settings.baseCurrency, data.settings.numberFormat)}`}
                icon={<ShoppingCart size={27} />}
                onBack={() => setView('overview')}
                actions={
                  <button
                    type="button"
                    className="profile-v3-icon-btn"
                    onClick={() => setVoiceModalOpen(true)}
                    aria-label="التسجيل بالصوت"
                  >
                    <Mic size={18} />
                  </button>
                }
              />
              <div className="px-4 py-4" style={{ maxWidth: 1180, width: '100%', marginInline: 'auto' }}>
                <SalesPanel
                  key={salesMountKey}
                  data={data}
                  onCommit={commit}
                  onNotify={setToast}
                  prefill={salesPrefill}
                  onConsumePrefill={() => setSalesPrefill(null)}
                />
              </div>
            </div>
          )}

          {/* PURCHASES & RETURNS (Phase 4) */}
          {view === 'purchases' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="المشتريات والمرتجعات"
                subtitle={`صافي المشتريات: ${formatMoney(execSnapshot.purchases.netPurchases, data.settings.baseCurrency, data.settings.numberFormat)}`}
                icon={<ShoppingBag size={27} />}
                onBack={() => setView('overview')}
              />
              <div className="px-4 py-4" style={{ maxWidth: 1180, width: '100%', marginInline: 'auto' }}>
                <PurchasesPanel
                  key={purchasesMountKey}
                  data={data}
                  onCommit={commit}
                  onNotify={setToast}
                  prefill={purchasesPrefill}
                  onConsumePrefill={() => setPurchasesPrefill(null)}
                />
              </div>
            </div>
          )}

          {/* CUSTOMERS, SUPPLIERS & DUAL-ROLE PARTIES (Phase 4) */}
          {view === 'parties' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="العملاء والموردون"
                subtitle={`${data.parties.filter((p) => !p.archived).length} جهة نشطة · دفاتر ذمم مزدوجة`}
                icon={<Users size={27} />}
                onBack={() => setView('overview')}
              />
              <div className="px-4 py-4" style={{ maxWidth: 1180, width: '100%', marginInline: 'auto' }}>
                <PartiesPanel
                  key={partiesMountKey}
                  data={data}
                  onCommit={commit}
                  onNotify={setToast}
                  initialRoleFilter={partiesRoleFilter}
                />
              </div>
            </div>
          )}

          {/* VOUCHERS, CLOSING & DRAFTS (Phase 5) */}
          {view === 'vouchers' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="السندات والخزنة"
                subtitle={`${data.cashMovements.length} حركة · ${activeCashboxes.length} صندوق نشط`}
                icon={<ReceiptText size={27} />}
                onBack={() => setView('overview')}
                actions={
                  <button
                    type="button"
                    className="profile-v3-icon-btn"
                    onClick={() => setVoiceModalOpen(true)}
                    aria-label="تسجيل سند بالصوت"
                  >
                    <Mic size={18} />
                  </button>
                }
              />
              <div className="px-4 py-4" style={{ maxWidth: 1180, width: '100%', marginInline: 'auto' }}>
                <VouchersPanel
                  data={data}
                  onCommit={commit}
                  onNotify={setToast}
                  onResumeDraftToPos={() => {
                    setView('sales')
                    setToast('افتح تبويب «المعلّقة» داخل نقطة البيع لاسترجاع المسودة.')
                  }}
                />
              </div>
            </div>
          )}

          {/* GLOBAL SEARCH & SMART ALERTS (Phase 6) */}
          {view === 'search' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="البحث والتنبيهات"
                subtitle={`${smartAlerts.length} تنبيهات ذكية · بحث شامل دون إنترنت`}
                icon={<Search size={27} />}
                onBack={() => setView('overview')}
              />
              <div className="px-4 py-4" style={{ maxWidth: 960, width: '100%', marginInline: 'auto' }}>
                <SearchAlertsPanel
                  data={data}
                  onNavigate={(target) => setView(target)}
                  onNotify={setToast}
                />
              </div>
            </div>
          )}

          {/* INVENTORY (Phase 2) */}
          {view === 'inventory' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="المخزون والأصناف"
                subtitle={`${inventoryValuation.totalItems} صنف نشط · ${activeWarehouses.length} مستودع`}
                icon={<Package size={27} />}
                onBack={() => setView('overview')}
              />
              <div className="px-4 py-4" style={{ maxWidth: 1180, width: '100%', marginInline: 'auto' }}>
                <InventoryPanel data={data} onCommit={commit} onNotify={setToast} />
              </div>
            </div>
          )}

          {/* WAREHOUSES */}
          {view === 'warehouses' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="المستودعات"
                subtitle={`${activeWarehouses.length} مستودع نشط · تكلفة مستقلة لكل مخزن`}
                icon={<Warehouse size={27} />}
                onBack={() => setView('overview')}
                actions={
                  <button
                    type="button"
                    className="profile-v3-icon-btn"
                    onClick={openNewWarehouse}
                    aria-label="إضافة مستودع"
                    title="إضافة مستودع"
                  >
                    <Plus size={19} />
                  </button>
                }
              />
              <div className="px-4 py-4 flex flex-col gap-4" style={{ maxWidth: 960, width: '100%', marginInline: 'auto' }}>
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className="rounded-2xl border p-4 flex items-center justify-between gap-2"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
                  >
                    <div>
                      <span className="block text-xs font-bold" style={{ color: 'var(--muted)' }}>المستودعات النشطة</span>
                      <strong className="block text-2xl font-black tabular-nums mt-0.5">{activeWarehouses.length}</strong>
                    </div>
                    <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}>
                      <Warehouse size={20} />
                    </span>
                  </div>
                  <div
                    className="rounded-2xl border p-4 flex items-center justify-between gap-2"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
                  >
                    <div>
                      <span className="block text-xs font-bold" style={{ color: 'var(--muted)' }}>الأصناف المسجلة</span>
                      <strong className="block text-2xl font-black tabular-nums mt-0.5">{inventoryValuation.totalItems}</strong>
                    </div>
                    <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: 'rgba(16, 185, 129, 0.14)', color: '#059669' }}>
                      <Package size={20} />
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.warehouses.map((wh) => (
                    <div
                      key={wh.id}
                      className="rounded-2xl border p-4 flex flex-col gap-3"
                      style={{
                        background: 'var(--surface)',
                        borderColor: wh.isDefault ? 'var(--color-brand)' : 'var(--border)',
                        opacity: wh.archived ? 0.65 : 1,
                        boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
                            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                          >
                            <Warehouse size={21} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <strong className="text-sm font-black truncate">{wh.name}</strong>
                              {wh.isDefault && (
                                <span
                                  className="rounded-full px-2 py-0.5 text-[10px] font-black"
                                  style={{ background: 'var(--color-brand)', color: '#ffffff' }}
                                >
                                  افتراضي
                                </span>
                              )}
                              {wh.archived && (
                                <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--surface-soft)', color: 'var(--muted)' }}>
                                  مؤرشف
                                </span>
                              )}
                            </div>
                            <span className="block text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                              {wh.code} · {wh.location || 'دون موقع محدد'}
                            </span>
                          </div>
                        </div>
                      </div>
                      {wh.notes && <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>{wh.notes}</p>}
                      <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                        <Button type="button" variant="outline" size="sm" onClick={() => openEditWarehouse(wh)}>
                          تعديل
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => void toggleArchiveWarehouse(wh.id)}>
                          {wh.archived ? <RotateCcw size={14} /> : <Archive size={14} />}
                          {wh.archived ? 'استعادة' : 'أرشفة'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <Button type="button" onClick={openNewWarehouse} className="self-start">
                  <Plus size={16} /> إضافة مستودع جديد
                </Button>
              </div>
            </div>
          )}

          {/* CASHBOXES */}
          {view === 'cashboxes' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="الصناديق والخزائن"
                subtitle={`${activeCashboxes.length} صندوق نشط · أرصدة لحظية مستقلة`}
                icon={<Landmark size={27} />}
                onBack={() => setView('overview')}
                actions={
                  <button
                    type="button"
                    className="profile-v3-icon-btn"
                    onClick={openNewCashbox}
                    aria-label="إضافة صندوق"
                    title="إضافة صندوق"
                  >
                    <Plus size={19} />
                  </button>
                }
              />
              <div className="px-4 py-4 flex flex-col gap-4" style={{ maxWidth: 960, width: '100%', marginInline: 'auto' }}>
                {openingTotalsByCurrency.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {openingTotalsByCurrency.map((item) => (
                      <div
                        key={item.currency}
                        className="rounded-2xl border p-4 flex items-center justify-between gap-2"
                        style={{
                          background: isDark ? 'rgba(5, 150, 105, 0.14)' : '#ecfdf5',
                          borderColor: isDark ? 'rgba(5, 150, 105, 0.35)' : '#bbf7d0',
                        }}
                      >
                        <div>
                          <span className="block text-xs font-extrabold" style={{ color: isDark ? '#6ee7b7' : '#065f46' }}>
                            إجمالي السيولة ({item.currency})
                          </span>
                          <strong className="block text-xl font-black tabular-nums mt-0.5" style={{ color: isDark ? '#34d399' : '#047857' }}>
                            {formatMoney(item.total, item.currency, data.settings.numberFormat)}
                          </strong>
                        </div>
                        <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: '#10b981', color: '#ffffff' }}>
                          <Wallet size={19} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.cashboxes.map((box) => (
                    <div
                      key={box.id}
                      className="rounded-2xl border p-4 flex flex-col gap-3"
                      style={{
                        background: 'var(--surface)',
                        borderColor: box.isDefault ? 'var(--color-brand)' : 'var(--border)',
                        opacity: box.archived ? 0.65 : 1,
                        boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
                            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                          >
                            <Landmark size={21} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <strong className="text-sm font-black truncate">{box.name}</strong>
                              {box.isDefault && (
                                <span
                                  className="rounded-full px-2 py-0.5 text-[10px] font-black"
                                  style={{ background: 'var(--color-brand)', color: '#ffffff' }}
                                >
                                  افتراضي
                                </span>
                              )}
                            </div>
                            <span className="block text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                              {CASHBOX_LABELS[box.type]} · {box.currency}
                              {box.archived ? ' · مؤرشف' : ''}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {Array.from(new Set([...Object.keys(box.openingBalances ?? {}), box.currency])).map((curr) => {
                          const bal = getCashboxLiveBalance(data, box.id, curr)
                          return (
                            <div
                              key={curr}
                              className="rounded-xl border px-3 py-2 text-sm tabular-nums"
                              style={{ background: 'var(--surface-soft)', borderColor: 'var(--border)' }}
                            >
                              <strong style={{ color: bal >= 0 ? 'var(--ink)' : 'var(--color-danger)' }}>
                                {formatMoney(bal, curr, data.settings.numberFormat)}
                              </strong>
                            </div>
                          )
                        })}
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                        <Button type="button" variant="outline" size="sm" onClick={() => openEditCashbox(box)}>
                          تعديل
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => void toggleArchiveCashbox(box.id)}>
                          {box.archived ? <RotateCcw size={14} /> : <Archive size={14} />}
                          {box.archived ? 'استعادة' : 'أرشفة'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <Button type="button" onClick={openNewCashbox} className="self-start">
                  <Plus size={16} /> إضافة صندوق جديد
                </Button>
              </div>
            </div>
          )}

          {/* CURRENCIES */}
          {view === 'currencies' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <BusinessSectionHero
                theme={activeTheme}
                title="العملات وأسعار الصرف"
                subtitle={`العملة الأساسية: ${data.settings.baseCurrency} · ${data.currencies.length} عملات معتمدة`}
                icon={<Coins size={27} />}
                onBack={() => setView('overview')}
              />
              <div className="px-4 py-4 flex flex-col gap-4" style={{ maxWidth: 820, width: '100%', marginInline: 'auto' }}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.currencies.map((curr) => {
                    const isBase = curr.code === data.settings.baseCurrency
                    return (
                      <div
                        key={curr.code}
                        className="rounded-2xl border p-4 flex items-center justify-between gap-3"
                        style={{
                          background: 'var(--surface)',
                          borderColor: isBase ? 'var(--color-brand)' : 'var(--border)',
                          boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl font-black text-xs"
                            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                          >
                            {curr.code}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <strong className="text-sm font-black truncate">{curr.name}</strong>
                              {isBase && (
                                <span className="rounded-full px-2 py-0.5 text-[10px] font-black" style={{ background: 'var(--color-brand)', color: '#ffffff' }}>
                                  أساسية
                                </span>
                              )}
                            </div>
                            <span className="block text-xs tabular-nums mt-0.5" style={{ color: 'var(--muted)' }}>
                              {isBase ? 'سعر الصرف: 1' : `1 ${curr.code} = ${curr.rateToBase} ${data.settings.baseCurrency}`}
                            </span>
                          </div>
                        </div>
                        {!isBase && (
                          <button
                            type="button"
                            onClick={() =>
                              void commit((draft) => {
                                draft.currencies = draft.currencies.filter((c) => c.code !== curr.code)
                                draft.activityLog.unshift(createBusinessActivity('إزالة عملة', 'currency', curr.code))
                              })
                            }
                            className="grid h-9 w-9 place-items-center rounded-full cursor-pointer border-0"
                            style={{ background: 'var(--color-brand-soft)', color: 'var(--color-danger)' }}
                            aria-label={`إزالة ${curr.code}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>

                <section
                  className="rounded-2xl border p-5 flex flex-col gap-3"
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 4px 14px rgba(15, 23, 42, .04)' }}
                >
                  <h2 className="text-sm font-black m-0">إضافة أو تحديث سعر عملة</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
                    <Field label="العملة">
                      <select className="form-input" value={newCurrCode} onChange={(e) => setNewCurrCode(e.target.value)}>
                        {CURRENCY_OPTIONS.filter((c) => c.code !== data.settings.baseCurrency).map((c) => (
                          <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
                        ))}
                      </select>
                    </Field>
                    <Field label={`السعر مقابل ${data.settings.baseCurrency}`}>
                      <input type="number" min="0.0001" step="any" className="form-input tabular-nums" value={newCurrRate} onChange={(e) => setNewCurrRate(e.target.value)} />
                    </Field>
                    <Button type="button" onClick={() => void addCurrencyRate()}>
                      <Plus size={15} /> حفظ السعر
                    </Button>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* SETTINGS & BACKUP — Single canonical home for system config (zero duplication) */}
          {view === 'settings' && (
            <div className={`profile-v3-page business-v3-page is-theme-${activeTheme}`}>
              <section className="profile-v3-hero" style={{ borderBottomLeftRadius: 28, borderBottomRightRadius: 28, paddingBottom: 22 }}>
                <div className="profile-v3-hero-pattern" aria-hidden="true" />
                <div className="profile-v3-topbar">
                  {settingsSection !== 'hub' ? (
                    <button
                      type="button"
                      className="profile-v3-icon-btn"
                      onClick={() => setSettingsSection('hub')}
                      aria-label="رجوع إلى الإعدادات"
                    >
                      <ArrowRight size={20} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="profile-v3-icon-btn"
                      onClick={() => setView('profile')}
                      aria-label="رجوع إلى الملف"
                    >
                      <ArrowRight size={20} />
                    </button>
                  )}
                  <img
                    src={sanadLogoForTheme(activeTheme)}
                    alt="سند"
                    className="profile-v3-brand-logo"
                  />
                </div>
                <div className="profile-v3-hero-body" style={{ paddingTop: 4, paddingBottom: 6 }}>
                  <div className="profile-v3-identity" style={{ textAlign: 'right' }}>
                    <strong className="profile-v3-name" style={{ fontSize: 22 }}>
                      {settingsSection === 'hub'
                        ? 'الإعدادات'
                        : settingsSection === 'facility'
                        ? 'بيانات المنشأة والضريبة'
                        : settingsSection === 'backup'
                        ? 'النسخ الاحتياطي المستقل'
                        : settingsSection === 'security'
                        ? 'الأمان وكلمة المرور'
                        : settingsSection === 'activity'
                        ? 'سجل النشاط والتدقيق'
                        : 'حول التطبيق'}
                    </strong>
                    <span className="text-xs opacity-90 block truncate" style={{ color: '#ffffff' }}>
                      {data.profile.facilityName} · {activeTheme === 'navy' ? 'الكحلي الملكي' : 'الأحمر القرمزي'} ({isDark ? 'ليلي' : 'نهاري'})
                    </span>
                  </div>
                  <div
                    className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl shadow-md"
                    style={{ background: 'rgba(255,255,255,0.18)', color: '#ffffff' }}
                  >
                    <Settings size={28} />
                  </div>
                </div>
              </section>

              <div className="px-4 py-4 flex flex-col gap-4" style={{ maxWidth: 680, width: '100%', marginInline: 'auto' }}>
                {settingsSection === 'hub' && (
                  <div className="profile-v3-pills" role="list">
                    {[
                      {
                        label: 'المظهر والثيم',
                        hint: `${activeTheme === 'navy' ? 'الكحلي الملكي' : 'الأحمر القرمزي'} · ${activeThemePref === 'auto' ? 'تلقائي' : activeThemePref === 'dark' ? 'ليلي' : 'نهاري'}`,
                        icon: <DuoPalette size={24} />,
                        onClick: () => setThemePickerOpen(true),
                      },
                      { label: 'بيانات المنشأة والضريبة', hint: data.profile.activityLabel, icon: <DuoSettings size={24} />, onClick: () => setSettingsSection('facility') },
                      { label: 'قوالب الفواتير والطباعة', hint: `${data.settings.invoice.paperSize.toUpperCase()} · ${data.settings.invoice.prefix}`, icon: <DuoPrinter size={24} />, onClick: () => openReportsDetail('template') },
                      { label: 'النسخ الاحتياطي والاستعادة', hint: data.settings.lastBackupAt ? formatDate(data.settings.lastBackupAt) : 'لم يُصدّر بعد', icon: <DuoBackup size={24} />, onClick: () => setSettingsSection('backup') },
                      { label: 'الأمان وكلمة المرور', hint: 'تشفير محلي AES-GCM', icon: <DuoSecurity size={24} />, onClick: () => setSettingsSection('security') },
                      { label: 'سجل النشاط والتدقيق', hint: `${data.activityLog.length} سجل`, icon: <DuoStatement size={24} />, onClick: () => setSettingsSection('activity') },
                      { label: 'حول التطبيق', hint: 'SANAD — سند التجاري', icon: <Info size={22} style={{ color: 'var(--color-brand)' }} />, onClick: () => setSettingsSection('about') },
                    ].map((row) => (
                      <button
                        key={row.label}
                        type="button"
                        role="listitem"
                        className="profile-v3-pill-row"
                        onClick={row.onClick}
                      >
                        <span className="profile-v3-pill-icon">{row.icon}</span>
                        <span className="flex-1 min-w-0 text-right">
                          <span className="block profile-v3-pill-label" style={{ flex: 'none' }}>{row.label}</span>
                          <span className="block text-[11px] truncate" style={{ color: 'var(--muted)' }}>{row.hint}</span>
                        </span>
                        <ChevronLeft size={18} className="profile-v3-pill-chevron" />
                      </button>
                    ))}
                  </div>
                )}

                {settingsSection === 'facility' && (
                  <section className="rounded-2xl border p-5 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                    <h2 className="text-base font-extrabold m-0">بيانات المنشأة والضريبة والائتمان</h2>
                    <Field label="اسم المنشأة">
                      <input
                        className="form-input"
                        value={data.profile.facilityName}
                        onChange={(e) => {
                          const val = e.target.value
                          void commit((draft) => { draft.profile.facilityName = val })
                        }}
                      />
                    </Field>
                    <div className="form-grid-two">
                      <Field label="نوع النشاط">
                        <select
                          className="form-input"
                          value={data.profile.activityType}
                          onChange={(e) => {
                            const next = e.target.value as BusinessActivityType
                            void commit((draft) => {
                              draft.profile.activityType = next
                              draft.profile.activityLabel = activityLabelForType(next)
                            })
                          }}
                        >
                          {BUSINESS_ACTIVITY_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>{opt.label}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label="نسبة الضريبة (%)">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="accent-[var(--color-brand)]"
                            checked={data.settings.tax.enabled}
                            onChange={(e) => {
                              const enabled = e.target.checked
                              void commit((draft) => { draft.settings.tax.enabled = enabled })
                            }}
                          />
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            disabled={!data.settings.tax.enabled}
                            className="form-input tabular-nums"
                            value={data.settings.tax.defaultRate}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, Number(e.target.value) || 0))
                              void commit((draft) => { draft.settings.tax.defaultRate = val })
                            }}
                          />
                        </div>
                      </Field>
                    </div>
                    <Field label="سياسة الحد الائتماني للعملاء">
                      <select
                        className="form-input"
                        value={data.settings.creditPolicy}
                        onChange={(e) => {
                          const next = e.target.value as BusinessCreditPolicy
                          void commit((draft) => {
                            draft.settings.creditPolicy = next
                            draft.activityLog.unshift(createBusinessActivity('تحديث سياسة الائتمان', 'settings', next === 'block' ? 'منع البيع الآجل' : 'تحذير وموافقة'))
                          }).then(() => setToast('تم تحديث سياسة الحد الائتماني.'))
                        }}
                      >
                        <option value="warn_override">تحذير والسماح بعد تأكيد صريح</option>
                        <option value="block">منع البيع الآجل تماماً حتى رفع الحد</option>
                      </select>
                    </Field>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                      <span className="inline-flex items-center gap-1.5">
                        <ReceiptText size={14} />
                        فئات التسعير المفعّلة: {enabledTiers.map((t) => t.label).join(' · ')}
                      </span>
                      <Button type="button" variant="outline" size="sm" onClick={() => openReportsDetail('template')}>
                        تخصيص قالب الفاتورة والطباعة
                      </Button>
                    </div>
                  </section>
                )}

                {settingsSection === 'backup' && (
                  <section className="rounded-2xl border p-5 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold m-0">النسخ الاحتياطي المستقل (.sind)</h2>
                      <ShieldCheck size={18} style={{ color: 'var(--color-brand)' }} />
                    </div>
                    <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                      نسخة تجارية معزولة كلياً بتشفير مستقل وبصمة SHA-256. يُمنع استعادة نسخة شخصية فوق هذا النشاط أو العكس.
                      {data.settings.lastBackupAt ? ` آخر نسخة: ${formatDate(data.settings.lastBackupAt)}.` : ''}
                    </p>
                    <Field label="كلمة مرور النسخة الاحتياطية (8 أحرف على الأقل)">
                      <input className="form-input" type="password" value={backupPassword} onChange={(e) => setBackupPassword(e.target.value)} placeholder="كلمة مرور لتشفير ملف النسخة" />
                    </Field>
                    <Button type="button" onClick={() => void handleExportBackup()} disabled={busy}>
                      <Download size={15} /> تصدير وحفظ نسخة تجارية
                    </Button>

                    <div className="pt-3 border-t flex flex-col gap-2.5" style={{ borderColor: 'var(--border)' }}>
                      <Field label="استعادة نسخة تجارية فوق هذا الحساب">
                        <input
                          className="form-input file-input"
                          type="file"
                          accept=".sind,.json,application/vnd.sind.backup+json"
                          onChange={(e) => setRestoreFile(e.target.files?.[0] ?? null)}
                        />
                      </Field>
                      <Field label="كلمة مرور النسخة المراد استعادتها">
                        <input className="form-input" type="password" value={restorePassword} onChange={(e) => setRestorePassword(e.target.value)} placeholder="كلمة مرور ملف النسخة" />
                      </Field>
                      <Button type="button" variant="outline" onClick={() => void handleRestoreBackup()} disabled={busy}>
                        <Upload size={15} /> فحص واستعادة النسخة التجارية
                      </Button>
                    </div>
                  </section>
                )}

                {settingsSection === 'security' && (
                  <section className="rounded-2xl border p-5 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                    <h2 className="text-base font-extrabold m-0">الأمان وإدارة الحسابات</h2>
                    <Field label="كلمة المرور الحالية">
                      <input className="form-input" type="password" value={currentPwd} onChange={(e) => setCurrentPwd(e.target.value)} />
                    </Field>
                    <Field label="كلمة المرور الجديدة (8 أحرف على الأقل)">
                      <input className="form-input" type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} />
                    </Field>
                    <Button type="button" variant="outline" onClick={() => void handleChangePassword()} disabled={busy}>
                      <LockKeyhole size={15} /> تغيير كلمة المرور وإعادة التشفير
                    </Button>

                    <div className="pt-3 border-t flex flex-wrap gap-2" style={{ borderColor: 'var(--border)' }}>
                      <Button type="button" variant="outline" size="sm" onClick={() => openSwitcher('switch-personal')}>
                        الانتقال إلى الشخصي
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => openSwitcher('manage')}>
                        إدارة الحسابات
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => void onLock()}>
                        قفل الحساب
                      </Button>
                    </div>
                  </section>
                )}

                {settingsSection === 'activity' && (
                  <section className="rounded-2xl border p-5 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                    <h2 className="text-base font-extrabold m-0">سجل النشاط والتدقيق ({data.activityLog.length})</h2>
                    <div className="flex flex-col divide-y max-h-[60vh] overflow-y-auto" style={{ borderColor: 'var(--border)' }}>
                      {data.activityLog.length === 0 ? (
                        <p className="text-sm py-4 m-0" style={{ color: 'var(--muted)' }}>لا توجد سجلات نشاط بعد.</p>
                      ) : (
                        data.activityLog.map((entry) => (
                          <div key={entry.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div>
                              <strong>{entry.action}</strong>
                              <span className="mr-2" style={{ color: 'var(--muted)' }}>{entry.detail}</span>
                            </div>
                            <span className="tabular-nums" style={{ color: 'var(--muted)' }}>{formatDate(entry.createdAt)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                )}

                {settingsSection === 'about' && (
                  <section className="rounded-2xl border p-5 flex flex-col items-center text-center gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                    <BrandMark />
                    <strong className="text-lg font-black">SANAD — سند</strong>
                    <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--muted)' }}>
                      نظام متكامل لإدارة الحسابات الشخصية والتجارية بعزل تام وتشفير محلي AES-GCM.
                      يعمل دون إنترنت 100% بما في ذلك المساعد الذكي والتسجيل الصوتي والتقارير والفواتير.
                    </p>
                    <div className="w-full grid grid-cols-2 gap-2 pt-2 text-xs">
                      <div className="rounded-xl border p-3" style={{ background: 'var(--surface-soft)', borderColor: 'var(--border)' }}>
                        <span className="block" style={{ color: 'var(--muted)' }}>الأصناف</span>
                        <strong className="text-base font-black tabular-nums">{inventoryValuation.totalItems}</strong>
                      </div>
                      <div className="rounded-xl border p-3" style={{ background: 'var(--surface-soft)', borderColor: 'var(--border)' }}>
                        <span className="block" style={{ color: 'var(--muted)' }}>الفواتير</span>
                        <strong className="text-base font-black tabular-nums">{data.invoices.length}</strong>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Dock — exact 5-item Personal SANAD & mockup dock with center + FAB */}
      <nav className="mobile-dock" aria-label="تنقل الحساب التجاري">
        <button
          type="button"
          className={`mobile-dock-item ${view === 'overview' ? 'active' : ''}`}
          onClick={() => setView('overview')}
        >
          <LayoutDashboard size={22} strokeWidth={view === 'overview' ? 2.4 : 2} />
          <span>الرئيسية</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-item ${view === 'services' || view === 'inventory' || view === 'sales' || view === 'purchases' || view === 'parties' || view === 'vouchers' || view === 'warehouses' || view === 'cashboxes' || view === 'currencies' ? 'active' : ''}`}
          onClick={() => setView('services')}
        >
          <Briefcase size={22} strokeWidth={view === 'services' ? 2.4 : 2} />
          <span>الخدمات</span>
        </button>

        <div className="mobile-dock-fab-slot">
          <button
            type="button"
            className="mobile-dock-fab"
            onClick={() => setQuickMenuOpen(true)}
            aria-label="إجراء سريع"
          >
            <Plus size={25} strokeWidth={2.5} />
          </button>
        </div>

        <button
          type="button"
          className={`mobile-dock-item ${view === 'reports' ? 'active' : ''}`}
          onClick={() => setView('reports')}
        >
          <BarChart3 size={22} strokeWidth={view === 'reports' ? 2.4 : 2} />
          <span>التقارير</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-item ${view === 'profile' || view === 'settings' ? 'active' : ''}`}
          onClick={() => setView('profile')}
        >
          <UserRound size={22} strokeWidth={view === 'profile' ? 2.4 : 2} />
          <span>الملف</span>
        </button>
      </nav>

      {/* Center + Quick Create Modal */}
      <Modal open={quickMenuOpen} onClose={() => setQuickMenuOpen(false)} title="إضافة سريعة">
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { label: 'فاتورة بيع (POS)', icon: <DuoNewInvoice size={26} />, action: () => setView('sales') },
            { label: 'فاتورة شراء', icon: <DuoInvoices size={26} />, action: () => setView('purchases') },
            { label: 'إدارة المخزون', icon: <DuoCategories size={26} />, action: () => setView('inventory') },
            { label: 'سند قبض أو صرف', icon: <DuoIncome size={26} />, action: () => setView('vouchers') },
            { label: 'عميل / مورد', icon: <DuoPeople size={26} />, action: () => setView('parties') },
            { label: 'مساعد سند الذكي', icon: <DuoBot size={26} />, action: () => setView('assistant') },
            { label: 'تسجيل بالصوت', icon: <Mic size={22} style={{ color: 'var(--color-brand)' }} />, action: () => setVoiceModalOpen(true) },
            { label: 'التقارير والأرباح', icon: <DuoReports size={26} />, action: () => setView('reports') },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setQuickMenuOpen(false)
                item.action()
              }}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border p-4 text-center cursor-pointer transition-transform active:scale-[0.98]"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--border)',
                boxShadow: '0 4px 14px rgba(15, 23, 42, .04)',
              }}
            >
              <span
                className="grid h-11 w-11 place-items-center rounded-full"
                style={{ background: 'var(--color-brand-soft)' }}
              >
                {item.icon}
              </span>
              <span className="text-xs font-extrabold" style={{ color: 'var(--ink)' }}>{item.label}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Warehouse Modal */}
      <Modal open={warehouseModalOpen} onClose={() => setWarehouseModalOpen(false)} title={editingWarehouseId ? 'تعديل مستودع' : 'إضافة مستودع جديد'}>
        <div className="form-stack">
          <Field label="اسم المستودع *">
            <input className="form-input" value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="مثال: مستودع الجملة" />
          </Field>
          <Field label="الموقع">
            <input className="form-input" value={whLocation} onChange={(e) => setWhLocation(e.target.value)} placeholder="مثال: الدور الأول" />
          </Field>
          <Field label="ملاحظات">
            <input className="form-input" value={whNotes} onChange={(e) => setWhNotes(e.target.value)} placeholder="اختياري" />
          </Field>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-[var(--color-brand)]" checked={whDefault} onChange={(e) => setWhDefault(e.target.checked)} />
            تعيين كمستودع افتراضي للمبيعات والمشتريات
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setWarehouseModalOpen(false)}>إلغاء</Button>
            <Button type="button" onClick={() => void saveWarehouse()}>
              <Check size={15} /> حفظ المستودع
            </Button>
          </div>
        </div>
      </Modal>

      {/* Cashbox Modal */}
      <Modal open={cashboxModalOpen} onClose={() => setCashboxModalOpen(false)} title={editingCashboxId ? 'تعديل صندوق' : 'إضافة صندوق جديد'}>
        <div className="form-stack">
          <Field label="اسم الصندوق *">
            <input className="form-input" value={cbName} onChange={(e) => setCbName(e.target.value)} placeholder="مثال: صندوق المبيعات اليومي" />
          </Field>
          <div className="form-grid-two">
            <Field label="النوع">
              <select className="form-input" value={cbType} onChange={(e) => setCbType(e.target.value as BusinessCashboxType)}>
                {Object.entries(CASHBOX_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </Field>
            <Field label="العملة">
              <select className="form-input" value={cbCurrency} onChange={(e) => setCbCurrency(e.target.value)}>
                {data.currencies.map((c) => (
                  <option key={c.code} value={c.code}>{c.code}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="الرصيد الافتتاحي">
            <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={cbOpening} onChange={(e) => setCbOpening(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className="accent-[var(--color-brand)]" checked={cbDefault} onChange={(e) => setCbDefault(e.target.checked)} />
            تعيين كصندوق افتراضي
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCashboxModalOpen(false)}>إلغاء</Button>
            <Button type="button" onClick={() => void saveCashbox()}>
              <Check size={15} /> حفظ الصندوق
            </Button>
          </div>
        </div>
      </Modal>

      <ThemePickerModal
        open={themePickerOpen}
        value={activeThemePref}
        appTheme={activeTheme}
        onClose={() => setThemePickerOpen(false)}
        onApply={applyAppAppearance}
      />

      <AccountSwitcherModal
        open={switcherOpen}
        currentAccountId={session.accountId}
        currentAccountType="business"
        initialTab={switcherTab}
        onClose={() => setSwitcherOpen(false)}
        onSwitchAuthenticated={onSwitchSession}
        onLaunchBusinessWizard={() => setWizardOpen(true)}
        onLockCurrent={onLock}
      />

      <VoiceEntryModal
        open={voiceModalOpen}
        mode="business"
        defaultCurrency={data.settings.baseCurrency}
        defaultAccountId={activeCashboxes.find((c) => c.isDefault)?.id ?? activeCashboxes[0]?.id ?? ''}
        accounts={activeCashboxes.map((c) => ({ id: c.id, label: `${c.name} (${c.currency})`, currency: c.currency }))}
        onClose={() => setVoiceModalOpen(false)}
        onConfirm={async (payload: ConfirmedVoiceEntryPayload) => {
          if (payload.intent === 'sale') {
            setSalesPrefill({ customerName: payload.partyName || '', note: payload.note || '' })
            setSalesMountKey((k) => k + 1)
            setView('sales')
            setToast(`تم تجهيز فاتورة بيع${payload.partyName ? ` لـ ${payload.partyName}` : ''}؛ اختر الأصناف لإصدارها.`)
            return
          }
          if (payload.intent === 'purchase') {
            setPurchasesPrefill({ supplierName: payload.partyName || '', note: payload.note || '' })
            setPurchasesMountKey((k) => k + 1)
            setView('purchases')
            setToast(`تم تجهيز فاتورة مشتريات${payload.partyName ? ` من ${payload.partyName}` : ''}؛ اختر الأصناف لاعتمادها.`)
            return
          }
          const voucherKind =
            payload.intent === 'receipt' || payload.intent === 'payment' || payload.intent === 'income' || payload.intent === 'expense'
              ? payload.intent
              : 'expense'
          await commit((draft) => {
            let linkedPartyId: string | undefined
            if (payload.partyName && (voucherKind === 'receipt' || voucherKind === 'payment')) {
              const existing = draft.parties.find((p) => !p.archived && p.name.trim() === payload.partyName.trim())
              if (existing) {
                linkedPartyId = existing.id
              } else {
                const created = upsertBusinessParty(draft, {
                  name: payload.partyName.trim(),
                  role: voucherKind === 'receipt' ? 'customer' : 'supplier',
                })
                linkedPartyId = created.id
              }
            }
            applyGeneralVoucher(draft, {
              kind: voucherKind,
              cashboxId: payload.accountOrCashboxId,
              amount: payload.amount,
              currency: payload.currency,
              category: payload.category,
              partyId: linkedPartyId,
              date: payload.date,
              note: payload.note,
            })
          })
          setToast(`تم تسجيل ${payload.category} (${formatMoney(payload.amount, payload.currency, data.settings.numberFormat)}) بالصوت بنجاح.`)
        }}
      />

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  )
}
