'use client'

import { CheckCircle2, Download, Share2, Smartphone, X } from 'lucide-react'
import { useEffect, useState } from 'react'

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function isRunningAsApp(): boolean {
  if (typeof window === 'undefined') return false
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  const isNative = Boolean(capacitor?.isNativePlatform?.())
  return standalone || isNative
}

export function PWAInstallControl({
  canInstall,
  onInstall,
  compact = false,
}: {
  canInstall: boolean
  onInstall: () => Promise<void>
  compact?: boolean
}) {
  const [isInstalled, setIsInstalled] = useState(false)
  const [isIOS, setIsIOS] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [showGuide, setShowGuide] = useState(false)

  useEffect(() => {
    setIsInstalled(isRunningAsApp())
    const ua = window.navigator.userAgent.toLowerCase()
    setIsIOS(/iphone|ipad|ipod/.test(ua))

    const onInstalled = () => setIsInstalled(true)
    window.addEventListener('appinstalled', onInstalled)
    return () => window.removeEventListener('appinstalled', onInstalled)
  }, [])

  if (isInstalled) {
    if (compact) return null
    return (
      <div className="pwa-installed-pill">
        <CheckCircle2 size={16} />
        <span>التطبيق مثبّت ويعمل كـ تطبيق أندرويد مستقل</span>
      </div>
    )
  }

  async function handleClick() {
    if (canInstall) {
      setInstalling(true)
      try {
        await onInstall()
      } finally {
        setInstalling(false)
      }
      return
    }
    setShowGuide(true)
  }

  return (
    <>
      <button
        type="button"
        className={compact ? 'pwa-install-btn-compact' : 'pwa-install-btn'}
        onClick={() => void handleClick()}
        disabled={installing}
      >
        {canInstall ? <Download size={16} /> : <Smartphone size={16} />}
        <span>
          {installing
            ? 'جارٍ التثبيت...'
            : canInstall
              ? 'تثبيت سند كتطبيق أندرويد'
              : 'طريقة تثبيت سند على هاتفك'}
        </span>
      </button>

      {showGuide && (
        <div
          className="pwa-guide-overlay"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowGuide(false)
          }}
        >
          <section className="pwa-guide-sheet" role="dialog" aria-modal="true" aria-labelledby="pwa-guide-title">
            <div className="pwa-guide-head">
              <div className="pwa-guide-head-text">
                <img src="/icon-192.png" alt="سند" className="pwa-guide-icon" />
                <div>
                  <h3 id="pwa-guide-title">تثبيت سند على الهاتف</h3>
                  <small>يعمل بملء الشاشة وبدون إنترنت</small>
                </div>
              </div>
              <button
                type="button"
                className="pwa-guide-close"
                aria-label="إغلاق"
                onClick={() => setShowGuide(false)}
              >
                <X size={18} />
              </button>
            </div>

            {isIOS ? (
              <ol className="pwa-guide-steps">
                <li>
                  <span className="pwa-step-num">1</span>
                  <div>
                    <strong>اضغط زر المشاركة</strong>
                    <small>أيقونة <Share2 size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> أسفل شريط Safari.</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-num">2</span>
                  <div>
                    <strong>اختر «إضافة إلى الشاشة الرئيسية»</strong>
                    <small>مرّر للأسفل واضغط Add to Home Screen.</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-num">3</span>
                  <div>
                    <strong>اضغط «إضافة»</strong>
                    <small>سيظهر تطبيق سند بأيقونته الحمراء على شاشتك ويعمل دون إنترنت.</small>
                  </div>
                </li>
              </ol>
            ) : (
              <ol className="pwa-guide-steps">
                <li>
                  <span className="pwa-step-num">1</span>
                  <div>
                    <strong>افتح قائمة المتصفح (⋮)</strong>
                    <small>في الزاوية العلوية من Chrome أو Edge أو متصفح سامسونج.</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-num">2</span>
                  <div>
                    <strong>اختر «تثبيت التطبيق»</strong>
                    <small>أو «الإضافة إلى الشاشة الرئيسية» ثم أكّد بالضغط على تثبيت.</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-num">3</span>
                  <div>
                    <strong>افتح سند من شاشة هاتفك</strong>
                    <small>يفتح بملء الشاشة كـ تطبيق أندرويد مستقل مع اختصارات سريعة وحفظ محلي مشفّر.</small>
                  </div>
                </li>
              </ol>
            )}

            <button type="button" className="pwa-guide-done" onClick={() => setShowGuide(false)}>
              حسناً، فهمت
            </button>
          </section>
        </div>
      )}
    </>
  )
}
