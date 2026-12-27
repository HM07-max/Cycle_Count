/**
 * Normalization, hashing, constant-time comparison, and CSV export helpers.
 * Plaintext PINs are never persisted or written to Google Sheets.
 */

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toLowerCase();
}

export function constantTimeEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  const maxLen = Math.max(normA.length, normB.length);
  let diff = normA.length ^ normB.length;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < normA.length ? normA.charCodeAt(i) : 0;
    const codeB = i < normB.length ? normB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

export const PIN_REGEX = /^\d{4,6}$/;

export function isValidPin(pin: string): boolean {
  return PIN_REGEX.test(pin.trim());
}

export function sanitizePinInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function isSaltedPinHash(storedHash: string): boolean {
  return storedHash.trim().startsWith('s256$');
}

export async function hashPinSalted(pin: string): Promise<string> {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const saltHex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toLowerCase();
  const digest = await sha256Hex(`${saltHex}:${pin.trim()}`);
  return `s256$${saltHex}$${digest}`;
}

export async function verifyPinHash(
  pin: string,
  storedHash: string
): Promise<boolean> {
  const cleanPin = pin.trim();
  const stored = storedHash.trim();
  if (!cleanPin || !stored) return false;
  if (isSaltedPinHash(stored)) {
    const parts = stored.split('$');
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    const computed = await sha256Hex(`${parts[1]}:${cleanPin}`);
    return constantTimeEqual(computed, parts[2]);
  }
  const computed = await sha256Hex(cleanPin);
  return constantTimeEqual(computed, stored);
}

export function normalizeKeyPart(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
}

export function buildCompositeKey(
  location: string,
  item: string,
  batch: string,
  licensePlate: string
): string {
  return [
    normalizeKeyPart(location),
    normalizeKeyPart(item),
    normalizeKeyPart(batch),
    normalizeKeyPart(licensePlate),
  ].join('|');
}

export function generateClientRecordId(prefix = 'CC'): string {
  const timePart = Date.now().toString(36).toUpperCase();
  const randomBytes = new Uint8Array(4);
  crypto.getRandomValues(randomBytes);
  const randPart = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${prefix}-${timePart}-${randPart}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 3,
  }).format(value);
}

export function formatTimestamp(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(
  filename: string,
  headers: readonly string[],
  rows: Array<Array<unknown>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM guarantees clean Arabic rendering in Microsoft Excel
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const DEVICE_ID_STORAGE_KEY = 'cc_device_id';

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length > 0) {
      return existing.trim();
    }
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const id =
      'PDA-WEB-' +
      Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
    return id;
  } catch {
    return 'PDA-WEB';
  }
}
