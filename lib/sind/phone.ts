export function cleanPhoneDigits(raw?: string): string {
  if (!raw) return ''
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[^\d+]/g, '')
}

export function normalizePhoneForWhatsApp(raw?: string): string {
  const cleaned = cleanPhoneDigits(raw).replace(/^\+/, '').replace(/^00/, '')
  if (!cleaned) return ''
  // Local Yemeni mobile numbers (9 digits starting with 7) default to +967
  if (/^7\d{8}$/.test(cleaned)) return `967${cleaned}`
  if (/^07\d{8}$/.test(cleaned)) return `967${cleaned.slice(1)}`
  return cleaned
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const normalized = normalizePhoneForWhatsApp(phone)
  const encoded = encodeURIComponent(message)
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`
}

export function buildSmsUrl(phone: string | undefined, message: string): string {
  const normalized = cleanPhoneDigits(phone)
  const encoded = encodeURIComponent(message)
  return normalized ? `sms:${normalized}?body=${encoded}` : `sms:?body=${encoded}`
}

export function buildTelUrl(phone: string): string {
  return `tel:${cleanPhoneDigits(phone)}`
}

export function playGentleReminderChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes = [659.25, 880]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.14)
      gain.gain.setValueAtTime(0.001, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.3)
    })
  } catch {
    // Ignore audio context restrictions
  }
}

export async function dispatchLocalNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready.catch(() => null)
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icon-512.png',
          badge: '/icon-192.png',
          dir: 'rtl',
          lang: 'ar',
        })
        return true
      }
    }
    new Notification(title, { body, icon: '/icon-512.png', dir: 'rtl', lang: 'ar' })
    return true
  } catch {
    try {
      new Notification(title, { body, icon: '/icon-512.png' })
      return true
    } catch {
      return false
    }
  }
}
