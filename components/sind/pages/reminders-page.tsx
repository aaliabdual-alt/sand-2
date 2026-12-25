'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Bell,
  BellRing,
  CalendarClock,
  Check,
  Clock3,
  Copy,
  MessageCircle,
  MessageSquare,
  Phone,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react'
import type { Debt, Reminder, VaultData } from '@/lib/sind/types'
import { accountCurrency, debtStatus, formatDate, formatMoney, newId, remainingDebt } from '@/lib/sind/calculations'
import {
  buildSmsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  dispatchLocalNotification,
  playGentleReminderChime,
} from '@/lib/sind/phone'
import { Button, EmptyState, Field, IconButton, Modal, Panel, StatusBadge } from '../ui'

const REPEAT_LABELS: Record<NonNullable<Reminder['repeat']>, string> = {
  none: 'مرة واحدة',
  daily: 'يومياً',
  weekly: 'أسبوعياً',
  monthly: 'شهرياً',
}

function toLocalDateTimeInput(ms: number) {
  const d = new Date(ms)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function presetDateTime(kind: '1h' | 'tonight' | 'tomorrow' | '3d' | '1w'): string {
  const now = new Date()
  if (kind === '1h') return toLocalDateTimeInput(now.getTime() + 60 * 60 * 1000)
  if (kind === 'tonight') {
    const t = new Date(now)
    t.setHours(20, 0, 0, 0)
    if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1)
    return toLocalDateTimeInput(t.getTime())
  }
  if (kind === 'tomorrow') {
    const t = new Date(now)
    t.setDate(t.getDate() + 1)
    t.setHours(9, 0, 0, 0)
    return toLocalDateTimeInput(t.getTime())
  }
  if (kind === '3d') {
    const t = new Date(now)
    t.setDate(t.getDate() + 3)
    t.setHours(9, 0, 0, 0)
    return toLocalDateTimeInput(t.getTime())
  }
  const t = new Date(now)
  t.setDate(t.getDate() + 7)
  t.setHours(9, 0, 0, 0)
  return toLocalDateTimeInput(t.getTime())
}

