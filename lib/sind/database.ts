import type { AccountRecord, EncryptedVaultRecord } from './types'
import { bytesToBase64, randomBytes, base64ToBytes } from './crypto'

const DATABASE_NAME = 'sind-local-vault'
const DATABASE_VERSION = 3
const FALLBACK_STORAGE_KEY = 'sind-fallback-store-v1'

let databasePromise: Promise<IDBDatabase> | undefined
let useFallbackStore = false

interface FallbackStoreState {
  accounts: Record<string, AccountRecord>
  vaults: Record<string, EncryptedVaultRecord>
  businessVaults: Record<string, EncryptedVaultRecord>
  meta: Record<string, string>
}

const memoryStore: FallbackStoreState = {
  accounts: {},
  vaults: {},
  businessVaults: {},
  meta: {},
}
let memoryRememberedSession: RememberedSessionRecord | undefined

function readFallbackState(): FallbackStoreState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FallbackStoreState>
        return {
          accounts: parsed.accounts ?? {},
          vaults: parsed.vaults ?? {},
          businessVaults: parsed.businessVaults ?? {},
          meta: parsed.meta ?? {},
        }
      }
    }
  } catch {
    // Ignore restricted localStorage access inside sandboxed iframes.
  }
  return memoryStore
}

function writeFallbackState(state: FallbackStoreState) {
  memoryStore.accounts = state.accounts
  memoryStore.vaults = state.vaults
  memoryStore.businessVaults = state.businessVaults
  memoryStore.meta = state.meta
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(state))
    } catch (caught) {
      if (caught instanceof DOMException && (caught.name === 'QuotaExceededError' || caught.code === 22 || caught.code === 1014)) {
        throw new Error('مساحة التخزين المحلية ممتلئة؛ صدّر نسخة احتياطية أو احذف مرفقات كبيرة ثم أعد المحاولة.')
      }
      // Ignore restricted localStorage access inside sandboxed iframes while retaining in-memory state.
    }
  }
}

function openDatabase() {
  if (useFallbackStore) {
    return Promise.reject(new Error('using-fallback-store'))
  }
  if (typeof indexedDB === 'undefined') {
    useFallbackStore = true
    return Promise.reject(new Error('يتطلب سند متصفحاً يدعم التخزين المحلي الآمن.'))
  }

  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const timer = setTimeout(() => {
        databasePromise = undefined
        reject(new Error('انتهت مهلة فتح قاعدة البيانات المحلية.'))
      }, 5000)

      let request: IDBOpenDBRequest
      try {
        request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
      } catch (caught) {
        clearTimeout(timer)
        databasePromise = undefined
        if (caught instanceof DOMException && caught.name === 'SecurityError') {
          useFallbackStore = true
        }
        reject(caught instanceof Error ? caught : new Error('تعذر فتح قاعدة البيانات المحلية.'))
        return
      }

      request.onupgradeneeded = (event) => {
        const database = request.result
        const previousVersion = (event as IDBVersionChangeEvent).oldVersion
        if (previousVersion < 1) {
          const accounts = database.createObjectStore('accounts', { keyPath: 'id' })
          accounts.createIndex('usernameTag', 'usernameTag', { unique: true })
          database.createObjectStore('vaults', { keyPath: 'accountId' })
          database.createObjectStore('meta', { keyPath: 'id' })
        }
        if (previousVersion < 2) database.createObjectStore('syncLinks', { keyPath: 'accountId' })
        if (previousVersion < 3 && !database.objectStoreNames.contains('businessVaults')) {
          database.createObjectStore('businessVaults', { keyPath: 'accountId' })
        }
      }
      request.onsuccess = () => {
        clearTimeout(timer)
        request.result.onversionchange = () => {
          // A newer tab or app version may upgrade the schema. Drop the stale
          // connection so the next operation opens the current database version.
          databasePromise = undefined
          request.result.close()
        }
        resolve(request.result)
      }
      request.onerror = () => {
        clearTimeout(timer)
        databasePromise = undefined
        if (request.error?.name === 'SecurityError') {
          useFallbackStore = true
        }
        reject(request.error ?? new Error('تعذر فتح قاعدة البيانات المحلية.'))
      }
      request.onblocked = () => {
        clearTimeout(timer)
        databasePromise = undefined
        reject(new Error('أغلق نسخة أخرى من سند ثم حاول مجدداً.'))
      }
    })
  }

  return databasePromise
}

