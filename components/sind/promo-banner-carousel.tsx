'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import type { ViewId } from './view-types'

interface PromoBannerItem {
  id: string
  src: string
  alt: string
  target: ViewId
}

/** Original crimson promo banners — kept untouched for the Crimson ('rose') theme. */
export const CRIMSON_PROMO_BANNERS: PromoBannerItem[] = [
  {
    id: 'sanad-overview',
    src: '/assets/aistudio/1798139165018_4f6f8e91.png',
    alt: 'سجل حساباتك وديونك مع سند بخصوصية تامة وبدون إنترنت',
    target: 'debts',
  },
  {
    id: 'statement-ready',
    src: '/assets/aistudio/image_88afbce9-154f-4fee-b497-1473ef413e2c_ee419bca.png',
    alt: 'كشف حسابك جاهز — تصدير PDF أو إكسل بضغطة واحدة',
    target: 'accounts',
  },
  {
    id: 'record-debts',
    src: '/assets/aistudio/1798139905802_dabe51fc.png',
    alt: 'سجّل ديونك — مستحقاتك محفوظة ومتذكّرة',
    target: 'debts',
  },
  {
    id: 'record-expenses',
    src: '/assets/aistudio/image_ff87ac8a-1f1b-40e6-8d44-e449682f119a_390adc3b.png',
    alt: 'سجّل مصروفاتك — راقب إنفاقك ونظّم ميزانيتك مع سند',
    target: 'transactions',
  },
  {
    id: 'smart-assistant',
    src: '/assets/aistudio/image_e9ded155-2fe2-4df1-bfeb-95bcc7add063_8ae16c62.png',
    alt: 'مساعدك الذكي للبحث — روبوت يعمل أوفلاين بدون إنترنت',
    target: 'assistant',
  },
  {
    id: 'offline-search',
    src: '/assets/aistudio/1798151055210_09711b5d.png',
    alt: 'ابحث بذكاء أوفلاين — روبوت سند للبحث السريع والآمن',
    target: 'assistant',
  },
  {
    id: 'reports-pdf',
    src: '/assets/aistudio/1798140534293_155dbd73.png',
    alt: 'تقاريرك بصيغة PDF وإكسل — مشاركة ومراجعة سريعة مع سند',
    target: 'reports',
  },
  {
    id: 'record-notes',
    src: '/assets/aistudio/1798140251915_5e2d4b18.png',
    alt: 'سجّل ملاحظاتك — دوّن تذكيراتك وأفكارك المالية مع سند',
    target: 'notes',
  },
]

/** Dedicated Royal Navy promo banners — used exclusively for the Navy ('navy') theme. */
export const NAVY_PROMO_BANNERS: PromoBannerItem[] = [
  {
    id: 'navy-statement-ready',
    src: '/assets/banners/navy-statement-ready.webp',
    alt: 'كشف حسابك جاهز — تصدير PDF أو إكسل بضغطة واحدة',
    target: 'accounts',
  },
  {
    id: 'navy-record-debts',
    src: '/assets/banners/navy-record-debts.webp',
    alt: 'سجّل ديونك — مستحقاتك محفوظة ومتذكّرة',
    target: 'debts',
  },
  {
    id: 'navy-reports-pdf',
    src: '/assets/banners/navy-reports-pdf.webp',
    alt: 'تقاريرك بصيغة PDF وإكسل — مشاركة ومراجعة سريعة مع سند',
    target: 'reports',
  },
  {
    id: 'navy-record-notes',
    src: '/assets/banners/navy-record-notes.webp',
    alt: 'سجّل ملاحظاتك — دوّن تذكيراتك وأفكارك المالية ولا تنسى شيئاً مع سند',
    target: 'notes',
  },
  {
    id: 'navy-record-expenses',
    src: '/assets/banners/navy-record-expenses.webp',
    alt: 'سجّل مصروفاتك — راقب إنفاقك ونظّم ميزانيتك مع سند',
    target: 'transactions',
  },
  {
    id: 'navy-smart-assistant',
    src: '/assets/banners/navy-smart-assistant.webp',
    alt: 'مساعدك الذكي للبحث — روبوت يعمل أوفلاين بدون إنترنت',
    target: 'assistant',
  },
]

