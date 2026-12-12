'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Archive, FileText, Paperclip, Pencil, Plus, RotateCcw, Search, StickyNote, Trash2 } from 'lucide-react'
import type { Attachment, FinancialNote, NoteReferenceType, VaultData } from '@/lib/sind/types'
import { formatDate, formatFileSize, newId } from '@/lib/sind/calculations'
import { downloadAttachment, fileToAttachment } from '@/lib/sind/browser'
import { Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel, StatusBadge } from '../ui'

const referenceLabels: Record<NoteReferenceType, string> = {
  none: 'بدون ربط',
  account: 'حساب أو محفظة',
  transaction: 'حركة مالية',
  transfer: 'حوالة',
  debt: 'دين',
  invoice: 'فاتورة',
}

type NoteDraft = {
  title: string
  body: string
  relatedType: NoteReferenceType
  relatedId: string
  attachments: Attachment[]
}

export function NotesPage({ data, onSave, onArchive, onDelete, createRequestId, onCreateRequestHandled }: {
  data: VaultData
  onSave: (note: FinancialNote) => Promise<void>
  onArchive: (noteId: string, archived: boolean) => Promise<void>
  onDelete: (noteId: string) => Promise<void>
  createRequestId: number
  onCreateRequestHandled: (id: number) => void
}) {
  const [filter, setFilter] = useState<'active' | 'archived'>('active')
  const [search, setSearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<FinancialNote | null>(null)
  const [draft, setDraft] = useState<NoteDraft>(emptyDraft())
  const [deleteTarget, setDeleteTarget] = useState<FinancialNote | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const relatedOptions = useMemo(() => {
    if (draft.relatedType === 'account') return data.accounts.map((account) => ({ id: account.id, label: `${account.name} · ${account.currency}` }))
    if (draft.relatedType === 'transaction') return data.transactions.map((transaction) => ({ id: transaction.id, label: transaction.description || transaction.category || transaction.id.slice(0, 8) }))
    if (draft.relatedType === 'transfer') {
      const ids = Array.from(new Set(data.transactions.map((transaction) => transaction.transferId).filter((id): id is string => Boolean(id))))
      return ids.map((id) => ({ id, label: data.transactions.find((transaction) => transaction.transferId === id)?.description || `حوالة ${id.slice(0, 8)}` }))
    }
    if (draft.relatedType === 'debt') return data.debts.map((debt) => ({ id: debt.id, label: `${debt.personName} · ${debt.originalAmount}` }))
    if (draft.relatedType === 'invoice') return data.invoices.map((invoice) => ({ id: invoice.id, label: `${invoice.number} · ${invoice.customer}` }))
    return []
  }, [data.accounts, data.debts, data.invoices, data.transactions, draft.relatedType])

  const notes = useMemo(() => data.notes.filter((note) => filter === 'archived' ? Boolean(note.archivedAt) : !note.archivedAt).filter((note) => {
    const term = search.trim().toLocaleLowerCase('ar')
    if (!term) return true
    const relatedName = getRelatedName(data, note)
    return `${note.title} ${note.body} ${relatedName} ${referenceLabels[note.relatedType]}`.toLocaleLowerCase('ar').includes(term)
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [data, filter, search])

  function openCreate() {
    setEditing(null)
    setDraft(emptyDraft())
    setError('')
    setFormOpen(true)
  }

  useEffect(() => {
    if (!createRequestId) return
    openCreate()
    onCreateRequestHandled(createRequestId)
  }, [createRequestId])

  function openEdit(note: FinancialNote) {
    setFormOpen(true)
    setEditing(note)
    setDraft({ title: note.title, body: note.body, relatedType: note.relatedType, relatedId: note.relatedId ?? '', attachments: [...note.attachments] })
    setError('')
  }

  async function addAttachments(files: FileList | null) {
    if (!files?.length) return
    setError('')
    try {
      const attachments = await Promise.all(Array.from(files).map(fileToAttachment))
      setDraft((current) => ({ ...current, attachments: [...current.attachments, ...attachments].slice(0, 8) }))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إرفاق الملف.')
    }
  }

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const title = draft.title.trim()
    const body = draft.body.trim()
    if (title.length < 2 || title.length > 100) { setError('اكتب عنواناً من حرفين إلى 100 حرف.'); return }
    if (!body && draft.attachments.length === 0) { setError('أضف نصاً أو مرفقاً واحداً على الأقل.'); return }
    if (draft.relatedType !== 'none' && !draft.relatedId) { setError('اختر السجل المرتبط بالملاحظة.'); return }
    const now = new Date().toISOString()
    const note: FinancialNote = {
      id: editing?.id ?? newId(),
      title,
      body,
      relatedType: draft.relatedType,
      relatedId: draft.relatedType === 'none' ? undefined : draft.relatedId,
      attachments: draft.attachments,
      history: editing
        ? [...editing.history, { id: newId(), date: now, summary: 'تم تعديل الملاحظة.' }]
        : [{ id: newId(), date: now, summary: 'تمت إضافة الملاحظة.' }],
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
      archivedAt: editing?.archivedAt,
    }
    setBusy(true)
    try { await onSave(note); setFormOpen(false); setEditing(null); setDraft(emptyDraft()) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حفظ الملاحظة.') }
    finally { setBusy(false) }
  }

  async function changeArchive(note: FinancialNote, archived: boolean) {
    setBusy(true); setError('')
    try { await onArchive(note.id, archived) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر تحديث حالة الملاحظة.') }
    finally { setBusy(false) }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setBusy(true); setError('')
    try { await onDelete(deleteTarget.id); setDeleteTarget(null) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حذف الملاحظة.') }
    finally { setBusy(false) }
  }

  return <div className="page-content">
    <PageHeading eyebrow="سجل آمن ومرتبط" title="الملاحظات المالية" description="اربط الملاحظات بالحسابات والحركات والديون والفواتير، مع سجل للتعديلات والمرفقات." action={<Button onClick={openCreate}><Plus size={17} /> ملاحظة جديدة</Button>} />
    <Panel className="notes-panel">
      <div className="notes-toolbar"><div className="filter-pills" role="group" aria-label="تصفية الملاحظات"><button type="button" className={filter === 'active' ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setFilter('active')}>النشطة</button><button type="button" className={filter === 'archived' ? 'filter-pill filter-pill-active' : 'filter-pill'} onClick={() => setFilter('archived')}>الأرشيف</button></div><label className="inline-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="البحث في الملاحظات" placeholder="بحث بعنوان أو نص الملاحظة..." /></label><span className="muted-count">{notes.length} ملاحظة</span></div>
      {notes.length === 0 ? <EmptyState title={search ? 'لا توجد ملاحظات مطابقة' : filter === 'archived' ? 'الأرشيف فارغ' : 'لا توجد ملاحظات بعد'} description={search ? 'جرّب كلمات بحث مختلفة.' : 'أضف ملاحظة واربطها بالحركة أو الحساب الذي يخصها.'} action={filter === 'active' && !search ? <Button onClick={openCreate}><Plus size={16} /> إنشاء ملاحظة</Button> : undefined} /> : <div className="notes-list">{notes.map((note) => <article className="financial-note-card" key={note.id}>
        <div className="financial-note-icon"><StickyNote size={19} /></div><div className="financial-note-body"><div className="financial-note-title-row"><h2>{note.title}</h2>{note.archivedAt && <StatusBadge tone="neutral">مؤرشفة</StatusBadge>}</div><p>{note.body || 'ملاحظة مرفقة دون نص.'}</p><div className="financial-note-meta"><span>{formatDate(note.createdAt, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</span><span>{referenceLabels[note.relatedType]}{getRelatedName(data, note) ? ` · ${getRelatedName(data, note)}` : ''}</span>{note.updatedAt !== note.createdAt && <span>آخر تعديل {formatDate(note.updatedAt, { hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</span>}</div>{note.attachments.length > 0 && <div className="note-attachments">{note.attachments.map((attachment) => <button type="button" key={attachment.id} onClick={() => downloadAttachment(attachment)}><Paperclip size={14} /><span>{attachment.name}</span><small>{formatFileSize(attachment.size)}</small></button>)}</div>}
          <details className="note-history"><summary>سجل التعديلات ({note.history.length})</summary><ul>{[...note.history].reverse().map((entry) => <li key={entry.id}><strong>{entry.summary}</strong><span>{formatDate(entry.date, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, data.settings.dateFormat)}</span></li>)}</ul></details>
        </div><div className="financial-note-actions"><IconButton label={`تعديل ${note.title}`} onClick={() => openEdit(note)}><Pencil size={15} /></IconButton><IconButton label={note.archivedAt ? `إلغاء أرشفة ${note.title}` : `أرشفة ${note.title}`} onClick={() => void changeArchive(note, !note.archivedAt)}>{note.archivedAt ? <RotateCcw size={15} /> : <Archive size={15} />}</IconButton><IconButton label={`حذف ${note.title}`} onClick={() => setDeleteTarget(note)}><Trash2 size={15} /></IconButton></div>
      </article>)}</div>}
    </Panel>

    <Modal open={formOpen} onClose={() => { setFormOpen(false); setEditing(null); setDraft(emptyDraft()); setError('') }} title={editing ? 'تعديل الملاحظة' : 'ملاحظة جديدة'}>
      <form className="form-stack" onSubmit={saveNote}>
        <Field label="العنوان"><input className="form-input" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={100} required /></Field>
        <Field label="نص الملاحظة"><textarea className="form-input form-textarea" rows={5} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} maxLength={3000} placeholder="اكتب التفاصيل أو التذكير المالي..." /></Field>
        <div className="form-grid-two"><Field label="ربط بسجل"><select className="form-input" value={draft.relatedType} onChange={(event) => setDraft({ ...draft, relatedType: event.target.value as NoteReferenceType, relatedId: '' })}>{Object.entries(referenceLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></Field>{draft.relatedType !== 'none' && <Field label="السجل المرتبط"><select className="form-input" value={draft.relatedId} onChange={(event) => setDraft({ ...draft, relatedId: event.target.value })}><option value="">اختر السجل</option>{relatedOptions.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></Field>}</div>
        <Field label="مرفقات (صور أو PDF)" hint="حتى 8 مرفقات، 5 ميجابايت لكل ملف. تحفظ داخل الخزنة المشفّرة."><input className="form-input file-input" type="file" multiple accept="image/*,application/pdf" onChange={(event) => void addAttachments(event.target.files)} /></Field>
        {draft.attachments.length > 0 && <div className="note-attachment-editor">{draft.attachments.map((attachment) => <div key={attachment.id}><FileText size={15} /><span>{attachment.name}</span><button type="button" onClick={() => setDraft({ ...draft, attachments: draft.attachments.filter((item) => item.id !== attachment.id) })}>إزالة</button></div>)}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><Button variant="outline" onClick={() => { setFormOpen(false); setEditing(null); setDraft(emptyDraft()) }}>إلغاء</Button><Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ الملاحظة'}</Button></div>
      </form>
    </Modal>
    <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="حذف الملاحظة">{deleteTarget && <div className="form-stack"><p className="confirm-copy">سيتم حذف الملاحظة <strong>{deleteTarget.title}</strong> ومرفقاتها نهائياً من هذه الخزنة.</p>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><Button variant="outline" onClick={() => setDeleteTarget(null)}>إلغاء</Button><Button variant="danger" onClick={() => void confirmDelete()} disabled={busy}>{busy ? 'جارٍ الحذف...' : 'حذف نهائي'}</Button></div></div>}</Modal>
  </div>
}

function emptyDraft(): NoteDraft {
  return { title: '', body: '', relatedType: 'none', relatedId: '', attachments: [] }
}

function getRelatedName(data: VaultData, note: FinancialNote) {
  if (!note.relatedId) return ''
  if (note.relatedType === 'account') return data.accounts.find((item) => item.id === note.relatedId)?.name ?? ''
  if (note.relatedType === 'debt') return data.debts.find((item) => item.id === note.relatedId)?.personName ?? ''
  if (note.relatedType === 'invoice') return data.invoices.find((item) => item.id === note.relatedId)?.number ?? ''
  if (note.relatedType === 'transaction') return data.transactions.find((item) => item.id === note.relatedId)?.description ?? ''
  if (note.relatedType === 'transfer') return data.transactions.find((item) => item.transferId === note.relatedId)?.description ?? ''
  return ''
}
