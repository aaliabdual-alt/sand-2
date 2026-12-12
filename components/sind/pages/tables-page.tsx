'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Copy, Download, Grid2X2, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react'
import type { CustomTable, CustomTableColumn, CustomTableRow, VaultData } from '@/lib/sind/types'
import { formatDate, newId } from '@/lib/sind/calculations'
import { exportExcel, localToday, printDocument } from '@/lib/sind/browser'
import { Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel } from '../ui'

export function TablesPage({ data, onSaveTable, onDeleteTable }: { data: VaultData; onSaveTable: (table: CustomTable) => Promise<void>; onDeleteTable: (tableId: string) => Promise<void> }) {
  const [selectedId, setSelectedId] = useState('')
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [columnOpen, setColumnOpen] = useState(false)
  const [rowOpen, setRowOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [tableName, setTableName] = useState('')
  const [columnNames, setColumnNames] = useState('')
  const [newColumn, setNewColumn] = useState('')
  const [editingRow, setEditingRow] = useState<CustomTableRow | null>(null)
  const [rowCells, setRowCells] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const selected = data.customTables.find((table) => table.id === selectedId) ?? null
  const visibleRows = useMemo(() => selected?.rows.filter((row) => {
    const term = search.trim().toLocaleLowerCase('ar')
    return !term || Object.values(row.cells).some((value) => value.toLocaleLowerCase('ar').includes(term))
  }) ?? [], [selected, search])

  async function createCustomTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const names = columnNames.split(/[،,\n]/).map((value) => value.trim()).filter(Boolean)
    const uniqueNames = Array.from(new Set(names))
    if (!tableName.trim()) { setError('اكتب اسماً للجدول.') ; return }
    if (!uniqueNames.length) { setError('أضف اسماً واحداً على الأقل للأعمدة.') ; return }
    const now = new Date().toISOString()
    const table: CustomTable = { id: newId(), name: tableName.trim(), columns: uniqueNames.map((name) => ({ id: newId(), name })), rows: [], createdAt: now, updatedAt: now }
    setBusy(true)
    try { await onSaveTable(table); setSelectedId(table.id); setCreateOpen(false); setTableName(''); setColumnNames(''); setError('') } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر إنشاء الجدول.') } finally { setBusy(false) }
  }

  async function addColumn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !newColumn.trim()) return
    if (selected.columns.some((column) => column.name.trim().toLocaleLowerCase('ar') === newColumn.trim().toLocaleLowerCase('ar'))) { setError('يوجد عمود بهذا الاسم بالفعل.') ; return }
    const column: CustomTableColumn = { id: newId(), name: newColumn.trim() }
    const updated: CustomTable = { ...selected, columns: [...selected.columns, column], rows: selected.rows.map((row) => ({ ...row, cells: { ...row.cells, [column.id]: '' } })), updatedAt: new Date().toISOString() }
    setBusy(true)
    try { await onSaveTable(updated); setColumnOpen(false); setNewColumn(''); setError('') } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر إضافة العمود.') } finally { setBusy(false) }
  }

  function openRow(row?: CustomTableRow) {
    if (!selected) return
    setEditingRow(row ?? null)
    const cells: Record<string, string> = {}
    selected.columns.forEach((column) => { cells[column.id] = row?.cells[column.id] ?? '' })
    setRowCells(cells)
    setError('')
    setRowOpen(true)
  }

  async function saveRow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    const now = new Date().toISOString()
    const row: CustomTableRow = { id: editingRow?.id ?? newId(), cells: rowCells, createdAt: editingRow?.createdAt ?? now, updatedAt: now }
    const rows = editingRow ? selected.rows.map((item) => item.id === row.id ? row : item) : [...selected.rows, row]
    setBusy(true)
    try { await onSaveTable({ ...selected, rows, updatedAt: now }); setRowOpen(false) } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حفظ الصف.') } finally { setBusy(false) }
  }

  async function deleteRow(rowId: string) {
    if (!selected) return
    setBusy(true)
    try { await onSaveTable({ ...selected, rows: selected.rows.filter((row) => row.id !== rowId), updatedAt: new Date().toISOString() }) } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حذف الصف.') } finally { setBusy(false) }
  }

  async function copyRow(row: CustomTableRow) {
    if (!selected) return
    const now = new Date().toISOString()
    const copy: CustomTableRow = { id: newId(), cells: { ...row.cells }, createdAt: now, updatedAt: now }
    try { await onSaveTable({ ...selected, rows: [...selected.rows, copy], updatedAt: now }) } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر نسخ الصف.') }
  }

  async function moveRow(index: number, direction: -1 | 1) {
    if (!selected) return
    const target = index + direction
    if (target < 0 || target >= visibleRows.length) return
    const rows = [...selected.rows]
    const sourceIndex = rows.findIndex((row) => row.id === visibleRows[index].id)
    const targetIndex = rows.findIndex((row) => row.id === visibleRows[target].id)
    ;[rows[sourceIndex], rows[targetIndex]] = [rows[targetIndex], rows[sourceIndex]]
    try { await onSaveTable({ ...selected, rows, updatedAt: new Date().toISOString() }) } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر ترتيب الصفوف.') }
  }

  async function deleteTable() {
    if (!selected) return
    setBusy(true)
    try { await onDeleteTable(selected.id); setSelectedId(''); setDeleteOpen(false) } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذر حذف الجدول.') } finally { setBusy(false) }
  }

  function exportTable() {
    if (!selected) return
    const rows = selected.rows.map((row) => Object.fromEntries(selected.columns.map((column) => [column.name, row.cells[column.id] ?? ''])))
    exportExcel(`sind-${selected.name}-${localToday()}`, selected.name, rows)
  }

  return <div className="page-content">
    <PageHeading eyebrow="مساحات مرنة" title="الجداول المخصصة" description="أنشئ جداولك الخاصة للأصول أو الالتزامات أو أي سجل تحتاج إلى تنظيمه." action={<Button onClick={() => { setError(''); setCreateOpen(true) }}><Plus size={17} /> جدول جديد</Button>} />
    {data.customTables.length === 0 ? <Panel className="tables-empty-panel"><EmptyState title="لا توجد جداول مخصصة" description="ابدأ بإنشاء جدول وأضف الأعمدة التي تناسب طريقة عملك." action={<Button onClick={() => setCreateOpen(true)}><Plus size={16} /> إنشاء جدول</Button>} /></Panel> : <div className="tables-workspace">
      <aside className="tables-list panel"><div className="tables-list-head"><strong>جداولك</strong><span>{data.customTables.length}</span></div>{data.customTables.map((table) => <button key={table.id} type="button" className={selectedId === table.id ? 'custom-table-select selected' : 'custom-table-select'} onClick={() => { setSelectedId(table.id); setSearch('') }}><Grid2X2 size={17} /><span><strong>{table.name}</strong><small>{table.rows.length} صف · {table.columns.length} أعمدة</small></span></button>)}<Button variant="outline" className="table-add-button" onClick={() => setCreateOpen(true)}><Plus size={15} /> جدول جديد</Button></aside>
      <section className="panel custom-table-panel">{selected ? <>
        <div className="custom-table-heading"><div><span className="eyebrow">جدول مخصص</span><h2>{selected.name}</h2><p>{selected.rows.length} صف · آخر تحديث {formatDate(selected.updatedAt, { dateStyle: 'medium' }, data.settings.dateFormat)}</p></div><div className="heading-actions"><Button variant="outline" onClick={exportTable} disabled={!selected.rows.length}><Download size={16} /> Excel</Button><Button variant="outline" onClick={printDocument}><Printer size={16} /> طباعة</Button><Button onClick={() => openRow()}><Plus size={16} /> صف جديد</Button></div></div>
        <div className="table-toolbar"><div className="inline-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث داخل الجدول..." aria-label="البحث داخل الجدول" /></div><div className="table-manage-actions"><Button variant="ghost" onClick={() => { setNewColumn(''); setError(''); setColumnOpen(true) }}><Plus size={15} /> إضافة عمود</Button><Button variant="ghost" className="text-danger" onClick={() => setDeleteOpen(true)}><Trash2 size={15} /> حذف الجدول</Button></div></div>
        {visibleRows.length === 0 ? <EmptyState title={search ? 'لا توجد صفوف مطابقة' : 'أضف أول صف'} description={search ? 'جرّب عبارة بحث أخرى.' : 'أدخل بيانات السجل في الأعمدة التي أنشأتها.'} action={!search && <Button onClick={() => openRow()}><Plus size={16} /> إضافة صف</Button>} /> : <div className="data-table-wrap"><table className="data-table custom-data-table"><thead><tr>{selected.columns.map((column) => <th key={column.id}>{column.name}</th>)}<th className="row-actions-column"><span className="sr-only">إجراءات</span></th></tr></thead><tbody>{visibleRows.map((row, index) => <tr key={row.id}>{selected.columns.map((column) => <td key={column.id}>{row.cells[column.id] || <span className="text-muted">—</span>}</td>)}<td><div className="table-actions"><IconButton label="تعديل الصف" onClick={() => openRow(row)}><Pencil size={15} /></IconButton><IconButton label="نسخ الصف" onClick={() => void copyRow(row)}><Copy size={15} /></IconButton><IconButton label="نقل الصف للأعلى" onClick={() => void moveRow(index, -1)} disabled={index === 0}><ArrowUp size={15} /></IconButton><IconButton label="نقل الصف للأسفل" onClick={() => void moveRow(index, 1)} disabled={index === visibleRows.length - 1}><ArrowDown size={15} /></IconButton><IconButton label="حذف الصف" onClick={() => void deleteRow(row.id)}><Trash2 size={15} /></IconButton></div></td></tr>)}</tbody></table></div>}
        {error && <div className="form-error inline-form-error" role="alert">{error}</div>}
      </> : <EmptyState title="اختر جدولاً للعرض" description="حدد جدولاً من القائمة أو أنشئ جدولاً جديداً." action={<Button onClick={() => setCreateOpen(true)}><Plus size={16} /> إنشاء جدول</Button>} />}</section>
    </div>}

    <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="إنشاء جدول مخصص"><form className="form-stack" onSubmit={createCustomTable}><Field label="اسم الجدول"><input className="form-input" value={tableName} onChange={(event) => setTableName(event.target.value)} placeholder="مثال: الأصول" required maxLength={60} /></Field><Field label="أسماء الأعمدة" hint="افصل بين الأسماء بفاصلة أو سطر جديد."><textarea className="form-input form-textarea" rows={4} value={columnNames} onChange={(event) => setColumnNames(event.target.value)} placeholder="اسم الأصل، القيمة، تاريخ الشراء" required /></Field>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><Button variant="outline" onClick={() => setCreateOpen(false)}>إلغاء</Button><Button type="submit" disabled={busy}>{busy ? 'جارٍ الإنشاء...' : 'إنشاء الجدول'}</Button></div></form></Modal>
    <Modal open={columnOpen} onClose={() => setColumnOpen(false)} title="إضافة عمود"><form className="form-stack" onSubmit={addColumn}><Field label="اسم العمود"><input className="form-input" value={newColumn} onChange={(event) => setNewColumn(event.target.value)} placeholder="مثال: الحالة" required maxLength={60} /></Field>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><Button variant="outline" onClick={() => setColumnOpen(false)}>إلغاء</Button><Button type="submit" disabled={busy}>إضافة العمود</Button></div></form></Modal>
    <Modal open={rowOpen} onClose={() => setRowOpen(false)} title={editingRow ? 'تعديل الصف' : 'إضافة صف'}><form className="form-stack" onSubmit={saveRow}>{selected?.columns.map((column) => <Field key={column.id} label={column.name}><input className="form-input" value={rowCells[column.id] ?? ''} onChange={(event) => setRowCells((current) => ({ ...current, [column.id]: event.target.value }))} maxLength={500} /></Field>)}{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><Button variant="outline" onClick={() => setRowOpen(false)}>إلغاء</Button><Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ الصف'}</Button></div></form></Modal>
    <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="حذف الجدول">{selected && <div className="form-stack"><p className="confirm-copy">سيتم حذف جدول <strong>{selected.name}</strong> وجميع صفوفه نهائياً.</p><div className="modal-actions"><Button variant="outline" onClick={() => setDeleteOpen(false)}>إلغاء</Button><Button variant="danger" onClick={deleteTable} disabled={busy}>{busy ? 'جارٍ الحذف...' : 'حذف الجدول'}</Button></div></div>}</Modal>
  </div>
}
