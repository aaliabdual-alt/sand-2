import {
  base64ToBytes,
  bytesToBase64,
  decryptJson,
  decryptText,
  deriveEncryptionKey,
  encryptJson,
  encryptText,
  hashPin,
  makeUsernameTag,
  randomBytes,
  sha256Hex,
} from './crypto'
import {
  clearRememberedSession,
  createBusinessAccountRecords,
  findAccountById,
  findAccountByUsernameTag,
  getInstallSecret,
  readEncryptedBusinessVault,
  readEncryptedVault,
  readRememberedSession,
  updateBusinessAccountAndVault,
  writeBusinessVault,
} from './database'
import {
  createEmptyBusinessVault,
  isBusinessVaultData,
  normalizeBusinessVaultData,
  type BusinessAccountSession,
  type BusinessBackupPayload,
  type BusinessVaultData,
  type BusinessWizardInput,
} from './business-types'
import {
  isVaultData,
  migrateVaultData,
  normalizeUsername,
  type AccountRecord,
  type AccountSession,
  type AccountType,
  type BackupPayload,
  type EncryptedVaultRecord,
  type PersistedVaultData,
} from './types'

const BUSINESS_ACCOUNT_PROOF = 'sind-business-account-v1'
const PERSONAL_ACCOUNT_PROOF = 'sind-local-account-v1'
const BACKUP_FORMAT = 'sind-backup-encrypted'
const MAX_BACKUP_BYTES = 100 * 1024 * 1024

export type AnyAccountSession = AccountSession | BusinessAccountSession
export type AnyBackupPayload = BackupPayload | BusinessBackupPayload

export function isBusinessSession(session: AnyAccountSession | null | undefined): session is BusinessAccountSession {
  return Boolean(session && session.accountType === 'business')
}

export function isBusinessBackupPayload(payload: AnyBackupPayload): payload is BusinessBackupPayload {
  return payload.version === 2
}

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = randomBytes(16)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function businessProof(accountId: string) {
  return JSON.stringify({ purpose: BUSINESS_ACCOUNT_PROOF, accountId })
}

function isBusinessProof(value: unknown, accountId: string) {
  if (!value || typeof value !== 'object') return false
  const proof = value as { purpose?: string; accountId?: string }
  return proof.purpose === BUSINESS_ACCOUNT_PROOF && proof.accountId === accountId
}

function isPersonalProof(value: unknown, accountId: string) {
  if (!value || typeof value !== 'object') return false
  const proof = value as { purpose?: string; accountId?: string }
  return proof.purpose === PERSONAL_ACCOUNT_PROOF && proof.accountId === accountId
}

function createVaultRecord(accountId: string, encrypted: { iv: string; ciphertext: string }): EncryptedVaultRecord {
  return { accountId, ...encrypted, updatedAt: new Date().toISOString() }
}

function validateBusinessCredentials(facilityName: string, username: string, password: string) {
  if (facilityName.trim().length < 2 || facilityName.trim().length > 80) {
    throw new Error('اكتب اسم المنشأة من حرفين إلى 80 حرفاً.')
  }
  const normalizedUsername = normalizeUsername(username)
  if (!/^[\p{L}\p{N}._-]{3,32}$/u.test(normalizedUsername)) {
    throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً أو رقماً، ويمكن استخدام النقطة والشرطة.')
  }
  if (password.length < 8) throw new Error('كلمة المرور يجب ألا تقل عن 8 أحرف.')
  return normalizedUsername
}

