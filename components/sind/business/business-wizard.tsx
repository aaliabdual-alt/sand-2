'use client'

import { useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  LockKeyhole,
  MapPin,
  Percent,
  Phone,
  Plus,
  ReceiptText,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  UserRound,
  Warehouse,
  WifiOff,
  X,
} from 'lucide-react'
import { createBusinessAccount } from '@/lib/sind/business-accounts'
import {
  BUSINESS_ACTIVITY_OPTIONS,
  type BusinessAccountSession,
  type BusinessActivityType,
  type BusinessCashboxType,
  type BusinessCreditPolicy,
  type BusinessCurrencyRate,
  type BusinessPriceTier,
  type BusinessWizardCashboxInput,
  type BusinessWizardWarehouseInput,
} from '@/lib/sind/business-types'
import { imageFileToAvatarDataUrl } from '@/lib/sind/browser'
import { CURRENCY_OPTIONS, type AppAccentTheme, type ThemeMode, type ThermalPrintWidth } from '@/lib/sind/types'
import { BrandMark, Button, Field } from '../ui'

const SIND_LOGO_WHITE = '/assets/optimized/sanad-logo-white-navy.webp'

const CASHBOX_TYPE_LABELS: Record<BusinessCashboxType, string> = {
  cash: 'صندوق نقدي',
  safe: 'خزينة رئيسية',
  bank: 'حساب بنكي',
  wallet: 'محفظة إلكترونية',
}

const STEPS = [
  { num: 1, title: 'الأساسيات', subtitle: 'اسم المنشأة وبيانات الدخول' },
  { num: 2, title: 'المستودع والصندوق', subtitle: 'جاهز افتراضياً وقابل للتعديل' },
  { num: 3, title: 'تخصيص وبدء', subtitle: 'خيارات إضافية اختيارية' },
] as const

