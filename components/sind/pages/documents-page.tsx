'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { Download, File, FileImage, FileText, Files, Plus, Search, Trash2 } from 'lucide-react'
import type { DocumentFile, VaultData } from '@/lib/sind/types'
import { formatDate, formatFileSize } from '@/lib/sind/calculations'
import { downloadAttachment, fileToAttachment } from '@/lib/sind/browser'
import { Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel } from '../ui'

export function DocumentsPage({ data, onSave, onDelete }: { data: VaultData; onSave: (file: DocumentFile) => Promise<void>; onDelete: (fileId: string) => Promise<void> }) {
  const [search, setSearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [previewDoc, setPreviewDoc] = useState<DocumentFile | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const files = useMemo(() => data.documents.filter((item) => {
    const term = search.trim().toLocaleLowerCase('ar')
    return !term || `${item.name} ${item.note} ${item.type}`.toLocaleLowerCase('ar').includes(term)
  }).sort((a, b) => b.addedAt.localeCompare(a.addedAt)), [data.documents, search])

  async function saveFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) { setError('اختر ملفاً أولاً.'); return }
    setBusy(true); setError('')
    try {
      const attachment = await fileToAttachment(file)
      const documentFile: DocumentFile = { ...attachment, addedAt: new Date().toISOString(), note: note.trim() }
      await onSave(documentFile); setFormOpen(false); setFile(null); setNote('')
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حفظ الملف.') } finally { setBusy(false) }
  }

  return (
    <div className="page-content">
      <PageHeading eyebrow="المرفقات والمستندات" title="الملفات والمستندات" description="اجمع صور الإيصالات وملفات PDF داخل خزنتك المشفّرة على الجهاز." action={<Button onClick={() => { setFile(null); setNote(''); setError(''); setFormOpen(true) }}><Plus size={17} /> إضافة ملف</Button>} />
      <div className="document-privacy-note"><Files size={17} /><span>المرفقات تُضمّن في خزنتك المشفّرة والنسخ الاحتياطي. لا ترفع إلى خدمة خارجية.</span></div>
      <Panel className="documents-panel">
        <div className="table-toolbar">
          <div className="inline-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث باسم الملف أو الملاحظات..." aria-label="البحث في الملفات" /></div>
          <span className="muted-count">{files.length} ملف</span>
        </div>
        {files.length === 0 ? (
          <EmptyState title={search ? 'لا توجد ملفات مطابقة' : 'مساحة المستندات فارغة'} description={search ? 'جرّب كلمة بحث أخرى.' : 'أضف صور الإيصالات أو مستندات PDF التي تريد الاحتفاظ بها.'} action={!search && <Button onClick={() => setFormOpen(true)}><Plus size={16} /> إضافة ملف</Button>} />
        ) : (
          <div className="document-grid">
            {files.map((documentFile) => (
              <article className="document-card" key={documentFile.id}>
                <div className={`document-type-icon ${documentFile.type.startsWith('image/') ? 'document-image' : ''}`}>
                  {documentFile.type.startsWith('image/') ? <FileImage size={21} /> : documentFile.type === 'application/pdf' ? <FileText size={21} /> : <File size={21} />}
                </div>
                <div className="document-card-copy">
                  <strong title={documentFile.name}>{documentFile.name}</strong>
                  {documentFile.note && <p>{documentFile.note}</p>}
                  <small>{formatFileSize(documentFile.size)} · {formatDate(documentFile.addedAt)}</small>
                </div>
                <div className="document-card-actions">
                  <IconButton label={`معاينة ${documentFile.name}`} onClick={() => setPreviewDoc(documentFile)}><FileText size={16} /></IconButton>
                  <IconButton label={`تنزيل ${documentFile.name}`} onClick={() => downloadAttachment(documentFile)}><Download size={16} /></IconButton>
                  <IconButton label={`حذف ${documentFile.name}`} onClick={() => void onDelete(documentFile.id)}><Trash2 size={15} /></IconButton>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="إضافة مستند">
        <form className="form-stack" onSubmit={saveFile}>
          <Field label="اختيار الملف"><input className="form-input file-input" type="file" accept="image/*,application/pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} required /></Field>
          <p className="field-hint">الحد الأقصى 5 ميجابايت لكل ملف. الأنواع المدعومة: الصور وPDF.</p>
          {file && <div className="selected-file-card"><FileText size={17} /><span>{file.name}</span><small>{formatFileSize(file.size)}</small></div>}
          <Field label="ملاحظات"><textarea className="form-input form-textarea" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="وصف مختصر للمستند" maxLength={300} /></Field>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions"><Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button><Button type="submit" disabled={busy}>{busy ? 'جارٍ التشفير والحفظ...' : 'حفظ المستند'}</Button></div>
        </form>
      </Modal>

      <Modal open={!!previewDoc} onClose={() => setPreviewDoc(null)} title={previewDoc?.name ?? 'معاينة المستند'} wide>
        {previewDoc && (
          <div className="form-stack">
            {previewDoc.type.startsWith('image/') ? (
              <img src={previewDoc.dataUrl} alt={previewDoc.name} style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: 12 }} />
            ) : (
              <iframe src={previewDoc.dataUrl} title={previewDoc.name} style={{ width: '100%', height: '65vh', border: '1px solid var(--border)', borderRadius: 12 }} />
            )}
            {previewDoc.note && <p className="field-hint">{previewDoc.note}</p>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setPreviewDoc(null)}>إغلاق</Button>
              <Button onClick={() => downloadAttachment(previewDoc)}><Download size={16} /> تنزيل الملف</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
