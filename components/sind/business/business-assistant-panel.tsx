'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Bot, Mic, MicOff, SendHorizontal, Trash2, UserRound, WifiOff } from 'lucide-react'
import {
  BUSINESS_AI_SUGGESTIONS,
  runOfflineBusinessAi,
  type BusinessAiResponse,
} from '@/lib/sind/business-ai'
import { sanadLogoForTheme } from '@/lib/sind/branding'
import type { BusinessVaultData } from '@/lib/sind/business-types'
import { normalizeAppTheme } from '@/lib/sind/colors'
import { DuoBot } from '../duotone-icons'

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

export function BusinessAssistantPanel({
  data,
  onNavigate,
  onNotify,
}: {
  data: BusinessVaultData
  onNavigate: (target: NonNullable<BusinessAiResponse['navigateTo']>) => void
  onNotify: (message: string) => void
}) {
  const [input, setInput] = useState('')
  const [listening, setListening] = useState(false)
  const [messages, setMessages] = useState<BusinessAiResponse[]>(() => [runOfflineBusinessAi(data, '')])
  const endRef = useRef<HTMLDivElement>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const activeTheme = normalizeAppTheme(data.settings.accentTheme)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length])

  useEffect(() => () => {
    try { recRef.current?.stop() } catch { /* ignore */ }
  }, [])

  function send(text: string) {
    const clean = text.trim()
    if (!clean) return
    const reply = runOfflineBusinessAi(data, clean)
    setMessages((prev) => [...prev, reply])
    setInput('')
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    send(input)
  }

  function toggleVoice() {
    if (listening) {
      try { recRef.current?.stop() } catch { /* ignore */ }
      setListening(false)
      return
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike
      webkitSpeechRecognition?: new () => SpeechRecognitionLike
    }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!Ctor) {
      onNotify('متصفحك لا يدعم الإملاء المباشر؛ اكتب سؤالك وسيُنفَّذ فوراً دون إنترنت.')
      return
    }
    try {
      const rec = new Ctor()
      rec.lang = 'ar-SA'
      rec.continuous = false
      rec.interimResults = false
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript?.trim() ?? ''
        if (text) send(text)
      }
      rec.onerror = () => {
        setListening(false)
        onNotify('تعذر التقاط الصوت؛ اكتب سؤالك أو حاول مجدداً.')
      }
      rec.onend = () => {
        setListening(false)
        recRef.current = null
      }
      recRef.current = rec
      setListening(true)
      rec.start()
    } catch {
      setListening(false)
    }
  }

  return (
    <div className={`profile-v3-page business-v3-page is-theme-${activeTheme} flex flex-col`} style={{ minHeight: 'calc(100dvh - 120px)' }}>
      {/* Curved Hero matching Top-Right mockup */}
      <section className="profile-v3-hero" style={{ borderBottomLeftRadius: 26, borderBottomRightRadius: 26, paddingBottom: 18 }}>
        <div className="profile-v3-hero-pattern" aria-hidden="true" />
        <div className="profile-v3-topbar">
          <div className="flex items-center gap-2.5">
            <span
              className="grid h-11 w-11 place-items-center rounded-full shadow-sm"
              style={{ background: '#ffffff', color: 'var(--color-brand)' }}
            >
              <DuoBot size={26} />
            </span>
            <div>
              <strong className="block text-base sm:text-lg font-black text-white">مساعد سند الذكي</strong>
              <span className="inline-flex items-center gap-1 text-[11px] text-white/90 font-semibold">
                <WifiOff size={11} /> يعمل محلياً 100% بدون إنترنت
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 1 && (
              <button
                type="button"
                className="profile-v3-icon-btn"
                onClick={() => setMessages([runOfflineBusinessAi(data, '')])}
                aria-label="مسح المحادثة"
                title="مسح المحادثة"
              >
                <Trash2 size={18} />
              </button>
            )}
            <img src={sanadLogoForTheme(activeTheme)} alt="سند" className="profile-v3-brand-logo hidden sm:block" />
          </div>
        </div>
      </section>

      {/* Chat Feed */}
      <div className="flex-1 px-4 py-4 flex flex-col gap-3 overflow-y-auto" style={{ maxWidth: 820, width: '100%', marginInline: 'auto' }}>
        {messages.map((msg) => (
          <div key={msg.id} className="flex flex-col gap-2.5">
            {msg.query && (
              <div className="flex items-start gap-2 self-start max-w-[88%]">
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full"
                  style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                >
                  <UserRound size={16} />
                </span>
                <div
                  className="rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm font-bold"
                  style={{ background: 'var(--color-brand-soft)', color: 'var(--ink)' }}
                >
                  {msg.query}
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 self-end w-full max-w-[94%]">
              <div
                className="flex-1 rounded-2xl rounded-tl-sm border p-4 flex flex-col gap-3"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--border)',
                  boxShadow: '0 3px 12px rgba(15, 23, 42, .04)',
                }}
              >
                <div>
                  <strong className="block text-sm sm:text-base font-black" style={{ color: 'var(--ink)' }}>
                    {msg.title}
                  </strong>
                  <p className="m-0 mt-1 text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {msg.summary}
                  </p>
                </div>

                {msg.stats && msg.stats.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 tabular-nums">
                    {msg.stats.map((st) => (
                      <div
                        key={st.label}
                        className="rounded-xl border px-3 py-2"
                        style={{ background: 'var(--surface-soft)', borderColor: 'var(--border)' }}
                      >
                        <span className="block text-[11px]" style={{ color: 'var(--muted)' }}>{st.label}</span>
                        <strong
                          className="block text-sm font-black"
                          style={{
                            color:
                              st.tone === 'brand'
                                ? 'var(--color-brand)'
                                : st.tone === 'success'
                                  ? '#059669'
                                  : st.tone === 'danger'
                                    ? 'var(--color-danger)'
                                    : 'var(--ink)',
                          }}
                        >
                          {st.value}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}

                {msg.rows && msg.rows.length > 0 && (
                  <div className="flex flex-col divide-y text-xs tabular-nums" style={{ borderColor: 'var(--border)' }}>
                    {msg.rows.map((r, i) => (
                      <div key={`${r.title}-${i}`} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <strong className="block font-extrabold truncate">{r.title}</strong>
                          {r.subtitle && <span className="block text-[11px] truncate" style={{ color: 'var(--muted)' }}>{r.subtitle}</span>}
                        </div>
                        {r.value && (
                          <strong
                            className="shrink-0 font-black"
                            style={{
                              color:
                                r.tone === 'brand'
                                  ? 'var(--color-brand)'
                                  : r.tone === 'success'
                                    ? '#059669'
                                    : r.tone === 'danger'
                                      ? 'var(--color-danger)'
                                      : 'var(--ink)',
                            }}
                          >
                            {r.value}
                          </strong>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {msg.navigateTo && (
                  <button
                    type="button"
                    onClick={() => onNavigate(msg.navigateTo!)}
                    className="self-start inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                    style={{
                      borderColor: 'var(--color-brand)',
                      background: 'var(--color-brand-soft)',
                      color: 'var(--color-brand)',
                    }}
                  >
                    فتح القسم <ArrowLeft size={13} />
                  </button>
                )}

                {msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="pt-1 flex flex-col gap-2">
                    <span className="text-[11px] font-bold" style={{ color: 'var(--muted)' }}>
                      أمثلة على ما يمكنك طلبه:
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {msg.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => send(s)}
                          className="rounded-xl border px-3 py-2 text-xs font-bold text-center cursor-pointer transition-colors"
                          style={{
                            borderColor: 'var(--border)',
                            background: 'var(--surface-soft)',
                            color: 'var(--ink)',
                          }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--color-brand)' }}
              >
                <Bot size={17} />
              </span>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Quick Prompts + Composer */}
      <div className="px-4 pb-3 flex flex-col gap-2" style={{ maxWidth: 820, width: '100%', marginInline: 'auto' }}>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {BUSINESS_AI_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => send(s)}
              className="shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold cursor-pointer whitespace-nowrap"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--surface)',
                color: 'var(--ink)',
              }}
            >
              {s}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 rounded-2xl border p-2"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--border)',
            boxShadow: '0 4px 16px rgba(15, 23, 42, .05)',
          }}
        >
          <button
            type="button"
            onClick={toggleVoice}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-0 cursor-pointer"
            style={{
              background: listening ? 'var(--color-brand)' : 'var(--color-brand-soft)',
              color: listening ? '#ffffff' : 'var(--color-brand)',
            }}
            aria-label={listening ? 'إيقاف الصوت' : 'اسأل بالصوت'}
            title="اسأل بالصوت"
          >
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <input
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-sm px-2"
            style={{ color: 'var(--ink)' }}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="اكتب سؤالك هنا..."
            aria-label="اكتب سؤالك لمساعد سند الذكي"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-0 cursor-pointer disabled:opacity-40"
            style={{ background: 'var(--color-brand)', color: '#ffffff' }}
            aria-label="إرسال السؤال"
          >
            <SendHorizontal size={18} />
          </button>
        </form>
      </div>
    </div>
  )
}