function requestValue<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('تعذر تنفيذ طلب قاعدة البيانات.'))
  })
}

function transactionComplete(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('تم إلغاء عملية الحفظ.'))
    transaction.onerror = () => reject(transaction.error ?? new Error('تعذر حفظ البيانات.'))
  })
}

export async function hasAnyLocalAccount(): Promise<boolean> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('accounts', 'readonly')
    const count = await requestValue<number>(transaction.objectStore('accounts').count())
    await transactionComplete(transaction)
    return count > 0
  } catch {
    const state = readFallbackState()
    return Object.keys(state.accounts).length > 0
  }
}

export async function getInstallSecret() {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('meta', 'readwrite')
    const store = transaction.objectStore('meta')
    const existing = await requestValue<{ id: string; value: string } | undefined>(store.get('username-index-key'))
    if (existing?.value) {
      await transactionComplete(transaction)
      return base64ToBytes(existing.value)
    }

    const secret = randomBytes(32)
    store.put({ id: 'username-index-key', value: bytesToBase64(secret) })
    await transactionComplete(transaction)
    return secret
  } catch {
    const state = readFallbackState()
    const existing = state.meta['username-index-key']
    if (existing) return base64ToBytes(existing)
    const secret = randomBytes(32)
    state.meta['username-index-key'] = bytesToBase64(secret)
    writeFallbackState(state)
    return secret
  }
}

export async function findAccountByUsernameTag(usernameTag: string) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('accounts', 'readonly')
    const result = await requestValue<AccountRecord | undefined>(
      transaction.objectStore('accounts').index('usernameTag').get(usernameTag),
    )
    await transactionComplete(transaction)
    return result
  } catch {
    const state = readFallbackState()
    return Object.values(state.accounts).find((item) => item.usernameTag === usernameTag)
  }
}

export async function findAccountById(accountId: string) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('accounts', 'readonly')
    const result = await requestValue<AccountRecord | undefined>(transaction.objectStore('accounts').get(accountId))
    await transactionComplete(transaction)
    return result
  } catch {
    const state = readFallbackState()
    return state.accounts[accountId]
  }
}

export async function readEncryptedVault(accountId: string) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('vaults', 'readonly')
    const result = await requestValue<EncryptedVaultRecord | undefined>(transaction.objectStore('vaults').get(accountId))
    await transactionComplete(transaction)
    return result
  } catch {
    const state = readFallbackState()
    return state.vaults[accountId]
  }
}

function isQuotaError(caught: unknown): boolean {
  return (
    caught instanceof DOMException &&
    (caught.name === 'QuotaExceededError' || caught.code === 22 || caught.code === 1014)
  ) || (caught instanceof Error && caught.name === 'QuotaExceededError')
}

const QUOTA_EXCEEDED_MESSAGE =
  'مساحة التخزين المحلية ممتلئة؛ صدّر نسخة احتياطية أو احذف مرفقات كبيرة ثم أعد المحاولة.'

export async function createAccountRecords(account: AccountRecord, vault: EncryptedVaultRecord) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(['accounts', 'vaults'], 'readwrite')
    transaction.objectStore('accounts').add(account)
    transaction.objectStore('vaults').put(vault)
    await transactionComplete(transaction)
  } catch (caught) {
    if (isQuotaError(caught)) throw new Error(QUOTA_EXCEEDED_MESSAGE)
    const state = readFallbackState()
    if (state.accounts[account.id]) throw new Error('هذا الحساب موجود بالفعل.')
    state.accounts[account.id] = account
    state.vaults[vault.accountId] = vault
    writeFallbackState(state)
  }
}

export async function writeVault(vault: EncryptedVaultRecord) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('vaults', 'readwrite')
    transaction.objectStore('vaults').put(vault)
    await transactionComplete(transaction)
  } catch (caught) {
    if (isQuotaError(caught)) throw new Error(QUOTA_EXCEEDED_MESSAGE)
    const state = readFallbackState()
    state.vaults[vault.accountId] = vault
    writeFallbackState(state)
  }
}

