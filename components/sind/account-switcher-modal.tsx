'use client'

import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
  LockKeyhole,
  LogOut,
  Plus,
  Store,
  UserRound,
} from 'lucide-react'
import { createLocalAccount } from '@/lib/sind/accounts'
import { signInAnyAccount, type AnyAccountSession } from '@/lib/sind/business-accounts'
import { listLocalAccounts } from '@/lib/sind/database'
import { formatDate } from '@/lib/sind/calculations'
import type { AccountRecord, AccountType } from '@/lib/sind/types'
import { Button, Field, Modal } from './ui'

type SwitcherTab = 'manage' | 'switch-personal' | 'switch-business' | 'create-personal' | 'add-choice'

export function AccountSwitcherModal({
  open,
  currentAccountId,
  currentAccountType,
  initialTab = 'manage',
  onClose,
  onSwitchAuthenticated,
  onLaunchBusinessWizard,
  onLockCurrent,
}: {
  open: boolean
  currentAccountId: string
  currentAccountType: AccountType
  initialTab?: Exclude<SwitcherTab, 'add-choice'>
  onClose: () => void
  onSwitchAuthenticated: (session: AnyAccountSession) => void | Promise<void>
  onLaunchBusinessWizard: () => void
  onLockCurrent: () => void | Promise<void>
}) {
  const [tab, setTab] = useState<SwitcherTab>(initialTab)
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    setError('')
    setUsername('')
    setPassword('')
    setConfirmPassword('')
    setDisplayName('')
    setLoading(true)
    void listLocalAccounts()
      .then((list) => setAccounts(list))
      .catch(() => setAccounts([]))
      .finally(() => setLoading(false))
  }, [open, initialTab])

  const sortedAccounts = [...accounts].sort((a, b) => {
    if (a.id === currentAccountId) return -1
    if (b.id === currentAccountId) return 1
    return 0
  })

  async function handleUnlockSubmit(event: FormEvent<HTMLFormElement>, targetType: AccountType) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const nextSession = await signInAnyAccount(username, password, targetType)
      onClose()
      await onSwitchAuthenticated(nextSession)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر فتح الحساب.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCreatePersonalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('يجب أن تكون كلمة المرور 8 أحرف على الأقل.')
      return
    }
    if (password !== confirmPassword) {
      setError('تأكيد كلمة المرور غير متطابق.')
      return
    }
    setBusy(true)
    try {
      const nextSession = await createLocalAccount(displayName, username, password)
      onClose()
      await onSwitchAuthenticated(nextSession)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'تعذر إنشاء الحساب الشخصي.')
    } finally {
      setBusy(false)
    }
  }

  const modalTitle =
    tab === 'manage'
      ? 'حساباتي'
      : tab === 'add-choice'
        ? 'إضافة حساب جديد'
        : tab === 'create-personal'
          ? 'إنشاء حساب شخصي'
          : tab === 'switch-business'
            ? 'الانتقال إلى حساب تجاري'
            : 'الانتقال إلى حساب شخصي'

  return (
    <Modal open={open} onClose={onClose} title={modalTitle}>
      <div className="form-stack gap-3">
        {tab !== 'manage' && (
          <button
            type="button"
            onClick={() => { setTab('manage'); setError('') }}
            className="self-start inline-flex items-center gap-1.5 text-xs font-extrabold cursor-pointer bg-transparent border-0 p-0"
            style={{ color: 'var(--color-brand)' }}
          >
            <ArrowRight size={15} /> العودة إلى حساباتي
          </button>
        )}

        {/* MAIN VIEW — matches IMG-20261228-WA0013_c63a573c.webp */}
        {tab === 'manage' && (
          <div className="flex flex-col gap-3">
            {loading ? (
              <p className="text-sm text-center py-8 m-0" style={{ color: 'var(--muted)' }}>
                جارٍ قراءة سجل الحسابات...
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {sortedAccounts.map((acc) => {
                  const isActive = acc.id === currentAccountId
                  const isBiz = (acc.accountType ?? 'personal') === 'business'
                  const label = acc.displayLabel || (isBiz ? 'منشأتي التجارية' : 'حسابي الشخصي')
                  return (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition-colors"
                      style={{
                        background: 'var(--surface)',
                        borderColor: isActive ? 'var(--color-brand)' : 'var(--border)',
                        borderWidth: isActive ? 2 : 1,
                        boxShadow: '0 3px 12px rgba(15, 23, 42, .035)',
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl"
                          style={{
                            background: isActive ? 'var(--color-brand-soft)' : 'var(--surface-soft)',
                            color: isActive ? 'var(--color-brand)' : 'var(--muted)',
                          }}
                        >
                          {isBiz ? <Store size={24} /> : <UserRound size={24} />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong className="text-sm sm:text-base font-black truncate" style={{ color: 'var(--ink)' }}>
                              {label}
                            </strong>
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                              style={{ background: 'var(--surface-soft)', color: 'var(--muted)' }}
                            >
                              {isBiz ? 'تجاري' : 'شخصي'}
                            </span>
                            {isActive && (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                                style={{ background: 'var(--color-brand)', color: '#ffffff' }}
                              >
                                الحالي
                              </span>
                            )}
                          </div>
                          <span className="block text-[11px] tabular-nums mt-0.5" style={{ color: 'var(--muted)' }}>
                            خزنة مشفّرة · {formatDate(acc.createdAt)}
                          </span>
                        </div>
                      </div>

                      {isActive ? (
                        <span
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-full"
                          style={{ background: 'var(--color-brand)', color: '#ffffff' }}
                          aria-label="الحساب الحالي"
                        >
                          <Check size={15} strokeWidth={3} />
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setError('')
                            setUsername('')
                            setPassword('')
                            setTab(isBiz ? 'switch-business' : 'switch-personal')
                          }}
                          className="shrink-0 rounded-full border px-4 py-1.5 text-xs font-extrabold cursor-pointer transition-colors"
                          style={{
                            borderColor: 'var(--color-brand)',
                            background: 'var(--surface)',
                            color: 'var(--color-brand)',
                          }}
                        >
                          تبديل
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* Dashed + Add New Account button */}
            <button
              type="button"
              onClick={() => setTab('add-choice')}
              className="flex w-full min-h-[54px] items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-sm font-extrabold cursor-pointer transition-colors"
              style={{
                borderColor: 'var(--color-brand)',
                background: 'color-mix(in srgb, var(--color-brand) 4%, var(--surface))',
                color: 'var(--color-brand)',
              }}
            >
              <Plus size={19} strokeWidth={2.5} />
              <span>إضافة حساب جديد</span>
            </button>

            {/* Quick actions card matching reference bottom section */}
            <div
              className="overflow-hidden rounded-2xl border divide-y"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--border)',
                boxShadow: '0 3px 12px rgba(15, 23, 42, .035)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  onClose()
                  void onLockCurrent()
                }}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-right cursor-pointer bg-transparent border-0"
              >
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                  style={{ background: 'var(--surface-soft)', color: 'var(--ink)' }}
                >
                  <LockKeyhole size={18} />
                </span>
                <span className="flex-1 text-sm font-extrabold" style={{ color: 'var(--ink)' }}>
                  قفل الحساب الحالي
                </span>
                <ChevronLeft size={18} style={{ color: 'var(--muted)' }} />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose()
                  void onLockCurrent()
                }}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-right cursor-pointer bg-transparent border-0"
              >
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
                  style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
                >
                  <LogOut size={18} />
                </span>
                <span className="flex-1 text-sm font-extrabold" style={{ color: 'var(--color-brand)' }}>
                  تسجيل الخروج
                </span>
                <ChevronLeft size={18} style={{ color: 'var(--muted)' }} />
              </button>
            </div>
            <p className="m-0 text-center text-[11px]" style={{ color: 'var(--muted)' }}>
              الحساب النشط: {currentAccountType === 'business' ? 'تجاري' : 'شخصي'} · كل خزنة مشفّرة ومستقلة تماماً.
            </p>
          </div>
        )}

        {/* ADD ACCOUNT TYPE CHOICE */}
        {tab === 'add-choice' && (
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => { setError(''); setTab('create-personal') }}
              className="flex w-full items-center gap-3 rounded-2xl border p-4 text-right cursor-pointer"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <span
                className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl"
                style={{ background: 'rgba(37, 99, 235, 0.12)', color: '#2563eb' }}
              >
                <UserRound size={24} />
              </span>
              <div className="flex-1 min-w-0">
                <strong className="block text-sm font-black">حساب شخصي جديد</strong>
                <span className="block text-xs" style={{ color: 'var(--muted)' }}>للمصاريف الشخصية والديون الخاصة بك</span>
              </div>
              <ChevronLeft size={18} style={{ color: 'var(--muted)' }} />
            </button>

            <button
              type="button"
              onClick={() => { onClose(); onLaunchBusinessWizard() }}
              className="flex w-full items-center gap-3 rounded-2xl border p-4 text-right cursor-pointer"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <span
                className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl"
                style={{ background: 'var(--color-brand-soft)', color: 'var(--color-brand)' }}
              >
                <Store size={24} />
              </span>
              <div className="flex-1 min-w-0">
                <strong className="block text-sm font-black">حساب تجاري جديد</strong>
                <span className="block text-xs" style={{ color: 'var(--muted)' }}>للمبيعات والمشتريات والمخازن والعملاء</span>
              </div>
              <ChevronLeft size={18} style={{ color: 'var(--muted)' }} />
            </button>
          </div>
        )}

        {/* SWITCH TO PERSONAL / BUSINESS */}
        {(tab === 'switch-personal' || tab === 'switch-business') && (
          <form
            className="form-stack"
            onSubmit={(event) => void handleUnlockSubmit(event, tab === 'switch-business' ? 'business' : 'personal')}
          >
            <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
              {tab === 'switch-business'
                ? 'أدخل بيانات النشاط التجاري لفتحه بخزنة معزولة ومستقلة.'
                : 'أدخل بيانات الحساب الشخصي للانتقال إليه بأمان.'}
            </p>
            <Field label="اسم المستخدم">
              <span className="input-wrap">
                {tab === 'switch-business' ? <Store size={17} /> : <UserRound size={17} />}
                <input
                  dir="auto"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="اسم المستخدم"
                  required
                />
              </span>
            </Field>
            <Field label="كلمة المرور">
              <span className="input-wrap">
                <LockKeyhole size={17} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="كلمة المرور"
                  required
                />
                <button
                  type="button"
                  className="input-action"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </Field>
            {error && <div className="form-error" role="alert">{error}</div>}
            <Button type="submit" disabled={busy} className="justify-center min-h-[46px] rounded-xl">
              {busy ? 'جارٍ الفتح...' : 'فتح الحساب'}
              {!busy && <ArrowLeft size={16} />}
            </Button>
          </form>
        )}

        {/* CREATE PERSONAL ACCOUNT */}
        {tab === 'create-personal' && (
          <form className="form-stack" onSubmit={(event) => void handleCreatePersonalSubmit(event)}>
            <Field label="الاسم الكامل">
              <input
                className="form-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="مثال: حساب المنزل"
                required
                minLength={2}
                maxLength={60}
              />
            </Field>
            <Field label="اسم المستخدم">
              <input
                className="form-input"
                dir="auto"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="اسم مستخدم فريد"
                required
                minLength={3}
                maxLength={32}
              />
            </Field>
            <div className="form-grid-two">
              <Field label="كلمة المرور">
                <input
                  className="form-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="8 أحرف على الأقل"
                  required
                  minLength={8}
                />
              </Field>
              <Field label="تأكيد كلمة المرور">
                <input
                  className="form-input"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور"
                  required
                  minLength={8}
                />
              </Field>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <Button type="submit" disabled={busy} className="justify-center min-h-[46px] rounded-xl">
              <Plus size={16} /> {busy ? 'جارٍ الإنشاء...' : 'إنشاء الحساب الشخصي'}
            </Button>
          </form>
        )}
      </div>
    </Modal>
  )
}
