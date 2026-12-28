import { getInventoryValuation, getItemTotalQty } from './business-inventory'
import { getAllPartiesTotals, getPartyBalance } from './business-parties'
import { getProfitAndLossReport, getPurchaseSummary, getTopSellingItems } from './business-reports'
import { getCashboxLiveBalance, getSalesSummary } from './business-sales'
import { buildBusinessAlerts, searchBusinessVault } from './business-search'
import type { BusinessVaultData } from './business-types'

export type BusinessAiIntent =
  | 'welcome'
  | 'today_sales'
  | 'month_profit'
  | 'inventory_check'
  | 'debts_summary'
  | 'cashboxes'
  | 'alerts'
  | 'party_statement'
  | 'purchases_summary'
  | 'top_items'
  | 'search_results'

export interface BusinessAiStat {
  label: string
  value: string
  tone?: 'default' | 'brand' | 'success' | 'danger'
}

export interface BusinessAiRow {
  title: string
  subtitle?: string
  value?: string
  tone?: 'default' | 'brand' | 'success' | 'danger'
}

export interface BusinessAiResponse {
  id: string
  query: string
  intent: BusinessAiIntent
  title: string
  summary: string
  currency: string
  stats?: BusinessAiStat[]
  rows?: BusinessAiRow[]
  suggestions?: string[]
  navigateTo?: 'sales' | 'purchases' | 'inventory' | 'parties' | 'reports' | 'cashboxes' | 'search' | 'vouchers'
  createdAt: string
}