export async function createBusinessAccount(input: BusinessWizardInput): Promise<BusinessAccountSession> {
  const normalizedUsername = validateBusinessCredentials(input.facilityName, input.username, input.password)
  const installSecret = await getInstallSecret()
  const usernameTag = await makeUsernameTag(normalizedUsername, installSecret)
  if (await findAccountByUsernameTag(usernameTag)) {
    throw new Error('اسم المستخدم مستخدم بالفعل على هذا الجهاز (شخصي أو تجاري). اختر اسماً آخر.')
  }

  let pinCredentials: { hash: string; salt: string } | undefined
  if (input.pin && input.pin.trim()) {
    const cleanPin = input.pin.trim()
    if (!/^\d{4,6}$/.test(cleanPin)) throw new Error('رمز الحماية السريع (PIN) يجب أن يتكون من 4 إلى 6 أرقام.')
    pinCredentials = await hashPin(cleanPin)
  }

  const id = createId()
  const now = new Date().toISOString()
  const salt = randomBytes(16)
  const key = await deriveEncryptionKey(input.password, salt)
  const encryptedProof = await encryptText(key, businessProof(id))
  const data = createEmptyBusinessVault(input, normalizedUsername, pinCredentials)
  const account: AccountRecord = {
    id,
    usernameTag,
    accountType: 'business',
    displayLabel: data.profile.facilityName,
    salt: bytesToBase64(salt),
    verifierIv: encryptedProof.iv,
    verifierCiphertext: encryptedProof.ciphertext,
    createdAt: now,
    updatedAt: now,
  }
  const encryptedData = await encryptJson(key, data)
  await createBusinessAccountRecords(account, createVaultRecord(id, encryptedData))
  return {
    accountId: id,
    accountType: 'business',
    displayName: data.profile.facilityName,
    username: normalizedUsername,
    key,
    account,
    data,
  }
}

export async function signInBusinessAccount(username: string, password: string): Promise<BusinessAccountSession> {
  const normalizedUsername = normalizeUsername(username)
  if (!normalizedUsername || !password) throw new Error('أدخل اسم المستخدم وكلمة المرور.')
  const installSecret = await getInstallSecret()
  const usernameTag = await makeUsernameTag(normalizedUsername, installSecret)
  const account = await findAccountByUsernameTag(usernameTag)
  if (!account) throw new Error('اسم المستخدم أو كلمة المرور غير صحيح.')
  if (account.accountType !== 'business') {
    throw new Error('هذا اسم مستخدم لحساب شخصي؛ اختر «شخصي» لتسجيل الدخول إليه.')
  }

  let key: CryptoKey
  let data: BusinessVaultData
  try {
    key = await deriveEncryptionKey(password, base64ToBytes(account.salt))
    const proof = JSON.parse(await decryptText(key, account.verifierIv, account.verifierCiphertext))
    if (!isBusinessProof(proof, account.id)) throw new Error('invalid proof')
    const vault = await readEncryptedBusinessVault(account.id)
    if (!vault) throw new Error('missing business vault')
    const storedData = await decryptJson<unknown>(key, vault.iv, vault.ciphertext)
    if (!isBusinessVaultData(storedData)) throw new Error('invalid business vault')
    data = normalizeBusinessVaultData(storedData)
  } catch {
    throw new Error('اسم المستخدم أو كلمة المرور غير صحيح، أو تعذّر فك بيانات النشاط التجاري.')
  }

  return {
    accountId: account.id,
    accountType: 'business',
    displayName: data.profile.facilityName,
    username: data.profile.username,
    key,
    account,
    data,
  }
}

