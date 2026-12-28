import type { ThermalPrintWidth } from './types'

/**
 * Escapes untrusted text before inserting into generated HTML print documents.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Resolves printable body width CSS value from the selected paper profile.
 */
export function paperWidthCss(paperSize: ThermalPrintWidth | undefined): string {
  if (paperSize === '58mm') return '58mm'
  if (paperSize === 'a4') return '190mm'
  return '80mm'
}

/**
 * Prints a standalone HTML document through a temporary hidden iframe.
 * Never calls window.open or leaves orphaned iframes behind.
 */
export function printHtmlDocument(html: string): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.position = 'fixed'
  iframe.style.right = '-9999px'
  iframe.style.bottom = '0'
  iframe.style.width = '1px'
  iframe.style.height = '1px'
  iframe.style.border = '0'
  iframe.style.opacity = '0'
  iframe.style.pointerEvents = 'none'
  document.body.appendChild(iframe)

  const cleanup = () => {
    window.setTimeout(() => {
      try {
        iframe.remove()
      } catch {
        /* ignore */
      }
    }, 1200)
  }

  try {
    const win = iframe.contentWindow
    const doc = win?.document
    if (!win || !doc) {
      iframe.remove()
      return false
    }
    doc.open()
    doc.write(html)
    doc.close()

    window.setTimeout(() => {
      try {
        win.focus()
        win.print()
      } catch {
        // Fallback to printing current window only if iframe print is blocked
        try { window.print() } catch { /* ignore */ }
      } finally {
        cleanup()
      }
    }, 180)
    return true
  } catch {
    try { iframe.remove() } catch { /* ignore */ }
    return false
  }
}

export type ShareTextOutcome = 'shared' | 'copied' | 'cancelled' | 'failed'

function legacyCopyText(text: string): boolean {
  if (typeof document === 'undefined') return false
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  try {
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}

/**
 * Shares plain text via Web Share API when supported, falling back smoothly
 * to Clipboard API or legacy textarea copy so Share always works offline.
 */
export async function shareTextContent({
  title,
  text,
}: {
  title: string
  text: string
}): Promise<ShareTextOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (err) {
      const name = err instanceof Error ? err.name : ''
      if (name === 'AbortError') return 'cancelled'
      // Otherwise fall through to clipboard copy (common inside sandboxed iframes)
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return 'copied'
    } catch {
      // Fall through to legacy copy
    }
  }

  return legacyCopyText(text) ? 'copied' : 'failed'
}
