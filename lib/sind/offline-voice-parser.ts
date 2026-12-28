/**
 * Pure, 100% offline Arabic natural-language voice command parser.
 * Converts spoken Arabic phrases (digits or spoken Arabic number words)
 * into structured Personal or Business financial entry drafts.
 * Zero network calls or external dependencies.
 */

export type VoiceEntryMode = 'personal' | 'business'

export type PersonalVoiceIntent = 'expense' | 'income' | 'debt-receivable' | 'debt-payable'
export type BusinessVoiceIntent = 'receipt' | 'payment' | 'income' | 'expense' | 'sale' | 'purchase'
export type AnyVoiceIntent = PersonalVoiceIntent | BusinessVoiceIntent

export interface ParsedVoiceEntry {
  mode: VoiceEntryMode
  rawText: string
  intent: AnyVoiceIntent
  intentLabel: string
  amount: number | null
  qty: number | null
  currency: string | null
  partyName: string
  category: string
  note: string
  confidence: 'high' | 'medium' | 'low'
}

export const VOICE_INTENT_LABELS: Record<AnyVoiceIntent, string> = {
  expense: 'مصروف',
  income: 'دخل / إيراد',
  'debt-receivable': 'دين لي عند شخص',
  'debt-payable': 'دين علي لشخص',
  receipt: 'سند قبض',
  payment: 'سند صرف',
  sale: 'فاتورة مبيعات',
  purchase: 'فاتورة مشتريات',
}

function normalizeDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
}