export async function signInAnyAccount(
  username: string,
  password: string,
  expectedType?: AccountType,
): Promise<AnyAccountSession> {
  const normalizedUsername = normalizeUsername(username)
  if (!normalizedUsername || !password) throw new Error('أدخل اسم المستخدم وكلمة المرور.')
  const installSecret = await getInstallSecret()
  const usernameTag = await makeUsernameTag(normalizedUsername, installSecret)
  const account = await findAccountByUsernameTag(usernameTag)
  if (!account) throw new Error('اسم المستخدم أو كلمة المرور غير صحيح.')

  const resolvedType: AccountType = account.accountType === 'business' ? 'business' : 'personal'
  if (expectedType && resolvedType !== expectedType) {
    throw new Error(
      resolvedType === 'business'
        ? 'هذا حساب تجاري؛ اختر «تجاري» لفتحه.'
        : 'هذا حساب شخصي؛ اختر «شخصي» لفتحه.',
    )
  }

  if (resolvedType === 'business') {
    return signInBusinessAccount(username, password)
  }

  try {
    const key = await deriveEncryptionKey(password, base64ToBytes(account.salt))
    const proof = JSON.parse(await decryptText(key, account.verifierIv, account.verifierCiphertext))
    if (!isPersonalProof(proof, account.id)) throw new Error('invalid proof')
    const vault = await readEncryptedVault(account.id)
    if (!vault) throw new Error('missing vault')
    const storedData = await decryptJson<unknown>(key, vault.iv, vault.ciphertext)
    if (!isVaultData(storedData)) throw new Error('invalid vault')
    const data = migrateVaultData(storedData)
    return {
      accountId: account.id,
      accountType: 'personal',
      displayName: data.profile.displayName,
      username: data.profile.username,
      key,
      account,
      data,
    }
  } catch {
    throw new Error('اسم المستخدم أو كلمة المرور غير صحيح، أو تعذّر فك بيانات الحساب.')
  }
}

export async function restoreAnyRememberedSession(): Promise<AnyAccountSession | null> {
  let remembered
  try {
    remembered = await readRememberedSession()
  } catch {
    return null
  }
  if (!remembered?.accountId || !remembered.key) return null

  try {
    const account = await findAccountById(remembered.accountId)
    if (!account) throw new Error('missing account')
    if (account.accountType === 'business') {
      const vault = await readEncryptedBusinessVault(remembered.accountId)
      if (!vault) throw new Error('missing business vault')
      const storedData = await decryptJson<unknown>(remembered.key, vault.iv, vault.ciphertext)
      if (!isBusinessVaultData(storedData)) throw new Error('invalid business vault')
      const data = normalizeBusinessVaultData(storedData)
      return {
        accountId: account.id,
        accountType: 'business',
        displayName: data.profile.facilityName,
        username: data.profile.username,
        key: remembered.key,
        account,
        data,
      }
    }

    const vault = await readEncryptedVault(remembered.accountId)
    if (!vault) throw new Error('missing vault')
    const storedData = await decryptJson<unknown>(remembered.key, vault.iv, vault.ciphertext)
    if (!isVaultData(storedData)) throw new Error('invalid vault')
    const data = migrateVaultData(storedData)
    return {
      accountId: account.id,
      accountType: 'personal',
      displayName: data.profile.displayName,
      username: data.profile.username,
      key: remembered.key,
      account,
      data,
    }
  } catch {
    await clearRememberedSession().catch(() => undefined)
    return null
  }
}

export async function persistBusinessVault(accountId: string, key: CryptoKey, data: BusinessVaultData) {
  const nextData: BusinessVaultData = { ...data, updatedAt: new Date().toISOString() }
  const encrypted = await encryptJson(key, nextData)
  await writeBusinessVault(createVaultRecord(accountId, encrypted))
}

export async function changeBusinessAccountPassword(
  session: BusinessAccountSession,
  currentPassword: string,
  newPassword: string,
): Promise<BusinessAccountSession> {
  if (newPassword.length < 8) throw new Error('كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف.')
  try {
    const currentKey = await deriveEncryptionKey(currentPassword, base64ToBytes(session.account.salt))
    const proof = JSON.parse(await decryptText(currentKey, session.account.verifierIv, session.account.verifierCiphertext))
    if (!isBusinessProof(proof, session.accountId)) throw new Error('invalid proof')
  } catch {
    throw new Error('كلمة المرور الحالية غير صحيحة.')
  }
  const salt = randomBytes(16)
  const key = await deriveEncryptionKey(newPassword, salt)
  const encryptedProof = await encryptText(key, businessProof(session.accountId))
  const encryptedData = await encryptJson(key, session.data)
  const account: AccountRecord = {
    ...session.account,
    accountType: 'business',
    displayLabel: session.data.profile.facilityName,
    salt: bytesToBase64(salt),
    verifierIv: encryptedProof.iv,
    verifierCiphertext: encryptedProof.ciphertext,
    updatedAt: new Date().toISOString(),
  }
  await updateBusinessAccountAndVault(account, createVaultRecord(session.accountId, encryptedData))
  return { ...session, key, account }
}

