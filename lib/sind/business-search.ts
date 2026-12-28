import { getInventoryValuation } from './business-inventory'
import { getPartyBalance } from './business-parties'
import type { BusinessVaultData } from './business-types'

export type BusinessSearchEntity =
  | 'item'
  | 'party'
  | 'invoice'
  | 'voucher'
  | 'warehouse'
  | 'cashbox'
  | 'draft'

export interface BusinessSearchResult {
  id: string
  entity: BusinessSearchEntity
  entityLabel: string
  title: string
  detail: string
  date?: string
  amount?: number
  currency?: string
  targetView: 'inventory' | 'parties' | 'sales' | 'purchases' | 'vouchers' | 'warehouses' | 'cashboxes'
}

export interface BusinessAlertItem {
  id: string
  severity: 'critical' | 'warning' | 'info'
  category: 'stock' | 'expiry' | 'credit' | 'backup' | 'drafts'
  title: string
  detail: string
  targetView: 'inventory' | 'parties' | 'sales' | 'vouchers' | 'settings'
}

function normalizeArabicText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim()
}

export function searchBusinessVault(
  data: BusinessVaultData,
  query: string,
  entityFilter?: BusinessSearchEntity | 'all',
): BusinessSearchResult[] {
  const q = normalizeArabicText(query)
  if (!q) return []
  const matches = (val?: string | number) =>
    val !== undefined && val !== null && normalizeArabicText(String(val)).includes(q)

  const allow = (e: BusinessSearchEntity) => !entityFilter || entityFilter === 'all' || entityFilter === e
  const currency = data.settings.baseCurrency
  const results: BusinessSearchResult[] = []

  if (allow('item')) {
    for (const item of data.items) {
      if (matches(item.name) || matches(item.code) || matches(item.barcode) || matches(item.description)) {
        results.push({
          id: item.id,
          entity: 'item',
          entityLabel: 'صنف',
          title: item.name,
          detail: `${item.code}${item.barcode ? ` · باركود ${item.barcode}` : ''}`,
          amount: item.prices.retail,
          currency,
          targetView: 'inventory',
        })
      }
    }
  }

  if (allow('party')) {
    for (const party of data.parties) {
      if (matches(party.name) || matches(party.code) || matches(party.phone) || matches(party.address)) {
        const bal = getPartyBalance(data, party.id).netBalance
        const roleTxt = party.role === 'customer' ? 'عميل' : party.role === 'supplier' ? 'مورد' : 'عميل ومورد'
        results.push({
          id: party.id,
          entity: 'party',
          entityLabel: roleTxt,
          title: party.name,
          detail: `${party.code}${party.phone ? ` · ${party.phone}` : ''} · الرصيد: ${bal}`,
          amount: Math.abs(bal),
          currency,
          targetView: 'parties',
        })
      }
    }
  }

  if (allow('invoice')) {
    for (const inv of data.invoices) {
      if (matches(inv.number) || matches(inv.customerName) || matches(inv.note) || matches(inv.total)) {
        const isPur = inv.kind === 'purchase' || inv.kind === 'purchase_return'
        const label =
          inv.kind === 'sale'
            ? 'فاتورة مبيعات'
            : inv.kind === 'sale_return'
              ? 'مرتجع مبيعات'
              : inv.kind === 'purchase'
                ? 'فاتورة مشتريات'
                : 'مرتجع مشتريات'
        results.push({
          id: inv.id,
          entity: 'invoice',
          entityLabel: label,
          title: `${inv.number} — ${inv.customerName}`,
          detail: `${inv.warehouseName}${inv.note ? ` · ${inv.note}` : ''}`,
          date: inv.date,
          amount: inv.total,
          currency: inv.currency,
          targetView: isPur ? 'purchases' : 'sales',
        })
      }
    }
  }

  if (allow('voucher')) {
    for (const mv of data.cashMovements) {
      if (matches(mv.reference) || matches(mv.category) || matches(mv.note) || matches(mv.cashboxName) || matches(mv.amount)) {
        results.push({
          id: mv.id,
          entity: 'voucher',
          entityLabel: mv.direction === 'in' ? 'سند قبض / وارد' : 'سند صرف / صادر',
          title: `${mv.category} (${mv.reference})`,
          detail: `${mv.cashboxName}${mv.note ? ` · ${mv.note}` : ''}`,
          date: mv.date,
          amount: mv.amount,
          currency: mv.currency,
          targetView: 'vouchers',
        })
      }
    }
  }

  if (allow('warehouse')) {
    for (const wh of data.warehouses) {
      if (matches(wh.name) || matches(wh.code) || matches(wh.location)) {
        results.push({
          id: wh.id,
          entity: 'warehouse',
          entityLabel: 'مستودع',
          title: wh.name,
          detail: `${wh.code}${wh.location ? ` · ${wh.location}` : ''}`,
          targetView: 'warehouses',
        })
      }
    }
  }

  if (allow('cashbox')) {
    for (const cb of data.cashboxes) {
      if (matches(cb.name) || matches(cb.currency)) {
        results.push({
          id: cb.id,
          entity: 'cashbox',
          entityLabel: 'صندوق',
          title: cb.name,
          detail: `العملة: ${cb.currency}`,
          targetView: 'cashboxes',
        })
      }
    }
  }

  if (allow('draft')) {
    for (const d of data.drafts) {
      if (matches(d.label) || matches(d.customerName) || matches(d.note)) {
        results.push({
          id: d.id,
          entity: 'draft',
          entityLabel: 'مسودة معلّقة',
          title: d.label,
          detail: `${d.lines.length} أصناف`,
          date: d.createdAt.slice(0, 10),
          targetView: 'vouchers',
        })
      }
    }
  }

  return results.slice(0, 100)
}

