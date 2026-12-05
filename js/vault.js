// =============================================================================
// CLIENT-SIDE AES-256-GCM CARD VAULT CRYPTO (Web Crypto API, zero dependencies)
// Passphrase never leaves the browser and is never stored in Google Sheets.
// =============================================================================

const PBKDF2_ITERATIONS = 250000;

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVaultPayload(payloadObj, passphrase) {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Vault passphrase must be at least 6 characters.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(payloadObj));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return `v1:${bytesToBase64(salt)}:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptVaultPayload(token, passphrase) {
  const parts = String(token || '').trim().split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported or corrupted vault entry format.');
  }
  try {
    const salt = base64ToBytes(parts[1]);
    const iv = base64ToBytes(parts[2]);
    const cipherBytes = base64ToBytes(parts[3]);
    const key = await deriveAesKey(passphrase, salt);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
    return JSON.parse(new TextDecoder().decode(plainBuf));
  } catch (_) {
    throw new Error('Incorrect vault passphrase.');
  }
}

export function cleanDigits(str) {
  return String(str || '').replace(/\D+/g, '');
}

export function formatCardNumber(rawNumber) {
  const digits = cleanDigits(rawNumber);
  if (digits.length === 15) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 10)} ${digits.slice(10)}`;
  }
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export function maskCardNumber(rawNumber, fallbackLast4 = '') {
  const digits = cleanDigits(rawNumber);
  const last4 = digits.slice(-4) || String(fallbackLast4 || '').slice(-4) || '••••';
  if (digits.length === 15) {
    return `•••• •••••• •${last4}`;
  }
  return `•••• •••• •••• ${last4}`;
}