export async function createBusinessBackupFile(session: BusinessAccountSession, backupPassword: string): Promise<Blob> {
  if (backupPassword.length < 8) throw new Error('كلمة مرور النسخة يجب ألا تقل عن 8 أحرف.')
  const salt = randomBytes(16)
  const key = await deriveEncryptionKey(backupPassword, salt)
  const integrityHash = await sha256Hex(JSON.stringify(session.data))
  const { usernameTag: _tag, ...safeAccount } = session.account
  const payload: BusinessBackupPayload = {
    format: 'sand-backup',
    version: 2,
    accountType: 'business',
    createdAt: new Date().toISOString(),
    username: session.username,
    displayName: session.displayName,
    integrityHash,
    account: { ...safeAccount, accountType: 'business', displayLabel: session.displayName },
    data: session.data,
  }
  const encrypted = await encryptJson(key, payload)
  const envelope = {
    format: BACKUP_FORMAT,
    version: 1,
    salt: bytesToBase64(salt),
    ...encrypted,
  }
  return new Blob([JSON.stringify(envelope)], { type: 'application/vnd.sind.backup+json' })
}

export async function readBusinessBackupFile(file: File, backupPassword: string): Promise<BusinessBackupPayload> {
  const payload = await readAnyBackupFile(file, backupPassword)
  if (!isBusinessBackupPayload(payload)) {
    throw new Error('هذه نسخة احتياطية لحساب شخصي؛ يُمنع استعادتها داخل حساب تجاري.')
  }
  return payload
}

export async function readAnyBackupFile(file: File, backupPassword: string): Promise<AnyBackupPayload> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error('حجم النسخة يتجاوز الحد المسموح (100 ميجابايت).')
  if (file.size === 0) throw new Error('ملف النسخة الاحتياطية فارغ.')
  let envelope: { format?: string; version?: number; salt?: string; iv?: string; ciphertext?: string }
  try {
    envelope = JSON.parse(await file.text())
  } catch {
    throw new Error('الملف ليس نسخة احتياطية صالحة من سند.')
  }
  if (envelope.format !== BACKUP_FORMAT || envelope.version !== 1 || !envelope.salt || !envelope.iv || !envelope.ciphertext) {
    throw new Error('صيغة النسخة غير معروفة أو غير مدعومة.')
  }
  let decrypted: unknown
  try {
    const key = await deriveEncryptionKey(backupPassword, base64ToBytes(envelope.salt))
    decrypted = await decryptJson<unknown>(key, envelope.iv, envelope.ciphertext)
  } catch {
    throw new Error('كلمة مرور النسخة غير صحيحة أو أن الملف تالف.')
  }
  if (!decrypted || typeof decrypted !== 'object') throw new Error('محتوى النسخة غير صالح.')
  const raw = decrypted as {
    format?: string
    version?: number
    accountType?: string
    createdAt?: string
    username?: string
    displayName?: string
    integrityHash?: string
    account?: Omit<AccountRecord, 'usernameTag'>
    data?: unknown
  }
  if (raw.format !== 'sand-backup' || !raw.account || typeof raw.account.id !== 'string' || typeof raw.username !== 'string') {
    throw new Error('بنية النسخة الاحتياطية غير مكتملة.')
  }

  if (raw.accountType === 'business' || raw.version === 2) {
    if (!isBusinessVaultData(raw.data)) throw new Error('بيانات النشاط التجاري في النسخة غير مكتملة.')
    if (raw.integrityHash) {
      const computedHash = await sha256Hex(JSON.stringify(raw.data))
      if (computedHash !== raw.integrityHash) {
        throw new Error('تعذر التحقق من سلامة النسخة التجارية (الملف معدّل أو تالف).')
      }
    }
    return {
      format: 'sand-backup',
      version: 2,
      accountType: 'business',
      createdAt: raw.createdAt || new Date().toISOString(),
      username: raw.username,
      displayName: raw.displayName || raw.data.profile.facilityName,
      integrityHash: raw.integrityHash,
      account: raw.account,
      data: normalizeBusinessVaultData(raw.data),
    }
  }

  if (raw.version === 1 && isVaultData(raw.data)) {
    if (raw.integrityHash) {
      const computedHash = await sha256Hex(JSON.stringify(raw.data))
      if (computedHash !== raw.integrityHash) {
        throw new Error('تعذر التحقق من سلامة النسخة الشخصية (الملف معدّل أو تالف).')
      }
    }
    return {
      format: 'sand-backup',
      version: 1,
      accountType: 'personal',
      createdAt: raw.createdAt || new Date().toISOString(),
      username: raw.username,
      displayName: raw.displayName || raw.data.profile.displayName,
      integrityHash: raw.integrityHash,
      account: raw.account,
      data: migrateVaultData(raw.data as PersistedVaultData),
    }
  }

  throw new Error('نوع النسخة الاحتياطية غير مدعوم.')
}

