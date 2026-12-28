'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  ArrowUpDown,
  ChevronLeft,
  ClipboardCheck,
  Download,
  Layers,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  Tags,
  Trash2,
  X,
} from 'lucide-react'
import {
  MOVEMENT_TYPE_LABELS,
  applyStockMovement,
  applyStocktake,
  applyWarehouseTransfer,
  computeWeightedAverageCost,
  getInventoryValuation,
  getItemAvailableQty,
  getItemTotalQty,
  getStockBalanceRecord,
  isIncomingMovement,
} from '@/lib/sind/business-inventory'
import {
  createBusinessActivity,
  type BusinessCategory,
  type BusinessItem,
  type BusinessItemVariant,
  type BusinessPriceTierId,
  type BusinessStockMovementType,
  type BusinessUnit,
  type BusinessVaultData,
} from '@/lib/sind/business-types'
import { exportExcel, localToday } from '@/lib/sind/browser'
import { formatDate, formatMoney, newId, roundMoney } from '@/lib/sind/calculations'
import { Button, EmptyState, Field, Modal } from '../ui'

type InventoryTab = 'items' | 'catalog' | 'movements' | 'transfers' | 'stocktake' | 'ledger'

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]>
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike

export function InventoryPanel({
  data,
  onCommit,
  onNotify,
}: {
  data: BusinessVaultData
  onCommit: (mutate: (draft: BusinessVaultData) => void) => Promise<void>
  onNotify: (message: string) => void
}) {
  const [tab, setTab] = useState<InventoryTab>('items')

  const activeWarehouses = useMemo(() => data.warehouses.filter((w) => !w.archived), [data.warehouses])
  const defaultWarehouseId = activeWarehouses.find((w) => w.isDefault)?.id ?? activeWarehouses[0]?.id ?? ''
  const activeCategories = useMemo(() => data.categories.filter((c) => !c.archived), [data.categories])
  const activeUnits = useMemo(() => data.units.filter((u) => !u.archived), [data.units])
  const activeItems = useMemo(() => data.items.filter((i) => !i.archived), [data.items])
  const enabledTiers = useMemo(() => data.priceTiers.filter((t) => t.enabled), [data.priceTiers])
  const currency = data.settings.baseCurrency
  const nf = data.settings.numberFormat

  const categoryMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c.name])), [data.categories])
  const unitMap = useMemo(() => new Map(data.units.map((u) => [u.id, u.name])), [data.units])
  const warehouseMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w.name])), [data.warehouses])

  const tierLabel = (id: BusinessPriceTierId) =>
    data.priceTiers.find((t) => t.id === id)?.label ??
    (id === 'retail' ? 'تجزئة' : id === 'semi_wholesale' ? 'نصف جملة' : 'جملة')

  // ---------------- ITEMS STATE ----------------
  const [searchQuery, setSearchQuery] = useState('')
  const [filterCategoryId, setFilterCategoryId] = useState('')
  const [filterWarehouseId, setFilterWarehouseId] = useState('')
  const [showArchivedItems, setShowArchivedItems] = useState(false)

  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [itName, setItName] = useState('')
  const [itCode, setItCode] = useState('')
  const [itBarcode, setItBarcode] = useState('')
  const [itCategoryId, setItCategoryId] = useState('')
  const [itUnitId, setItUnitId] = useState('')
  const [itDescription, setItDescription] = useState('')
  const [itDefaultCost, setItDefaultCost] = useState('0')
  const [itRetail, setItRetail] = useState('0')
  const [itSemi, setItSemi] = useState('0')
  const [itWholesale, setItWholesale] = useState('0')
  const [itReorder, setItReorder] = useState('0')
  const [itTrackExpiry, setItTrackExpiry] = useState(false)
  const [itHasVariants, setItHasVariants] = useState(false)
  const [itVariants, setItVariants] = useState<BusinessItemVariant[]>([])
  const [itOpeningQty, setItOpeningQty] = useState('')
  const [itOpeningWh, setItOpeningWh] = useState(defaultWarehouseId)
  const [itOpeningBatch, setItOpeningBatch] = useState('')
  const [itOpeningExpiry, setItOpeningExpiry] = useState('')

  // Barcode camera scanner state
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scannerError, setScannerError] = useState('')
  const [scannerTarget, setScannerTarget] = useState<'search' | 'item'>('item')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanTimerRef = useRef<number | null>(null)

  const stopScanner = () => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current)
      scanTimerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setScannerOpen(false)
  }

  useEffect(() => {
    return () => {
      if (scanTimerRef.current !== null) window.clearInterval(scanTimerRef.current)
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
    }
  }, [])

  async function startScanner(target: 'search' | 'item') {
    setScannerTarget(target)
    setScannerError('')
    const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      onNotify('المسح بالكاميرا غير مدعوم في هذا المتصفح؛ أدخل الباركود يدوياً أو استخدم قارئ الباركود.')
      return
    }
    try {
      setScannerOpen(true)
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      const detector = new Detector({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
      })
      scanTimerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return
        try {
          const codes = await detector.detect(videoRef.current)
          const raw = codes[0]?.rawValue?.trim()
          if (raw) {
            if (target === 'item') setItBarcode(raw)
            else setSearchQuery(raw)
            onNotify(`تمت قراءة الباركود: ${raw}`)
            stopScanner()
          }
        } catch {
          // Ignore single frame decode failures
        }
      }, 300)
    } catch {
      stopScanner()
      setScannerError('تعذر تشغيل الكاميرا. تأكد من منح الإذن أو أدخل الباركود يدوياً.')
      onNotify('تعذر تشغيل الكاميرا؛ يمكنك كتابة الباركود يدوياً أو باستخدام قارئ USB.')
    }
  }

  function openNewItem() {
    setEditingItemId(null)
    setItName('')
    setItCode(`ITM-${String(data.items.length + 1).padStart(4, '0')}`)
    setItBarcode('')
    setItCategoryId(activeCategories[0]?.id ?? '')
    setItUnitId(activeUnits[0]?.id ?? '')
    setItDescription('')
    setItDefaultCost('0')
    setItRetail('0')
    setItSemi('0')
    setItWholesale('0')
    setItReorder('5')
    setItTrackExpiry(false)
    setItHasVariants(false)
    setItVariants([])
    setItOpeningQty('')
    setItOpeningWh(defaultWarehouseId)
    setItOpeningBatch('')
    setItOpeningExpiry('')
    setItemModalOpen(true)
  }

  function openEditItem(item: BusinessItem) {
    setEditingItemId(item.id)
    setItName(item.name)
    setItCode(item.code)
    setItBarcode(item.barcode)
    setItCategoryId(item.categoryId)
    setItUnitId(item.unitId)
    setItDescription(item.description)
    setItDefaultCost(String(item.defaultCost ?? 0))
    setItRetail(String(item.prices.retail ?? 0))
    setItSemi(String(item.prices.semi_wholesale ?? 0))
    setItWholesale(String(item.prices.wholesale ?? 0))
    setItReorder(String(item.reorderPoint ?? 0))
    setItTrackExpiry(Boolean(item.trackExpiry))
    setItHasVariants(Boolean(item.hasVariants))
    setItVariants(item.variants.map((v) => ({ ...v })))
    setItOpeningQty('')
    setItOpeningWh(defaultWarehouseId)
    setItOpeningBatch('')
    setItOpeningExpiry('')
    setItemModalOpen(true)
  }

  function addVariantRow() {
    setItVariants((prev) => [
      ...prev,
      { id: newId(), label: '', sku: '', barcode: '', priceAdjust: 0 },
    ])
  }

  async function saveItem() {
    const cleanName = itName.trim()
    if (cleanName.length < 2) {
      onNotify('أدخل اسم الصنف (حرفان على الأقل).')
      return
    }
    const cleanBarcode = itBarcode.trim()
    if (cleanBarcode) {
      const dup = data.items.find((i) => i.id !== editingItemId && i.barcode && i.barcode === cleanBarcode)
      if (dup) {
        onNotify(`هذا الباركود مستخدم مسبقاً للصنف «${dup.name}».`)
        return
      }
    }
    const defaultCost = Math.max(0, roundMoney(Number(itDefaultCost) || 0))
    const retail = Math.max(0, roundMoney(Number(itRetail) || 0))
    const semi = Math.max(0, roundMoney(Number(itSemi) || 0))
    const wholesale = Math.max(0, roundMoney(Number(itWholesale) || 0))
    const reorderPoint = Math.max(0, Number(itReorder) || 0)
    const openingQty = Number(itOpeningQty)
    const cleanVariants = itHasVariants
      ? itVariants
          .filter((v) => v.label.trim().length > 0)
          .map((v) => ({
            ...v,
            label: v.label.trim(),
            sku: v.sku.trim(),
            barcode: v.barcode.trim(),
            priceAdjust: roundMoney(Number(v.priceAdjust) || 0),
          }))
      : []

    const now = new Date().toISOString()
    try {
      await onCommit((draft) => {
        if (editingItemId) {
          const target = draft.items.find((i) => i.id === editingItemId)
          if (!target) throw new Error('الصنف غير موجود.')
          target.name = cleanName
          target.code = itCode.trim() || target.code
          target.barcode = cleanBarcode
          target.categoryId = itCategoryId
          target.unitId = itUnitId
          target.description = itDescription.trim()
          target.defaultCost = defaultCost
          target.prices = { retail, semi_wholesale: semi, wholesale }
          target.reorderPoint = reorderPoint
          target.trackExpiry = itTrackExpiry
          target.hasVariants = itHasVariants && cleanVariants.length > 0
          target.variants = cleanVariants
          target.updatedAt = now
          draft.activityLog.unshift(createBusinessActivity('تعديل صنف', 'inventory', target.name, target.id))
        } else {
          const created: BusinessItem = {
            id: newId(),
            code: itCode.trim() || `ITM-${String(draft.items.length + 1).padStart(4, '0')}`,
            barcode: cleanBarcode,
            name: cleanName,
            categoryId: itCategoryId,
            unitId: itUnitId,
            description: itDescription.trim(),
            defaultCost,
            prices: { retail, semi_wholesale: semi, wholesale },
            reorderPoint,
            trackExpiry: itTrackExpiry,
            hasVariants: itHasVariants && cleanVariants.length > 0,
            variants: cleanVariants,
            archived: false,
            createdAt: now,
            updatedAt: now,
          }
          draft.items.push(created)
          draft.activityLog.unshift(createBusinessActivity('إضافة صنف جديد', 'inventory', `${created.code} · ${created.name}`, created.id))

          if (Number.isFinite(openingQty) && openingQty > 0 && (itOpeningWh || defaultWarehouseId)) {
            applyStockMovement(draft, {
              type: 'opening',
              itemId: created.id,
              warehouseId: itOpeningWh || defaultWarehouseId,
              qty: openingQty,
              unitCost: defaultCost,
              date: localToday(),
              batchNumber: itOpeningBatch.trim() || undefined,
              expiryDate: itOpeningExpiry.trim() || undefined,
              note: 'رصيد افتتاحي عند إنشاء الصنف',
            })
          }
        }
        draft.activityLog = draft.activityLog.slice(0, 300)
      })
      setItemModalOpen(false)
      onNotify(editingItemId ? 'تم تحديث الصنف.' : 'تمت إضافة الصنف بنجاح.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حفظ الصنف.')
    }
  }

  async function toggleArchiveItem(item: BusinessItem) {
    await onCommit((draft) => {
      const target = draft.items.find((i) => i.id === item.id)
      if (!target) return
      target.archived = !target.archived
      target.updatedAt = new Date().toISOString()
      draft.activityLog.unshift(
        createBusinessActivity(target.archived ? 'أرشفة صنف' : 'استعادة صنف', 'inventory', target.name, target.id),
      )
      draft.activityLog = draft.activityLog.slice(0, 300)
    })
    onNotify(item.archived ? 'تمت استعادة الصنف.' : 'تمت أرشفة الصنف مع بقاء حركاته محفوظة.')
  }

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return data.items.filter((item) => {
      if (!showArchivedItems && item.archived) return false
      if (filterCategoryId && item.categoryId !== filterCategoryId) return false
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.variants.some((v) => v.label.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q) || v.barcode.toLowerCase().includes(q))
      )
    })
  }, [data.items, showArchivedItems, filterCategoryId, searchQuery])

  // ---------------- CATALOG (CATEGORIES & UNITS) STATE ----------------
  const [catName, setCatName] = useState('')
  const [catNotes, setCatNotes] = useState('')
  const [editingCatId, setEditingCatId] = useState<string | null>(null)

  const [unitName, setUnitName] = useState('')
  const [unitShort, setUnitShort] = useState('')
  const [unitFactor, setUnitFactor] = useState('1')
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null)

  async function saveCategory() {
    const name = catName.trim()
    if (name.length < 2) {
      onNotify('أدخل اسم التصنيف (حرفان على الأقل).')
      return
    }
    await onCommit((draft) => {
      if (editingCatId) {
        const target = draft.categories.find((c) => c.id === editingCatId)
        if (!target) return
        target.name = name
        target.notes = catNotes.trim()
        draft.activityLog.unshift(createBusinessActivity('تعديل تصنيف', 'inventory', name, target.id))
      } else {
        const created: BusinessCategory = {
          id: newId(),
          name,
          notes: catNotes.trim(),
          archived: false,
          createdAt: new Date().toISOString(),
        }
        draft.categories.push(created)
        draft.activityLog.unshift(createBusinessActivity('إضافة تصنيف', 'inventory', name, created.id))
      }
      draft.activityLog = draft.activityLog.slice(0, 300)
    })
    setCatName('')
    setCatNotes('')
    setEditingCatId(null)
    onNotify(editingCatId ? 'تم تحديث التصنيف.' : 'تمت إضافة التصنيف.')
  }

  async function toggleArchiveCategory(cat: BusinessCategory) {
    await onCommit((draft) => {
      const target = draft.categories.find((c) => c.id === cat.id)
      if (!target) return
      target.archived = !target.archived
    })
  }

  async function saveUnit() {
    const name = unitName.trim()
    if (!name) {
      onNotify('أدخل اسم الوحدة.')
      return
    }
    const factor = Math.max(0.001, Number(unitFactor) || 1)
    await onCommit((draft) => {
      if (editingUnitId) {
        const target = draft.units.find((u) => u.id === editingUnitId)
        if (!target) return
        target.name = name
        target.shortCode = unitShort.trim() || name.slice(0, 4)
        target.conversionFactor = factor
        draft.activityLog.unshift(createBusinessActivity('تعديل وحدة قياس', 'inventory', name, target.id))
      } else {
        const created: BusinessUnit = {
          id: newId(),
          name,
          shortCode: unitShort.trim() || name.slice(0, 4),
          conversionFactor: factor,
          archived: false,
          createdAt: new Date().toISOString(),
        }
        draft.units.push(created)
        draft.activityLog.unshift(createBusinessActivity('إضافة وحدة قياس', 'inventory', name, created.id))
      }
      draft.activityLog = draft.activityLog.slice(0, 300)
    })
    setUnitName('')
    setUnitShort('')
    setUnitFactor('1')
    setEditingUnitId(null)
    onNotify(editingUnitId ? 'تم تحديث الوحدة.' : 'تمت إضافة وحدة القياس.')
  }

  async function toggleArchiveUnit(unit: BusinessUnit) {
    await onCommit((draft) => {
      const target = draft.units.find((u) => u.id === unit.id)
      if (!target) return
      target.archived = !target.archived
    })
  }

  // ---------------- MOVEMENTS STATE ----------------
  const [movType, setMovType] = useState<BusinessStockMovementType>('purchase_in')
  const [movItemId, setMovItemId] = useState('')
  const [movWarehouseId, setMovWarehouseId] = useState(defaultWarehouseId)
  const [movQty, setMovQty] = useState('')
  const [movUnitCost, setMovUnitCost] = useState('')
  const [movDate, setMovDate] = useState(localToday())
  const [movBatch, setMovBatch] = useState('')
  const [movExpiry, setMovExpiry] = useState('')
  const [movNote, setMovNote] = useState('')

  const effectiveMovItemId = movItemId || activeItems[0]?.id || ''
  const effectiveMovWhId = movWarehouseId || defaultWarehouseId
  const selectedMovItem = activeItems.find((i) => i.id === effectiveMovItemId)
  const selectedMovBalance = selectedMovItem && effectiveMovWhId
    ? getStockBalanceRecord(data, selectedMovItem.id, effectiveMovWhId)
    : undefined
  const movIsIncoming = isIncomingMovement(movType)

  const movPreview = useMemo(() => {
    if (!selectedMovItem) return null
    const qty = Number(movQty) || 0
    const currentQty = selectedMovBalance?.qtyOnHand ?? 0
    const currentAvg = selectedMovBalance?.avgCost ?? selectedMovItem.defaultCost ?? 0
    const unitCost = movUnitCost !== '' ? Math.max(0, Number(movUnitCost) || 0) : currentAvg
    if (movIsIncoming) {
      return {
        currentQty,
        currentAvg,
        nextQty: Math.round((currentQty + qty) * 1000) / 1000,
        nextAvg: qty > 0 ? computeWeightedAverageCost(currentQty, currentAvg, qty, unitCost) : currentAvg,
        blocked: false,
      }
    }
    const available = getItemAvailableQty(data, selectedMovItem.id, effectiveMovWhId)
    return {
      currentQty,
      currentAvg,
      nextQty: Math.round((currentQty - qty) * 1000) / 1000,
      nextAvg: currentAvg,
      available,
      blocked: qty > available,
    }
  }, [selectedMovItem, selectedMovBalance, movQty, movUnitCost, movIsIncoming, data, effectiveMovWhId])

  async function submitMovement() {
    if (!effectiveMovItemId || !effectiveMovWhId) {
      onNotify('اختر الصنف والمستودع أولاً.')
      return
    }
    const qty = Number(movQty)
    if (!Number.isFinite(qty) || qty <= 0) {
      onNotify('أدخل كمية صحيحة أكبر من صفر.')
      return
    }
    const unitCostVal = movIsIncoming && movUnitCost !== '' ? Math.max(0, Number(movUnitCost) || 0) : undefined
    try {
      await onCommit((draft) => {
        const moved = applyStockMovement(draft, {
          type: movType,
          itemId: effectiveMovItemId,
          warehouseId: effectiveMovWhId,
          qty,
          unitCost: unitCostVal,
          date: movDate || localToday(),
          batchNumber: movBatch.trim() || undefined,
          expiryDate: movExpiry.trim() || undefined,
          note: movNote.trim(),
        })
        draft.activityLog.unshift(
          createBusinessActivity(
            MOVEMENT_TYPE_LABELS[movType],
            'inventory',
            `${moved.itemName} (${qty}) · ${moved.warehouseName} · متوسط التكلفة ${moved.avgCostAfter} ${draft.settings.baseCurrency}`,
            moved.id,
          ),
        )
        draft.activityLog = draft.activityLog.slice(0, 300)
      })
      setMovQty('')
      setMovNote('')
      setMovBatch('')
      setMovExpiry('')
      onNotify('تم ترحيل الحركة المخزنية إلى السجل الثابت بنجاح.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تسجيل الحركة المخزنية.')
    }
  }

  // ---------------- TRANSFERS STATE ----------------
  const [trItemId, setTrItemId] = useState('')
  const [trFromWhId, setTrFromWhId] = useState(defaultWarehouseId)
  const [trToWhId, setTrToWhId] = useState(activeWarehouses.find((w) => w.id !== defaultWarehouseId)?.id ?? '')
  const [trQty, setTrQty] = useState('')
  const [trDate, setTrDate] = useState(localToday())
  const [trNote, setTrNote] = useState('')

  const effectiveTrItemId = trItemId || activeItems[0]?.id || ''
  const effectiveTrFromId = trFromWhId || defaultWarehouseId
  const effectiveTrToId = trToWhId || activeWarehouses.find((w) => w.id !== effectiveTrFromId)?.id || ''

  const trPreview = useMemo(() => {
    if (!effectiveTrItemId || !effectiveTrFromId || !effectiveTrToId) return null
    const srcBal = getStockBalanceRecord(data, effectiveTrItemId, effectiveTrFromId)
    const dstBal = getStockBalanceRecord(data, effectiveTrItemId, effectiveTrToId)
    const item = data.items.find((i) => i.id === effectiveTrItemId)
    const srcAvail = getItemAvailableQty(data, effectiveTrItemId, effectiveTrFromId)
    const srcAvg = srcBal?.avgCost ?? item?.defaultCost ?? 0
    const dstQty = dstBal?.qtyOnHand ?? 0
    const dstAvg = dstBal?.avgCost ?? item?.defaultCost ?? 0
    const qty = Number(trQty) || 0
    const nextDstAvg = qty > 0 ? computeWeightedAverageCost(dstQty, dstAvg, qty, srcAvg) : dstAvg
    return { srcAvail, srcAvg, dstQty, dstAvg, nextDstAvg, blocked: qty > srcAvail }
  }, [data, effectiveTrItemId, effectiveTrFromId, effectiveTrToId, trQty])

  async function submitTransfer() {
    if (activeWarehouses.length < 2) {
      onNotify('يلزم وجود مستودعين نشطين على الأقل لإجراء تحويل مخزني.')
      return
    }
    const qty = Number(trQty)
    if (!effectiveTrItemId || !effectiveTrFromId || !effectiveTrToId || !Number.isFinite(qty) || qty <= 0) {
      onNotify('تحقق من الصنف والمستودعات والكمية.')
      return
    }
    try {
      await onCommit((draft) => {
        applyWarehouseTransfer(draft, {
          fromWarehouseId: effectiveTrFromId,
          toWarehouseId: effectiveTrToId,
          itemId: effectiveTrItemId,
          qty,
          date: trDate || localToday(),
          note: trNote.trim(),
        })
      })
      setTrQty('')
      setTrNote('')
      onNotify('تم التحويل بين المستودعات وتحديث متوسط التكلفة للوجهة.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر إجراء التحويل.')
    }
  }

  // ---------------- STOCKTAKE STATE ----------------
  const [stWarehouseId, setStWarehouseId] = useState(defaultWarehouseId)
  const [stDate, setStDate] = useState(localToday())
  const [stNote, setStNote] = useState('')
  const [stCounts, setStCounts] = useState<Record<string, string>>({})

  const effectiveStWhId = stWarehouseId || defaultWarehouseId

  const stocktakeRows = useMemo(() => {
    return activeItems.map((item) => {
      const bal = getStockBalanceRecord(data, item.id, effectiveStWhId)
      const systemQty = bal?.qtyOnHand ?? 0
      const unitCost = bal?.avgCost ?? item.defaultCost ?? 0
      const rawInput = stCounts[item.id]
      const countedQty = rawInput !== undefined && rawInput !== '' ? Number(rawInput) : systemQty
      const valid = Number.isFinite(countedQty) && countedQty >= 0
      const diffQty = valid ? Math.round((countedQty - systemQty) * 1000) / 1000 : 0
      const diffValue = roundMoney(diffQty * unitCost)
      return { item, systemQty, unitCost, rawInput: rawInput ?? '', countedQty, valid, diffQty, diffValue }
    })
  }, [activeItems, data, effectiveStWhId, stCounts])

  const changedStocktakeRows = useMemo(() => stocktakeRows.filter((r) => r.diffQty !== 0), [stocktakeRows])
  const totalVariancePreview = useMemo(
    () => roundMoney(changedStocktakeRows.reduce((sum, r) => sum + r.diffValue, 0)),
    [changedStocktakeRows],
  )

  async function submitStocktake() {
    if (!effectiveStWhId) {
      onNotify('اختر المستودع المراد جرده.')
      return
    }
    if (changedStocktakeRows.some((r) => !r.valid)) {
      onNotify('الكمية الفعلية لا يمكن أن تكون سالبة.')
      return
    }
    if (changedStocktakeRows.length === 0) {
      onNotify('عدّل كمية صنف واحد على الأقل لتسجيل فرق جرد.')
      return
    }
    try {
      await onCommit((draft) => {
        applyStocktake(draft, {
          warehouseId: effectiveStWhId,
          date: stDate || localToday(),
          note: stNote.trim(),
          counts: changedStocktakeRows.map((r) => ({ itemId: r.item.id, countedQty: r.countedQty })),
        })
      })
      setStCounts({})
      setStNote('')
      onNotify('تم اعتماد الجرد وترحيل قيود التسوية إلى السجل الثابت.')
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر اعتماد الجرد.')
    }
  }

  // ---------------- LEDGER & VALUATION STATE ----------------
  const [ledgerWhId, setLedgerWhId] = useState('')
  const [ledgerType, setLedgerType] = useState<string>('')
  const [ledgerSearch, setLedgerSearch] = useState('')

  const valuation = useMemo(
    () => getInventoryValuation(data, ledgerWhId || undefined),
    [data, ledgerWhId],
  )

  const filteredMovements = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase()
    return [...data.stockMovements]
      .reverse()
      .filter((m) => {
        if (ledgerWhId && m.warehouseId !== ledgerWhId) return false
        if (ledgerType && m.type !== ledgerType) return false
        if (!q) return true
        return (
          m.itemName.toLowerCase().includes(q) ||
          m.reference.toLowerCase().includes(q) ||
          m.note.toLowerCase().includes(q) ||
          (m.batchNumber ?? '').toLowerCase().includes(q)
        )
      })
  }, [data.stockMovements, ledgerWhId, ledgerType, ledgerSearch])

  function handleExportValuationExcel() {
    const rows = activeItems.map((item) => {
      const qty = getItemTotalQty(data, item.id, ledgerWhId || undefined)
      const balances = data.stockBalances.filter(
        (b) => b.itemId === item.id && (!ledgerWhId || b.warehouseId === ledgerWhId),
      )
      const costValue = roundMoney(balances.reduce((s, b) => s + b.qtyOnHand * b.avgCost, 0))
      const avgUnitCost = qty > 0 ? roundMoney(costValue / qty) : item.defaultCost
      return {
        الكود: item.code,
        الباركود: item.barcode,
        الصنف: item.name,
        التصنيف: categoryMap.get(item.categoryId) ?? '—',
        الوحدة: unitMap.get(item.unitId) ?? '—',
        الكمية: qty,
        'متوسط التكلفة': avgUnitCost,
        'القيمة بالتكلفة': costValue,
        'سعر التجزئة': item.prices.retail,
        'سعر نصف الجملة': item.prices.semi_wholesale,
        'سعر الجملة': item.prices.wholesale,
        'حد إعادة الطلب': item.reorderPoint,
      }
    })
    exportExcel(`sanad-inventory-valuation-${localToday()}`, 'تقييم المخزون', rows)
    onNotify('تم تصدير تقرير تقييم المخزون إلى Excel.')
  }

  function handleExportMovementsExcel() {
    const rows = filteredMovements.map((m) => ({
      المرجع: m.reference,
      التاريخ: m.date,
      النوع: MOVEMENT_TYPE_LABELS[m.type],
      الصنف: m.itemName,
      المستودع: m.warehouseName,
      'التغير في الكمية': m.qtyChange,
      قبل: m.qtyBefore,
      بعد: m.qtyAfter,
      'تكلفة الوحدة': m.unitCost,
      'متوسط التكلفة بعد': m.avgCostAfter,
      الإجمالي: m.totalCost,
      الدفعة: m.batchNumber ?? '',
      الصلاحية: m.expiryDate ?? '',
      ملاحظات: m.note,
    }))
    exportExcel(`sanad-stock-movements-${localToday()}`, 'حركات المخزون', rows)
    onNotify('تم تصدير سجل حركات المخزون إلى Excel.')
  }

  const tabs: { id: InventoryTab; label: string; icon: typeof Package }[] = [
    { id: 'items', label: 'الأصناف والأسعار', icon: Package },
    { id: 'catalog', label: 'التصنيفات والوحدات', icon: Tags },
    { id: 'movements', label: 'التوريد والصرف', icon: ArrowUpDown },
    { id: 'transfers', label: 'التحويلات', icon: ArrowLeftRight },
    { id: 'stocktake', label: 'الجرد والتسويات', icon: ClipboardCheck },
    { id: 'ledger', label: 'السجل والتقييم', icon: Layers },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-navigation bar — segmented pills matching reference mockup */}
      <div
        className="flex gap-1.5 overflow-x-auto rounded-2xl p-1.5 border"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        role="tablist"
        aria-label="أقسام المخزون"
      >
        {tabs.map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className="flex shrink-0 min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap"
              style={{
                color: active ? '#ffffff' : 'var(--ink)',
                background: active ? 'var(--color-brand)' : 'transparent',
                boxShadow: active ? '0 4px 10px color-mix(in srgb, var(--color-brand) 28%, transparent)' : 'none',
              }}
            >
              <Icon size={15} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* TAB 1: ITEMS & PRICES */}
      {tab === 'items' && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex flex-1 min-w-[220px] items-center gap-2">
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  className="form-input pr-10 rounded-xl"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن صنف بالاسم أو الكود أو الباركود..."
                />
              </div>
              <button
                type="button"
                onClick={() => void startScanner('search')}
                className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--ink)' }}
                title="مسح باركود بالكاميرا"
                aria-label="مسح باركود بالكاميرا"
              >
                <ScanBarcode size={18} />
              </button>
            </div>
            <Button type="button" onClick={openNewItem} className="w-full sm:w-auto justify-center min-h-[44px] rounded-xl">
              <Plus size={17} /> إضافة صنف
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className="form-input max-w-[200px]"
              value={filterCategoryId}
              onChange={(e) => setFilterCategoryId(e.target.value)}
              aria-label="تصفية حسب التصنيف"
            >
              <option value="">كل التصنيفات</option>
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              className="form-input max-w-[200px]"
              value={filterWarehouseId}
              onChange={(e) => setFilterWarehouseId(e.target.value)}
              aria-label="تصفية حسب المستودع"
            >
              <option value="">كل المستودعات</option>
              {activeWarehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <label className="flex min-h-[40px] items-center gap-2 text-xs font-semibold cursor-pointer px-2" style={{ color: 'var(--muted)' }}>
              <input
                type="checkbox"
                className="accent-[var(--color-brand)]"
                checked={showArchivedItems}
                onChange={(e) => setShowArchivedItems(e.target.checked)}
              />
              إظهار المؤرشف
            </label>
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border p-6" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
              <EmptyState
                title={data.items.length === 0 ? 'لا توجد أصناف مسجلة بعد' : 'لا توجد نتائج مطابقة'}
                description={
                  data.items.length === 0
                    ? 'ابدأ بإضافة أصنافك مع الباركود وفئات التسعير الثلاث والرصيد الافتتاحي.'
                    : 'جرّب تعديل كلمة البحث أو إزالة الفلاتر.'
                }
                icon={<Package size={24} />}
                action={
                  data.items.length === 0 ? (
                    <Button type="button" onClick={openNewItem}>
                      <Plus size={16} /> إضافة أول صنف
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredItems.map((item) => {
                const qty = getItemTotalQty(data, item.id, filterWarehouseId || undefined)
                const balances = data.stockBalances.filter(
                  (b) => b.itemId === item.id && (!filterWarehouseId || b.warehouseId === filterWarehouseId),
                )
                const totalCost = balances.reduce((s, b) => s + b.qtyOnHand * b.avgCost, 0)
                const avgCost = qty > 0 ? roundMoney(totalCost / qty) : item.defaultCost
                const isOut = qty <= 0
                const isLow = !isOut && item.reorderPoint > 0 && qty <= item.reorderPoint

                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border p-4 flex flex-col gap-3"
                    style={{
                      background: 'var(--surface)',
                      borderColor: isOut ? 'var(--color-danger)' : 'var(--border)',
                      opacity: item.archived ? 0.65 : 1,
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span
                          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl"
                          style={{
                            background: isOut ? 'rgba(220, 38, 38, 0.12)' : 'var(--color-brand-soft)',
                            color: isOut ? 'var(--color-danger)' : 'var(--color-brand)',
                          }}
                        >
                          <Package size={23} />
                        </span>
                        <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <strong className="text-sm sm:text-base font-extrabold">{item.name}</strong>
                          {item.archived && (
                            <span className="text-[11px] font-bold" style={{ color: 'var(--muted)' }}>· مؤرشف</span>
                          )}
                          {isOut && !item.archived && (
                            <span className="text-[11px] font-bold" style={{ color: 'var(--color-danger)' }}>· نافد</span>
                          )}
                          {isLow && !item.archived && (
                            <span className="text-[11px] font-bold" style={{ color: 'var(--color-warning, #b45309)' }}>
                              · منخفض (الحد {item.reorderPoint})
                            </span>
                          )}
                        </div>
                        <div className="text-xs mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5" style={{ color: 'var(--muted)' }}>
                          <span className="font-mono" dir="ltr">{item.code}</span>
                          {item.barcode && (
                            <>
                              <span>·</span>
                              <span className="font-mono" dir="ltr">{item.barcode}</span>
                            </>
                          )}
                          {categoryMap.get(item.categoryId) && (
                            <>
                              <span>·</span>
                              <span>{categoryMap.get(item.categoryId)}</span>
                            </>
                          )}
                          {unitMap.get(item.unitId) && (
                            <>
                              <span>·</span>
                              <span>{unitMap.get(item.unitId)}</span>
                            </>
                          )}
                          {item.hasVariants && item.variants.length > 0 && (
                            <>
                              <span>·</span>
                              <span>{item.variants.length} متغيرات</span>
                            </>
                          )}
                          {item.trackExpiry && (
                            <>
                              <span>·</span>
                              <span>تتبع صلاحية</span>
                            </>
                          )}
                        </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-left">
                          <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>الرصيد</span>
                          <strong
                            className="text-lg font-extrabold tabular-nums"
                            style={{ color: isOut ? 'var(--color-danger)' : 'var(--ink)' }}
                          >
                            {qty}
                          </strong>
                        </div>
                        <div className="text-left hidden sm:block">
                          <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>متوسط التكلفة</span>
                          <strong className="text-sm font-bold tabular-nums">
                            {formatMoney(avgCost, currency, nf)}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditItem(item)}
                          className="grid h-9 w-9 place-items-center rounded-full border-0 bg-transparent cursor-pointer"
                          style={{ color: 'var(--muted)' }}
                          aria-label={`تعديل ${item.name}`}
                        >
                          <ChevronLeft size={19} />
                        </button>
                      </div>
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t text-xs"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                        {enabledTiers.map((tier) => (
                          <span key={tier.id}>
                            <span style={{ color: 'var(--muted)' }}>{tier.label}: </span>
                            <strong>{formatMoney(item.prices[tier.id] ?? 0, currency, nf)}</strong>
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button type="button" variant="outline" size="sm" onClick={() => openEditItem(item)}>
                          <Pencil size={13} /> تعديل
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => void toggleArchiveItem(item)}>
                          {item.archived ? <RotateCcw size={13} /> : <Archive size={13} />}
                          {item.archived ? 'استعادة' : 'أرشفة'}
                        </Button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: CATEGORIES & UNITS */}
      {tab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Categories */}
          <section className="rounded-2xl border p-5 flex flex-col gap-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <div>
              <h2 className="text-base font-extrabold m-0">التصنيفات</h2>
              <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>نظّم الأصناف ضمن مجموعات واضحة لتسهيل البحث والتقارير.</p>
            </div>
            <div className="flex flex-col gap-2.5">
              <Field label="اسم التصنيف">
                <input className="form-input" value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="مثال: مواد غذائية" />
              </Field>
              <Field label="ملاحظات">
                <input className="form-input" value={catNotes} onChange={(e) => setCatNotes(e.target.value)} placeholder="اختياري" />
              </Field>
              <div className="flex gap-2">
                <Button type="button" onClick={() => void saveCategory()}>
                  <Plus size={15} /> {editingCatId ? 'حفظ التعديل' : 'إضافة تصنيف'}
                </Button>
                {editingCatId && (
                  <Button type="button" variant="ghost" onClick={() => { setEditingCatId(null); setCatName(''); setCatNotes('') }}>
                    إلغاء
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-col divide-y pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              {data.categories.length === 0 ? (
                <p className="text-xs m-0 py-3" style={{ color: 'var(--muted)' }}>لا توجد تصنيفات مضافة بعد.</p>
              ) : (
                data.categories.map((cat) => (
                  <div key={cat.id} className="flex items-center justify-between gap-2 py-2.5 text-sm" style={{ opacity: cat.archived ? 0.6 : 1 }}>
                    <div className="min-w-0">
                      <strong className="block truncate">{cat.name}</strong>
                      {cat.notes && <span className="text-xs" style={{ color: 'var(--muted)' }}>{cat.notes}</span>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button type="button" variant="ghost" size="sm" onClick={() => { setEditingCatId(cat.id); setCatName(cat.name); setCatNotes(cat.notes) }}>
                        تعديل
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => void toggleArchiveCategory(cat)}>
                        {cat.archived ? 'استعادة' : 'أرشفة'}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Units */}
          <section className="rounded-2xl border p-5 flex flex-col gap-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <div>
              <h2 className="text-base font-extrabold m-0">وحدات القياس</h2>
              <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>مثل: حبة، كرتون، كيلو، متر مع معامل التحويل للوحدة الأساسية.</p>
            </div>
            <div className="flex flex-col gap-2.5">
              <Field label="اسم الوحدة">
                <input className="form-input" value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="مثال: كرتون" />
              </Field>
              <div className="form-grid-two">
                <Field label="الاختصار">
                  <input className="form-input" value={unitShort} onChange={(e) => setUnitShort(e.target.value)} placeholder="كرتون / CTN" />
                </Field>
                <Field label="معامل التحويل">
                  <input type="number" min="0.001" step="any" className="form-input tabular-nums" value={unitFactor} onChange={(e) => setUnitFactor(e.target.value)} />
                </Field>
              </div>
              <div className="flex gap-2">
                <Button type="button" onClick={() => void saveUnit()}>
                  <Plus size={15} /> {editingUnitId ? 'حفظ التعديل' : 'إضافة وحدة'}
                </Button>
                {editingUnitId && (
                  <Button type="button" variant="ghost" onClick={() => { setEditingUnitId(null); setUnitName(''); setUnitShort(''); setUnitFactor('1') }}>
                    إلغاء
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-col divide-y pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              {data.units.length === 0 ? (
                <p className="text-xs m-0 py-3" style={{ color: 'var(--muted)' }}>لا توجد وحدات قياس مضافة بعد.</p>
              ) : (
                data.units.map((unit) => (
                  <div key={unit.id} className="flex items-center justify-between gap-2 py-2.5 text-sm" style={{ opacity: unit.archived ? 0.6 : 1 }}>
                    <div className="min-w-0">
                      <strong>{unit.name}</strong>
                      <span className="text-xs mr-2 tabular-nums" style={{ color: 'var(--muted)' }}>
                        {unit.shortCode} · معامل {unit.conversionFactor}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button type="button" variant="ghost" size="sm" onClick={() => { setEditingUnitId(unit.id); setUnitName(unit.name); setUnitShort(unit.shortCode); setUnitFactor(String(unit.conversionFactor)) }}>
                        تعديل
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => void toggleArchiveUnit(unit)}>
                        {unit.archived ? 'استعادة' : 'أرشفة'}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: MOVEMENTS (INCOMING / OUTGOING) */}
      {tab === 'movements' && (
        <section className="rounded-2xl border p-5 flex flex-col gap-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
          <div>
            <h2 className="text-base font-extrabold m-0">تسجيل توريد أو صرف مخزني</h2>
            <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>
              يُعاد حساب متوسط التكلفة المرجح تلقائياً لكل صنف داخل كل مستودع عند التوريد، ويُمنع الصرف السالب منعاً باتاً.
            </p>
          </div>

          {activeItems.length === 0 ? (
            <EmptyState
              title="أضف صنفاً أولاً"
              description="انتقل إلى تبويب الأصناف والأسعار لإنشاء أصناف قبل تسجيل الحركات."
              action={<Button type="button" onClick={() => setTab('items')}>الذهاب للأصناف</Button>}
            />
          ) : (
            <div className="form-stack">
              <div className="form-grid-two">
                <Field label="نوع الحركة">
                  <select className="form-input" value={movType} onChange={(e) => setMovType(e.target.value as BusinessStockMovementType)}>
                    <option value="purchase_in">توريد / شراء (+)</option>
                    <option value="opening">رصيد افتتاحي (+)</option>
                    <option value="return_in">مرتجع وارد (+)</option>
                    <option value="adjustment_in">تسوية زيادة (+)</option>
                    <option value="sale_out">صرف / بيع (−)</option>
                    <option value="return_out">مرتجع صادر (−)</option>
                    <option value="adjustment_out">تسوية نقص (−)</option>
                  </select>
                </Field>
                <Field label="التاريخ">
                  <input type="date" className="form-input tabular-nums" value={movDate} onChange={(e) => setMovDate(e.target.value)} />
                </Field>
              </div>

              <div className="form-grid-two">
                <Field label="الصنف">
                  <select className="form-input" value={effectiveMovItemId} onChange={(e) => setMovItemId(e.target.value)}>
                    {activeItems.map((i) => (
                      <option key={i.id} value={i.id}>{i.name} ({i.code})</option>
                    ))}
                  </select>
                </Field>
                <Field label="المستودع">
                  <select className="form-input" value={effectiveMovWhId} onChange={(e) => setMovWarehouseId(e.target.value)}>
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="form-grid-two">
                <Field label="الكمية">
                  <input type="number" min="0.001" step="any" className="form-input tabular-nums" value={movQty} onChange={(e) => setMovQty(e.target.value)} placeholder="مثال: 25" />
                </Field>
                {movIsIncoming ? (
                  <Field label={`تكلفة الوحدة (${currency})`}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="form-input tabular-nums"
                      value={movUnitCost}
                      onChange={(e) => setMovUnitCost(e.target.value)}
                      placeholder={String(selectedMovBalance?.avgCost ?? selectedMovItem?.defaultCost ?? 0)}
                    />
                  </Field>
                ) : (
                  <Field label="تكلفة الصرف (المتوسط المرجح)">
                    <input
                      className="form-input tabular-nums"
                      readOnly
                      value={formatMoney(selectedMovBalance?.avgCost ?? selectedMovItem?.defaultCost ?? 0, currency, nf)}
                    />
                  </Field>
                )}
              </div>

              {movIsIncoming && (
                <div className="form-grid-two">
                  <Field label="رقم الدفعة / التشغيلة (اختياري)">
                    <input className="form-input font-mono" dir="ltr" value={movBatch} onChange={(e) => setMovBatch(e.target.value)} placeholder="B-2026-01" />
                  </Field>
                  <Field label="تاريخ انتهاء الصلاحية (اختياري)">
                    <input type="date" className="form-input tabular-nums" value={movExpiry} onChange={(e) => setMovExpiry(e.target.value)} />
                  </Field>
                </div>
              )}

              <Field label="ملاحظات">
                <input className="form-input" value={movNote} onChange={(e) => setMovNote(e.target.value)} placeholder="سبب الحركة أو رقم المرجع..." />
              </Field>

              {movPreview && (
                <div
                  className="rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums"
                  style={{
                    borderColor: movPreview.blocked ? 'var(--color-danger)' : 'var(--border)',
                    background: 'var(--surface-soft)',
                  }}
                >
                  <div>
                    <span style={{ color: 'var(--muted)' }}>الرصيد الحالي: </span>
                    <strong>{movPreview.currentQty}</strong>
                    <span className="mx-2">→</span>
                    <span style={{ color: 'var(--muted)' }}>بعد الحركة: </span>
                    <strong style={{ color: movPreview.blocked ? 'var(--color-danger)' : 'var(--color-brand)' }}>
                      {movPreview.nextQty}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>متوسط التكلفة: </span>
                    <strong>{formatMoney(movPreview.currentAvg, currency, nf)}</strong>
                    {movIsIncoming && (
                      <>
                        <span className="mx-2">→</span>
                        <strong style={{ color: 'var(--color-brand)' }}>{formatMoney(movPreview.nextAvg, currency, nf)}</strong>
                      </>
                    )}
                  </div>
                  {movPreview.blocked && (
                    <span className="font-bold flex items-center gap-1" style={{ color: 'var(--color-danger)' }}>
                      <AlertTriangle size={14} /> الكمية أكبر من المتاح ({movPreview.available}) — ممنوع السالب
                    </span>
                  )}
                </div>
              )}

              <div className="flex justify-end">
                <Button type="button" onClick={() => void submitMovement()} disabled={Boolean(movPreview?.blocked)}>
                  ترحيل الحركة إلى السجل الثابت
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: INTER-WAREHOUSE TRANSFERS */}
      {tab === 'transfers' && (
        <div className="flex flex-col gap-4">
          <section className="rounded-2xl border p-5 flex flex-col gap-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <div>
              <h2 className="text-base font-extrabold m-0">التحويل بين المستودعات</h2>
              <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>
                يُنفَّذ كقيدين مرتبطين (صادر/وارد) بنفس تكلفة المصدر مع إعادة حساب المتوسط المرجح في المستودع الوجهة.
              </p>
            </div>

            {activeWarehouses.length < 2 || activeItems.length === 0 ? (
              <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
                تأكد من وجود مستودعين نشطين على الأقل وصنف واحد على الأقل لإجراء تحويل مخزني.
              </p>
            ) : (
              <div className="form-stack">
                <div className="form-grid-two">
                  <Field label="من مستودع (المصدر)">
                    <select className="form-input" value={effectiveTrFromId} onChange={(e) => setTrFromWhId(e.target.value)}>
                      {activeWarehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="إلى مستودع (الوجهة)">
                    <select className="form-input" value={effectiveTrToId} onChange={(e) => setTrToWhId(e.target.value)}>
                      {activeWarehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </Field>
                </div>

                <div className="form-grid-two">
                  <Field label="الصنف">
                    <select className="form-input" value={effectiveTrItemId} onChange={(e) => setTrItemId(e.target.value)}>
                      {activeItems.map((i) => (
                        <option key={i.id} value={i.id}>{i.name} ({i.code})</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="الكمية المحوّلة">
                    <input type="number" min="0.001" step="any" className="form-input tabular-nums" value={trQty} onChange={(e) => setTrQty(e.target.value)} placeholder="مثال: 10" />
                  </Field>
                </div>

                <div className="form-grid-two">
                  <Field label="التاريخ">
                    <input type="date" className="form-input tabular-nums" value={trDate} onChange={(e) => setTrDate(e.target.value)} />
                  </Field>
                  <Field label="ملاحظات">
                    <input className="form-input" value={trNote} onChange={(e) => setTrNote(e.target.value)} placeholder="اختياري" />
                  </Field>
                </div>

                {trPreview && (
                  <div
                    className="rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums"
                    style={{
                      borderColor: trPreview.blocked ? 'var(--color-danger)' : 'var(--border)',
                      background: 'var(--surface-soft)',
                    }}
                  >
                    <span>
                      المتاح في المصدر: <strong>{trPreview.srcAvail}</strong> · تكلفة المصدر: <strong>{formatMoney(trPreview.srcAvg, currency, nf)}</strong>
                    </span>
                    <span>
                      متوسط الوجهة: <strong>{formatMoney(trPreview.dstAvg, currency, nf)}</strong> ←{' '}
                      <strong style={{ color: 'var(--color-brand)' }}>{formatMoney(trPreview.nextDstAvg, currency, nf)}</strong>
                    </span>
                  </div>
                )}

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={() => void submitTransfer()}
                    disabled={effectiveTrFromId === effectiveTrToId || Boolean(trPreview?.blocked)}
                  >
                    <ArrowLeftRight size={15} /> تنفيذ التحويل
                  </Button>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border p-5 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <h3 className="text-sm font-extrabold m-0">سجل التحويلات ({data.transfers.length})</h3>
            {data.transfers.length === 0 ? (
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>لا توجد تحويلات مسجلة بعد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                      <th className="py-2 pl-3 font-semibold">المرجع</th>
                      <th className="py-2 pl-3 font-semibold">التاريخ</th>
                      <th className="py-2 pl-3 font-semibold">الصنف</th>
                      <th className="py-2 pl-3 font-semibold">من</th>
                      <th className="py-2 pl-3 font-semibold">إلى</th>
                      <th className="py-2 pl-3 font-semibold">الكمية</th>
                      <th className="py-2 font-semibold">التكلفة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums" style={{ borderColor: 'var(--border)' }}>
                    {data.transfers.map((tr) => (
                      <tr key={tr.id}>
                        <td className="py-2.5 pl-3 font-mono" dir="ltr">{tr.reference}</td>
                        <td className="py-2.5 pl-3">{tr.date}</td>
                        <td className="py-2.5 pl-3 font-bold">{tr.itemName}</td>
                        <td className="py-2.5 pl-3">{tr.fromWarehouseName}</td>
                        <td className="py-2.5 pl-3">{tr.toWarehouseName}</td>
                        <td className="py-2.5 pl-3 font-bold">{tr.qty}</td>
                        <td className="py-2.5">{formatMoney(tr.unitCost, currency, nf)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: STOCKTAKE & ADJUSTMENTS */}
      {tab === 'stocktake' && (
        <div className="flex flex-col gap-4">
          <section className="rounded-2xl border p-5 flex flex-col gap-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3 flex-1">
                <Field label="مستودع الجرد">
                  <select className="form-input min-w-[180px]" value={effectiveStWhId} onChange={(e) => { setStWarehouseId(e.target.value); setStCounts({}) }}>
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="تاريخ الجرد">
                  <input type="date" className="form-input tabular-nums" value={stDate} onChange={(e) => setStDate(e.target.value)} />
                </Field>
                <Field label="ملاحظة الجرد">
                  <input className="form-input" value={stNote} onChange={(e) => setStNote(e.target.value)} placeholder="جرد شهري..." />
                </Field>
              </div>
              <Button type="button" onClick={() => void submitStocktake()} disabled={changedStocktakeRows.length === 0}>
                <ClipboardCheck size={15} /> اعتماد الفروقات ({changedStocktakeRows.length})
              </Button>
            </div>

            {activeItems.length === 0 ? (
              <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>لا توجد أصناف لجردها حالياً.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-right border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                      <th className="py-2 pl-3 font-semibold">الصنف</th>
                      <th className="py-2 pl-3 font-semibold">رصيد النظام</th>
                      <th className="py-2 pl-3 font-semibold">الكمية الفعلية</th>
                      <th className="py-2 pl-3 font-semibold">الفرق</th>
                      <th className="py-2 font-semibold">قيمة الفرق</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums" style={{ borderColor: 'var(--border)' }}>
                    {stocktakeRows.map((row) => (
                      <tr key={row.item.id}>
                        <td className="py-2.5 pl-3">
                          <strong className="block">{row.item.name}</strong>
                          <span className="text-[11px] font-mono" style={{ color: 'var(--muted)' }} dir="ltr">{row.item.code}</span>
                        </td>
                        <td className="py-2.5 pl-3 font-bold">{row.systemQty}</td>
                        <td className="py-2.5 pl-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="form-input max-w-[120px] min-h-[38px] tabular-nums"
                            placeholder={String(row.systemQty)}
                            value={row.rawInput}
                            onChange={(e) => setStCounts((prev) => ({ ...prev, [row.item.id]: e.target.value }))}
                          />
                        </td>
                        <td
                          className="py-2.5 pl-3 font-bold"
                          style={{
                            color: row.diffQty > 0 ? 'var(--color-brand)' : row.diffQty < 0 ? 'var(--color-danger)' : 'var(--muted)',
                          }}
                        >
                          {row.diffQty > 0 ? `+${row.diffQty}` : row.diffQty}
                        </td>
                        <td
                          className="py-2.5 font-bold"
                          style={{
                            color: row.diffValue > 0 ? 'var(--color-brand)' : row.diffValue < 0 ? 'var(--color-danger)' : 'var(--muted)',
                          }}
                        >
                          {formatMoney(row.diffValue, currency, nf)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {changedStocktakeRows.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs tabular-nums" style={{ borderColor: 'var(--border)' }}>
                <span>عدد الأصناف المعدّلة: <strong>{changedStocktakeRows.length}</strong></span>
                <span>
                  صافي فرق القيمة: <strong>{formatMoney(totalVariancePreview, currency, nf)}</strong>
                </span>
              </div>
            )}
          </section>

          <section className="rounded-2xl border p-5 flex flex-col gap-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <h3 className="text-sm font-extrabold m-0">سجل جلسات الجرد ({data.stocktakes.length})</h3>
            {data.stocktakes.length === 0 ? (
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>لم تُعتمد جلسات جرد بعد.</p>
            ) : (
              <div className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
                {data.stocktakes.map((st) => (
                  <div key={st.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <strong className="font-mono" dir="ltr">{st.reference}</strong>
                      <span className="mx-2">·</span>
                      <strong>{st.warehouseName}</strong>
                      <span className="mx-2" style={{ color: 'var(--muted)' }}>· {st.lines.length} أصناف معدّلة</span>
                      {st.note && <span className="block mt-0.5" style={{ color: 'var(--muted)' }}>{st.note}</span>}
                    </div>
                    <div className="tabular-nums text-left">
                      <strong className="block">{formatMoney(st.totalVarianceValue, currency, nf)}</strong>
                      <span style={{ color: 'var(--muted)' }}>{st.date}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 6: IMMUTABLE LEDGER & VALUATION */}
      {tab === 'ledger' && (
        <div className="flex flex-col gap-4">
          {/* Valuation KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <ValuationStat label="الأصناف النشطة" value={String(valuation.totalItems)} hint={`إجمالي الكميات: ${valuation.totalUnits}`} />
            <ValuationStat label="القيمة بالتكلفة" value={formatMoney(valuation.totalCostValue, currency, nf)} hint="المتوسط المرجح للمستودعات" />
            <ValuationStat label="القيمة البيعية التقديرية" value={formatMoney(valuation.totalRetailValue, currency, nf)} hint={`حسب ${tierLabel('retail')}`} />
            <ValuationStat
              label="تنبيهات المخزون"
              value={String(valuation.lowStockCount + valuation.outOfStockCount + valuation.expiringSoonCount)}
              hint={`منخفض ${valuation.lowStockCount} · نافد ${valuation.outOfStockCount} · صلاحية ${valuation.expiringSoonCount}`}
            />
          </div>

          {valuation.expiringBatches.length > 0 && (
            <section
              className="rounded-2xl border p-4 flex flex-col gap-2"
              style={{ borderColor: 'var(--color-danger)', background: 'var(--surface)' }}
            >
              <div className="flex items-center gap-2 text-sm font-extrabold" style={{ color: 'var(--color-danger)' }}>
                <AlertTriangle size={16} />
                دفعات منتهية أو قريبة الانتهاء (خلال 30 يوماً)
              </div>
              <div className="flex flex-col divide-y text-xs" style={{ borderColor: 'var(--border)' }}>
                {valuation.expiringBatches.map((b, idx) => (
                  <div key={`${b.itemId}-${b.batchNumber}-${idx}`} className="py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <span>
                      <strong>{b.itemName}</strong> · {b.warehouseName} · دفعة {b.batchNumber}
                    </span>
                    <span style={{ color: b.daysLeft <= 0 ? 'var(--color-danger)' : 'var(--ink-soft)' }}>
                      كمية {b.qty} · تنتهي {b.expiryDate} ({b.daysLeft <= 0 ? 'منتهية' : `متبقي ${b.daysLeft} يوم`})
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border p-5 flex flex-col gap-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold m-0">سجل حركات المخزون الثابت ({filteredMovements.length})</h2>
                <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>
                  لا تُحذف أو تُعدّل الحركات المرحّلة؛ أي تصحيح يُضاف كقيد عكسي أو تسوية مستقلة.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleExportValuationExcel}>
                  <Download size={14} /> تقييم المخزون Excel
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleExportMovementsExcel}>
                  <Download size={14} /> الحركات Excel
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                className="form-input flex-1 min-w-[180px]"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="بحث بالصنف أو المرجع أو الدفعة..."
              />
              <select className="form-input max-w-[180px]" value={ledgerWhId} onChange={(e) => setLedgerWhId(e.target.value)}>
                <option value="">كل المستودعات</option>
                {data.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              <select className="form-input max-w-[180px]" value={ledgerType} onChange={(e) => setLedgerType(e.target.value)}>
                <option value="">كل الحركات</option>
                {Object.entries(MOVEMENT_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>

            {filteredMovements.length === 0 ? (
              <p className="text-xs m-0 py-4 text-center" style={{ color: 'var(--muted)' }}>لا توجد حركات مخزنية مطابقة.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                      <th className="py-2 pl-3 font-semibold">المرجع</th>
                      <th className="py-2 pl-3 font-semibold">التاريخ</th>
                      <th className="py-2 pl-3 font-semibold">النوع</th>
                      <th className="py-2 pl-3 font-semibold">الصنف</th>
                      <th className="py-2 pl-3 font-semibold">المستودع</th>
                      <th className="py-2 pl-3 font-semibold">الكمية</th>
                      <th className="py-2 pl-3 font-semibold">قبل ← بعد</th>
                      <th className="py-2 pl-3 font-semibold">تكلفة الوحدة</th>
                      <th className="py-2 font-semibold">المتوسط بعد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums" style={{ borderColor: 'var(--border)' }}>
                    {filteredMovements.slice(0, 200).map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 pl-3 font-mono" dir="ltr">{m.reference}</td>
                        <td className="py-2.5 pl-3">{formatDate(m.date)}</td>
                        <td className="py-2.5 pl-3">{MOVEMENT_TYPE_LABELS[m.type]}</td>
                        <td className="py-2.5 pl-3 font-bold">
                          {m.itemName}
                          {m.batchNumber && <span className="block text-[10px] font-normal" style={{ color: 'var(--muted)' }}>دفعة {m.batchNumber}{m.expiryDate ? ` · ${m.expiryDate}` : ''}</span>}
                        </td>
                        <td className="py-2.5 pl-3">{warehouseMap.get(m.warehouseId) ?? m.warehouseName}</td>
                        <td className="py-2.5 pl-3 font-bold" style={{ color: m.qtyChange > 0 ? 'var(--color-brand)' : 'var(--color-danger)' }}>
                          {m.qtyChange > 0 ? `+${m.qtyChange}` : m.qtyChange}
                        </td>
                        <td className="py-2.5 pl-3">{m.qtyBefore} ← {m.qtyAfter}</td>
                        <td className="py-2.5 pl-3">{formatMoney(m.unitCost, currency, nf)}</td>
                        <td className="py-2.5 font-semibold">{formatMoney(m.avgCostAfter, currency, nf)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ADD / EDIT ITEM MODAL */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItemId ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد'}
        wide
      >
        <div className="form-stack">
          <div className="form-grid-two">
            <Field label="اسم الصنف *">
              <input className="form-input" value={itName} onChange={(e) => setItName(e.target.value)} placeholder="مثال: أرز بسمتي 5 كجم" />
            </Field>
            <Field label="كود الصنف">
              <input className="form-input font-mono" dir="ltr" value={itCode} onChange={(e) => setItCode(e.target.value)} />
            </Field>
          </div>

          <Field label="الباركود (يدوي أو عبر القارئ/الكاميرا)">
            <div className="flex items-center gap-2">
              <input className="form-input font-mono" dir="ltr" value={itBarcode} onChange={(e) => setItBarcode(e.target.value)} placeholder="6281234567890" />
              <Button type="button" variant="outline" size="sm" onClick={() => void startScanner('item')}>
                <ScanBarcode size={15} /> مسح
              </Button>
            </div>
          </Field>

          <div className="form-grid-two">
            <Field label="التصنيف">
              <select className="form-input" value={itCategoryId} onChange={(e) => setItCategoryId(e.target.value)}>
                <option value="">دون تصنيف</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="وحدة القياس">
              <select className="form-input" value={itUnitId} onChange={(e) => setItUnitId(e.target.value)}>
                <option value="">وحدة افتراضية</option>
                {activeUnits.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="form-grid-two">
            <Field label={`التكلفة الافتراضية (${currency})`}>
              <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={itDefaultCost} onChange={(e) => setItDefaultCost(e.target.value)} />
            </Field>
            <Field label="حد إعادة الطلب (للتنبيه)">
              <input type="number" min="0" step="1" className="form-input tabular-nums" value={itReorder} onChange={(e) => setItReorder(e.target.value)} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={tierLabel('retail')}>
              <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={itRetail} onChange={(e) => setItRetail(e.target.value)} />
            </Field>
            <Field label={tierLabel('semi_wholesale')}>
              <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={itSemi} onChange={(e) => setItSemi(e.target.value)} />
            </Field>
            <Field label={tierLabel('wholesale')}>
              <input type="number" min="0" step="0.01" className="form-input tabular-nums" value={itWholesale} onChange={(e) => setItWholesale(e.target.value)} />
            </Field>
          </div>

          <Field label="وصف مختصر">
            <input className="form-input" value={itDescription} onChange={(e) => setItDescription(e.target.value)} placeholder="اختياري" />
          </Field>

          <div className="flex flex-wrap gap-4 pt-1 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="accent-[var(--color-brand)]" checked={itTrackExpiry} onChange={(e) => setItTrackExpiry(e.target.checked)} />
              تتبع الدفعات وتاريخ الصلاحية
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="accent-[var(--color-brand)]" checked={itHasVariants} onChange={(e) => setItHasVariants(e.target.checked)} />
              يحتوي على متغيرات (لون / مقاس / نوع)
            </label>
          </div>

          {itHasVariants && (
            <div className="rounded-xl border p-3 flex flex-col gap-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
              <div className="flex items-center justify-between">
                <strong className="text-xs">متغيرات الصنف</strong>
                <Button type="button" variant="outline" size="sm" onClick={addVariantRow}>
                  <Plus size={13} /> إضافة متغير
                </Button>
              </div>
              {itVariants.map((variant, idx) => (
                <div key={variant.id} className="grid grid-cols-2 sm:grid-cols-[1.2fr_1fr_1fr_0.8fr_auto] gap-2 items-center">
                  <input
                    className="form-input min-h-[38px]"
                    placeholder="المتغير (مثال: أحمر - L)"
                    value={variant.label}
                    onChange={(e) => setItVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, label: e.target.value } : v)))}
                  />
                  <input
                    className="form-input min-h-[38px] font-mono"
                    dir="ltr"
                    placeholder="SKU"
                    value={variant.sku}
                    onChange={(e) => setItVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, sku: e.target.value } : v)))}
                  />
                  <input
                    className="form-input min-h-[38px] font-mono"
                    dir="ltr"
                    placeholder="الباركود"
                    value={variant.barcode}
                    onChange={(e) => setItVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, barcode: e.target.value } : v)))}
                  />
                  <input
                    type="number"
                    step="0.01"
                    className="form-input min-h-[38px] tabular-nums"
                    placeholder="فرق السعر"
                    value={variant.priceAdjust}
                    onChange={(e) => setItVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, priceAdjust: Number(e.target.value) || 0 } : v)))}
                  />
                  <button
                    type="button"
                    onClick={() => setItVariants((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer"
                    style={{ color: 'var(--color-danger)' }}
                    aria-label="حذف المتغير"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {!editingItemId && (
            <div className="rounded-xl border p-3.5 flex flex-col gap-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
              <strong className="text-xs">رصيد افتتاحي اختياري عند الإنشاء</strong>
              <div className="form-grid-two">
                <Field label="الكمية الافتتاحية">
                  <input type="number" min="0" step="any" className="form-input tabular-nums" value={itOpeningQty} onChange={(e) => setItOpeningQty(e.target.value)} placeholder="0" />
                </Field>
                <Field label="المستودع">
                  <select className="form-input" value={itOpeningWh} onChange={(e) => setItOpeningWh(e.target.value)}>
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </Field>
              </div>
              {itTrackExpiry && (
                <div className="form-grid-two">
                  <Field label="رقم الدفعة">
                    <input className="form-input font-mono" dir="ltr" value={itOpeningBatch} onChange={(e) => setItOpeningBatch(e.target.value)} placeholder="OP-01" />
                  </Field>
                  <Field label="تاريخ الصلاحية">
                    <input type="date" className="form-input tabular-nums" value={itOpeningExpiry} onChange={(e) => setItOpeningExpiry(e.target.value)} />
                  </Field>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setItemModalOpen(false)}>إلغاء</Button>
            <Button type="button" onClick={() => void saveItem()}>
              {editingItemId ? 'حفظ التعديلات' : 'إضافة الصنف'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* CAMERA BARCODE SCANNER MODAL */}
      <Modal
        open={scannerOpen}
        onClose={stopScanner}
        title={scannerTarget === 'item' ? 'مسح باركود الصنف' : 'بحث بالباركود'}
      >
        <div className="flex flex-col gap-3">
          <div className="overflow-hidden rounded-xl border bg-black aspect-video relative" style={{ borderColor: 'var(--border)' }}>
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          </div>
          {scannerError && <p className="text-xs m-0" style={{ color: 'var(--color-danger)' }}>{scannerError}</p>}
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>وجّه الكاميرا نحو الباركود ليتم التقاطه تلقائياً.</p>
          <Button type="button" variant="outline" onClick={stopScanner}>
            <X size={15} /> إغلاق الماسح
          </Button>
        </div>
      </Modal>
    </div>
  )
}

function ValuationStat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border p-4 flex flex-col gap-1" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
      <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>{label}</span>
      <strong className="text-xl font-extrabold tabular-nums truncate">{value}</strong>
      <span className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>{hint}</span>
    </div>
  )
}
