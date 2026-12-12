'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Archive, ArrowDownLeft, ArrowUpRight, FileText, Pencil, Pin, Plus,
  RotateCcw, Search, Trash2, UserRound, UserRoundPlus,
} from 'lucide-react'
import { PERSON_CATEGORIES, type Debt, type Person, type Transaction, type VaultData } from '@/lib/sind/types'
import {
  accountCurrencies, formatDate, formatMoney, newId, normalizeArabicText,
  personBalance, rankPeopleSuggestions, remainingDebt,
} from '@/lib/sind/calculations'
import { fileToAttachment } from '@/lib/sind/browser'
import { AmountWordsHint, Button, EmptyState, Field, IconButton, Modal, PageHeading, Panel, StatusBadge } from '../ui'

type PeopleFilter = 'active' | 'pinned' | 'archived' | 'all'
type PeopleSort = 'name' | 'recent' | 'balance'

export function PeoplePage({
  data,
  onSavePerson,
  onDeletePerson,
  onCreateDebt,
  onCreateExpense,
  onEditTransaction,
  onDeleteTransaction,
  createRequestId,
  onCreateRequestHandled,
}: {
  data: VaultData
  onSavePerson: (person: Person, openingDebt: Debt | null) => Promise<void>
  onDeletePerson: (personId: string) => Promise<void>
  onCreateDebt: (person: Person) => void
  onCreateExpense: (person: Person) => void
  onEditTransaction: (transactionId: string) => void
  onDeleteTransaction: (transactionId: string) => Promise<void>
  createRequestId: number
  onCreateRequestHandled: (id: number) => void
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<PeopleFilter>('active')
  const [sortBy, setSortBy] = useState<PeopleSort>('recent')
  const [formOpen, setFormOpen] = useState(false)
  const [detailPerson, setDetailPerson] = useState<Person | null>(null)
  const [editing, setEditing] = useState<Person | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmDuplicate, setConfirmDuplicate] = useState(false)
  const [deleteTransactionTarget, setDeleteTransactionTarget] = useState<Transaction | null>(null)
  const [deleteTransactionError, setDeleteTransactionError] = useState('')

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [category, setCategory] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(undefined)
  const [pinned, setPinned] = useState(false)
  const [openingBalance, setOpeningBalance] = useState('')
  const [openingDirection, setOpeningDirection] = useState<'receivable' | 'payable'>('receivable')

  const liveSuggestions = useMemo(
    () =>
      name.trim().length > 0
        ? rankPeopleSuggestions(
            data.people.filter((p) => p.id !== editing?.id),
            name,
            { includeArchived: true, limit: 5 },
          )
        : [],
    [data.people, name, editing?.id],
  )

  const exactMatchExists = useMemo(
    () =>
      !editing &&
      name.trim().length > 0 &&
      data.people.some(
        (person) =>
          normalizeArabicText(person.name) === normalizeArabicText(name) &&
          (phone.trim() ? person.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, '') : true),
      ),
    [data.people, editing, name, phone],
  )

  const people = useMemo(() => {
    const term = normalizeArabicText(search)
    return data.people
      .filter((person) => {
        if (filter === 'active' && person.archived) return false
        if (filter === 'pinned' && (person.archived || !person.pinned)) return false
        if (filter === 'archived' && !person.archived) return false
        if (!term) return true
        const hay = normalizeArabicText(
          `${person.name} ${person.phone} ${person.code ?? ''} ${person.category ?? ''} ${person.address} ${person.notes}`,
        )
        return hay.includes(term)
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
        if (sortBy === 'balance') {
          const balA = Math.abs(personBalance(data, a.id, a.currency ?? data.settings.defaultCurrency))
          const balB = Math.abs(personBalance(data, b.id, b.currency ?? data.settings.defaultCurrency))
          if (balB !== balA) return balB - balA
        }
        if (sortBy === 'recent') {
          const recentA = a.lastUsedAt ?? a.createdAt
          const recentB = b.lastUsedAt ?? b.createdAt
          const diff = recentB.localeCompare(recentA)
          if (diff !== 0) return diff
        }
        return a.name.localeCompare(b.name, 'ar')
      })
  }, [data, data.people, filter, search, sortBy])

  function openCreate() {
    setEditing(null)
    setName('')
    setPhone('')
    setCode(`P-${String(data.people.length + 1).padStart(3, '0')}`)
    setCategory('')
    setAddress('')
    setNotes('')
    setAvatarDataUrl(undefined)
    setPinned(false)
    setOpeningBalance('')
    setOpeningDirection('receivable')
    setConfirmDuplicate(false)
    setError('')
    setFormOpen(true)
  }

  useEffect(() => {
    if (!createRequestId) return
    openCreate()
    onCreateRequestHandled(createRequestId)
  }, [createRequestId])

  function openEdit(person: Person) {
    setEditing(person)
    setName(person.name)
    setPhone(person.phone)
    setCode(person.code ?? '')
    setCategory(person.category ?? '')
    setAddress(person.address)
    setNotes(person.notes)
    setAvatarDataUrl(person.avatarDataUrl)
    setPinned(Boolean(person.pinned))
    setOpeningBalance('')
    setOpeningDirection(person.openingDirection)
    setConfirmDuplicate(false)
    setError('')
    setFormOpen(true)
  }

  async function handleAvatarSelect(file?: File) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('يمكن استخدام ملف صورة فقط لصورة الشخص.')
      return
    }
    try {
      const attachment = await fileToAttachment(file)
      setAvatarDataUrl(attachment.dataUrl)
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل الصورة.')
    }
  }

  async function togglePin(person: Person) {
    try {
      await onSavePerson({ ...person, pinned: !person.pinned }, null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحديث التثبيت.')
    }
  }

  async function toggleArchive(person: Person) {
    try {
      await onSavePerson({ ...person, archived: !person.archived }, null)
      if (detailPerson?.id === person.id) {
        setDetailPerson({ ...person, archived: !person.archived })
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحديث الأرشيف.')
    }
  }

  async function confirmDeleteTransaction() {
    if (!deleteTransactionTarget) return
    setSaving(true)
    setDeleteTransactionError('')
    try {
      await onDeleteTransaction(deleteTransactionTarget.id)
      setDeleteTransactionTarget(null)
    } catch (caught) {
      setDeleteTransactionError(caught instanceof Error ? caught.message : 'تعذر حذف السجل.')
    } finally {
      setSaving(false)
    }
  }

  async function savePerson(event?: FormEvent<HTMLFormElement>, forceCreate = false) {
    event?.preventDefault()
    setError('')
    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      setError('أدخل اسماً من حرفين على الأقل.')
      return
    }
    const value = Number(openingBalance || 0)
    if (!editing && (!Number.isFinite(value) || value < 0)) {
      setError('أدخل رصيداً افتتاحياً صحيحاً.')
      return
    }

    // Prevent accidental duplication without blocking legitimately distinct people who share the same name
    const sameNameMatch = data.people.find(
      (person) => person.id !== editing?.id && normalizeArabicText(person.name) === normalizeArabicText(trimmedName),
    )
    if (!editing && sameNameMatch && !forceCreate && !confirmDuplicate) {
      setConfirmDuplicate(true)
      return
    }

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const person: Person = {
        id: editing?.id ?? newId(),
        name: trimmedName,
        phone: phone.trim(),
        code: code.trim() || editing?.code || `P-${String(data.people.length + 1).padStart(3, '0')}`,
        category: category.trim() || undefined,
        address: address.trim(),
        notes: notes.trim(),
        avatarDataUrl,
        pinned,
        archived: editing?.archived ?? false,
        openingBalance: editing?.openingBalance ?? value,
        openingDirection: editing?.openingDirection ?? openingDirection,
        currency: editing?.currency ?? data.settings.defaultCurrency,
        lastUsedAt: now,
        createdAt: editing?.createdAt ?? now,
      }
      const openingAccount = data.accounts.find(
        (account) => !account.archived && accountCurrencies(account).includes(person.currency ?? data.settings.defaultCurrency),
      )
      const openingDebt: Debt | null =
        !editing && value > 0
          ? {
              id: newId(),
              personId: person.id,
              accountId: openingAccount?.id,
              currency: person.currency ?? data.settings.defaultCurrency,
              time: new Date().toTimeString().slice(0, 5),
              personName: person.name,
              direction: openingDirection,
              originalAmount: value,
              date: now.slice(0, 10),
              dueDate: '',
              note: 'رصيد افتتاحي',
              attachments: [],
              payments: [],
              history: [{ id: newId(), action: 'إنشاء رصيد افتتاحي', date: now, detail: 'تم تسجيل الرصيد عند إنشاء الحساب.' }],
              isOpeningBalance: true,
              createdAt: now,
              updatedAt: now,
            }
          : null
      await onSavePerson(person, openingDebt)
      setFormOpen(false)
      setConfirmDuplicate(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر حفظ الحساب.')
    } finally {
      setSaving(false)
    }
  }

  const openBalance = (person: Person) =>
    person.openingBalance > 0 ? (person.openingDirection === 'receivable' ? person.openingBalance : -person.openingBalance) : 0

  return (
    <div className="page-content">
      <PageHeading
        eyebrow="العلاقات المالية"
        title="الأشخاص والحسابات"
        description="نظام ذكي لإدارة الأشخاص مع كشف التطابق التام والجزئي ومنع التكرار غير المقصود دون تقييد تشابه الأسماء."
        action={
          <Button onClick={openCreate}>
            <UserRoundPlus size={17} /> إضافة شخص
          </Button>
        }
      />
      {error && !formOpen && !detailPerson && <div className="form-error" role="alert">{error}</div>}

      <div className="table-toolbar">
        <div className="filter-pills" role="group" aria-label="تصفية الأشخاص">
          {([
            ['active', 'النشطون'],
            ['pinned', 'المثبتون'],
            ['archived', 'المؤرشفون'],
            ['all', 'الكل'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? 'filter-pill filter-pill-active' : 'filter-pill'}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="ابحث بالاسم، الهاتف، الرمز أو التصنيف..."
            aria-label="البحث في الأشخاص"
          />
        </div>

        <label className="report-currency-field">
          <span>ترتيب حسب</span>
          <select className="form-input" value={sortBy} onChange={(event) => setSortBy(event.target.value as PeopleSort)}>
            <option value="recent">آخر استخدام</option>
            <option value="name">الاسم أبجدياً</option>
            <option value="balance">الأعلى رصيداً</option>
          </select>
        </label>

        <span className="muted-count">
          {people.length} {people.length === 1 ? 'حساب' : 'حسابات'}
        </span>
      </div>

      {people.length === 0 ? (
        <Panel className="people-empty-panel">
          <EmptyState
            title={search || filter !== 'active' ? 'لا توجد نتائج مطابقة' : 'ابدأ بإضافة أول شخص'}
            description={
              search || filter !== 'active'
                ? 'جرّب البحث باسم مختلف أو رقم الهاتف أو الرمز.'
                : 'احتفظ ببيانات التواصل والرصيد الافتتاحي وسجل التعاملات في مكان واحد.'
            }
            action={
              filter === 'active' && !search ? (
                <Button onClick={openCreate}>
                  <Plus size={17} /> إضافة شخص
                </Button>
              ) : undefined
            }
          />
        </Panel>
      ) : (
        <Panel className="people-panel">
          <div className="data-table-wrap">
            <table className="data-table people-table">
              <thead>
                <tr>
                  <th>الاسم والتصنيف</th>
                  <th>الهاتف والرمز</th>
                  <th>الرصيد</th>
                  <th>الحركات</th>
                  <th>آخر تعامل</th>
                  <th><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {people.map((person) => {
                  const currency = person.currency ?? data.settings.defaultCurrency
                  const balance = personBalance(data, person.id, currency)
                  const transactions = data.transactions.filter((transaction) => transaction.personId === person.id)
                  const debts = data.debts.filter((debt) => debt.personId === person.id)
                  const lastActivity = [
                    person.lastUsedAt?.slice(0, 10) ?? '',
                    ...transactions.map((item) => item.date),
                    ...debts.map((item) => item.updatedAt.slice(0, 10)),
                  ]
                    .filter(Boolean)
                    .sort()
                    .at(-1)
                  return (
                    <tr key={person.id}>
                      <td>
                        <button className="person-cell" type="button" onClick={() => setDetailPerson(person)}>
                          <span className="person-avatar">
                            {person.avatarDataUrl ? <img src={person.avatarDataUrl} alt="" /> : person.name.slice(0, 1)}
                          </span>
                          <span>
                            <strong>
                              {person.name} {person.pinned ? '★' : ''}
                            </strong>
                            <small>
                              {[person.category, person.address].filter(Boolean).join(' · ') || 'دون تصنيف'}
                            </small>
                          </span>
                        </button>
                      </td>
                      <td dir="auto">
                        <span>{person.phone || <span className="text-muted">—</span>}</span>
                        {person.code && <small className="table-subtext">{person.code}</small>}
                      </td>
                      <td>
                        <strong className={balance < 0 ? 'text-amber' : balance > 0 ? 'text-green' : ''}>
                          {formatMoney(Math.abs(balance), currency, data.settings.numberFormat)}
                        </strong>
                        <small className="table-subtext">
                          {balance < 0 ? 'مستحق له' : balance > 0 ? 'مستحق لي' : 'متوازن'}
                        </small>
                      </td>
                      <td>{transactions.length + debts.length}</td>
                      <td>{lastActivity ? formatDate(lastActivity) : <span className="text-muted">لا يوجد</span>}</td>
                      <td>
                        <div className="table-actions">
                          <IconButton
                            label={person.pinned ? `إلغاء تثبيت ${person.name}` : `تثبيت ${person.name}`}
                            onClick={() => void togglePin(person)}
                          >
                            <Pin size={15} className={person.pinned ? 'text-amber' : ''} />
                          </IconButton>
                          <IconButton label={`عرض حساب ${person.name}`} onClick={() => { setError(''); setDetailPerson(person) }}>
                            <FileText size={16} />
                          </IconButton>
                          <IconButton label={`تعديل ${person.name}`} onClick={() => openEdit(person)}>
                            <Pencil size={15} />
                          </IconButton>
                          <IconButton
                            label={person.archived ? `استعادة ${person.name}` : `أرشفة ${person.name}`}
                            onClick={() => void toggleArchive(person)}
                          >
                            {person.archived ? <RotateCcw size={15} /> : <Archive size={15} />}
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'تعديل بيانات الشخص' : 'إضافة شخص جديد'}>
        <form className="form-stack" onSubmit={(event) => void savePerson(event)}>
          <Field
            label="الاسم الكامل"
            hint="تظهر الاقتراحات تلقائياً عند الكتابة لمنع التكرار غير المقصود. لا تُفتح لوحة المفاتيح قبل تحديد الحقل."
          >
            <input
              className="form-input"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setConfirmDuplicate(false)
              }}
              placeholder="اكتب اسم الشخص للبحث أو الإضافة"
              required
              maxLength={80}
            />
          </Field>

          {!editing && liveSuggestions.length > 0 && (
            <div className="person-picker-menu" style={{ position: 'static', maxHeight: '190px' }}>
              <div className="person-picker-section-title">
                <span>أسماء مسجلة مشابهة في السجل</span>
                <small>{liveSuggestions.length}</small>
              </div>
              {liveSuggestions.map(({ person, matchKind }) => (
                <button
                  type="button"
                  key={person.id}
                  className="person-picker-option"
                  onClick={() => {
                    setFormOpen(false)
                    setDetailPerson(person)
                  }}
                >
                  <span className="person-picker-avatar">
                    {person.avatarDataUrl ? <img src={person.avatarDataUrl} alt="" /> : person.name.slice(0, 1)}
                  </span>
                  <span className="person-picker-copy">
                    <span className="person-picker-title-line">
                      <strong>{person.name}</strong>
                      <StatusBadge tone={matchKind === 'exact' ? 'warning' : 'info'}>
                        {matchKind === 'exact' ? 'تطابق تام' : 'تشابه جزئي'}
                      </StatusBadge>
                    </span>
                    <small>{[person.phone || 'دون هاتف', person.code, person.category].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span className="text-button">فتح حسابه</span>
                </button>
              ))}
            </div>
          )}

          {confirmDuplicate && (
            <div className="duplicate-warning" role="alert">
              <strong>تنبيه: يوجد حساب بنفس الاسم في سجلاتك</strong>
              <span>
                إذا كان هذا شخصاً مختلفاً يحمل الاسم نفسه، يُنصح بإضافة رقم الهاتف أو الرمز المميز ثم تأكيد الإنشاء، أو فتح الحساب الموجود بدلاً من ذلك.
              </span>
              <div>
                <Button variant="outline" size="sm" onClick={() => setConfirmDuplicate(false)}>
                  مراجعة البيانات
                </Button>
                <Button type="button" size="sm" onClick={() => void savePerson(undefined, true)} disabled={saving}>
                  تأكيد إنشاء شخص مستقل جديد
                </Button>
              </div>
            </div>
          )}

          <div className="form-grid-two">
            <Field label="رقم الهاتف">
              <input
                className="form-input"
                type="tel"
                dir="auto"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value)
                  setConfirmDuplicate(false)
                }}
                placeholder="05xxxxxxxx"
                maxLength={30}
              />
            </Field>
            <Field label="الرمز المميز">
              <input
                className="form-input numeric-input"
                dir="ltr"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="P-001"
                maxLength={24}
              />
            </Field>
          </div>

          <div className="form-grid-two">
            <Field label="التصنيف">
              <input
                className="form-input"
                list="sind-person-categories"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                placeholder="عميل، مورد، شريك..."
                maxLength={40}
              />
              <datalist id="sind-person-categories">
                {PERSON_CATEGORIES.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </Field>
            <Field label="العنوان">
              <input
                className="form-input"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="المدينة، الحي"
                maxLength={120}
              />
            </Field>
          </div>

          {!editing && (
            <div className="form-grid-two">
              <Field label={`الرصيد الافتتاحي · ${data.settings.defaultCurrency}`}>
                <input
                  className="form-input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={openingBalance}
                  onChange={(event) => setOpeningBalance(event.target.value)}
                  placeholder="0.00"
                  inputMode="decimal"
                />
                <AmountWordsHint value={openingBalance} currency={data.settings.defaultCurrency} />
              </Field>
              <Field label="طبيعة الرصيد">
                <select
                  className="form-input"
                  value={openingDirection}
                  onChange={(event) => setOpeningDirection(event.target.value as 'receivable' | 'payable')}
                >
                  <option value="receivable">مستحق لي</option>
                  <option value="payable">مستحق عليّ</option>
                </select>
              </Field>
            </div>
          )}

          <div className="form-grid-two">
            <Field label="صورة اختيارية">
              <input
                className="form-input file-input"
                type="file"
                accept="image/*"
                onChange={(event) => void handleAvatarSelect(event.target.files?.[0])}
              />
            </Field>
            <div className="settings-choice-row" style={{ borderTop: 0, padding: '8px 0' }}>
              <div>
                <strong>تثبيت في المفضلة</strong>
                <small>يظهر في أعلى القائمة والاقتراحات.</small>
              </div>
              <label className="switch-control">
                <input type="checkbox" checked={pinned} onChange={(event) => setPinned(event.target.checked)} />
                <span className="switch-track" />
              </label>
            </div>
          </div>

          {avatarDataUrl && (
            <div className="attachment-chip">
              <UserRound size={15} />
              <span>تم اختيار صورة للحساب</span>
              <button type="button" onClick={() => setAvatarDataUrl(undefined)}>إزالة الصورة</button>
            </div>
          )}

          <Field label="ملاحظات">
            <textarea
              className="form-input form-textarea"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="معلومات إضافية تساعدك على التمييز والتذكر"
              rows={3}
              maxLength={500}
            />
          </Field>

          {error && <div className="form-error" role="alert">{error}</div>}
          {exactMatchExists && !confirmDuplicate && (
            <p className="field-hint">تلميح: يوجد سجل يطابق هذا الاسم؛ أضف رقم الهاتف أو الرمز للتمييز إذا كان شخصاً آخر.</p>
          )}
          <div className="modal-actions">
            <Button variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'إضافة الحساب'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!detailPerson}
        onClose={() => { setDetailPerson(null); setError('') }}
        title={detailPerson ? `كشف حساب ${detailPerson.name}` : 'كشف الحساب'}
        wide
      >
        {detailPerson && (
          <>
            {error && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
            <PersonStatement
              data={data}
              person={data.people.find((p) => p.id === detailPerson.id) ?? detailPerson}
              openingBalance={openBalance(detailPerson)}
              onAddDebt={() => {
                onCreateDebt(detailPerson)
                setDetailPerson(null)
              }}
              onCreateExpense={() => {
                onCreateExpense(detailPerson)
                setDetailPerson(null)
              }}
              onEditTransaction={onEditTransaction}
              onRequestDeleteTransaction={(transaction) => {
                setDeleteTransactionError('')
                setDeleteTransactionTarget(transaction)
              }}
              onEdit={() => {
                setDetailPerson(null)
                openEdit(detailPerson)
              }}
              onToggleArchive={() => void toggleArchive(detailPerson)}
              onDelete={async () => {
                const hasHistory =
                  data.debts.some((debt) => debt.personId === detailPerson.id) ||
                  data.transactions.some((transaction) => transaction.personId === detailPerson.id) ||
                  data.invoices.some((invoice) => invoice.customerPersonId === detailPerson.id)
                if (hasHistory) {
                  setError('لا يمكن حذف حساب مرتبط بحركات مالية أو فواتير. يمكنك أرشفته بدلاً من الحذف.')
                  return
                }
                await onDeletePerson(detailPerson.id)
                setError('')
                setDetailPerson(null)
              }}
            />
          </>
        )}
      </Modal>

      <Modal open={!!deleteTransactionTarget} onClose={() => setDeleteTransactionTarget(null)} title="حذف حركة الشخص">
        {deleteTransactionTarget && (
          <div className="form-stack">
            <p className="confirm-copy">
              سيُحذف السجل <strong>{deleteTransactionTarget.description || deleteTransactionTarget.category || 'المصروف'}</strong> بتاريخ{' '}
              {formatDate(deleteTransactionTarget.date)} نهائياً ويُحدّث رصيد الحساب.
            </p>
            {deleteTransactionError && <div className="form-error" role="alert">{deleteTransactionError}</div>}
            <div className="modal-actions">
              <Button variant="outline" onClick={() => setDeleteTransactionTarget(null)}>إلغاء</Button>
              <Button variant="danger" onClick={() => void confirmDeleteTransaction()} disabled={saving}>
                {saving ? 'جارٍ الحذف...' : 'حذف السجل'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function PersonStatement({
  data,
  person,
  openingBalance,
  onAddDebt,
  onCreateExpense,
  onEditTransaction,
  onRequestDeleteTransaction,
  onEdit,
  onToggleArchive,
  onDelete,
}: {
  data: VaultData
  person: Person
  openingBalance: number
  onAddDebt: () => void
  onCreateExpense: () => void
  onEditTransaction: (transactionId: string) => void
  onRequestDeleteTransaction: (transaction: Transaction) => void
  onEdit: () => void
  onToggleArchive: () => void
  onDelete: () => void
}) {
  const availableCurrencies = Array.from(
    new Set([
      person.currency ?? data.settings.defaultCurrency,
      ...data.debts.filter((debt) => debt.personId === person.id).map((debt) => debt.currency ?? data.settings.defaultCurrency),
      ...data.transactions.filter((transaction) => transaction.personId === person.id).map((transaction) => transaction.currency ?? data.settings.defaultCurrency),
    ]),
  )
  const [selectedCurrency, setSelectedCurrency] = useState(person.currency ?? data.settings.defaultCurrency)
  useEffect(() => setSelectedCurrency(person.currency ?? data.settings.defaultCurrency), [person.id, person.currency, data.settings.defaultCurrency])
  const currency = availableCurrencies.includes(selectedCurrency)
    ? selectedCurrency
    : availableCurrencies[0] ?? data.settings.defaultCurrency
  const debts = data.debts
    .filter((debt) => debt.personId === person.id && (debt.currency ?? data.settings.defaultCurrency) === currency)
    .sort((a, b) => b.date.localeCompare(a.date))
  const transactions = data.transactions
    .filter((transaction) => transaction.personId === person.id && (transaction.currency ?? data.settings.defaultCurrency) === currency)
    .sort((a, b) => `${b.date}${b.time ?? ''}${b.createdAt}`.localeCompare(`${a.date}${a.time ?? ''}${a.createdAt}`))
  const balance = personBalance(data, person.id, currency)
  const currentOpeningBalance = currency === (person.currency ?? data.settings.defaultCurrency) ? openingBalance : 0
  const paid = debts.reduce(
    (sum, debt) => sum + debt.payments.filter((p) => !p.reversed).reduce((total, payment) => total + payment.amount, 0),
    0,
  )
  const allMovements: {
    date: string
    label: string
    amount: number
    id: string
    type: 'debt' | 'transaction' | 'payment'
    transaction?: Transaction
    time?: string
  }[] = [
    ...debts.map((debt) => ({
      date: debt.date,
      time: debt.time,
      label: debt.isOpeningBalance ? 'رصيد افتتاحي' : debt.direction === 'receivable' ? `دين على ${debt.personName}` : `دين لـ ${debt.personName}`,
      amount: debt.originalAmount,
      id: debt.id,
      type: 'debt' as const,
    })),
    ...transactions
      .filter((item) => !item.debtId)
      .map((item) => ({
        date: item.date,
        time: item.time,
        label: item.description || item.category || 'حركة مالية',
        amount: item.amount,
        id: item.id,
        type: 'transaction' as const,
        transaction: item,
      })),
    ...debts.flatMap((debt) =>
      debt.payments
        .filter((p) => !p.reversed)
        .map((payment) => ({
          date: payment.date,
          time: payment.time,
          label: `سداد · ${payment.note || 'دفعة'}`,
          amount: payment.amount,
          id: payment.id,
          type: 'payment' as const,
        })),
    ),
  ].sort((a, b) => `${b.date}${b.time ?? ''}`.localeCompare(`${a.date}${a.time ?? ''}`))

  return (
    <div className="statement-content">
      <div className="statement-profile">
        <span className="person-avatar person-avatar-large">
          {person.avatarDataUrl ? <img src={person.avatarDataUrl} alt="" /> : person.name.slice(0, 1)}
        </span>
        <div>
          <h3>{person.name}</h3>
          <div className="inline-meta">
            <span>{person.phone || 'لا يوجد رقم هاتف'}</span>
            {person.code && <span>الرمز: {person.code}</span>}
            {person.category && <span>التصنيف: {person.category}</span>}
            {person.address && <span>{person.address}</span>}
            {person.archived && <StatusBadge tone="neutral">مؤرشف</StatusBadge>}
          </div>
        </div>
        <div className="statement-actions">
          <Button size="sm" onClick={onCreateExpense}>
            <ArrowUpRight size={15} /> مصروف
          </Button>
          <Button variant="outline" size="sm" onClick={onAddDebt}>
            <Plus size={15} /> دين
          </Button>
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil size={14} /> تعديل
          </Button>
          <IconButton label={person.archived ? 'استعادة من الأرشيف' : 'أرشفة الشخص'} onClick={onToggleArchive}>
            {person.archived ? <RotateCcw size={16} /> : <Archive size={16} />}
          </IconButton>
          <IconButton label="حذف الحساب" onClick={onDelete}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      </div>

      {person.notes && <p className="statement-note">{person.notes}</p>}

      {availableCurrencies.length > 1 && (
        <div className="person-statement-currency">
          <Field label="عرض السجل بالعملة">
            <select className="form-input" value={currency} onChange={(event) => setSelectedCurrency(event.target.value)}>
              {availableCurrencies.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </Field>
        </div>
      )}

      <div className="statement-stats">
        <div>
          <span>الرصيد الافتتاحي</span>
          <strong>{formatMoney(Math.abs(currentOpeningBalance), currency, data.settings.numberFormat)}</strong>
          <small>{currentOpeningBalance < 0 ? 'مستحق له' : currentOpeningBalance > 0 ? 'مستحق لي' : '—'}</small>
        </div>
        <div>
          <span>إجمالي الديون المفتوحة</span>
          <strong>{formatMoney(debts.reduce((sum, debt) => sum + remainingDebt(debt), 0), currency, data.settings.numberFormat)}</strong>
          <small>{debts.length} سجل دين</small>
        </div>
        <div>
          <span>المدفوع</span>
          <strong>{formatMoney(paid, currency, data.settings.numberFormat)}</strong>
          <small>إجمالي التسديدات</small>
        </div>
        <div>
          <span>صافي الحساب</span>
          <strong className={balance < 0 ? 'text-amber' : 'text-green'}>{formatMoney(Math.abs(balance), currency, data.settings.numberFormat)}</strong>
          <small>{balance < 0 ? 'مستحق له' : balance > 0 ? 'مستحق لي' : 'متوازن'}</small>
        </div>
      </div>

      <Panel title="السجل الزمني" className="statement-ledger">
        {allMovements.length === 0 ? (
          <EmptyState title="لا توجد حركات مرتبطة" description="ستظهر الديون والمصروفات والحركات المالية الخاصة بهذا الشخص هنا." />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>التاريخ والوقت</th>
                  <th>البيان</th>
                  <th>المبلغ</th>
                  <th>النوع</th>
                  <th><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {allMovements.map((movement) => {
                  const transaction = movement.transaction
                  const canManage = Boolean(
                    transaction &&
                      ['income', 'expense', 'remittance-in', 'remittance-out', 'deposit', 'withdrawal', 'note', 'other'].includes(transaction.kind) &&
                      !transaction.debtId &&
                      !transaction.invoiceId &&
                      !transaction.transferId &&
                      !transaction.reversalOf &&
                      transaction.status !== 'reversed' &&
                      !data.transactions.some((item) => item.reversalOf === transaction.id),
                  )
                  const kindLabel =
                    movement.type === 'debt'
                      ? 'دين'
                      : movement.type === 'payment'
                      ? 'سداد'
                      : transaction?.kind === 'expense'
                      ? 'مصروف'
                      : transaction?.kind === 'income'
                      ? 'إيراد'
                      : 'حركة'
                  return (
                    <tr key={movement.id}>
                      <td>
                        {formatDate(
                          `${movement.date}T${movement.time ?? '12:00'}`,
                          { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
                          data.settings.dateFormat,
                        )}
                      </td>
                      <td><strong>{movement.label}</strong></td>
                      <td>{formatMoney(movement.amount, transaction?.currency ?? currency, data.settings.numberFormat)}</td>
                      <td>
                        <StatusBadge tone={kindLabel === 'مصروف' ? 'warning' : 'neutral'}>{kindLabel}</StatusBadge>
                      </td>
                      <td>
                        <div className="table-actions">
                          {canManage && transaction && (
                            <>
                              <IconButton label="تعديل سجل الشخص" onClick={() => onEditTransaction(transaction.id)}>
                                <Pencil size={15} />
                              </IconButton>
                              <IconButton label="حذف سجل الشخص" onClick={() => onRequestDeleteTransaction(transaction)}>
                                <Trash2 size={15} />
                              </IconButton>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {transactions.length > 0 && (
        <p className="statement-footnote">
          تتضمن الحركات المرتبطة {transactions.length} حركة مالية. يتم احتساب رصيد الشخص من الديون وأرصدته الافتتاحية فقط.
        </p>
      )}
    </div>
  )
}