export async function restoreBusinessBackupAsAccount(
  payload: BusinessBackupPayload,
  accountPassword: string,
): Promise<BusinessAccountSession> {
  const installSecret = await getInstallSecret()
  const username = normalizeUsername(payload.username)
  const usernameTag = await makeUsernameTag(username, installSecret)
  if (await findAccountByUsernameTag(usernameTag)) {
    throw new Error('يوجد حساب بهذا الاسم على الجهاز. سجّل الدخول إليه لاستعادة بياناته.')
  }
  if (await findAccountById(payload.account.id)) {
    throw new Error('يتعارض معرّف هذا الحساب مع حساب محلي آخر. لم يتم الاستيراد.')
  }

  let key: CryptoKey
  try {
    key = await deriveEncryptionKey(accountPassword, base64ToBytes(payload.account.salt))
    const proof = JSON.parse(await decryptText(key, payload.account.verifierIv, payload.account.verifierCiphertext))
    if (!isBusinessProof(proof, payload.account.id)) throw new Error('invalid proof')
  } catch {
    throw new Error('كلمة مرور الحساب التجاري غير صحيحة.')
  }
  const normalizedData = normalizeBusinessVaultData(payload.data)
  const account: AccountRecord = {
    ...payload.account,
    accountType: 'business',
    displayLabel: normalizedData.profile.facilityName,
    usernameTag,
    updatedAt: new Date().toISOString(),
  }
  const encryptedData = await encryptJson(key, normalizedData)
  await createBusinessAccountRecords(account, createVaultRecord(account.id, encryptedData))
  return {
    accountId: account.id,
    accountType: 'business',
    displayName: normalizedData.profile.facilityName,
    username,
    key,
    account,
    data: normalizedData,
  }
}

export async function restoreBusinessBackupIntoSession(
  payload: AnyBackupPayload,
  session: BusinessAccountSession,
): Promise<BusinessAccountSession> {
  if (!isBusinessBackupPayload(payload)) {
    throw new Error('لا يمكن استعادة نسخة حساب شخصي فوق حساب تجاري.')
  }
  if (payload.account.id !== session.accountId || normalizeUsername(payload.username) !== session.username) {
    throw new Error('هذه النسخة لا تخص الحساب التجاري المفتوح حالياً.')
  }
  const nextData = normalizeBusinessVaultData(payload.data)
  await persistBusinessVault(session.accountId, session.key, nextData)
  return {
    ...session,
    data: nextData,
    displayName: nextData.profile.facilityName,
    username: nextData.profile.username,
  }
}
