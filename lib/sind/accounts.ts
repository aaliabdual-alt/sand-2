import {
  decryptJson,
  decryptText,
  deriveEncryptionKey,
  encryptJson,
  encryptText,
  makeUsernameTag,
  randomBytes,
  bytesToBase64,
  base64ToBytes,
  sha256Hex,
} from './crypto'
import {
  clearRememberedSession,
  createAccountRecords,
  findAccountById,
  findAccountByUsernameTag,
  getInstallSecret,
  readEncryptedVault,
  readRememberedSession,
  writeRememberedSession,
  updateAccountAndVault,
  writeVault,
} from './database'
import { createEmptyVault, isVaultData, migrateVaultData, normalizeUsername, type AccountRecord, type AccountSession, type BackupPayload, type EncryptedVaultRecord, type PersistedVaultData, type VaultData } from './types'

const ACCOUNT_PROOF = 'sind-local-account-v1'
const BACKUP_FORMAT = 'sind-backup-encrypted'
const MAX_BACKUP_BYTES = 100 * 1024 * 1024

function validateCredentials(displayName: string, username: string, password: string) {
  if (displayName.trim().length < 2 || displayName.trim().length > 60) {
    throw new Error('اكتب اسماً من حرفين إلى 60 حرفاً.')
  }
  const normalizedUsername = normalizeUsername(username)
  if (!/^[\p{L}\p{N}._-]{3,32}$/u.test(normalizedUsername)) {
    throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً أو رقماً، ويمكن استخدام النقطة والشرطة.')
  }
  if (password.length < 8) throw new Error('كلمة المرور يجب ألا تقل عن 8 أحرف.')
  return normalizedUsername
}

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = randomBytes(16)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function accountProof(accountId: string) {
  return JSON.stringify({ purpose: ACCOUNT_PROOF, accountId })
}

function isAccountProof(value: unknown, accountId: string) {
  if (!value || typeof value !== 'object') return false
  const proof = value as { purpose?: string; accountId?: string }
  return proof.purpose === ACCOUNT_PROOF && proof.accountId === accountId
}

function createVaultRecord(accountId: string, encrypted: { iv: string; ciphertext: string }): EncryptedVaultRecord {
  return { accountId, ...encrypted, updatedAt: new Date().toISOString() }
}

function backupAccountRecord(account: AccountRecord): BackupPayload['account'] {
  const { usernameTag: _usernameTag, ...rest } = account
  return rest
}

function isBackupPayload(value: unknown): value is BackupPayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Partial<BackupPayload>
  return payload.format === 'sand-backup' && payload.version === 1 &&
    (payload.accountType === undefined || payload.accountType === 'personal') &&
    typeof payload.username === 'string' && typeof payload.displayName === 'string' &&
    !!payload.account && typeof payload.account.id === 'string' &&
    typeof payload.account.salt === 'string' && typeof payload.account.verifierIv === 'string' &&
    typeof payload.account.verifierCiphertext === 'string' && isVaultData(payload.data) &&
    normalizeUsername(payload.username) === normalizeUsername(payload.data.profile.username)
}