export function BusinessWizard({
  theme = 'light',
  accentTheme = 'rose',
  onCancel,
  onCreated,
}: {
  theme?: ThemeMode
  accentTheme?: AppAccentTheme
  onCancel: () => void
  onCreated: (session: BusinessAccountSession) => void | Promise<void>
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const logoInputRef = useRef<HTMLInputElement>(null)

  // Step 1: Core essentials (facility, activity, currency, login credentials)
  const [facilityName, setFacilityName] = useState('')
  const [activityType, setActivityType] = useState<BusinessActivityType>('grocery')
  const [activityCustomLabel, setActivityCustomLabel] = useState('')
  const [baseCurrency, setBaseCurrency] = useState('YER')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  // Step 2: Warehouses, Cashboxes, Currencies, Price tiers (pre-filled with smart defaults!)
  const [warehouses, setWarehouses] = useState<BusinessWizardWarehouseInput[]>([
    { name: 'المستودع الرئيسي', location: '', isDefault: true },
  ])
  const [cashboxes, setCashboxes] = useState<BusinessWizardCashboxInput[]>([
    { name: 'الصندوق الرئيسي', type: 'cash', currency: 'YER', openingBalance: 0, isDefault: true },
  ])
  const [multiCurrencyEnabled, setMultiCurrencyEnabled] = useState(false)
  const [extraCurrencies, setExtraCurrencies] = useState<BusinessCurrencyRate[]>([
    { code: 'SAR', name: 'الريال السعودي', rateToBase: 140 },
    { code: 'USD', name: 'الدولار الأمريكي', rateToBase: 530 },
  ])
  const [newCurrencyCode, setNewCurrencyCode] = useState('SAR')
  const [newCurrencyRate, setNewCurrencyRate] = useState('1')
  const [priceTiers, setPriceTiers] = useState<BusinessPriceTier[]>([
    { id: 'retail', label: 'سعر التجزئة', enabled: true, isDefault: true },
    { id: 'semi_wholesale', label: 'سعر نصف الجملة', enabled: true, isDefault: false },
    { id: 'wholesale', label: 'سعر الجملة', enabled: true, isDefault: false },
  ])

  // Step 3: Optional details grouped in clean collapsible sections
  const [ownerName, setOwnerName] = useState('')
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined)
  const [phone, setPhone] = useState('')
  const [altPhone, setAltPhone] = useState('')
  const [email, setEmail] = useState('')
  const [city, setCity] = useState('')
  const [region, setRegion] = useState('')
  const [address, setAddress] = useState('')
  const [invoicePrefix, setInvoicePrefix] = useState('INV')
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState('1')
  const [paperSize, setPaperSize] = useState<ThermalPrintWidth>('80mm')
  const [headerNote, setHeaderNote] = useState('')
  const [footerNote, setFooterNote] = useState('شكراً لتعاملكم معنا')
  const [showLogo, setShowLogo] = useState(true)
  const [showPhone, setShowPhone] = useState(true)
  const [showAddress, setShowAddress] = useState(true)
  const [showTaxOnInvoice, setShowTaxOnInvoice] = useState(true)
  const [creditPolicy, setCreditPolicy] = useState<BusinessCreditPolicy>('warn_override')
  const [taxEnabled, setTaxEnabled] = useState(false)
  const [taxRate, setTaxRate] = useState('5')
  const [taxInclusive, setTaxInclusive] = useState(false)
  const [taxNumber, setTaxNumber] = useState('')
  const [pin, setPin] = useState('')

  const [openContact, setOpenContact] = useState(false)
  const [openInvoice, setOpenInvoice] = useState(false)
  const [openTax, setOpenTax] = useState(false)

  const availableCurrencyCodes = useMemo(() => {
    const base = [baseCurrency]
    if (multiCurrencyEnabled) {
      extraCurrencies.forEach((item) => {
        if (item.code && !base.includes(item.code)) base.push(item.code)
      })
    }
    return base
  }, [baseCurrency, multiCurrencyEnabled, extraCurrencies])

  const passwordStrength = useMemo(() => {
    if (!password) return { level: 0, label: '' }
    let score = 0
    if (password.length >= 8) score += 1
    if (password.length >= 12) score += 1
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
    if (/\d/.test(password)) score += 1
    if (/[^A-Za-z0-9\s]/.test(password)) score += 1
    if (score <= 1) return { level: 1, label: 'ضعيفة' }
    if (score <= 3) return { level: 2, label: 'متوسطة' }
    return { level: 3, label: 'قوية' }
  }, [password])

  async function handleLogoChange(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setError('')
    try {
      const dataUrl = await imageFileToAvatarDataUrl(file)
      setLogoDataUrl(dataUrl)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل شعار المنشأة.')
    }
  }

  function validateStep(target: 1 | 2 | 3): string {
    if (target === 1) {
      if (facilityName.trim().length < 2) return 'أدخل اسم المنشأة (حرفان على الأقل).'
      if (activityType === 'other' && activityCustomLabel.trim().length < 2) {
        return 'اكتب وصف النشاط التجاري عند اختيار «أخرى».'
      }
      if (username.trim().length < 3) return 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل.'
      if (password.length < 8) return 'كلمة المرور يجب ألا تقل عن 8 أحرف.'
      if (password !== confirmPassword) return 'تأكيد كلمة المرور غير متطابق.'
    }
    if (target === 2) {
      if (warehouses.length === 0 || warehouses.some((w) => w.name.trim().length < 2)) {
        return 'أضف مستودعاً واحداً على الأقل باسم واضح.'
      }
      if (cashboxes.length === 0 || cashboxes.some((c) => c.name.trim().length < 2)) {
        return 'أضف صندوقاً واحداً على الأقل باسم واضح.'
      }
      if (!priceTiers.some((t) => t.enabled)) return 'يجب تفعيل فئة تسعير واحدة على الأقل.'
      if (multiCurrencyEnabled) {
        for (const item of extraCurrencies) {
          if (!Number.isFinite(item.rateToBase) || item.rateToBase <= 0) {
            return `سعر صرف العملة ${item.code} يجب أن يكون أكبر من صفر.`
          }
        }
      }
    }
    if (target === 3) {
      if (!/^[A-Za-z0-9]{1,8}$/.test(invoicePrefix.trim())) {
        return 'بادئة الفاتورة يجب أن تكون حروفاً إنجليزية أو أرقاماً (1 إلى 8 خانات).'
      }
      if (taxEnabled) {
        const rate = Number(taxRate)
        if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
          return 'نسبة الضريبة يجب أن تكون بين 0 و100.'
        }
      }
      if (pin.trim() && !/^\d{4,6}$/.test(pin.trim())) {
        return 'رمز PIN يجب أن يكون من 4 إلى 6 أرقام.'
      }
    }
    return ''
  }

  function goNext() {
    const err = validateStep(step)
    if (err) {
      setError(err)
      return
    }
    setError('')
    if (step === 1) {
      setCashboxes((curr) =>
        curr.map((box, index) => (index === 0 && !multiCurrencyEnabled ? { ...box, currency: baseCurrency } : box)),
      )
      setExtraCurrencies((curr) => curr.filter((c) => c.code !== baseCurrency))
      setStep(2)
    } else if (step === 2) {
      setStep(3)
    }
  }

  function goBack() {
    setError('')
    if (step === 2) setStep(1)
    else if (step === 3) setStep(2)
  }

  function addExtraCurrency() {
    if (newCurrencyCode === baseCurrency) {
      setError('هذه هي العملة الأساسية بالفعل.')
      return
    }
    const rate = Number(newCurrencyRate)
    if (!Number.isFinite(rate) || rate <= 0) {
      setError('أدخل سعر صرف موجباً صحيحاً.')
      return
    }
    const meta = CURRENCY_OPTIONS.find((c) => c.code === newCurrencyCode)
    setExtraCurrencies((prev) => [
      ...prev.filter((c) => c.code !== newCurrencyCode),
      { code: newCurrencyCode, name: meta?.name ?? newCurrencyCode, rateToBase: rate },
    ])
    setError('')
  }

  async function handleFinish(skipValidationToFinish = false) {
    for (const s of [1, 2, 3] as const) {
      if (skipValidationToFinish && s === 3) break
      const msg = validateStep(s)
      if (msg) {
        setStep(s)
        setError(msg)
        return
      }
    }
    setError('')
    setBusy(true)
    try {
      const session = await createBusinessAccount({
        facilityName,
        logoDataUrl,
        activityType,
        activityCustomLabel,
        ownerName: ownerName.trim() || facilityName.trim(),
        phone,
        altPhone,
        email,
        city,
        region,
        address,
        baseCurrency,
        multiCurrencyEnabled,
        extraCurrencies: multiCurrencyEnabled ? extraCurrencies : [],
        warehouses,
        cashboxes,
        priceTiers,
        invoice: {
          prefix: (/^[A-Za-z0-9]{1,8}$/.test(invoicePrefix.trim()) ? invoicePrefix.trim() : 'INV').toUpperCase(),
          nextNumber: Math.max(1, Math.floor(Number(nextInvoiceNumber) || 1)),
          paperSize,
          headerNote,
          footerNote,
          showLogo,
          showTax: showTaxOnInvoice,
          showPhone,
          showAddress,
        },
        tax: {
          enabled: taxEnabled,
          defaultRate: taxEnabled ? Number(taxRate) || 0 : 0,
          inclusive: taxInclusive,
          taxNumber,
        },
        creditPolicy,
        accentTheme,
        theme,
        username,
        password,
        pin: pin.trim() || undefined,
      })
      await onCreated(session)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إنشاء الحساب التجاري.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main
      className={`auth-page ${theme === 'dark' ? 'theme-dark' : ''}`}
      data-accent={accentTheme}
      dir="rtl"
    >
      {/* Left Brand Panel — exact same visual as original SANAD AuthScreen */}
      <section className="auth-brand-panel">
        <div className="auth-brand-content">
          <div className="auth-logo-hero">
            <img src={SIND_LOGO_WHITE} alt="سند" className="auth-logo-white" />
          </div>
          <p className="auth-brand-kicker">حساب تجاري مستقل داخل سند</p>
          <h1>إدارة محلك ومبيعاتك<br />ببساطة تامة دون إنترنت.</h1>
          <p className="auth-brand-copy">
            ابدأ في أقل من دقيقة بـ 3 خطوات فقط — نُجهّز لك المستودع والصندوق وفئات التسعير تلقائياً مع عزل كامل عن حساباتك الشخصية.
          </p>
          <div className="auth-feature-row">
            <div className="auth-feature-item">
              <WifiOff size={16} />
              <span>يعمل 100% دون إنترنت</span>
            </div>
            <div className="auth-feature-item">
              <LockKeyhole size={16} />
              <span>خزنة تجارية منفصلة ومشفّرة</span>
            </div>
            <div className="auth-feature-item">
              <ShieldCheck size={16} />
              <span>يمكن تعديل كل الإعدادات لاحقاً</span>
            </div>
          </div>
        </div>
        <div className="auth-orbit auth-orbit-one" />
        <div className="auth-orbit auth-orbit-two" />
        <div className="auth-brand-foot">سند — تطوير محمد نايف فرحان</div>
      </section>

      {/* Form Panel */}
      <section className="auth-form-panel" style={{ justifyContent: 'flex-start', paddingTop: 28, paddingBottom: 36 }}>
        <div className="auth-mobile-hero">
          <div className="auth-mobile-hero-top">
            <div className="auth-mobile-brand-pill">
              <img src={SIND_LOGO_WHITE} alt="سند" className="auth-mobile-logo" />
            </div>
            <button
              type="button"
              className="auth-mobile-theme-btn"
              onClick={onCancel}
              aria-label="العودة لتسجيل الدخول"
              title="إلغاء"
            >
              <X size={18} />
            </button>
          </div>
          <div className="auth-mobile-hero-copy">
            <strong>إنشاء حساب تجاري</strong>
            <span>3 خطوات بسيطة وسريعة فقط</span>
          </div>
        </div>

        <div className="auth-form-wrap" style={{ width: 'min(100%, 540px)' }}>
          <div className="auth-card-sheet">
            {/* Top header with BrandMark & Close */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandMark />
                <div className="min-w-0">
                  <span className="eyebrow">سند التجاري · {step} من 3</span>
                  <h2 className="m-0 text-lg font-extrabold truncate">{STEPS[step - 1].title}</h2>
                </div>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={onCancel}
                aria-label="العودة"
                title="العودة لتسجيل الدخول"
              >
                <X size={18} />
              </button>
            </div>

            {/* Clean 3-step segmented indicator using SANAD auth-mode-tabs look */}
            <div className="auth-mode-tabs" role="tablist" aria-label="خطوات إنشاء الحساب التجاري" style={{ marginBottom: 18 }}>
              {STEPS.map((item) => (
                <button
                  key={item.num}
                  type="button"
                  role="tab"
                  aria-selected={step === item.num}
                  className={step === item.num ? 'auth-tab-active' : ''}
                  onClick={() => {
                    if (item.num < step) {
                      setError('')
                      setStep(item.num)
                    } else if (item.num === step + 1) {
                      goNext()
                    }
                  }}
                >
                  {item.num < step ? <Check size={14} style={{ display: 'inline', marginInlineEnd: 4 }} /> : `${item.num}. `}
                  {item.title}
                </button>
              ))}
            </div>

            {/* STEP 1: Essentials + Login Credentials */}
            {step === 1 && (
              <div className="auth-form">
                <Field label="اسم المنشأة أو المحل *">
                  <span className="input-wrap">
                    <Store size={17} />
                    <input
                      value={facilityName}
                      onChange={(e) => setFacilityName(e.target.value)}
                      placeholder="مثال: مؤسسة النور للتجارة"
                      maxLength={80}
                      required
                    />
                  </span>
                </Field>

                <div className="form-grid-two">
                  <Field label="نوع النشاط">
                    <select
                      className="form-input"
                      value={activityType}
                      onChange={(e) => setActivityType(e.target.value as BusinessActivityType)}
                    >
                      {BUSINESS_ACTIVITY_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="العملة الأساسية">
                    <select
                      className="form-input"
                      value={baseCurrency}
                      onChange={(e) => setBaseCurrency(e.target.value)}
                    >
                      {CURRENCY_OPTIONS.map((curr) => (
                        <option key={curr.code} value={curr.code}>{curr.name} ({curr.code})</option>
                      ))}
                    </select>
                  </Field>
                </div>

                {activityType === 'other' && (
                  <Field label="وصف النشاط *">
                    <input
                      className="form-input"
                      value={activityCustomLabel}
                      onChange={(e) => setActivityCustomLabel(e.target.value)}
                      placeholder="اكتب نوع نشاطك التجاري"
                    />
                  </Field>
                )}

                <Field label="اسم المستخدم للدخول *" hint="يُستخدم لفتح حسابك التجاري مباشرة من شاشة الدخول.">
                  <span className="input-wrap">
                    <UserRound size={17} />
                    <input
                      autoComplete="username"
                      dir="auto"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="مثال: alnoor أو shop1"
                      maxLength={32}
                      required
                    />
                  </span>
                </Field>

                <Field label="كلمة المرور *">
                  <span className="input-wrap">
                    <LockKeyhole size={17} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="8 أحرف على الأقل"
                      minLength={8}
                      required
                    />
                    <button
                      type="button"
                      className="input-action"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </Field>

                {password && (
                  <div className="password-strength" aria-live="polite">
                    <div className="password-strength-bars">
                      <span className={passwordStrength.level >= 1 ? `strength-bar strength-${passwordStrength.level}` : 'strength-bar'} />
                      <span className={passwordStrength.level >= 2 ? `strength-bar strength-${passwordStrength.level}` : 'strength-bar'} />
                      <span className={passwordStrength.level >= 3 ? `strength-bar strength-${passwordStrength.level}` : 'strength-bar'} />
                    </div>
                    <small>قوة كلمة المرور: <strong>{passwordStrength.label}</strong></small>
                  </div>
                )}

                <Field label="تأكيد كلمة المرور *">
                  <span className="input-wrap">
                    <LockKeyhole size={17} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="أعد كتابة كلمة المرور"
                      minLength={8}
                      required
                    />
                    {confirmPassword && confirmPassword === password && (
                      <span className="input-match-ok" aria-label="متطابقة">
                        <Check size={16} />
                      </span>
                    )}
                  </span>
                </Field>
              </div>
            )}

            {/* STEP 2: Warehouses, Cashboxes, Currencies, Price Tiers */}
            {step === 2 && (
              <div className="form-stack">
                <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                  جهّزنا لك مستودعاً رئيسياً وصندوقاً رئيسياً وفئات التسعير الثلاث تلقائياً. عدّلها أو اضغط «التالي» مباشرة.
                </p>

                {/* Warehouses */}
                <div className="rounded-xl border p-3.5 flex flex-col gap-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Warehouse size={15} style={{ color: 'var(--color-brand)' }} /> المستودعات ({warehouses.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setWarehouses((prev) => [...prev, { name: `مستودع ${prev.length + 1}`, location: city, isDefault: false }])}
                      className="text-xs font-bold flex items-center gap-1 cursor-pointer"
                      style={{ color: 'var(--color-brand)' }}
                    >
                      <Plus size={14} /> إضافة
                    </button>
                  </div>
                  {warehouses.map((wh, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input
                        className="form-input flex-1"
                        value={wh.name}
                        placeholder="اسم المستودع"
                        onChange={(e) => setWarehouses((prev) => prev.map((item, i) => (i === index ? { ...item, name: e.target.value } : item)))}
                      />
                      {warehouses.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setWarehouses((prev) => prev.filter((_, i) => i !== index))}
                          className="icon-button"
                          style={{ color: 'var(--color-danger)' }}
                          aria-label="حذف"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Cashboxes */}
                <div className="rounded-xl border p-3.5 flex flex-col gap-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Landmark size={15} style={{ color: 'var(--color-brand)' }} /> الصناديق والخزائن ({cashboxes.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setCashboxes((prev) => [...prev, { name: `صندوق ${prev.length + 1}`, type: 'cash', currency: baseCurrency, openingBalance: 0, isDefault: false }])}
                      className="text-xs font-bold flex items-center gap-1 cursor-pointer"
                      style={{ color: 'var(--color-brand)' }}
                    >
                      <Plus size={14} /> إضافة
                    </button>
                  </div>
                  {cashboxes.map((box, index) => (
                    <div key={index} className="flex flex-col gap-2 border-t pt-2 first:border-t-0 first:pt-0" style={{ borderColor: 'var(--border)' }}>
                      <div className="flex items-center gap-2">
                        <input
                          className="form-input flex-1"
                          value={box.name}
                          placeholder="اسم الصندوق"
                          onChange={(e) => setCashboxes((prev) => prev.map((item, i) => (i === index ? { ...item, name: e.target.value } : item)))}
                        />
                        {cashboxes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setCashboxes((prev) => prev.filter((_, i) => i !== index))}
                            className="icon-button"
                            style={{ color: 'var(--color-danger)' }}
                            aria-label="حذف"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          className="form-input"
                          value={box.type}
                          onChange={(e) => setCashboxes((prev) => prev.map((item, i) => (i === index ? { ...item, type: e.target.value as BusinessCashboxType } : item)))}
                        >
                          {Object.entries(CASHBOX_TYPE_LABELS).map(([id, label]) => (
                            <option key={id} value={id}>{label}</option>
                          ))}
                        </select>
                        <select
                          className="form-input"
                          value={box.currency}
                          onChange={(e) => setCashboxes((prev) => prev.map((item, i) => (i === index ? { ...item, currency: e.target.value } : item)))}
                        >
                          {availableCurrencyCodes.map((code) => (
                            <option key={code} value={code}>{code}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="form-input tabular-nums"
                          placeholder="رصيد افتتاحي"
                          value={box.openingBalance}
                          onChange={(e) => setCashboxes((prev) => prev.map((item, i) => (i === index ? { ...item, openingBalance: Number(e.target.value) || 0 } : item)))}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Price Tiers (compact row) */}
                <div className="rounded-xl border p-3.5 flex flex-col gap-2" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
                  <span className="flex items-center gap-1.5 text-xs font-extrabold">
                    <ReceiptText size={15} style={{ color: 'var(--color-brand)' }} /> فئات التسعير الثلاث
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {priceTiers.map((tier, index) => (
                      <label key={tier.id} className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          className="accent-[var(--color-brand)]"
                          checked={tier.enabled}
                          onChange={(e) => {
                            const enabled = e.target.checked
                            setPriceTiers((prev) => {
                              const next = prev.map((t, i) => (i === index ? { ...t, enabled, isDefault: enabled ? t.isDefault : false } : t))
                              if (!next.some((t) => t.enabled)) return prev
                              if (!next.some((t) => t.enabled && t.isDefault)) {
                                const first = next.find((t) => t.enabled)
                                if (first) first.isDefault = true
                              }
                              return next
                            })
                          }}
                        />
                        <span>{tier.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Multi-currency optional toggle */}
                <label
                  className="flex items-center justify-between gap-3 rounded-xl border p-3.5 cursor-pointer"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}
                >
                  <span className="flex items-center gap-2 text-xs font-bold">
                    <Coins size={15} style={{ color: 'var(--color-brand)' }} /> تفعيل عدة عملات (اختياري)
                  </span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--color-brand)]"
                    checked={multiCurrencyEnabled}
                    onChange={(e) => setMultiCurrencyEnabled(e.target.checked)}
                  />
                </label>

                {multiCurrencyEnabled && (
                  <div className="flex flex-col gap-2">
                    {extraCurrencies.map((item) => (
                      <div key={item.code} className="flex items-center justify-between gap-2 text-xs">
                        <strong>1 {item.code}</strong>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0.0001"
                            step="any"
                            className="form-input w-24 tabular-nums"
                            value={item.rateToBase}
                            onChange={(e) => {
                              const val = Number(e.target.value)
                              setExtraCurrencies((prev) => prev.map((c) => (c.code === item.code ? { ...c, rateToBase: val } : c)))
                            }}
                          />
                          <span style={{ color: 'var(--muted)' }}>{baseCurrency}</span>
                          <button
                            type="button"
                            onClick={() => setExtraCurrencies((prev) => prev.filter((c) => c.code !== item.code))}
                            className="cursor-pointer"
                            style={{ color: 'var(--color-danger)' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                    <div className="flex gap-2 items-center">
                      <select className="form-input flex-1" value={newCurrencyCode} onChange={(e) => setNewCurrencyCode(e.target.value)}>
                        {CURRENCY_OPTIONS.filter((c) => c.code !== baseCurrency).map((c) => (
                          <option key={c.code} value={c.code}>{c.code}</option>
                        ))}
                      </select>
                      <input type="number" min="0.0001" step="any" className="form-input w-24 tabular-nums" value={newCurrencyRate} onChange={(e) => setNewCurrencyRate(e.target.value)} />
                      <Button type="button" variant="outline" size="sm" onClick={addExtraCurrency}>إضافة</Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STEP 3: Optional details (collapsed by default so it's super clean!) */}
            {step === 3 && (
              <div className="form-stack">
                {/* Summary strip */}
                <div className="rounded-xl border p-3.5 text-xs flex flex-col gap-1" style={{ borderColor: 'var(--color-brand)', background: 'var(--color-brand-soft)' }}>
                  <strong className="text-sm" style={{ color: 'var(--color-brand)' }}>جاهز لإنشاء «{facilityName.trim() || 'منشأتك'}»</strong>
                  <span style={{ color: 'var(--ink-soft)' }}>
                    @{username.trim()} · {baseCurrency} · {warehouses.length} مستودع · {cashboxes.length} صندوق
                  </span>
                </div>

                {/* Optional PIN */}
                <Field label="رمز حماية سريع PIN (اختياري، 4-6 أرقام)">
                  <span className="input-wrap">
                    <ShieldCheck size={17} />
                    <input
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={6}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="اتركه فارغاً لتخطيه"
                    />
                  </span>
                </Field>

                {/* Collapsible: Contact, Address & Logo */}
                <CollapsibleSection
                  title="الشعار، بيانات التواصل والعنوان"
                  icon={<Phone size={15} />}
                  open={openContact}
                  onToggle={() => setOpenContact((v) => !v)}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border"
                      style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                      {logoDataUrl ? <img src={logoDataUrl} alt="الشعار" className="h-full w-full object-cover" /> : <Building2 size={20} style={{ color: 'var(--muted)' }} />}
                    </div>
                    <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handleLogoChange(e.target.files)} />
                    <Button type="button" variant="outline" size="sm" onClick={() => logoInputRef.current?.click()}>
                      <Upload size={14} /> رفع شعار
                    </Button>
                    {logoDataUrl && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setLogoDataUrl(undefined)}>إزالة</Button>
                    )}
                  </div>
                  <div className="form-grid-two">
                    <Field label="اسم المالك">
                      <input className="form-input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="اختياري" />
                    </Field>
                    <Field label="رقم الهاتف">
                      <input className="form-input" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="77XXXXXXX" />
                    </Field>
                  </div>
                  <div className="form-grid-two">
                    <Field label="هاتف بديل">
                      <input className="form-input" dir="ltr" value={altPhone} onChange={(e) => setAltPhone(e.target.value)} placeholder="اختياري" />
                    </Field>
                    <Field label="البريد الإلكتروني">
                      <input className="form-input" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="اختياري" />
                    </Field>
                  </div>
                  <div className="form-grid-two">
                    <Field label="المدينة">
                      <input className="form-input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="مثال: صنعاء" />
                    </Field>
                    <Field label="المديرية / الحي">
                      <input className="form-input" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="اختياري" />
                    </Field>
                  </div>
                  <Field label="العنوان التفصيلي">
                    <span className="input-wrap">
                      <MapPin size={16} />
                      <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="الشارع أو المعلم القريب" />
                    </span>
                  </Field>
                </CollapsibleSection>

                {/* Collapsible: Invoice & Credit Policy */}
                <CollapsibleSection
                  title="إعدادات الفواتير والائتمان"
                  icon={<FileText size={15} />}
                  open={openInvoice}
                  onToggle={() => setOpenInvoice((v) => !v)}
                >
                  <div className="form-grid-two">
                    <Field label="بادئة الفاتورة">
                      <input className="form-input font-mono" dir="ltr" value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())} maxLength={8} />
                    </Field>
                    <Field label="أول رقم">
                      <input type="number" min="1" className="form-input tabular-nums" value={nextInvoiceNumber} onChange={(e) => setNextInvoiceNumber(e.target.value)} />
                    </Field>
                  </div>
                  <div className="form-grid-two">
                    <Field label="مقاس الطباعة">
                      <select className="form-input" value={paperSize} onChange={(e) => setPaperSize(e.target.value as ThermalPrintWidth)}>
                        <option value="80mm">حراري 80مم</option>
                        <option value="58mm">حراري 58مم</option>
                        <option value="a4">ورق A4</option>
                      </select>
                    </Field>
                    <Field label="سياسة الحد الائتماني">
                      <select className="form-input" value={creditPolicy} onChange={(e) => setCreditPolicy(e.target.value as BusinessCreditPolicy)}>
                        <option value="warn_override">تحذير وموافقة صريحة</option>
                        <option value="block">منع البيع الآجل</option>
                      </select>
                    </Field>
                  </div>
                  <Field label="ترويسة الفاتورة">
                    <input className="form-input" value={headerNote} onChange={(e) => setHeaderNote(e.target.value)} placeholder="اختياري" />
                  </Field>
                  <Field label="تذييل الفاتورة">
                    <input className="form-input" value={footerNote} onChange={(e) => setFooterNote(e.target.value)} />
                  </Field>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" className="accent-[var(--color-brand)]" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} />الشعار</label>
                    <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" className="accent-[var(--color-brand)]" checked={showPhone} onChange={(e) => setShowPhone(e.target.checked)} />الهاتف</label>
                    <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" className="accent-[var(--color-brand)]" checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} />العنوان</label>
                    <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" className="accent-[var(--color-brand)]" checked={showTaxOnInvoice} onChange={(e) => setShowTaxOnInvoice(e.target.checked)} />الضريبة</label>
                  </div>
                </CollapsibleSection>

                {/* Collapsible: Tax */}
                <CollapsibleSection
                  title="إعدادات الضريبة (اختياري)"
                  icon={<Percent size={15} />}
                  open={openTax}
                  onToggle={() => setOpenTax((v) => !v)}
                >
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input type="checkbox" className="accent-[var(--color-brand)]" checked={taxEnabled} onChange={(e) => setTaxEnabled(e.target.checked)} />
                    تفعيل الضريبة على الفواتير
                  </label>
                  {taxEnabled && (
                    <>
                      <div className="form-grid-two">
                        <Field label="نسبة الضريبة (%)">
                          <input type="number" min="0" max="100" step="0.1" className="form-input tabular-nums" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
                        </Field>
                        <Field label="الرقم الضريبي">
                          <input className="form-input font-mono" dir="ltr" value={taxNumber} onChange={(e) => setTaxNumber(e.target.value)} placeholder="اختياري" />
                        </Field>
                      </div>
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <input type="checkbox" className="accent-[var(--color-brand)]" checked={taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} />
                        الأسعار شاملة للضريبة
                      </label>
                    </>
                  )}
                </CollapsibleSection>
              </div>
            )}

            {error && <div className="form-error mt-4" role="alert">{error}</div>}

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 mt-5 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
              {step === 1 ? (
                <Button type="button" variant="ghost" onClick={onCancel}>إلغاء</Button>
              ) : (
                <Button type="button" variant="outline" onClick={goBack}>
                  <ArrowRight size={16} /> السابق
                </Button>
              )}

              <div className="flex items-center gap-2">
                {step === 1 && (
                  <Button type="button" onClick={goNext}>
                    التالي <ArrowLeft size={16} />
                  </Button>
                )}
                {step === 2 && (
                  <>
                    <Button type="button" variant="ghost" size="sm" onClick={() => void handleFinish(true)} disabled={busy}>
                      إنشاء فوراً
                    </Button>
                    <Button type="button" onClick={goNext}>
                      التالي <ArrowLeft size={16} />
                    </Button>
                  </>
                )}
                {step === 3 && (
                  <Button type="button" onClick={() => void handleFinish(false)} disabled={busy}>
                    {busy ? 'جارٍ الإنشاء...' : 'إنشاء الحساب التجاري والدخول'}
                    {!busy && <Check size={16} />}
                  </Button>
                )}
              </div>
            </div>

            <p className="auth-private-note">
              <LockKeyhole size={14} /> بياناتك التجارية منفصلة ومشفّرة محلياً بالكامل على هذا الجهاز.
            </p>
          </div>
        </div>
      </section>
    </main>
  )
}

function CollapsibleSection({
  title,
  icon,
  open,
  onToggle,
  children,
}: {
  title: string
  icon: React.ReactNode
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)' }}>
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex min-h-[44px] items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-extrabold cursor-pointer text-right"
      >
        <span className="flex items-center gap-2" style={{ color: 'var(--ink)' }}>
          <span style={{ color: 'var(--color-brand)' }}>{icon}</span>
          {title}
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <div className="p-3.5 pt-1 flex flex-col gap-3 border-t" style={{ borderColor: 'var(--border)' }}>
          {children}
        </div>
      )}
    </div>
  )
}
