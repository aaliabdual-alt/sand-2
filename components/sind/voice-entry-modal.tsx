'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Edit3, Mic, RotateCcw, Volume2, X } from 'lucide-react'
import {
  VOICE_INTENT_LABELS,
  parseArabicVoiceEntry,
  type AnyVoiceIntent,
  type BusinessVoiceIntent,
  type PersonalVoiceIntent,
  type VoiceEntryMode,
} from '@/lib/sind/offline-voice-parser'
import { localToday } from '@/lib/sind/browser'
import { CURRENCY_OPTIONS } from '@/lib/sind/types'
import { AmountWordsHint, Button, Field } from './ui'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechCtor = new () => SpeechRecognitionLike

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor
    webkitSpeechRecognition?: SpeechCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export interface ConfirmedVoiceEntryPayload {
  intent: AnyVoiceIntent
  amount: number
  currency: string
  accountOrCashboxId: string
  partyName: string
  category: string
  date: string
  note: string
  rawTranscript: string
}

export interface VoiceAccountOption {
  id: string
  label: string
  currency: string
}

const WAVE_BARS = [14, 24, 38, 20, 48, 30, 56, 28, 42, 18, 34, 22, 14]

export function VoiceEntryModal({
  open,
  mode,
  defaultCurrency,
  accounts,
  defaultAccountId,
  onClose,
  onConfirm,
}: {
  open: boolean
  mode: VoiceEntryMode
  defaultCurrency: string
  accounts: VoiceAccountOption[]
  defaultAccountId: string
  onClose: () => void
  onConfirm: (payload: ConfirmedVoiceEntryPayload) => Promise<void> | void
}) {
  const [phase, setPhase] = useState<'record' | 'review'>('record')
  const [transcript, setTranscript] = useState('')
  const [listening, setListening] = useState(false)
  const [recordingAudio, setRecordingAudio] = useState(false)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [manualEdited, setManualEdited] = useState(false)

  // Editable confirmation fields
  const [intent, setIntent] = useState<AnyVoiceIntent>('expense')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(defaultCurrency)
  const [accountId, setAccountId] = useState(defaultAccountId)
  const [partyName, setPartyName] = useState('')
  const [category, setCategory] = useState('')
  const [date, setDate] = useState(localToday())
  const [note, setNote] = useState('')

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioUrlRef = useRef<string | null>(null)

  const parsedPreview = useMemo(
    () => (transcript.trim() ? parseArabicVoiceEntry(transcript, mode, defaultCurrency) : null),
    [transcript, mode, defaultCurrency],
  )

  function replaceAudioUrl(nextUrl: string | null) {
    if (audioUrlRef.current && audioUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(audioUrlRef.current)
    }
    audioUrlRef.current = nextUrl
    setAudioUrl(nextUrl)
  }

  function applyParsedFromText(text: string, force = false) {
    const clean = text.trim()
    if (!clean) return
    const result = parseArabicVoiceEntry(clean, mode, defaultCurrency)
    setIntent(result.intent)
    if (result.amount !== null && result.amount > 0) setAmount(String(result.amount))
    if (result.currency) setCurrency(result.currency)
    if (result.partyName || force) setPartyName(result.partyName)
    if (result.category || force) setCategory(result.category)
    setNote(result.rawText)
    if (force) {
      setManualEdited(false)
      setStatusMsg(
        result.amount
          ? `تم التحليل: ${VOICE_INTENT_LABELS[result.intent]} · ${result.amount} ${result.currency ?? defaultCurrency}`
          : `تم تحديد النوع (${VOICE_INTENT_LABELS[result.intent]})؛ أدخل المبلغ يدوياً.`,
      )
    }
  }

  useEffect(() => {
    if (open) {
      setPhase('record')
      setAccountId(defaultAccountId || accounts[0]?.id || '')
      setCurrency(defaultCurrency)
      setDate(localToday())
      setStatusMsg('')
      setManualEdited(false)
    } else {
      stopAll()
      replaceAudioUrl(null)
      setTranscript('')
      setAmount('')
      setPartyName('')
      setCategory('')
      setNote('')
      setManualEdited(false)
      setPhase('record')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => () => {
    stopAll()
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  function stopAll() {
    if (recognitionRef.current) {
      try { recognitionRef.current.abort() } catch { /* ignore */ }
      recognitionRef.current = null
    }
    setListening(false)
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try { recorderRef.current.stop() } catch { /* ignore */ }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setRecordingAudio(false)
  }

  function startSpeechDictation() {
    const Ctor = getSpeechCtor()
    if (!Ctor) {
      setStatusMsg('جهازك لا يدعم الإملاء المباشر؛ تم التحويل للمذكرة المحلية دون إنترنت.')
      void toggleAudioMemo()
      return
    }
    stopAll()
    setStatusMsg('استمع الآن... تحدّث بوضوح باللغة العربية.')
    try {
      const rec = new Ctor()
      rec.lang = 'ar-SA'
      rec.continuous = false
      rec.interimResults = true
      rec.onresult = (event) => {
        let combined = ''
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0]?.transcript ?? ''
        }
        const cleaned = combined.trim()
        if (cleaned) {
          setTranscript(cleaned)
          setManualEdited(false)
          applyParsedFromText(cleaned, false)
        }
      }
      rec.onerror = (ev) => {
        setListening(false)
        const code = ev?.error ?? ''
        if (code === 'aborted') return
        if (code === 'network' || code === 'service-not-allowed') {
          setStatusMsg('الإملاء غير متاح بدون حزمة لغة أوفلاين؛ استخدم «مذكرة محلية» أو «كتابة يدوية».')
        } else if (code === 'not-allowed') {
          setStatusMsg('يرجى السماح بصلاحية الميكروفون من إعدادات المتصفح.')
        } else if (code === 'audio-capture') {
          setStatusMsg('لم يتم العثور على ميكروفون متصل؛ يمكنك كتابة الأمر يدوياً.')
        } else if (code === 'no-speech') {
          setStatusMsg('لم يُلتقط صوت؛ اضغط الميكروفون وحاول مجدداً أو اكتب الأمر.')
        } else {
          setStatusMsg('تعذر التقاط صوت واضح؛ حاول مجدداً أو انتقل للكتابة اليدوية.')
        }
      }
      rec.onend = () => {
        setListening(false)
        recognitionRef.current = null
      }
      recognitionRef.current = rec
      setListening(true)
      rec.start()
    } catch {
      setListening(false)
      setStatusMsg('تعذر تشغيل الميكروفون الآن؛ يمكنك استخدام الكتابة اليدوية.')
    }
  }

  async function toggleAudioMemo() {
    if (recordingAudio) {
      stopAll()
      return
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatusMsg('المتصفح لا يدعم تسجيل الصوت؛ اضغط «كتابة يدوية» لإدخال الأمر مباشرة.')
      return
    }
    stopAll()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const chunks: Blob[] = []
      const rec = new MediaRecorder(stream)
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data)
      }
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
        if (blob.size > 0) {
          replaceAudioUrl(URL.createObjectURL(blob))
          setStatusMsg('تم حفظ المذكرة الصوتية محلياً دون إنترنت. أكمل البيانات لحفظ العملية.')
        }
        stream.getTracks().forEach((t) => t.stop())
        streamRef.current = null
        setRecordingAudio(false)
      }
      recorderRef.current = rec
      setRecordingAudio(true)
      setStatusMsg('جارٍ التسجيل المحلي دون إنترنت...')
      rec.start()
    } catch {
      setStatusMsg('يرجى السماح بصلاحية الميكروفون لتسجيل مذكرة محلية.')
    }
  }

  const intentOptions: AnyVoiceIntent[] =
    mode === 'business'
      ? (['receipt', 'payment', 'expense', 'income', 'sale', 'purchase'] as BusinessVoiceIntent[])
      : (['expense', 'income', 'debt-receivable', 'debt-payable'] as PersonalVoiceIntent[])

  function moveToReview() {
    stopAll()
    if (transcript.trim() && !manualEdited) {
      applyParsedFromText(transcript, false)
    }
    setPhase('review')
  }

  async function handleConfirm() {
    const num = Number(amount)
    if (!Number.isFinite(num) || num <= 0) {
      setStatusMsg('أدخل مبلغاً أكبر من صفر قبل الاعتماد.')
      return
    }
    const targetAccountId = accountId || defaultAccountId || accounts[0]?.id || ''
    if (!targetAccountId) {
      setStatusMsg('لا يوجد حساب أو صندوق نشط للتسجيل.')
      return
    }
    setBusy(true)
    try {
      await onConfirm({
        intent,
        amount: num,
        currency: currency || defaultCurrency,
        accountOrCashboxId: targetAccountId,
        partyName: partyName.trim(),
        category: category.trim() || VOICE_INTENT_LABELS[intent],
        date: date || localToday(),
        note: note.trim() || transcript.trim() || VOICE_INTENT_LABELS[intent],
        rawTranscript: transcript.trim(),
      })
      onClose()
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر حفظ العملية.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null

  const isActive = listening || recordingAudio
  const exampleText =
    mode === 'business' ? 'مثال: بيع شاحن بـ 5000 لعلي' : 'مثال: صرفت 500 ريال غداء'
  const examples =
    mode === 'business'
      ? ['سند قبض من خالد 3000 ريال', 'مصروف إيجار خمسة آلاف', 'سند صرف للمورد النور 2500']
      : ['صرفت 500 ريال غداء', 'استلمت راتب خمسة آلاف', 'لي دين عند محمد 2000 ريال']

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: 'rgba(15, 23, 42, 0.5)', backdropFilter: 'blur(4px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل بصوتك"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 pb-6 flex flex-col gap-4 max-h-[92dvh] overflow-y-auto"
        style={{ background: 'var(--surface)', boxShadow: '0 -10px 40px rgba(15, 23, 42, 0.2)' }}
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        {/* Top sheet drag bar */}
        <span
          className="mx-auto block h-1 w-10 rounded-full sm:hidden"
          style={{ background: 'var(--border)' }}
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-xl font-black" style={{ color: 'var(--ink)' }}>تسجيل بصوتك</h3>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border-0 cursor-pointer"
            style={{ background: 'var(--surface-soft)', color: 'var(--ink)' }}
            aria-label="إغلاق"
          >
            <X size={19} />
          </button>
        </div>

        {/* PHASE 1: RECORDING SHEET — matches IMG-20261228-WA0012_f993fae7.webp */}
        {phase === 'record' && (
          <div className="flex flex-col items-center gap-5 pt-2">
            {/* Waveform + Glowing Red Mic Orb */}
            <div className="relative flex w-full items-center justify-center gap-1.5 py-6">
              {/* Left Bars */}
              <div className="flex items-center gap-1" aria-hidden="true">
                {WAVE_BARS.slice(0, 6).map((h, i) => (
                  <span
                    key={`l-${i}`}
                    className={isActive ? 'animate-pulse rounded-full' : 'rounded-full'}
                    style={{
                      width: 4,
                      height: isActive ? h : Math.max(8, Math.round(h * 0.45)),
                      background: 'var(--color-brand)',
                      opacity: isActive ? 0.35 + i * 0.1 : 0.22,
                      transition: 'height 0.25s ease',
                    }}
                  />
                ))}
              </div>

              {/* Pulsing Concentric Mic Button */}
              <div className="relative mx-3 flex items-center justify-center">
                <span
                  className={isActive ? 'animate-ping absolute rounded-full' : 'absolute rounded-full'}
                  style={{
                    width: 112,
                    height: 112,
                    background: 'var(--color-brand)',
                    opacity: isActive ? 0.18 : 0.08,
                  }}
                />
                <span
                  className="absolute rounded-full"
                  style={{
                    width: 100,
                    height: 100,
                    background: 'var(--color-brand-soft)',
                  }}
                />
                <button
                  type="button"
                  onClick={isActive ? stopAll : startSpeechDictation}
                  className="relative grid h-20 w-20 place-items-center rounded-full border-0 cursor-pointer transition-transform active:scale-95"
                  style={{
                    background: 'var(--color-brand)',
                    color: '#ffffff',
                    boxShadow: '0 10px 26px color-mix(in srgb, var(--color-brand) 42%, transparent)',
                  }}
                  aria-label={isActive ? 'إيقاف التسجيل' : 'بدء التسجيل الصوتي'}
                >
                  <Mic size={36} strokeWidth={2.2} />
                </button>
              </div>

              {/* Right Bars */}
              <div className="flex items-center gap-1" aria-hidden="true">
                {WAVE_BARS.slice(7).map((h, i) => (
                  <span
                    key={`r-${i}`}
                    className={isActive ? 'animate-pulse rounded-full' : 'rounded-full'}
                    style={{
                      width: 4,
                      height: isActive ? h : Math.max(8, Math.round(h * 0.45)),
                      background: 'var(--color-brand)',
                      opacity: isActive ? 0.85 - i * 0.1 : 0.22,
                      transition: 'height 0.25s ease',
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="text-center flex flex-col gap-1.5">
              <strong className="text-2xl font-black" style={{ color: 'var(--ink)' }}>
                {isActive ? 'تكلم الآن...' : transcript ? 'تم التقاط الصوت' : 'اضغط الميكروفون وتكلم'}
              </strong>
              <span className="text-sm font-medium" style={{ color: 'var(--muted)' }}>
                {transcript || exampleText}
              </span>
              {statusMsg && (
                <span className="text-xs font-bold mt-1" style={{ color: 'var(--color-brand)' }}>
                  {statusMsg}
                </span>
              )}
            </div>

            {/* Mini equalizer indicator */}
            <div className="flex items-center justify-center gap-1.5 h-6" aria-hidden="true">
              {[8, 14, 22, 14, 8].map((h, idx) => (
                <span
                  key={idx}
                  className={isActive ? 'animate-pulse rounded-full' : 'rounded-full'}
                  style={{
                    width: 4,
                    height: isActive ? h : 6,
                    background: isActive ? 'var(--color-brand)' : 'var(--border)',
                  }}
                />
              ))}
            </div>

            {/* Optional quick tools row */}
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void toggleAudioMemo()}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)', color: 'var(--ink)' }}
              >
                <Volume2 size={13} />
                {recordingAudio ? 'إيقاف المذكرة' : 'مذكرة محلية أوفلاين'}
              </button>
              <button
                type="button"
                onClick={moveToReview}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)', color: 'var(--ink)' }}
              >
                <Edit3 size={13} />
                كتابة يدوية
              </button>
            </div>

            {audioUrl && <audio controls src={audioUrl} className="w-full h-9" />}

            {/* Dual Bottom Buttons: Cancel + Finish ✓ */}
            <div className="grid grid-cols-2 gap-3 w-full pt-1">
              <Button
                type="button"
                variant="outline"
                className="justify-center min-h-[48px] rounded-2xl text-sm font-extrabold"
                onClick={onClose}
              >
                إلغاء
              </Button>
              <Button
                type="button"
                className="justify-center min-h-[48px] rounded-2xl text-sm font-extrabold"
                onClick={moveToReview}
              >
                <Check size={17} strokeWidth={2.6} /> إنهاء
              </Button>
            </div>
          </div>
        )}

        {/* PHASE 2: EDITABLE CONFIRMATION REVIEW */}
        {phase === 'review' && (
          <div className="flex flex-col gap-3">
            <Field label="النص الملتقط أو اكتب الأمر مباشرة">
              <textarea
                className="form-input rounded-xl"
                rows={2}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder={examples[0]}
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {examples.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      setTranscript(ex)
                      applyParsedFromText(ex, true)
                    }}
                    className="rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-soft)', color: 'var(--ink)' }}
                  >
                    {ex}
                  </button>
                ))}
              </div>
              {transcript.trim() && (
                <button
                  type="button"
                  onClick={() => applyParsedFromText(transcript, true)}
                  className="rounded-lg border px-2.5 py-1 text-[11px] font-extrabold cursor-pointer shrink-0"
                  style={{ borderColor: 'var(--color-brand)', background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                >
                  تحليل النص تلقائياً
                </button>
              )}
            </div>

            {parsedPreview && !manualEdited && parsedPreview.confidence === 'high' && (
              <div className="text-[11px] font-bold" style={{ color: '#059669' }}>
                تم استخراج التفاصيل تلقائياً — راجعها أو عدّلها قبل الحفظ.
              </div>
            )}

            {audioUrl && (
              <div className="flex items-center gap-2">
                <audio controls src={audioUrl} className="w-full h-9" />
                <button
                  type="button"
                  className="icon-button shrink-0"
                  onClick={() => replaceAudioUrl(null)}
                  aria-label="حذف المذكرة"
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            )}

            <div className="form-grid-two">
              <Field label="نوع العملية">
                <select
                  className="form-input"
                  value={intent}
                  onChange={(e) => { setManualEdited(true); setIntent(e.target.value as AnyVoiceIntent) }}
                >
                  {intentOptions.map((opt) => (
                    <option key={opt} value={opt}>{VOICE_INTENT_LABELS[opt]}</option>
                  ))}
                </select>
              </Field>
              <Field label={`المبلغ (${currency}) *`}>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-input tabular-nums"
                  value={amount}
                  onChange={(e) => { setManualEdited(true); setAmount(e.target.value) }}
                  placeholder="0"
                />
              </Field>
            </div>
            {Number(amount) > 0 && <AmountWordsHint value={Number(amount)} currency={currency} />}

            <div className="form-grid-two">
              <Field label="العملة">
                <select
                  className="form-input"
                  value={currency}
                  onChange={(e) => { setManualEdited(true); setCurrency(e.target.value) }}
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="التاريخ">
                <input
                  type="date"
                  className="form-input"
                  value={date}
                  onChange={(e) => { setManualEdited(true); setDate(e.target.value) }}
                />
              </Field>
            </div>

            <div className="form-grid-two">
              <Field label={mode === 'business' ? 'الصندوق' : 'الحساب'}>
                <select
                  className="form-input"
                  value={accountId}
                  onChange={(e) => { setManualEdited(true); setAccountId(e.target.value) }}
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>{acc.label}</option>
                  ))}
                </select>
              </Field>
              <Field label={mode === 'business' ? 'العميل / المورد' : 'الشخص'}>
                <input
                  className="form-input"
                  value={partyName}
                  onChange={(e) => { setManualEdited(true); setPartyName(e.target.value) }}
                  placeholder="اختياري"
                />
              </Field>
            </div>

            <div className="form-grid-two">
              <Field label="البند">
                <input
                  className="form-input"
                  value={category}
                  onChange={(e) => { setManualEdited(true); setCategory(e.target.value) }}
                  placeholder={VOICE_INTENT_LABELS[intent]}
                />
              </Field>
              <Field label="ملاحظة / بيان">
                <input
                  className="form-input"
                  value={note}
                  onChange={(e) => { setManualEdited(true); setNote(e.target.value) }}
                  placeholder="اختياري"
                />
              </Field>
            </div>

            {statusMsg && <div className="form-error">{statusMsg}</div>}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                className="justify-center min-h-[46px] rounded-2xl"
                onClick={() => setPhase('record')}
              >
                <Mic size={15} /> إعادة التسجيل
              </Button>
              <Button
                type="button"
                className="justify-center min-h-[46px] rounded-2xl"
                onClick={() => void handleConfirm()}
                disabled={busy}
              >
                <Check size={16} /> {busy ? 'جارٍ الحفظ...' : 'اعتماد وحفظ'}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