export async function createLocalAccount(displayName: string, username: string, password: string): Promise<AccountSession> {
  const normalizedUsername = validateCredentials(displayName, username, password)
  const installSecret = await getInstallSecret()
  const usernameTag = await makeUsernameTag(normalizedUsername, installSecret)
  if (await findAccountByUsernameTag(usernameTag)) throw new Error('اسم المستخدم مستخدم على هذا الجهاز. اختر اسماً آخر.')

  const id = createId()
  const salt = randomBytes(16)
  const key = await deriveEncryptionKey(password, salt)
  const encryptedProof = await encryptText(key, accountProof(id))
  const account: AccountRecord = {
    id,
    usernameTag,
    accountType: 'personal',
    displayLabel: displayName.trim(),
    salt: bytesToBase64(salt),
    verifierIv: encryptedProof.iv,
    verifierCiphertext: encryptedProof.ciphertext,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  const data = createEmptyVault(displayName.trim(), normalizedUsername)
  const encryptedData = await encryptJson(key, data)
  await createAccountRecords(account, createVaultRecord(id, encryptedData))
  return { accountId: id, accountType: 'personal', displayName: data.profile.displayName, username: normalizedUsername, key, account, data }
}

export async function signInLocalAccount(username: string, password: string): Promise<AccountSession> {
  const normalizedUsername = normalizeUsername(username)
  if (!normalizedUsername || !password) throw new Error('أدخل اسم المستخدم وكلمة المرور.')
  const installSecret = await getInstallSecret()
  const usernameTag = await makeUsernameTag(normalizedUsername, installSecret)
  const account = await findAccountByUsernameTag(usernameTag)
  if (!account) throw new Error('اسم المستخدم أو كلمة المرور غير صحيح.')
  if (account.accountType === 'business') {
    throw new Error('هذا اسم مستخدم لحساب تجاري؛ اختر «تجاري» لتسجيل الدخول إليه.')
  }

  let key: CryptoKey
  let data: VaultData
  try {
    key = await deriveEncryptionKey(password, base64ToBytes(account.salt))
    const proof = JSON.parse(await decryptText(key, account.verifierIv, account.verifierCiphertext))
    if (!isAccountProof(proof, account.id)) throw new Error('invalid proof')
    const vault = await readEncryptedVault(account.id)
    if (!vault) throw new Error('missing vault')
    const storedData = await decryptJson<unknown>(key, vault.iv, vault.ciphertext)
    if (!isVaultData(storedData)) throw new Error('invalid vault')
    data = migrateVaultData(storedData)
    const needsMigration = storedData.version !== 4 || !Array.isArray(storedData.accounts) || !Array.isArray(storedData.notes) ||
      !storedData.transactions.every((transaction) => typeof transaction.accountId === 'string' && typeof transaction.currency === 'string')
    if (needsMigration) await persistVault(account.id, key, data)
  } catch {
    throw new Error('اسم المستخدم أو كلمة المرور غير صحيح، أو تعذّر فك بيانات الحساب.')
  }

  return {
    accountId: account.id,
    accountType: 'personal',
    displayName: data.profile.displayName,
    username: data.profile.username,
    key,
    account,
    data,
  }
}

export async function rememberAccountSession(session: { accountId: string; key: CryptoKey }) {
  await writeRememberedSession(session.accountId, session.key)
}

export async function restoreRememberedSession(): Promise<AccountSession | null> {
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
    if (account.accountType === 'business') return null
    const vault = await readEncryptedVault(remembered.accountId)
    if (!vault) throw new Error('missing vault')
    const storedData = await decryptJson<unknown>(remembered.key, vault.iv, vault.ciphertext)
    if (!isVaultData(storedData)) throw new Error('invalid vault')
    const data = migrateVaultData(storedData)
    const needsMigration = storedData.version !== 4 || !Array.isArray(storedData.accounts) || !Array.isArray(storedData.notes) ||
      !storedData.transactions.every((transaction) => typeof transaction.accountId === 'string' && typeof transaction.currency === 'string')
    if (needsMigration) await persistVault(account.id, remembered.key, data)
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

export async function persistVault(accountId: string, key: CryptoKey, data: VaultData) {
  const encrypted = await encryptJson(key, data)
  await writeVault(createVaultRecord(accountId, encrypted))
}

export async function changeAccountPassword(session: AccountSession, currentPassword: string, newPassword: string) {
  if (newPassword.length < 8) throw new Error('كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف.')
  try {
    const currentKey = await deriveEncryptionKey(currentPassword, base64ToBytes(session.account.salt))
    const proof = JSON.parse(await decryptText(currentKey, session.account.verifierIv, session.account.verifierCiphertext))
    if (!isAccountProof(proof, session.accountId)) throw new Error('invalid proof')
  } catch {
    throw new Error('كلمة المرور الحالية غير صحيحة.')
  }
  const salt = randomBytes(16)
  const key = await deriveEncryptionKey(newPassword, salt)
  const encryptedProof = await encryptText(key, accountProof(session.accountId))
  const encryptedData = await encryptJson(key, session.data)
  const account: AccountRecord = {
    ...session.account,
    salt: bytesToBase64(salt),
    verifierIv: encryptedProof.iv,
    verifierCiphertext: encryptedProof.ciphertext,
    updatedAt: new Date().toISOString(),
  }
  await updateAccountAndVault(account, createVaultRecord(session.accountId, encryptedData))
  return { ...session, key, account }
}

export async function createBackupFile(session: AccountSession, backupPassword: string) {
  if (backupPassword.length < 8) throw new Error('كلمة مرور النسخة يجب ألا تقل عن 8 أحرف.')
  const salt = randomBytes(16)
  const key = await deriveEncryptionKey(backupPassword, salt)
  const integrityHash = await sha256Hex(JSON.stringify(session.data))
  const payload: BackupPayload = {
    format: 'sand-backup',
    version: 1,
    accountType: 'personal',
    createdAt: new Date().toISOString(),
    username: session.username,
    displayName: session.displayName,
    integrityHash,
    account: backupAccountRecord(session.account),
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

export async function readBackupFile(file: File, backupPassword: string): Promise<BackupPayload> {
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
  let decryptedPayload: unknown
  try {
    const key = await deriveEncryptionKey(backupPassword, base64ToBytes(envelope.salt))
    decryptedPayload = await decryptJson<unknown>(key, envelope.iv, envelope.ciphertext)
  } catch {
    throw new Error('كلمة مرور النسخة غير صحيحة أو أن الملف تالف.')
  }
  if (decryptedPayload && typeof decryptedPayload === 'object' && (decryptedPayload as { accountType?: string }).accountType === 'business') {
    throw new Error('هذه نسخة احتياطية لحساب تجاري؛ يُمنع استعادتها داخل حساب شخصي.')
  }
  if (!isBackupPayload(decryptedPayload)) {
    throw new Error('صيغة بيانات النسخة الشخصية غير صالحة أو تالفة.')
  }
  if (decryptedPayload.integrityHash) {
    const computedHash = await sha256Hex(JSON.stringify(decryptedPayload.data))
    if (computedHash !== decryptedPayload.integrityHash) {
      throw new Error('تعذر التحقق من سلامة ملف النسخة الاحتياطية (تعارض في البصمة).')
    }
  }
  return { ...decryptedPayload, accountType: 'personal', data: migrateVaultData(decryptedPayload.data as PersistedVaultData) }
}

async function keyFromBackupPassword(password: string, payload: BackupPayload) {
  const key = await deriveEncryptionKey(password, base64ToBytes(payload.account.salt))
  const proof = JSON.parse(await decryptText(key, payload.account.verifierIv, payload.account.verifierCiphertext))
  if (!isAccountProof(proof, payload.account.id)) throw new Error('كلمة مرور الحساب غير صحيحة.')
  return key
}

export async function restoreBackupAsAccount(payload: BackupPayload, accountPassword: string): Promise<AccountSession> {
  const installSecret = await getInstallSecret()
  const username = normalizeUsername(payload.username)
  const usernameTag = await makeUsernameTag(username, installSecret)
  if (await findAccountByUsernameTag(usernameTag)) {
    throw new Error('يوجد حساب بهذا الاسم على الجهاز. سجّل الدخول إليه لاستعادة بياناته من الإعدادات.')
  }
  const collision = await findAccountById(payload.account.id)
  if (collision) throw new Error('يتعارض معرّف هذا الحساب مع حساب محلي آخر. لم يتم استيراد البيانات.')

  let key: CryptoKey
  try {
    key = await keyFromBackupPassword(accountPassword, payload)
  } catch {
    throw new Error('كلمة مرور الحساب غير صحيحة.')
  }
  const account: AccountRecord = {
    ...payload.account,
    accountType: 'personal',
    displayLabel: payload.data.profile.displayName,
    usernameTag,
    updatedAt: new Date().toISOString(),
  }
  const encryptedData = await encryptJson(key, payload.data)
  await createAccountRecords(account, createVaultRecord(account.id, encryptedData))
  return {
    accountId: account.id,
    accountType: 'personal',
    displayName: payload.data.profile.displayName,
    username,
    key,
    account,
    data: payload.data,
  }
}

export async function restoreBackupIntoSession(payload: BackupPayload, session: AccountSession) {
  if ((payload.accountType ?? 'personal') !== 'personal') {
    throw new Error('لا يمكن استعادة نسخة حساب تجاري فوق حساب شخصي.')
  }
  if (payload.account.id !== session.accountId || normalizeUsername(payload.username) !== session.username) {
    throw new Error('هذه النسخة لا تخص الحساب المفتوح حالياً.')
  }
  if (!isVaultData(payload.data)) throw new Error('بيانات النسخة غير مكتملة.')
  await persistVault(session.accountId, session.key, payload.data)
  return { ...session, accountType: 'personal' as const, data: payload.data, displayName: payload.data.profile.displayName, username: payload.data.profile.username }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function saveBlobWithPicker(blob: Blob, filename: string): Promise<'saved' | 'downloaded' | 'cancelled'> {
  type FilePickerWindow = Window & {
    showSaveFilePicker?: (options?: {
      suggestedName?: string
      types?: Array<{ description?: string; accept: Record<string, string[]> }>
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>
        close: () => Promise<void>
      }>
    }>
  }

  const win = typeof window !== 'undefined' ? (window as FilePickerWindow) : undefined
  if (win?.showSaveFilePicker) {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'نسخة سند الاحتياطية المشفرة (.sind)',
            accept: { 'application/vnd.sind.backup+json': ['.sind'] },
          },
        ],
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return 'saved'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled'
      }
      // Fall through to standard download on restricted WebViews
    }
  }

  downloadBlob(blob, filename)
  return 'downloaded'
}