function roundMoney(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function normalizeAr(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function todayIso(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function monthStartIso(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

function fmt(amount: number, currency: string): string {
  const n = roundMoney(amount).toLocaleString('en-US', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return `${n} ${currency}`
}

function makeId(): string {
  return `bai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export const BUSINESS_AI_SUGGESTIONS: string[] = [
  'طلع لي مبيعات اليوم',
  'اجرد المخزون',
  'كم أرباح هذا الشهر؟',
  'اعرض الديون',
  'أرصدة الصناديق',
  'الأكثر مبيعاً',
]

export function runOfflineBusinessAi(
  data: BusinessVaultData,
  rawQuery: string,
  now = new Date(),
): BusinessAiResponse {
  const query = rawQuery.trim()
  const q = normalizeAr(query)
  const currency = data.settings.baseCurrency
  const today = todayIso(now)
  const monthStart = monthStartIso(today)
  const createdAt = now.toISOString()

  if (!query) {
    return {
      id: makeId(),
      query: '',
      intent: 'welcome',
      title: `أهلاً بك في مساعد سند التجاري`,
      summary: 'أعمل محلياً بالكامل دون إنترنت. اسألني عن المبيعات، الأرباح، جرد المخزون، الديون، الصناديق، أو أي عميل أو صنف.',
      currency,
      suggestions: BUSINESS_AI_SUGGESTIONS.slice(0, 4),
      createdAt,
    }
  }

  // 1. Check if query matches a specific party name for a direct statement
  const activeParties = data.parties.filter((p) => !p.archived)
  const matchedParty = activeParties.find((p) => {
    const pn = normalizeAr(p.name)
    return pn.length >= 2 && (q.includes(pn) || (p.phone && q.includes(p.phone)))
  })
  if (
    matchedParty &&
    (q.includes('حساب') || q.includes('كشف') || q.includes('دين') || q.includes('رصيد') || q.includes('عميل') || q.includes('مورد') || q === normalizeAr(matchedParty.name))
  ) {
    const bal = getPartyBalance(data, matchedParty.id)
    const entries = data.partyLedgerEntries
      .filter((e) => e.partyId === matchedParty.id)
      .slice(-6)
      .reverse()
    return {
      id: makeId(),
      query,
      intent: 'party_statement',
      title: `كشف حساب: ${matchedParty.name}`,
      summary:
        bal.netBalance > 0
          ? `صافي المستحق لنا على ${matchedParty.name} هو ${fmt(bal.netBalance, currency)}.`
          : bal.netBalance < 0
            ? `صافي المستحق علينا لصالح ${matchedParty.name} هو ${fmt(Math.abs(bal.netBalance), currency)}.`
            : `رصيد ${matchedParty.name} متزن بالكامل حالياً.`,
      currency,
      stats: [
        { label: 'مدين (لنا عليه)', value: fmt(bal.totalDebit, currency), tone: 'success' },
        { label: 'دائن (له علينا)', value: fmt(bal.totalCredit, currency), tone: 'brand' },
        {
          label: 'صافي الرصيد',
          value: fmt(Math.abs(bal.netBalance), currency),
          tone: bal.netBalance > 0 ? 'success' : bal.netBalance < 0 ? 'brand' : 'default',
        },
      ],
      rows: entries.map((e) => ({
        title: `${e.reference}${e.note ? ` · ${e.note}` : ''}`,
        subtitle: e.date,
        value: e.debit > 0 ? `+${fmt(e.debit, currency)}` : `−${fmt(e.credit, currency)}`,
        tone: e.debit > 0 ? 'brand' : 'success',
      })),
      navigateTo: 'parties',
      createdAt,
    }
  }

  // 2. Today's sales
  if (
    (q.includes('مبيع') || q.includes('بعت') || q.includes('فواتير')) &&
    (q.includes('يوم') || q.includes('نهار') || !q.includes('شهر'))
  ) {
    const todaySales = getSalesSummary(data, today, today)
    const allSales = getSalesSummary(data)
    const useToday = todaySales.salesCount > 0 || q.includes('يوم')
    const target = useToday ? todaySales : allSales
    return {
      id: makeId(),
      query,
      intent: 'today_sales',
      title: useToday ? 'مبيعات اليوم' : 'ملخص المبيعات الكلي',
      summary: useToday
        ? `مبيعات اليوم: ${fmt(target.netSales, currency)} من ${target.salesCount} فاتورة.`
        : `لا توجد فواتير اليوم بعد؛ إجمالي المبيعات المسجلة: ${fmt(target.netSales, currency)} من ${target.salesCount} فاتورة.`,
      currency,
      stats: [
        { label: 'صافي المبيعات', value: fmt(target.netSales, currency), tone: 'brand' },
        { label: 'عدد الفواتير', value: String(target.salesCount) },
        { label: 'الربح التقديري', value: fmt(target.netProfit, currency), tone: target.netProfit >= 0 ? 'success' : 'danger' },
        { label: 'المرتجعات', value: fmt(target.returnsTotal, currency), tone: target.returnsTotal > 0 ? 'danger' : 'default' },
      ],
      navigateTo: 'sales',
      suggestions: ['كم أرباح هذا الشهر؟', 'الأكثر مبيعاً'],
      createdAt,
    }
  }

  // 3. Top selling items
  if (q.includes('اكثر') || q.includes('افضل') || q.includes('مبيعا')) {
    const top = getTopSellingItems(data, undefined, undefined, 6)
    return {
      id: makeId(),
      query,
      intent: 'top_items',
      title: 'الأصناف الأكثر مبيعاً',
      summary: top.length > 0 ? `أعلى ${top.length} أصناف حسب صافي الإيراد.` : 'لا توجد مبيعات مسجلة لترتيب الأصناف بعد.',
      currency,
      rows: top.map((item, i) => ({
        title: `${i + 1}. ${item.itemName}`,
        subtitle: `الكمية: ${item.qtySold}`,
        value: fmt(item.revenue, currency),
        tone: 'success',
      })),
      navigateTo: 'reports',
      createdAt,
    }
  }

  // 4. Profits / P&L (month or overall)
  if (q.includes('ربح') || q.includes('ارباح') || q.includes('خسار') || q.includes('تقرير')) {
    const isMonth = q.includes('شهر')
    const pnl = isMonth ? getProfitAndLossReport(data, monthStart, today) : getProfitAndLossReport(data)
    return {
      id: makeId(),
      query,
      intent: 'month_profit',
      title: isMonth ? 'أرباح هذا الشهر' : 'ملخص الأرباح والخسائر',
      summary: `صافي الربح: ${fmt(pnl.netProfit, currency)} (مبيعات صافية ${fmt(pnl.netSales, currency)} − تكلفة ${fmt(pnl.cogs, currency)} − مصروفات ${fmt(pnl.operatingExpenses, currency)}).`,
      currency,
      stats: [
        { label: 'صافي المبيعات', value: fmt(pnl.netSales, currency) },
        { label: 'مجمل الربح', value: fmt(pnl.grossProfit, currency), tone: 'success' },
        { label: 'المصروفات', value: fmt(pnl.operatingExpenses, currency), tone: 'danger' },
        { label: 'صافي الربح', value: fmt(pnl.netProfit, currency), tone: pnl.netProfit >= 0 ? 'success' : 'danger' },
      ],
      navigateTo: 'reports',
      suggestions: ['طلع لي مبيعات اليوم', 'أرصدة الصناديق'],
      createdAt,
    }
  }

  // 5. Inventory check / stocktake summary
  if (q.includes('مخزون') || q.includes('جرد') || q.includes('اجرد') || q.includes('نواقص') || q.includes('نافد')) {
    const val = getInventoryValuation(data)
    const attention = data.items
      .filter((i) => !i.archived)
      .map((i) => ({ item: i, qty: getItemTotalQty(data, i.id) }))
      .filter(({ item, qty }) => qty <= 0 || (item.reorderPoint > 0 && qty <= item.reorderPoint))
      .slice(0, 8)
    return {
      id: makeId(),
      query,
      intent: 'inventory_check',
      title: 'جرد وتقييم المخزون',
      summary: `لديك ${val.totalItems} صنفاً نشطاً بإجمالي ${val.totalUnits} وحدة وقيمة تكلفة ${fmt(val.totalCostValue, currency)}.`,
      currency,
      stats: [
        { label: 'الأصناف النشطة', value: String(val.totalItems) },
        { label: 'قيمة التكلفة', value: fmt(val.totalCostValue, currency), tone: 'brand' },
        { label: 'منخفض / نافد', value: `${val.lowStockCount} / ${val.outOfStockCount}`, tone: val.lowStockCount + val.outOfStockCount > 0 ? 'danger' : 'success' },
        { label: 'قريب الانتهاء', value: String(val.expiringSoonCount) },
      ],
      rows: attention.map(({ item, qty }) => ({
        title: item.name,
        subtitle: `الكود: ${item.code} · الحد: ${item.reorderPoint}`,
        value: qty <= 0 ? 'نافد (0)' : `متبقي ${qty}`,
        tone: qty <= 0 ? 'danger' : 'brand',
      })),
      navigateTo: 'inventory',
      createdAt,
    }
  }

  // 6. Purchases summary
  if (q.includes('مشتري') || q.includes('شراء')) {
    const pur = getPurchaseSummary(data)
    return {
      id: makeId(),
      query,
      intent: 'purchases_summary',
      title: 'ملخص المشتريات',
      summary: `صافي المشتريات: ${fmt(pur.netPurchases, currency)} من ${pur.purchaseCount} فاتورة.`,
      currency,
      stats: [
        { label: 'إجمالي المشتريات', value: fmt(pur.grossPurchases, currency) },
        { label: 'المرتجعات', value: fmt(pur.returnsTotal, currency), tone: 'danger' },
        { label: 'المدفوع نقداً', value: fmt(pur.paidCash, currency), tone: 'success' },
        { label: 'المتبقي آجل', value: fmt(pur.creditRemaining, currency), tone: 'brand' },
      ],
      navigateTo: 'purchases',
      createdAt,
    }
  }

  // 7. Debts / receivables & payables
  if (q.includes('دين') || q.includes('ديون') || q.includes('ذمم') || q.includes('عملا') || q.includes('مورد')) {
    const totals = getAllPartiesTotals(data)
    const topDebtors = data.parties
      .filter((p) => !p.archived)
      .map((p) => ({ party: p, bal: getPartyBalance(data, p.id).netBalance }))
      .filter((r) => r.bal !== 0)
      .sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal))
      .slice(0, 6)
    return {
      id: makeId(),
      query,
      intent: 'debts_summary',
      title: 'ملخص الديون والذمم',
      summary: `لنا عند العملاء ${fmt(totals.totalReceivable, currency)}، وعلينا للموردين ${fmt(totals.totalPayable, currency)}.`,
      currency,
      stats: [
        { label: 'لنا عند العملاء', value: fmt(totals.totalReceivable, currency), tone: 'success' },
        { label: 'علينا للموردين', value: fmt(totals.totalPayable, currency), tone: 'brand' },
        { label: 'صافي الذمم', value: fmt(totals.netPosition, currency) },
      ],
      rows: topDebtors.map(({ party, bal }) => ({
        title: party.name,
        subtitle: bal > 0 ? 'لنا عليه' : 'علينا له',
        value: fmt(Math.abs(bal), currency),
        tone: bal > 0 ? 'success' : 'brand',
      })),
      navigateTo: 'parties',
      createdAt,
    }
  }

  // 8. Cashboxes & balances
  if (q.includes('صندوق') || q.includes('صناديق') || q.includes('خزين') || q.includes('رصيد')) {
    const boxes = data.cashboxes.filter((c) => !c.archived)
    return {
      id: makeId(),
      query,
      intent: 'cashboxes',
      title: 'أرصدة الصناديق والخزائن',
      summary: `لديك ${boxes.length} صندوقاً نشطاً في النشاط التجاري.`,
      currency,
      rows: boxes.map((box) => {
        const live = getCashboxLiveBalance(data, box.id, box.currency)
        return {
          title: box.name,
          subtitle: box.currency,
          value: fmt(live, box.currency),
          tone: live >= 0 ? 'success' : 'danger',
        }
      }),
      navigateTo: 'cashboxes',
      createdAt,
    }
  }

  // 9. Smart Alerts
  if (q.includes('تنبيه') || q.includes('تحذير') || q.includes('ملاحظات')) {
    const alerts = buildBusinessAlerts(data, today)
    return {
      id: makeId(),
      query,
      intent: 'alerts',
      title: `التنبيهات الذكية (${alerts.length})`,
      summary: alerts.length > 0 ? `يوجد ${alerts.length} تنبيه يحتاج مراجعتك.` : 'لا توجد تنبيهات نشطة — كل شيء منتظم.',
      currency,
      rows: alerts.slice(0, 8).map((a) => ({
        title: a.title,
        subtitle: a.detail,
        tone: a.severity === 'critical' ? 'danger' : 'brand',
      })),
      navigateTo: 'search',
      createdAt,
    }
  }

  // 10. General search across business vault
  const cleanSearch = query.replace(/^(ابحث عن|دور على|فتش عن|بحث)\s*/i, '').trim() || query
  const hits = searchBusinessVault(data, cleanSearch, 'all').slice(0, 8)
  return {
    id: makeId(),
    query,
    intent: 'search_results',
    title: hits.length > 0 ? `نتائج البحث عن «${cleanSearch}» (${hits.length})` : `لم أجد نتائج مطابقة لـ «${cleanSearch}»`,
    summary:
      hits.length > 0
        ? 'اضغط على القسم المطلوب لفتح التفاصيل الكاملة.'
        : 'جرّب أحد الأوامر السريعة مثل: مبيعات اليوم، اجرد المخزون، كم أرباح هذا الشهر؟',
    currency,
    rows: hits.map((h) => ({
      title: h.title,
      subtitle: `${h.entityLabel} · ${h.detail}`,
      value: h.amount !== undefined ? fmt(h.amount, h.currency ?? currency) : h.date,
    })),
    suggestions: hits.length === 0 ? BUSINESS_AI_SUGGESTIONS.slice(0, 4) : undefined,
    navigateTo: hits.length > 0 ? 'search' : undefined,
    createdAt,
  }
}