function normalizeArabic(input: string): string {
  return normalizeDigits(input)
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ـ/g, '')
    .replace(/\bب(\d)/g, 'ب $1')
    .replace(/[،,؛;:!؟?()[\]{}"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const SINGLE_WORDS: Record<string, number> = {
  صفر: 0,
  واحد: 1, واحده: 1,
  اثنان: 2, اثنين: 2, ثنتين: 2,
  ثلاثه: 3, ثلاث: 3,
  اربعه: 4, اربع: 4,
  خمسه: 5, خمس: 5,
  سته: 6, ست: 6,
  سبعه: 7, سبع: 7,
  ثمانيه: 8, ثمان: 8, ثماني: 8,
  تسعه: 9, تسع: 9,
  عشره: 10, عشر: 10,
  احدي: 11, احدعش: 11,
  اثناعش: 12, اتنعش: 12,
  عشرين: 20, عشرون: 20,
  ثلاثين: 30, ثلاثون: 30,
  اربعين: 40, اربعون: 40,
  خمسين: 50, خمسون: 50,
  ستين: 60, ستون: 60,
  سبعين: 70, سبعون: 70,
  ثمانين: 80, ثمانون: 80,
  تسعين: 90, تسعون: 90,
  ميه: 100, مئه: 100, مايه: 100, مائه: 100,
  ميتين: 200, مئتين: 200, مايتين: 200, مائتين: 200,
  ثلاثميه: 300, ثلاثمئه: 300, ثلاثمائه: 300,
  اربعميه: 400, اربعمئه: 400, اربعمائه: 400,
  خمسميه: 500, خمسمئه: 500, خمسمائه: 500,
  ستميه: 600, ستمئه: 600, ستمائه: 600,
  سبعميه: 700, سبعمئه: 700, سبعمائه: 700,
  ثمانميه: 800, ثمانمئه: 800, ثمانمائه: 800,
  تسعميه: 900, تسعمئه: 900, تسعمائه: 900,
}

const SCALE_WORDS: Record<string, number> = {
  الف: 1000,
  الفين: 2000,
  الاف: 1000,
  الفا: 1000,
  مليون: 1_000_000,
  مليونين: 2_000_000,
  ملايين: 1_000_000,
}

function stripLeadingWa(token: string): string {
  if (token.length > 2 && token.startsWith('و') && token !== 'واحد' && token !== 'واحده') {
    const candidate = token.slice(1)
    if (candidate in SINGLE_WORDS || candidate in SCALE_WORDS) return candidate
  }
  return token
}

/**
 * Extracts spoken Arabic word-based number (e.g. "خمسة آلاف ومائتين وخمسين" -> 5250)
 */
export function extractArabicWordNumber(normalizedText: string): number | null {
  const tokens = normalizedText.split(' ').filter(Boolean).map(stripLeadingWa)
  let best: number | null = null
  let total = 0
  let current = 0
  let active = false

  const flush = () => {
    if (!active) return
    const val = total + current
    if (val > 0 && (best === null || val > best)) best = val
    total = 0
    current = 0
    active = false
  }

  for (const t of tokens) {
    if (t in SINGLE_WORDS) {
      current += SINGLE_WORDS[t]
      active = true
      continue
    }
    if (t === 'الفين' || t === 'مليونين') {
      total += (current > 0 ? current : 0) + SCALE_WORDS[t]
      current = 0
      active = true
      continue
    }
    if (t === 'الف' || t === 'الاف' || t === 'الفا') {
      const mult = current > 0 ? current : 1
      total += mult * 1000
      current = 0
      active = true
      continue
    }
    if (t === 'مليون' || t === 'ملايين') {
      const mult = current > 0 ? current : 1
      total += mult * 1_000_000
      current = 0
      active = true
      continue
    }
    flush()
  }
  flush()
  return best
}

function extractNumericValues(normalizedText: string): number[] {
  const matches = normalizedText.match(/\d+(?:[.,]\d+)?/g)
  if (!matches) return []
  return matches
    .map((m) => Number(m.replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n > 0)
}

function detectCurrency(normalizedText: string): string | null {
  if (/سعودي|sar/.test(normalizedText)) return 'SAR'
  if (/دولار|usd|امريكي/.test(normalizedText)) return 'USD'
  if (/درهم|اماراتي|aed/.test(normalizedText)) return 'AED'
  if (/جنيه|مصري|egp/.test(normalizedText)) return 'EGP'
  if (/يورو|eur/.test(normalizedText)) return 'EUR'
  if (/ليره|تركي|try/.test(normalizedText)) return 'TRY'
  if (/دينار|كويتي|kwd/.test(normalizedText)) return 'KWD'
  if (/عماني|omr/.test(normalizedText)) return 'OMR'
  if (/قطري|qar/.test(normalizedText)) return 'QAR'
  if (/اردني|jod/.test(normalizedText)) return 'JOD'
  if (/يمني|yer|ريال/.test(normalizedText)) return 'YER'
  return null
}

function detectIntent(normalizedText: string, mode: VoiceEntryMode): { intent: AnyVoiceIntent; matched: boolean } {
  if (mode === 'business') {
    if (/سند قبض|قبضت|قبض|تحصيل|استلمت دفعه|دفعه من عميل/.test(normalizedText)) return { intent: 'receipt', matched: true }
    if (/سند صرف|صرفت ل|صرف ل|دفعت لمورد|سددت لمورد|دفعت للمورد|سددت للمورد/.test(normalizedText)) return { intent: 'payment', matched: true }
    if (/مشتريات|اشتريت|شراء|توريد|فاتوره شراء|فاتوره مشتريات/.test(normalizedText)) return { intent: 'purchase', matched: true }
    if (/مبيعات|بعت|بيع|فاتوره بيع|فاتوره مبيعات/.test(normalizedText)) return { intent: 'sale', matched: true }
    if (/ايراد|عموله|استلمت|دخل/.test(normalizedText)) return { intent: 'income', matched: true }
    if (/مصروف|صرفت|ايجار|كهرباء|رواتب|شحن|صيانه|فاتوره|دفعت/.test(normalizedText)) return { intent: 'expense', matched: true }
    return { intent: 'expense', matched: false }
  }

  // Personal mode
  if (/دين علي|علي دين|استدنت|اقترضت|سلفت منه|لصالح|علينا|يطلبني/.test(normalizedText)) {
    return { intent: 'debt-payable', matched: true }
  }
  if (/دين لي|لي دين|اقرضت|سلفت|لنا عند|عند فلان|على حساب/.test(normalizedText)) {
    return { intent: 'debt-receivable', matched: true }
  }
  if (/راتب|استلمت|قبضت|ايراد|دخل|ارباح|ربح|مكافاه|حواله وارده|مبيعات/.test(normalizedText)) {
    return { intent: 'income', matched: true }
  }
  if (/صرفت|مصروف|دفعت|اشتريت|غداء|عشاء|فطور|مواصلات|بنزين|ايجار|كهرباء|ماء|نت|انترنت|دواء|علاج|تسوق/.test(normalizedText)) {
    return { intent: 'expense', matched: true }
  }
  return { intent: 'expense', matched: false }
}

const CATEGORY_RULES: { pattern: RegExp; category: string }[] = [
  { pattern: /ايجار/, category: 'إيجار' },
  { pattern: /راتب|رواتب|اجور|مرتب/, category: 'رواتب وأجور' },
  { pattern: /كهرباء|ماء|مياه|فواتير/, category: 'كهرباء ومياه' },
  { pattern: /انترنت|نت|اتصالات|رصيد|باقه/, category: 'اتصالات وإنترنت' },
  { pattern: /مواصلات|تاكسي|باص|بنزين|ديزل|نقل|شحن/, category: 'نقل ومواصلات' },
  { pattern: /غداء|عشاء|فطور|طعام|اكل|بقاله|سوبر|قهوه/, category: 'طعام ومشروبات' },
  { pattern: /صيانه|اصلاح|تصليح/, category: 'صيانة' },
  { pattern: /عموله|عمولات/, category: 'عمولات' },
  { pattern: /دواء|علاج|صيدليه|مستشفي|دكتور/, category: 'صحة وعلاج' },
  { pattern: /اعلان|دعايه|تسويق/, category: 'دعاية وإعلان' },
  { pattern: /ضيافه|نثريات/, category: 'ضيافة ونثريات' },
  { pattern: /مكافاه|هديه/, category: 'مكافآت وهدايا' },
  { pattern: /بيع|مبيعات/, category: 'مبيعات' },
  { pattern: /شراء|مشتريات/, category: 'مشتريات' },
]

function detectCategory(normalizedText: string, intent: AnyVoiceIntent): string {
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(normalizedText)) return rule.category
  }
  if (intent === 'receipt') return 'سند قبض'
  if (intent === 'payment') return 'سند صرف'
  if (intent === 'debt-receivable') return 'إقراض / دين مستحق لي'
  if (intent === 'debt-payable') return 'اقتراض / دين علي'
  if (intent === 'income') return 'إيراد متنوع'
  if (intent === 'sale') return 'مبيعات'
  if (intent === 'purchase') return 'مشتريات'
  return 'مصروف عام'
}