export function RemindersPage({
  data,
  onSave,
  onToggle,
  onDelete,
  onOpenDebt,
  onToggleRemindersEnabled,
  onRequestNotifications,
  onNotify,
}: {
  data: VaultData
  onSave: (reminder: Reminder) => Promise<void>
  onToggle: (reminderId: string) => Promise<void>
  onDelete: (reminderId: string) => Promise<void>
  onOpenDebt: (debt: Debt) => void
  onToggleRemindersEnabled?: (enabled: boolean) => Promise<void>
  onRequestNotifications?: () => Promise<NotificationPermission | 'unsupported'>
  onNotify?: (message: string) => void
}) {
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'overdue' | 'completed'>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [phone, setPhone] = useState('')
  const [dateTime, setDateTime] = useState('')
  const [repeat, setRepeat] = useState<NonNullable<Reminder['repeat']>>('none')
  const [relatedDebtId, setRelatedDebtId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default')

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported')
      return
    }
    setPermission(Notification.permission)
  }, [])

  const activeDebts = useMemo(
    () => data.debts.filter((debt) => remainingDebt(debt) > 0),
    [data.debts],
  )

  const reminders = useMemo(() => data.reminders.filter((reminder) => {
    const late = !reminder.completed && new Date(reminder.dateTime).getTime() < Date.now()
    return filter === 'all' || (filter === 'completed' && reminder.completed) || (filter === 'overdue' && late) || (filter === 'upcoming' && !reminder.completed && !late)
  }).sort((a, b) => a.completed === b.completed ? a.dateTime.localeCompare(b.dateTime) : a.completed ? 1 : -1), [data.reminders, filter])

  const dueDebts = useMemo(
    () => activeDebts
      .filter((debt) => debtStatus(debt) === 'overdue' || (debt.dueDate && debt.dueDate >= new Date().toISOString().slice(0, 10)))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [activeDebts],
  )

  function getDebtPhone(debt: Debt): string {
    if (debt.personId) {
      const matched = data.people.find((p) => p.id === debt.personId)?.phone
      if (matched) return matched
    }
    return data.people.find((p) => p.name.trim() === debt.personName.trim() && p.phone)?.phone ?? ''
  }

  function buildReminderShareText(reminder: Reminder): string {
    const when = formatDate(
      reminder.dateTime,
      { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
      data.settings.dateFormat,
    )
    const parts = [`تذكير من سند: ${reminder.title}`, `الموعد: ${when}`]
    if (reminder.note) parts.push(`التفاصيل: ${reminder.note}`)
    return parts.join('\n')
  }

  function buildDebtShareText(debt: Debt): string {
    const curr = debt.currency ?? accountCurrency(data, debt.accountId)
    const remaining = formatMoney(remainingDebt(debt), curr, data.settings.numberFormat)
    const dueLabel = debt.dueDate ? formatDate(debt.dueDate, undefined, data.settings.dateFormat) : 'قريباً'
    return `مرحباً ${debt.personName}، تذكير ودي من تطبيق سند بمبلغ متبقٍ قدره ${remaining} مستحق بتاريخ ${dueLabel}.`
  }

  async function handleEnableNotifications() {
    if (!onRequestNotifications) return
    const result = await onRequestNotifications()
    setPermission(result)
    if (result === 'granted') {
      playGentleReminderChime()
      await dispatchLocalNotification('سند · الإشعارات مفعّلة', 'ستصلك تنبيهات المواعيد والتذكيرات مباشرة.')
      onNotify?.('تم تفعيل إشعارات التذكير بنجاح.')
    } else if (result === 'denied') {
      onNotify?.('الإشعارات محظورة من إعدادات المتصفح. يمكنك السماح بها من إعدادات الموقع.')
    } else if (result === 'unsupported') {
      onNotify?.('المتصفح لا يدعم إشعارات النظام؛ ستظهر التنبيهات داخل التطبيق مع نغمة.')
    }
  }

  async function handleTestNotification() {
    playGentleReminderChime()
    if (permission === 'granted') {
      const sent = await dispatchLocalNotification('سند · إشعار تجريبي', 'التنبيهات والنغمات تعمل بنجاح على جهازك.')
      if (sent) {
        onNotify?.('تم إرسال إشعار تجريبي مع نغمة.')
        return
      }
    }
    onNotify?.('التنبيه داخل التطبيق يعمل بنجاح! فعّل إذن إشعارات الجهاز لاستقبالها خارج الشاشة.')
  }

  async function copyShareText(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      onNotify?.('تم نسخ نص التذكير.')
    } catch {
      onNotify?.(text)
    }
  }

  function handleSelectDebt(debtId: string) {
    setRelatedDebtId(debtId)
    const debt = activeDebts.find((d) => d.id === debtId)
    if (!debt) return
    if (!title.trim()) setTitle(`متابعة دين ${debt.personName}`)
    const debtPhone = getDebtPhone(debt)
    if (debtPhone && !phone.trim()) setPhone(debtPhone)
    if (!note.trim()) {
      const curr = debt.currency ?? accountCurrency(data, debt.accountId)
      setNote(`المتبقي: ${formatMoney(remainingDebt(debt), curr, data.settings.numberFormat)}`)
    }
  }

  async function saveReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim() || !dateTime) {
      setError('أدخل عنوان التذكير وموعده.')
      return
    }
    const reminder: Reminder = {
      id: newId(),
      title: title.trim(),
      note: note.trim(),
      phone: phone.trim() || undefined,
      repeat: repeat !== 'none' ? repeat : undefined,
      dateTime: new Date(dateTime).toISOString(),
      relatedDebtId: relatedDebtId || undefined,
      completed: false,
      createdAt: new Date().toISOString(),
    }
    setBusy(true)
    try {
      await onSave(reminder)
      setFormOpen(false)
      setTitle('')
      setNote('')
      setPhone('')
      setDateTime('')
      setRepeat('none')
      setRelatedDebtId('')
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ التذكير.')
    } finally {
      setBusy(false)
    }
  }

  function openCreate() {
    setDateTime(presetDateTime('1h'))
    setTitle('')
    setNote('')
    setPhone('')
    setRepeat('none')
    setRelatedDebtId('')
    setError('')
    setFormOpen(true)
  }

  const permissionLabel =
    permission === 'granted'
      ? 'مفعّلة'
      : permission === 'denied'
        ? 'محظورة من المتصفح'
        : permission === 'unsupported'
          ? 'داخل التطبيق فقط'
          : 'تحتاج تفعيل'

  return (
    <div className="page-content fintech-page reminders-page-v2">
      <header className="fintech-page-header accounts-hub-header">
        <div>
          <h1>الإشعارات والتذكيرات</h1>
          <small className="accounts-hub-subtitle">تنبيهات محلية مع مشاركة عبر الرقم أو واتساب</small>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus size={16} /> تذكير جديد
        </Button>
      </header>

      {/* Live Notifications Control Strip */}
      <Panel className="reminder-control-card">
        <div className="reminder-control-top">
          <div className="reminder-control-info">
            <span className={`reminder-control-icon ${permission === 'granted' ? 'is-on' : ''}`}>
              {permission === 'granted' ? <BellRing size={19} /> : <Bell size={19} />}
            </span>
            <div>
              <strong>حالة الإشعارات: {permissionLabel}</strong>
              <small>فحص تلقائي كل 20 ثانية مع نغمة وتنبيه فوري دون إنترنت.</small>
            </div>
          </div>
          {onToggleRemindersEnabled && (
            <label className="switch-control" aria-label="تفعيل تذكيرات التطبيق">
              <input
                type="checkbox"
                checked={data.settings.remindersEnabled}
                onChange={(e) => void onToggleRemindersEnabled(e.target.checked)}
              />
              <span className="switch-track" />
            </label>
          )}
        </div>
        <div className="reminder-control-actions">
          {permission !== 'granted' && permission !== 'unsupported' && onRequestNotifications && (
            <Button size="sm" onClick={() => void handleEnableNotifications()}>
              <Bell size={15} /> تفعيل إشعارات الجهاز
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => void handleTestNotification()}>
            <BellRing size={15} /> إرسال إشعار تجريبي
          </Button>
        </div>
      </Panel>

      {/* Due Debts with Direct WhatsApp/Phone Reminder */}
      <Panel className="due-debts-panel" title="استحقاقات الديون" action={<span className="panel-count">{dueDebts.length}</span>}>
        {dueDebts.length === 0 ? (
          <p className="muted-copy">لا توجد ديون نشطة بمواعيد استحقاق حالياً.</p>
        ) : (
          <div className="due-debt-list">
            {dueDebts.map((debt) => {
              const debtPhone = getDebtPhone(debt)
              const shareText = buildDebtShareText(debt)
              const isLate = debtStatus(debt) === 'overdue'
              return (
                <div className="due-debt-row-wrap" key={debt.id}>
                  <button type="button" className="due-debt-row" onClick={() => onOpenDebt(debt)}>
                    <span className={`due-debt-icon ${isLate ? 'due-debt-late' : ''}`}>
                      <CalendarClock size={17} />
                    </span>
                    <span className="due-debt-copy">
                      <strong>{debt.personName}</strong>
                      <small>
                        متبقي {formatMoney(remainingDebt(debt), debt.currency ?? accountCurrency(data, debt.accountId), data.settings.numberFormat)} · {formatDate(debt.dueDate, undefined, data.settings.dateFormat)}
                      </small>
                    </span>
                    <StatusBadge tone={isLate ? 'danger' : 'neutral'}>{isLate ? 'متأخر' : 'قادم'}</StatusBadge>
                  </button>
                  <div className="reminder-share-strip">
                    <a
                      className="reminder-share-btn is-wa"
                      href={buildWhatsAppUrl(debtPhone, shareText)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle size={14} /> واتساب
                    </a>
                    {debtPhone && (
                      <>
                        <a className="reminder-share-btn" href={buildTelUrl(debtPhone)}>
                          <Phone size={14} /> اتصال
                        </a>
                        <a className="reminder-share-btn" href={buildSmsUrl(debtPhone, shareText)}>
                          <MessageSquare size={14} /> رسالة
                        </a>
                      </>
                    )}
                    <button type="button" className="reminder-share-btn" onClick={() => void copyShareText(shareText)}>
                      <Copy size={14} /> نسخ
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      {/* Custom Reminders List */}
      <Panel className="reminders-panel">
        <div className="table-toolbar">
          <div className="filter-pills" role="group" aria-label="تصفية التذكيرات">
            {([['all', 'الكل'], ['upcoming', 'قادمة'], ['overdue', 'متأخرة'], ['completed', 'مكتملة']] as const).map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={filter === value ? 'filter-pill filter-pill-active' : 'filter-pill'}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="muted-count">{reminders.length} تذكير</span>
        </div>

        {reminders.length === 0 ? (
          <EmptyState
            title="لا توجد تذكيرات هنا"
            description="أنشئ تذكيراً مخصصاً بموعد ورقم هاتف ومشاركة فورية عبر واتساب."
            action={<Button onClick={openCreate}><Plus size={16} /> إضافة تذكير</Button>}
          />
        ) : (
          <div className="reminder-cards">
            {reminders.map((reminder) => {
              const late = !reminder.completed && new Date(reminder.dateTime).getTime() < Date.now()
              const shareText = buildReminderShareText(reminder)
              const linkedDebt = reminder.relatedDebtId ? data.debts.find((d) => d.id === reminder.relatedDebtId) : undefined
              const targetPhone = reminder.phone || (linkedDebt ? getDebtPhone(linkedDebt) : '')
              return (
                <article
                  className={`reminder-card reminder-card-v2 ${reminder.completed ? 'reminder-completed' : late ? 'reminder-late' : ''}`}
                  key={reminder.id}
                >
                  <div className="reminder-card-main">
                    <button
                      type="button"
                      className={`reminder-check ${reminder.completed ? 'reminder-check-done' : ''}`}
                      onClick={() => void onToggle(reminder.id)}
                      aria-label={reminder.completed ? 'إلغاء اكتمال التذكير' : 'تحديد التذكير كمكتمل'}
                    >
                      {reminder.completed && <Check size={16} />}
                    </button>
                    <div className="reminder-card-copy">
                      <div className="reminder-card-title-row">
                        <strong>{reminder.title}</strong>
                        {reminder.repeat && reminder.repeat !== 'none' && (
                          <StatusBadge tone="neutral">
                            <Repeat size={11} style={{ display: 'inline', marginInlineEnd: 3 }} />
                            {REPEAT_LABELS[reminder.repeat]}
                          </StatusBadge>
                        )}
                        {linkedDebt && <StatusBadge tone="neutral">دين</StatusBadge>}
                      </div>
                      {reminder.note && <p>{reminder.note}</p>}
                      <small>
                        <Clock3 size={13} />
                        {formatDate(reminder.dateTime, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, data.settings.dateFormat)}
                        {targetPhone && <span dir="ltr" className="reminder-phone-pill"> · {targetPhone}</span>}
                      </small>
                    </div>
                    <div className="reminder-card-side">
                      <StatusBadge tone={reminder.completed ? 'success' : late ? 'danger' : 'neutral'}>
                        {reminder.completed ? 'مكتمل' : late ? 'متأخر' : 'قادم'}
                      </StatusBadge>
                      <IconButton label="حذف التذكير" onClick={() => void onDelete(reminder.id)}>
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="reminder-share-strip">
                    <a
                      className="reminder-share-btn is-wa"
                      href={buildWhatsAppUrl(targetPhone, shareText)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle size={14} /> واتساب
                    </a>
                    {targetPhone && (
                      <>
                        <a className="reminder-share-btn" href={buildTelUrl(targetPhone)}>
                          <Phone size={14} /> اتصال
                        </a>
                        <a className="reminder-share-btn" href={buildSmsUrl(targetPhone, shareText)}>
                          <MessageSquare size={14} /> رسالة
                        </a>
                      </>
                    )}
                    <button type="button" className="reminder-share-btn" onClick={() => void copyShareText(shareText)}>
                      <Copy size={14} /> نسخ
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </Panel>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="إضافة تذكير مخصص">
        <form className="form-stack" onSubmit={saveReminder}>
          <Field label="عنوان التذكير">
            <input
              className="form-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="مثال: موعد سداد الإيجار أو تحصيل دين"
              required
              maxLength={100}
            />
          </Field>

          <div className="reminder-preset-chips" role="group" aria-label="اختيار سريع للوقت">
            <button type="button" onClick={() => setDateTime(presetDateTime('1h'))}>بعد ساعة</button>
            <button type="button" onClick={() => setDateTime(presetDateTime('tonight'))}>الليلة 8م</button>
            <button type="button" onClick={() => setDateTime(presetDateTime('tomorrow'))}>غداً 9ص</button>
            <button type="button" onClick={() => setDateTime(presetDateTime('3d'))}>بعد 3 أيام</button>
            <button type="button" onClick={() => setDateTime(presetDateTime('1w'))}>بعد أسبوع</button>
          </div>

          <div className="form-grid-two">
            <Field label="التاريخ والوقت">
              <input
                className="form-input"
                type="datetime-local"
                dir="ltr"
                value={dateTime}
                onChange={(event) => setDateTime(event.target.value)}
                required
              />
            </Field>
            <Field label="التكرار">
              <select className="form-input" value={repeat} onChange={(event) => setRepeat(event.target.value as NonNullable<Reminder['repeat']>)}>
                <option value="none">مرة واحدة</option>
                <option value="daily">يومياً</option>
                <option value="weekly">أسبوعياً</option>
                <option value="monthly">شهرياً</option>
              </select>
            </Field>
          </div>

          <div className="form-grid-two">
            <Field label="ربط بدين (اختياري)">
              <select className="form-input" value={relatedDebtId} onChange={(event) => handleSelectDebt(event.target.value)}>
                <option value="">بدون ربط</option>
                {activeDebts.map((debt) => (
                  <option key={debt.id} value={debt.id}>
                    {debt.personName} · {formatMoney(remainingDebt(debt), debt.currency ?? accountCurrency(data, debt.accountId), data.settings.numberFormat)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="رقم الهاتف للمشاركة (اختياري)">
              <input
                className="form-input"
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="77xxxxxxx"
                maxLength={24}
              />
            </Field>
          </div>

          <Field label="ملاحظات">
            <textarea
              className="form-input form-textarea"
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="تفاصيل التذكير أو الرسالة المرسلة"
              maxLength={500}
            />
          </Field>

          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ التذكير'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