const AUTO_ADVANCE_MS = 30_000

export function PromoBannerCarousel({
  onNavigate,
  appTheme = 'rose',
}: {
  onNavigate: (view: ViewId) => void
  appTheme?: 'rose' | 'navy'
}) {
  const banners = appTheme === 'navy' ? NAVY_PROMO_BANNERS : CRIMSON_PROMO_BANNERS
  const [activeIndex, setActiveIndex] = useState(0)
  const [interactionTick, setInteractionTick] = useState(0)
  const trackRef = useRef<HTMLDivElement>(null)
  const slideRefs = useRef<(HTMLButtonElement | null)[]>([])
  const rafRef = useRef<number | null>(null)
  const draggingRef = useRef(false)
  const dragStateRef = useRef<{
    active: boolean
    pointerId: number
    startX: number
    startScrollLeft: number
    moved: boolean
  }>({ active: false, pointerId: -1, startX: 0, startScrollLeft: 0, moved: false })

  // Reset slide index cleanly when switching between Crimson and Navy banner sets.
  useEffect(() => {
    setActiveIndex(0)
    slideRefs.current = []
    if (trackRef.current) {
      trackRef.current.scrollTo({ left: 0, behavior: 'auto' })
    }
  }, [appTheme])

  const scrollToSlide = useCallback((index: number, smooth = true) => {
    const track = trackRef.current
    const total = banners.length
    if (!track || total === 0) return
    const nextIndex = ((index % total) + total) % total
    setActiveIndex(nextIndex)
    const slide = slideRefs.current[nextIndex]
    if (!slide) return
    const trackRect = track.getBoundingClientRect()
    const slideRect = slide.getBoundingClientRect()
    const targetCenter = slideRect.left + slideRect.width / 2
    const trackCenter = trackRect.left + trackRect.width / 2
    track.scrollTo({
      left: track.scrollLeft + (targetCenter - trackCenter),
      behavior: smooth ? 'smooth' : 'auto',
    })
  }, [banners.length])

  const syncActiveFromScroll = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    const center = rect.left + rect.width / 2
    let closest = 0
    let minDistance = Number.POSITIVE_INFINITY
    for (let i = 0; i < banners.length; i += 1) {
      const slide = slideRefs.current[i]
      if (!slide) continue
      const sRect = slide.getBoundingClientRect()
      const dist = Math.abs(sRect.left + sRect.width / 2 - center)
      if (dist < minDistance) {
        minDistance = dist
        closest = i
      }
    }
    setActiveIndex((prev) => (prev === closest ? prev : closest))
  }, [banners.length])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const onScroll = () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        syncActiveFromScroll()
      })
    }
    track.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      track.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [syncActiveFromScroll])

  // Auto-advance every 30 seconds, resetting whenever the user manually interacts.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (draggingRef.current) return
      setActiveIndex((prev) => {
        const next = (prev + 1) % banners.length
        const track = trackRef.current
        const slide = slideRefs.current[next]
        if (track && slide) {
          const trackRect = track.getBoundingClientRect()
          const slideRect = slide.getBoundingClientRect()
          const targetCenter = slideRect.left + slideRect.width / 2
          const trackCenter = trackRect.left + trackRect.width / 2
          track.scrollTo({
            left: track.scrollLeft + (targetCenter - trackCenter),
            behavior: 'smooth',
          })
        }
        return next
      })
    }, AUTO_ADVANCE_MS)
    return () => window.clearInterval(timer)
  }, [interactionTick, banners.length])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const track = trackRef.current
    if (!track) return
    draggingRef.current = true
    dragStateRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: track.scrollLeft,
      moved: false,
    }
    track.classList.add('is-dragging')
    try {
      track.setPointerCapture(event.pointerId)
    } catch {
      // ignore if capture is unavailable
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = dragStateRef.current
    if (!state.active || state.pointerId !== event.pointerId) return
    const track = trackRef.current
    if (!track) return
    const deltaX = event.clientX - state.startX
    if (Math.abs(deltaX) > 6) state.moved = true
    track.scrollLeft = state.startScrollLeft - deltaX
  }

  function finishPointerDrag(event: PointerEvent<HTMLDivElement>) {
    const state = dragStateRef.current
    if (!state.active || state.pointerId !== event.pointerId) return
    const track = trackRef.current
    state.active = false
    draggingRef.current = false
    if (track) {
      track.classList.remove('is-dragging')
      try {
        track.releasePointerCapture(event.pointerId)
      } catch {
        // ignore
      }
    }
    const deltaX = event.clientX - state.startX
    if (state.moved) {
      setInteractionTick((n) => n + 1)
      if (Math.abs(deltaX) > 36) {
        const curr = slideRefs.current[activeIndex]
        const next = slideRefs.current[activeIndex + 1]
        const prev = slideRefs.current[activeIndex - 1]
        const currCenter = curr ? curr.getBoundingClientRect().left + curr.getBoundingClientRect().width / 2 : 0
        const swipeLeft = deltaX < 0
        if (next) {
          const nextCenter = next.getBoundingClientRect().left + next.getBoundingClientRect().width / 2
          if ((swipeLeft && nextCenter < currCenter) || (!swipeLeft && nextCenter > currCenter)) {
            scrollToSlide(activeIndex + 1)
            return
          }
        }
        if (prev) {
          const prevCenter = prev.getBoundingClientRect().left + prev.getBoundingClientRect().width / 2
          if ((swipeLeft && prevCenter < currCenter) || (!swipeLeft && prevCenter > currCenter)) {
            scrollToSlide(activeIndex - 1)
            return
          }
        }
      }
      scrollToSlide(activeIndex)
    }
  }

  return (
    <section className={`promo-carousel ${appTheme === 'navy' ? 'is-navy-carousel' : ''}`} aria-label="بطاقات إعلانية ومزايا سند">
      <div
        className="promo-carousel-track"
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerDrag}
        onPointerCancel={finishPointerDrag}
        onTouchStart={() => { draggingRef.current = true }}
        onTouchEnd={() => {
          draggingRef.current = false
          setInteractionTick((n) => n + 1)
        }}
      >
        {banners.map((banner, index) => (
          <button
            key={banner.id}
            type="button"
            ref={(el) => { slideRefs.current[index] = el }}
            className={`promo-banner-slide ${appTheme === 'navy' ? 'is-navy-slide' : ''} ${index === activeIndex ? 'is-active' : ''}`}
            onClick={() => {
              if (dragStateRef.current.moved) {
                dragStateRef.current.moved = false
                return
              }
              if (index !== activeIndex) {
                setInteractionTick((n) => n + 1)
                scrollToSlide(index)
                return
              }
              onNavigate(banner.target)
            }}
            aria-label={banner.alt}
          >
            <img
              src={banner.src}
              alt={banner.alt}
              className={`promo-banner-img ${appTheme === 'navy' ? 'promo-banner-img-navy' : ''}`}
              draggable={false}
              loading={index < 2 ? 'eager' : 'lazy'}
            />
          </button>
        ))}
      </div>

      <div className="promo-carousel-dots" role="tablist" aria-label="التبديل بين الإعلانات">
        {banners.map((banner, index) => (
          <button
            key={banner.id}
            type="button"
            role="tab"
            aria-selected={index === activeIndex}
            aria-label={`إعلان ${index + 1}`}
            className={`promo-dot ${index === activeIndex ? 'is-active' : ''}`}
            onClick={() => {
              setInteractionTick((n) => n + 1)
              scrollToSlide(index)
            }}
          />
        ))}
      </div>
    </section>
  )
}
