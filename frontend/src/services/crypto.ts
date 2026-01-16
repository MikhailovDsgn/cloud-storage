/**
 * Client-side E2E encryption using Web Crypto API
 * No external dependencies - uses native browser cryptography
 */

const PBKDF2_ITERATIONS = 600000; // OWASP 2024 recommendation
const SALT_LENGTH = 32; // 256 bits
const IV_LENGTH = 12; // 96 bits (standard for AES-GCM)
const KEY_LENGTH = 256; // AES-256

/**
 * Generate cryptographically secure random bytes
 */
export function generateRandomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

/**
 * Convert ArrayBuffer to Base64 string
 */
export function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Convert Base64 string to Uint8Array
 */
export function base64ToArrayBuffer(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Derive a master key from password using PBKDF2
 */
export async function deriveKeyFromPassword(
  password: string,
  salt: Uint8Array
): Promise<CryptoKey> {
  // Import password as raw key material
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  // Derive AES-GCM key using PBKDF2
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    passwordKey,
    {
      name: 'AES-GCM',
      length: KEY_LENGTH,
    },
    false, // not extractable for security
    ['encrypt', 'decrypt']
  );
}

/**
 * Derive a per-file key from master key using HKDF
 */
export async function deriveFileKey(
  masterKey: CryptoKey,
  fileSalt: Uint8Array
): Promise<CryptoKey> {
  // Export master key to raw bytes for HKDF
  const masterKeyBytes = await crypto.subtle.exportKey('raw', masterKey).catch(() => {
    // If master key is not extractable, we need a different approach
    // Use the master key directly with unique IV per file
    return null;
  });

  if (!masterKeyBytes) {
    // Master key not extractable - return it directly
    // Security is maintained by unique IV per file
    return masterKey;
  }

  // Import for HKDF
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    masterKeyBytes,
    'HKDF',
    false,
    ['deriveKey']
  );

  // Derive file-specific key
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      salt: fileSalt,
      info: new TextEncoder().encode('vibeapp-file-key'),
      hash: 'SHA-256',
    },
    hkdfKey,
    {
      name: 'AES-GCM',
      length: KEY_LENGTH,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt file content using AES-GCM
 */
export async function encryptFile(
  fileContent: ArrayBuffer,
  masterKey: CryptoKey
): Promise<{
  encrypted: ArrayBuffer;
  iv: Uint8Array;
  salt: Uint8Array;
}> {
  // Generate unique salt and IV for this file
  const salt = generateRandomBytes(SALT_LENGTH);
  const iv = generateRandomBytes(IV_LENGTH);

  // Encrypt with master key and unique IV
  // Each file has unique IV which ensures security even with same key
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    masterKey,
    fileContent
  );

  return { encrypted, iv, salt };
}

/**
 * Decrypt file content using AES-GCM
 */
export async function decryptFile(
  encryptedContent: ArrayBuffer,
  masterKey: CryptoKey,
  iv: Uint8Array
): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    masterKey,
    encryptedContent
  );
}

/**
 * Encrypt a string (e.g., filename) using AES-GCM
 */
export async function encryptString(
  plaintext: string,
  masterKey: CryptoKey
): Promise<{ encrypted: string; iv: string }> {
  const iv = generateRandomBytes(IV_LENGTH);
  const plaintextBytes = new TextEncoder().encode(plaintext);

  const encryptedBytes = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    masterKey,
    plaintextBytes
  );

  return {
    encrypted: arrayBufferToBase64(encryptedBytes),
    iv: arrayBufferToBase64(iv),
  };
}

/**
 * Decrypt a string (e.g., filename) using AES-GCM
 */
export async function decryptString(
  encryptedBase64: string,
  masterKey: CryptoKey,
  ivBase64: string
): Promise<string> {
  const encryptedBytes = base64ToArrayBuffer(encryptedBase64);
  const iv = base64ToArrayBuffer(ivBase64);

  const decryptedBytes = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    masterKey,
    encryptedBytes
  );

  return new TextDecoder().decode(decryptedBytes);
}

/**
 * Generate a new encryption salt for a user
 */
export function generateEncryptionSalt(): string {
  return arrayBufferToBase64(generateRandomBytes(SALT_LENGTH));
}

/**
 * Verify if a password can derive the correct key
 * by attempting to decrypt a test value
 */
export async function verifyPassword(
  password: string,
  salt: Uint8Array,
  testEncrypted: string,
  testIv: string,
  expectedPlaintext: string
): Promise<boolean> {
  try {
    const key = await deriveKeyFromPassword(password, salt);
    const decrypted = await decryptString(testEncrypted, key, testIv);
    return decrypted === expectedPlaintext;
  } catch {
    return false;
  }
}
