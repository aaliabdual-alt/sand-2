'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Pin, UserPlus, UserRound, X } from 'lucide-react'
import type { Person, VaultData } from '@/lib/sind/types'
import { formatMoney, personBalance, rankPeopleSuggestions } from '@/lib/sind/calculations'
import { StatusBadge } from './ui'

export function PersonPicker({
  data,
  value,
  selectedPersonId,
  onChange,
  placeholder = 'اكتب الاسم أو الهاتف أو الرمز...',
  required = false,
  allowCreateHint = true,
  excludePersonId,
}: {
  data: VaultData
  value: string
  selectedPersonId?: string
  onChange: (next: { name: string; personId?: string; person?: Person }) => void
  placeholder?: string
  required?: boolean
  allowCreateHint?: boolean
  excludePersonId?: string
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const pool = useMemo(
    () => (excludePersonId ? data.people.filter((p) => p.id !== excludePersonId) : data.people),
    [data.people, excludePersonId],
  )

  const suggestions = useMemo(
    () => rankPeopleSuggestions(pool, value, { limit: 8 }),
    [pool, value],
  )

  const selectedPerson = useMemo(
    () => (selectedPersonId ? pool.find((p) => p.id === selectedPersonId) : undefined),
    [pool, selectedPersonId],
  )

  const hasExactMatch = suggestions.some((item) => item.matchKind === 'exact')

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  return (
    <div className="person-picker" ref={containerRef}>
      <div className="person-picker-input-wrap">
        <input
          className="form-input"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            onChange({ name: event.target.value, personId: undefined })
            setOpen(true)
          }}
          placeholder={placeholder}
          required={required}
          maxLength={80}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
        />
        {selectedPerson ? (
          <span className="person-picker-selected-tag" title="مرتبط بحساب مسجل">
            <Check size={13} />
            <span>حساب مرتبط</span>
            <button
              type="button"
              aria-label="فك ارتباط الشخص"
              onClick={() => onChange({ name: value, personId: undefined })}
            >
              <X size={12} />
            </button>
          </span>
        ) : null}
      </div>

      {open && (suggestions.length > 0 || (allowCreateHint && value.trim().length > 0)) && (
        <div className="person-picker-menu" role="listbox" aria-label="اقتراحات الأشخاص">
          {suggestions.length > 0 && (
            <div className="person-picker-section-title">
              <span>{value.trim() ? 'نتائج مطابقة من السجل' : 'الأشخاص الأكثر استخداماً'}</span>
              <small>{suggestions.length}</small>
            </div>
          )}

          {suggestions.map(({ person, matchKind }) => {
            const currency = person.currency ?? data.settings.defaultCurrency
            const balance = personBalance(data, person.id, currency)
            const isSelected = selectedPersonId === person.id
            return (
              <button
                type="button"
                key={person.id}
                role="option"
                aria-selected={isSelected}
                className={`person-picker-option ${isSelected ? 'person-picker-option-active' : ''}`}
                onClick={() => {
                  onChange({ name: person.name, personId: person.id, person })
                  setOpen(false)
                }}
              >
                <span className="person-picker-avatar">
                  {person.avatarDataUrl ? (
                    <img src={person.avatarDataUrl} alt="" />
                  ) : (
                    person.name.slice(0, 1) || <UserRound size={14} />
                  )}
                </span>
                <span className="person-picker-copy">
                  <span className="person-picker-title-line">
                    <strong>{person.name}</strong>
                    {person.pinned && <Pin size={12} className="text-amber" aria-label="مثبت" />}
                    {value.trim().length > 0 && (
                      <StatusBadge tone={matchKind === 'exact' ? 'success' : matchKind === 'prefix' ? 'info' : 'neutral'}>
                        {matchKind === 'exact' ? 'تطابق تام' : matchKind === 'prefix' ? 'بداية الاسم' : 'تشابه جزئي'}
                      </StatusBadge>
                    )}
                  </span>
                  <small>
                    {[person.phone || 'دون هاتف', person.code, person.category].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span className={`person-picker-balance ${balance < 0 ? 'text-amber' : balance > 0 ? 'text-green' : 'text-muted'}`}>
                  {balance === 0 ? 'متوازن' : formatMoney(Math.abs(balance), currency, data.settings.numberFormat)}
                </span>
              </button>
            )
          })}

          {allowCreateHint && value.trim().length >= 2 && !selectedPersonId && (
            <button
              type="button"
              className="person-picker-create"
              onClick={() => {
                onChange({ name: value.trim(), personId: undefined })
                setOpen(false)
              }}
            >
              <UserPlus size={15} />
              <span>
                {hasExactMatch
                  ? `متابعة باسم جديد مستقل: «${value.trim()}»`
                  : `إنشاء حساب شخص جديد باسم «${value.trim()}»`}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
