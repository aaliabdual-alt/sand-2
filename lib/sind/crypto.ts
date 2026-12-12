const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function randomBytes(length: number) {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

export function base64ToBytes(value: string) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text))
  return bytesToHex(new Uint8Array(digest))
}

export async function deriveEncryptionKey(password: string, salt: Uint8Array) {
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )

  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 310_000, hash: 'SHA-256' },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function hashPin(pin: string, existingSalt?: string) {
  const saltBytes = existingSalt ? base64ToBytes(existingSalt) : randomBytes(16)
  const pinKey = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes as BufferSource, iterations: 120_000, hash: 'SHA-256' },
    pinKey,
    256,
  )
  return {
    salt: bytesToBase64(saltBytes),
    hash: bytesToBase64(new Uint8Array(bits)),
  }
}

export async function verifyPin(pin: string, salt: string, expectedHash: string) {
  const derived = await hashPin(pin, salt)
  if (derived.hash.length !== expectedHash.length) return false
  let diff = 0
  for (let i = 0; i < derived.hash.length; i += 1) {
    diff |= derived.hash.charCodeAt(i) ^ expectedHash.charCodeAt(i)
  }
  return diff === 0
}

export async function encryptText(key: CryptoKey, text: string) {
  const iv = randomBytes(12)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(text))
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) }
}

export async function decryptText(key: CryptoKey, iv: string, ciphertext: string) {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(iv) },
    key,
    base64ToBytes(ciphertext),
  )
  return decoder.decode(plaintext)
}

export async function encryptJson(key: CryptoKey, value: unknown) {
  return encryptText(key, JSON.stringify(value))
}

export async function decryptJson<T>(key: CryptoKey, iv: string, ciphertext: string): Promise<T> {
  return JSON.parse(await decryptText(key, iv, ciphertext)) as T
}

export async function makeUsernameTag(username: string, installSecret: Uint8Array) {
  const indexKey = await crypto.subtle.importKey(
    'raw',
    installSecret as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', indexKey, encoder.encode(username))
  return bytesToHex(new Uint8Array(signature))
}
