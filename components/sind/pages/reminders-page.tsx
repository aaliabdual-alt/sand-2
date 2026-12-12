'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { Bell, CalendarClock, Check, Clock3, Plus, Trash2 } from 'lucide-react'
import type { Debt, Reminder, VaultData } from '@/lib/sind/types'
import { accountCurrency, debtStatus, formatDate, formatMoney, newId, remainingDebt } from '@/lib/sind/calculations'
import { Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel, StatusBadge } from '../ui'

export function RemindersPage({ data, onSave, onToggle, onDelete, onOpenDebt }: { data: VaultData; onSave: (reminder: Reminder) => Promise<void>; onToggle: (reminderId: string) => Promise<void>; onDelete: (reminderId: string) => Promise<void>; onOpenDebt: (debt: Debt) => void }) {
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'overdue' | 'completed'>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [dateTime, setDateTime] = useState('')
  const [relatedDebtId, setRelatedDebtId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const reminders = useMemo(() => data.reminders.filter((reminder) => {
    const late = !reminder.completed && new Date(reminder.dateTime).getTime() < Date.now()
    return filter === 'all' || filter === 'completed' && reminder.completed || filter === 'overdue' && late || filter === 'upcoming' && !reminder.completed && !late
  }).sort((a, b) => a.completed === b.completed ? a.dateTime.localeCompare(b.dateTime) : a.completed ? 1 : -1), [data.reminders, filter])
  const dueDebts = data.debts.filter((debt) => remainingDebt(debt) > 0 && (debtStatus(debt) === 'overdue' || debt.dueDate && debt.dueDate >= new Date().toISOString().slice(0, 10))).sort((a, b) => a.dueDate.localeCompare(b.dueDate))

  async function saveReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim() || !dateTime) { setError('أدخل عنوان التذكير وموعده.') ; return }
    const reminder: Reminder = { id: newId(), title: title.trim(), note: note.trim(), dateTime: new Date(dateTime).toISOString(), relatedDebtId: relatedDebtId || undefined, completed: false, createdAt: new Date().toISOString() }
    setBusy(true)
    try { await onSave(reminder); setFormOpen(false); setTitle(''); setNote(''); setDateTime(''); setRelatedDebtId(''); setError('') } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حفظ التذكير.') } finally { setBusy(false) }
  }

  function openCreate() {
    const tomorrow = new Date(Date.now() + 60 * 60 * 1000)
    const local = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
    setDateTime(local); setTitle(''); setNote(''); setRelatedDebtId(''); setError(''); setFormOpen(true)
  }

  return <div className="page-content">
    <PageHeading eyebrow="مواعيدك المهمة" title="المواعيد والتنبيهات" description="تابع الاستحقاقات والتذكيرات المحلية. تظهر التنبيهات عند فتح التطبيق، وتدعم إشعارات المتصفح عند منح الإذن." action={<Button onClick={openCreate}><Plus size={17} /> تذكير جديد</Button>} />
    <div className="reminder-info-strip"><span className="reminder-info-icon"><Bell size={17} /></span><span><strong>خصوصيتك أولاً</strong><small>لا تُرسل المواعيد إلى خادم. إشعارات الخلفية تعتمد على دعم المتصفح وإذن الإشعارات.</small></span></div>
    <Panel className="due-debts-panel" title="استحقاقات الديون" action={<span className="panel-count">{dueDebts.length}</span>}>{dueDebts.length === 0 ? <p className="muted-copy">لا توجد ديون نشطة بمواعيد استحقاق.</p> : <div className="due-debt-list">{dueDebts.map((debt) => <button type="button" className="due-debt-row" key={debt.id} onClick={() => onOpenDebt(debt)}><span className={`due-debt-icon ${debtStatus(debt) === 'overdue' ? 'due-debt-late' : ''}`}><CalendarClock size={17} /></span><span className="due-debt-copy"><strong>{debt.personName}</strong><small>متبقي {formatMoney(remainingDebt(debt), debt.currency ?? accountCurrency(data, debt.accountId), data.settings.numberFormat)} · الاستحقاق {formatDate(debt.dueDate)}</small></span><StatusBadge tone={debtStatus(debt) === 'overdue' ? 'danger' : 'info'}>{debtStatus(debt) === 'overdue' ? 'متأخر' : 'قادم'}</StatusBadge></button>)}</div>}</Panel>
    <Panel className="reminders-panel"><div className="table-toolbar"><div className="filter-pills" role="group" aria-label="تصفية التذكيرات">{[['all', 'الكل'], ['upcoming', 'قادمة'], ['overdue', 'متأخرة'], ['completed', 'مكتملة']].map(([value, label]) => <button type="button" key={value} className={filter === value ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setFilter(value as typeof filter)}>{label}</button>)}</div><span className="muted-count">{reminders.length} تذكير</span></div>{reminders.length === 0 ? <EmptyState title="لا توجد تذكيرات هنا" description="أنشئ تذكيراً لتسجيل موعد أو متابعة مهمة مالية." action={<Button onClick={openCreate}><Plus size={16} /> إضافة تذكير</Button>} /> : <div className="reminder-cards">{reminders.map((reminder) => { const late = !reminder.completed && new Date(reminder.dateTime).getTime() < Date.now(); return <article className={`reminder-card ${reminder.completed ? 'reminder-completed' : late ? 'reminder-late' : ''}`} key={reminder.id}><button type="button" className={`reminder-check ${reminder.completed ? 'reminder-check-done' : ''}`} onClick={() => void onToggle(reminder.id)} aria-label={reminder.completed ? 'إلغاء اكتمال التذكير' : 'تحديد التذكير كمكتمل'}>{reminder.completed && <Check size={16} />}</button><div className="reminder-card-copy"><div><strong>{reminder.title}</strong>{reminder.relatedDebtId && <StatusBadge tone="neutral">مرتبط بدين</StatusBadge>}</div>{reminder.note && <p>{reminder.note}</p>}<small><Clock3 size={13} />{formatDate(reminder.dateTime, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></div><StatusBadge tone={reminder.completed ? 'success' : late ? 'danger' : 'info'}>{reminder.completed ? 'مكتمل' : late ? 'متأخر' : 'قادم'}</StatusBadge><IconButton label="حذف التذكير" onClick={() => void onDelete(reminder.id)}><Trash2 size={15} /></IconButton></article> })}</div>}</Panel>
    <Modal open={formOpen} onClose={() => setFormOpen(false)} title="إضافة تذكير"><form className="form-stack" onSubmit={saveReminder}><Field label="عنوان التذكير"><input className="form-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثال: موعد سداد الإيجار" required maxLength={100} /></Field><Field label="التاريخ والوقت"><input className="form-input" type="datetime-local" value={dateTime} onChange={(event) => setDateTime(event.target.value)} required /></Field><Field label="ربط بدين (اختياري)"><select className="form-input" value={relatedDebtId} onChange={(event) => setRelatedDebtId(event.target.value)}><option value="">بدون ربط</option>{data.debts.filter((debt) => remainingDebt(debt) > 0).map((debt) => <option key={debt.id} value={debt.id}>{debt.personName} · {formatMoney(remainingDebt(debt), debt.currency ?? accountCurrency(data, debt.accountId), data.settings.numberFormat)}</option>)}</select></Field><Field label="ملاحظات"><textarea className="form-input form-textarea" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="تفاصيل إضافية" maxLength={500} /></Field>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button><Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ التذكير'}</Button></div></form></Modal>
  </div>
}