export async function updateAccountAndVault(account: AccountRecord, vault: EncryptedVaultRecord) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(['accounts', 'vaults'], 'readwrite')
    transaction.objectStore('accounts').put(account)
    transaction.objectStore('vaults').put(vault)
    await transactionComplete(transaction)
  } catch (caught) {
    if (isQuotaError(caught)) throw new Error(QUOTA_EXCEEDED_MESSAGE)
    const state = readFallbackState()
    state.accounts[account.id] = account
    state.vaults[vault.accountId] = vault
    writeFallbackState(state)
  }
}

export async function listLocalAccounts(): Promise<AccountRecord[]> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('accounts', 'readonly')
    const results = await requestValue<AccountRecord[]>(transaction.objectStore('accounts').getAll())
    await transactionComplete(transaction)
    return results.sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
  } catch {
    const state = readFallbackState()
    return Object.values(state.accounts).sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
  }
}

export async function readEncryptedBusinessVault(accountId: string) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('businessVaults', 'readonly')
    const result = await requestValue<EncryptedVaultRecord | undefined>(transaction.objectStore('businessVaults').get(accountId))
    await transactionComplete(transaction)
    return result
  } catch {
    const state = readFallbackState()
    return state.businessVaults[accountId]
  }
}

export async function createBusinessAccountRecords(account: AccountRecord, vault: EncryptedVaultRecord) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(['accounts', 'businessVaults'], 'readwrite')
    transaction.objectStore('accounts').add(account)
    transaction.objectStore('businessVaults').put(vault)
    await transactionComplete(transaction)
  } catch (caught) {
    if (isQuotaError(caught)) throw new Error(QUOTA_EXCEEDED_MESSAGE)
    const state = readFallbackState()
    if (state.accounts[account.id]) throw new Error('هذا الحساب موجود بالفعل.')
    state.accounts[account.id] = account
    state.businessVaults[vault.accountId] = vault
    writeFallbackState(state)
  }
}

export async function writeBusinessVault(vault: EncryptedVaultRecord) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('businessVaults', 'readwrite')
    transaction.objectStore('businessVaults').put(vault)
    await transactionComplete(transaction)
  } catch (caught) {
    if (isQuotaError(caught)) throw new Error(QUOTA_EXCEEDED_MESSAGE)
    const state = readFallbackState()
    state.businessVaults[vault.accountId] = vault
    writeFallbackState(state)
  }
}

export async function updateBusinessAccountAndVault(account: AccountRecord, vault: EncryptedVaultRecord) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(['accounts', 'businessVaults'], 'readwrite')
    transaction.objectStore('accounts').put(account)
    transaction.objectStore('businessVaults').put(vault)
    await transactionComplete(transaction)
  } catch (caught) {
    if (isQuotaError(caught)) throw new Error(QUOTA_EXCEEDED_MESSAGE)
    const state = readFallbackState()
    state.accounts[account.id] = account
    state.businessVaults[vault.accountId] = vault
    writeFallbackState(state)
  }
}

export type RememberedSessionRecord = {
  id: 'remembered-session'
  accountId: string
  key: CryptoKey
  savedAt: string
}

export async function readRememberedSession() {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('meta', 'readonly')
    const result = await requestValue<RememberedSessionRecord | undefined>(transaction.objectStore('meta').get('remembered-session'))
    await transactionComplete(transaction)
    return result
  } catch {
    return memoryRememberedSession
  }
}

export async function writeRememberedSession(accountId: string, key: CryptoKey) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('meta', 'readwrite')
    transaction.objectStore('meta').put({ id: 'remembered-session', accountId, key, savedAt: new Date().toISOString() } satisfies RememberedSessionRecord)
    await transactionComplete(transaction)
  } catch {
    memoryRememberedSession = { id: 'remembered-session', accountId, key, savedAt: new Date().toISOString() }
  }
}

export async function clearRememberedSession() {
  try {
    const database = await openDatabase()
    const transaction = database.transaction('meta', 'readwrite')
    transaction.objectStore('meta').delete('remembered-session')
    await transactionComplete(transaction)
  } catch {
    memoryRememberedSession = undefined
  }
}