export function buildBusinessAlerts(data: BusinessVaultData, refDate?: string): BusinessAlertItem[] {
  const alerts: BusinessAlertItem[] = []
  const today = refDate || new Date().toISOString().slice(0, 10)
  const val = getInventoryValuation(data, undefined, today)

  if (val.outOfStockCount > 0) {
    alerts.push({
      id: 'alert-out-of-stock',
      severity: 'critical',
      category: 'stock',
      title: `نفاد مخزون (${val.outOfStockCount} صنف)`,
      detail: 'توجد أصناف رصيدها صفر في المستودعات ولا يمكن بيعها حتى إعادة التوريد.',
      targetView: 'inventory',
    })
  }

  if (val.lowStockCount > 0) {
    alerts.push({
      id: 'alert-low-stock',
      severity: 'warning',
      category: 'stock',
      title: `أصناف منخفضة الكمية (${val.lowStockCount})`,
      detail: 'وصلت إلى حد إعادة الطلب أو أقل؛ يُنصح بإصدار أمر شراء لتفادي النفاد.',
      targetView: 'inventory',
    })
  }

  for (const batch of val.expiringBatches.slice(0, 10)) {
    const expired = batch.daysLeft < 0
    alerts.push({
      id: `alert-exp-${batch.itemId}-${batch.batchNumber}`,
      severity: expired ? 'critical' : 'warning',
      category: 'expiry',
      title: expired
        ? `دفعة منتهية الصلاحية: ${batch.itemName}`
        : `دفعة قريبة الانتهاء: ${batch.itemName}`,
      detail: `تشغيلة ${batch.batchNumber || '—'} · الكمية ${batch.qty} · ${batch.warehouseName} · ${expired ? `منتهية منذ ${Math.abs(batch.daysLeft)} يوم` : `متبقي ${batch.daysLeft} يوم`}`,
      targetView: 'inventory',
    })
  }

  for (const party of data.parties) {
    if (party.archived || party.creditLimit <= 0) continue
    const bal = getPartyBalance(data, party.id).netBalance
    if (bal > party.creditLimit) {
      alerts.push({
        id: `alert-credit-${party.id}`,
        severity: 'warning',
        category: 'credit',
        title: `تجاوز حد ائتماني: ${party.name}`,
        detail: `الرصيد المستحق ${bal} تجاوز الحد المسموح ${party.creditLimit} ${data.settings.baseCurrency}.`,
        targetView: 'parties',
      })
    }
  }

  if (data.drafts.length > 0) {
    alerts.push({
      id: 'alert-drafts',
      severity: 'info',
      category: 'drafts',
      title: `فواتير ومسودات معلّقة (${data.drafts.length})`,
      detail: 'توجد مسودات مبيعات لم تُعتمد أو تُحذف بعد.',
      targetView: 'vouchers',
    })
  }

  const lastBackup = data.settings.lastBackupAt
  const daysSinceBackup = lastBackup
    ? Math.floor((Date.parse(today) - Date.parse(lastBackup.slice(0, 10))) / 86_400_000)
    : null
  if (daysSinceBackup === null || daysSinceBackup >= 7) {
    alerts.push({
      id: 'alert-backup',
      severity: 'info',
      category: 'backup',
      title: daysSinceBackup === null ? 'لم تُصدّر نسخة احتياطية بعد' : `مرّ ${daysSinceBackup} يوم على آخر نسخة احتياطية`,
      detail: 'احفظ نسخة احتياطية تجارية مشفّرة لحماية سجلاتك على الجهاز.',
      targetView: 'settings',
    })
  }

  const order = { critical: 0, warning: 1, info: 2 }
  return alerts.sort((a, b) => order[a.severity] - order[b.severity])
}
