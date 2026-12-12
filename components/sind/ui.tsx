'use client'

import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { CheckCircle2, Inbox, X } from 'lucide-react'
import { amountToArabicWords } from '@/lib/sind/calculations'

export const SIND_APP_ICON = '/assets/aistudio/file_000000004f4c82119a07202070fa5b5e_ce3c1a42.png'

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand-mark ${className}`} aria-hidden="true">
      <img src={SIND_APP_ICON} alt="" className="brand-mark-img" />
    </span>
  )
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  disabled = false,
  onClick,
  title,
}: {
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
  size?: 'sm' | 'md'
  className?: string
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  onClick?: () => void
  title?: string
}) {
  return (
    <button
      className={`button button-${variant} button-${size} ${className}`}
      type={type}
      disabled={disabled}
      onClick={onClick}
      title={title}
    >
      {children}
    </button>
  )
}

export function IconButton({
  children,
  label,
  className = '',
  onClick,
  type = 'button',
  disabled = false,
}: {
  children: ReactNode
  label: string
  className?: string
  onClick?: () => void
  type?: 'button' | 'submit'
  disabled?: boolean
}) {
  return (
    <button
      className={`icon-button ${className}`}
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  )
}

export function PageHeading({
  title,
  description,
  action,
  eyebrow,
}: {
  title: string
  description?: string
  action?: ReactNode
  eyebrow?: string
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="page-heading-action">{action}</div>}
    </div>
  )
}

export function Panel({
  children,
  className = '',
  title,
  description,
  action,
}: {
  children: ReactNode
  className?: string
  title?: string
  description?: string
  action?: ReactNode
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <div className="panel-heading">
          <div className="panel-heading-copy">
            {title && <h2>{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'green',
}: {
  label: string
  value: string
  hint?: string
  icon: ReactNode
  tone?: 'green' | 'blue' | 'amber' | 'red'
}) {
  return (
    <article className={`stat-card stat-${tone}`}>
      <div className="stat-topline">
        <span className="stat-icon">{icon}</span>
        <span className="stat-label">{label}</span>
      </div>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="stat-hint">{hint}</span>}
    </article>
  )
}

export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function AmountWordsHint({
  value,
  currency = 'YER',
  prefix,
  allowZero = false,
}: {
  value: string | number | null | undefined
  currency?: string
  prefix?: string
  allowZero?: boolean
}) {
  if (value === null || value === undefined) return null
  const raw = typeof value === 'string' ? value.trim() : String(value)
  if (!raw) return null
  const normalized = raw
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/g, '.')
  const numeric = Number(normalized)
  if (!Number.isFinite(numeric)) return null
  if (!allowZero && numeric <= 0) return null
  const words = amountToArabicWords(numeric, currency)
  if (!words) return null
  return (
    <span className="amount-words-hint" aria-live="polite">
      <span className="amount-words-dot" aria-hidden="true" />
      <span>{prefix ? `${prefix}: ${words}` : words}</span>
    </span>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    try {
      if (open && !dialog.open) dialog.showModal()
      if (!open && dialog.open) dialog.close()
    } catch {
      // Ignore InvalidStateError if element is detached or WebView restricts modal API.
    }
  }, [open])

  function handleSubmit(event: FormEvent<HTMLDialogElement>) {
    event.preventDefault()
  }

  return (
    <dialog
      ref={dialogRef}
      className={`modal ${wide ? 'modal-wide' : ''}`}
      aria-labelledby="modal-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onSubmit={handleSubmit}
    >
      <div className="modal-header">
        <div>
          <span className="eyebrow">سند</span>
          <h2 id="modal-title">{title}</h2>
        </div>
        <IconButton label="إغلاق النافذة" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  )
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="empty-state">
      <span className="empty-state-mark" aria-hidden="true">
        {icon ?? <Inbox size={22} />}
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function StatusBadge({
  tone,
  children,
}: {
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info'
  children: ReactNode
}) {
  return <span className={`status-badge status-${tone}`}>{children}</span>
}

export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    if (!message) return
    const timeout = window.setTimeout(onClose, 4200)
    return () => window.clearTimeout(timeout)
  }, [message, onClose])

  if (!message) return null
  return (
    <div className="toast" role="status" aria-live="polite">
      <CheckCircle2 size={17} aria-hidden="true" />
      <span>{message}</span>
      <IconButton label="إخفاء التنبيه" onClick={onClose}>
        <X size={16} />
      </IconButton>
    </div>
  )
}