const STOP_PARTY_WORDS = new Set([
  'ريال', 'يمني', 'سعودي', 'دولار', 'درهم', 'جنيه', 'يورو', 'مبلغ', 'بقيمه', 'بمبلغ',
  'دين', 'سند', 'قبض', 'صرف', 'فاتوره', 'يوم', 'اليوم', 'امس', 'بخصوص', 'علي', 'عن',
  'مقابل', 'قسط', 'دفعه', 'الف', 'الفين', 'الاف', 'ميه', 'مئه', 'مائه', 'نقدا', 'اجل',
  'شخص', 'عميل', 'مورد', 'لصالح', 'حساب',
])

function extractPartyName(rawText: string): string {
  const clean = normalizeArabic(rawText)
  // Patterns like: "عند محمد علي", "من خالد", "للمورد النور", "لاحمد سالم"
  const m = clean.match(/(?:عند|من|الي|للمورد|للعميل|لشخص|باسم)\s+([\u0600-\u06FFa-zA-Z]{2,}(?:\s+[\u0600-\u06FFa-zA-Z]{2,}){0,2})/)
  if (m && m[1]) {
    const candidateTokens = m[1]
      .split(' ')
      .filter((w) => !STOP_PARTY_WORDS.has(w) && !(w in SINGLE_WORDS) && !(w in SCALE_WORDS))
    if (candidateTokens.length > 0) return candidateTokens.slice(0, 3).join(' ')
  }
  const mShort = clean.match(/\sل([\u0600-\u06FF]{3,}(?:\s+[\u0600-\u06FF]{2,}){0,2})/)
  if (mShort && mShort[1]) {
    const candidateTokens = mShort[1]
      .split(' ')
      .filter((w) => !STOP_PARTY_WORDS.has(w) && !(w in SINGLE_WORDS) && !(w in SCALE_WORDS))
    if (candidateTokens.length > 0) return candidateTokens.slice(0, 3).join(' ')
  }
  return ''
}

export function parseArabicVoiceEntry(
  rawText: string,
  mode: VoiceEntryMode,
  defaultCurrency = 'YER',
): ParsedVoiceEntry {
  const trimmed = rawText.trim()
  const norm = normalizeArabic(trimmed)
  const { intent, matched } = detectIntent(norm, mode)

  const nums = extractNumericValues(norm)
  const wordNum = extractArabicWordNumber(norm)

  let amount: number | null = null
  let qty: number | null = null

  if (nums.length > 0) {
    if ((intent === 'sale' || intent === 'purchase') && nums.length >= 2) {
      qty = Math.min(nums[0], nums[1])
      amount = Math.max(nums[0], nums[1])
    } else {
      amount = Math.max(...nums)
    }
  } else if (wordNum !== null) {
    amount = wordNum
  }

  const currency = detectCurrency(norm) ?? defaultCurrency
  const category = detectCategory(norm, intent)
  const partyName = extractPartyName(trimmed)

  let confidence: ParsedVoiceEntry['confidence'] = 'low'
  if (matched && amount !== null && amount > 0) confidence = 'high'
  else if (matched || (amount !== null && amount > 0)) confidence = 'medium'

  return {
    mode,
    rawText: trimmed,
    intent,
    intentLabel: VOICE_INTENT_LABELS[intent],
    amount,
    qty,
    currency,
    partyName,
    category,
    note: trimmed,
    confidence,
  }
}
