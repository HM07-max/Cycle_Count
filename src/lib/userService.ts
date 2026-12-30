import {
  CONFIG_HEADERS,
  type ConfigOperator,
  type LocalCountEntry,
  type RawAuditRecord,
  type SpreadsheetMapping,
  type SyncBatchResult,
  type SyncRejectedItem,
  type UserRole,
} from '../types';
import {
  getOrCreateDeviceId,
  hashPinSalted,
  isValidPin,
  normalizeKeyPart,
} from './crypto';
import { overwriteSheetValues, readSheetValues, parseConfigRows } from './googleApi';

const GAS_USERS_URL_KEY = 'cc_gas_users_url_v1';
const GAS_MAX_BATCH_SIZE = 40;
const GAS_MAX_BATCH_BYTES = 100_000;

// Built-in default Apps Script Web App URL (public endpoint, NOT a secret).
// All actions still enforce server-side Employee ID + salted SHA-256 PIN verification.
export const DEFAULT_GAS_EXEC_URL =
  'https://script.google.com/macros/s/AKfycbywA2qBgv9P2TnRdFGhd6rr-44l98Ho6k2CZOGiaXaicyks_VEFpVtqaJHbDUljxO4E0Q/exec';

// Previous/retired deployment IDs.
// Any device still storing one of these in localStorage auto-migrates transparently.
const DEPRECATED_GAS_DEPLOYMENT_IDS = new Set([
  'AKfycbwsQX1D5apSxt7MGFc58UoxH4dTwv4h42pw_JVKHv-tpPLbGzFKYQjrsG52z13iUdBZZA',
  'AKfycbxTn5u-Qs4TJmKeuAI-FmSqoEone1mV0iIZO5PUgQaw4yNSdv4eg9gFBJlTZDwOrsJpmw',
  'AKfycbwUWm0u5kbs9WJJd-hV1aejjLoYmYdEL7wtB9jgFQxg4nEV2eKG8JxCE4-6lJM1b2D5gg',
]);

function isDeprecatedGasExecUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  for (const oldId of DEPRECATED_GAS_DEPLOYMENT_IDS) {
    if (trimmed.includes(oldId)) return true;
  }
  return false;
}

export function getEnvGasExecUrl(): string {
  const raw = String(import.meta.env.VITE_GAS_EXEC_URL ?? '').trim();
  return isValidGasExecUrl(raw) ? raw : '';
}

export function readGasUsersUrl(): string {
  const fallback = getEnvGasExecUrl() || DEFAULT_GAS_EXEC_URL;
  try {
    const saved = (window.localStorage.getItem(GAS_USERS_URL_KEY) ?? '').trim();
    if (saved && isDeprecatedGasExecUrl(saved)) {
      window.localStorage.removeItem(GAS_USERS_URL_KEY);
      return fallback;
    }
    if (isValidGasExecUrl(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

export function writeGasUsersUrl(url: string): void {
  const trimmed = url.trim();
  try {
    if (!trimmed || isDeprecatedGasExecUrl(trimmed)) {
      window.localStorage.removeItem(GAS_USERS_URL_KEY);
    } else {
      window.localStorage.setItem(GAS_USERS_URL_KEY, trimmed);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isValidGasExecUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.includes('/exec')
    );
  } catch {
    return false;
  }
}

export interface GasSnapshotMapping {
  spreadsheetId: string;
  spreadsheetName: string;
  configTab: string;
  rawAuditTab: string;
  cycleCountTab: string;
  dataVersion: string;
}

interface GasResponse {
  ok: boolean;
  error?: string;
  needsBootstrap?: boolean;
  user?: { employeeId: string; active: boolean; role: UserRole };
  users?: Array<{ employeeId: string; active: boolean; role: UserRole }>;
  controlSpreadsheetId?: string;
  spreadsheetName?: string;
  mapping?: GasSnapshotMapping;
  indexedFileCount?: number;
  manifest?: Record<string, unknown> | null;
  fileId?: string;
  dataset?: string;
  part?: number;
  totalParts?: number;
  content?: string;
  accepted?: string[];
  duplicate?: string[];
  rejected?: SyncRejectedItem[];
  spreadsheetId?: string;
  rawAuditTab?: string;
  routedFiles?: string[];
  routeErrors?: Array<{ fileKey: string; reason: string }>;
  mode?: string;
  totalFiles?: number;
  startIndex?: number;
  processed?: number;
  nextIndex?: number;
  done?: boolean;
  cleared?: string[];
  errors?: Array<{ fileKey: string; reason: string }>;
  controlCleared?: boolean;
  auditEpoch?: string;
  totalRows?: number;
  nextRow?: number;
  hasMore?: boolean;
  reset?: boolean;
  records?: RawAuditRecord[];
  serverTime?: string;
}

async function callGasUsersApi(
  gasUrl: string,
  payload: Record<string, unknown>
): Promise<GasResponse> {
  if (!isValidGasExecUrl(gasUrl)) {
    throw new Error('Invalid Apps Script /exec URL (must be https://script.google.com/.../exec).');
  }
  const res = await fetch(gasUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as GasResponse;
  } catch {
    throw new Error(`Unexpected response from Apps Script (${res.status}).`);
  }
}

export async function pingGasEndpoint(
  gasUrl: string
): Promise<{ ok: boolean; service?: string; error?: string }> {
  if (!isValidGasExecUrl(gasUrl)) {
    return {
      ok: false,
      error: 'Invalid Apps Script /exec URL (must be https://script.google.com/.../exec).',
    };
  }
  try {
    const u = new URL(gasUrl.trim());
    u.searchParams.set('action', 'ping');
    const res = await fetch(u.toString(), { method: 'GET' });
    const text = await res.text();
    const parsed = JSON.parse(text) as { ok?: boolean; service?: string; error?: string };
    return {
      ok: Boolean(parsed.ok),
      service: parsed.service,
      error: parsed.ok ? undefined : parsed.error || `Ping failed (${res.status})`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Apps Script URL.',
    };
  }
}

export async function loginViaGas(
  gasUrl: string,
  employeeId: string,
  pin: string
): Promise<GasResponse> {
  return callGasUsersApi(gasUrl, {
    action: 'login',
    employeeId: normalizeKeyPart(employeeId),
    pin: pin.trim(),
  });
}

export async function fetchSnapshotViaGas(
  gasUrl: string,
  employeeId: string,
  pin: string
): Promise<{
  ok: boolean;
  error?: string;
  mapping?: GasSnapshotMapping;
  users?: Array<{ employeeId: string; active: boolean; role: UserRole }>;
  indexedFileCount?: number;
}> {
  const res = await callGasUsersApi(gasUrl, {
    action: 'getSnapshot',
    employeeId: normalizeKeyPart(employeeId),
    pin: pin.trim(),
  });
  return {
    ok: res.ok,
    error: res.error,
    mapping: res.mapping,
    users: res.users,
    indexedFileCount: res.indexedFileCount,
  };
}

export interface AuditFeedResult {
  ok: boolean;
  error?: string;
  auditEpoch: string;
  totalRows: number;
  nextRow: number;
  hasMore: boolean;
  reset: boolean;
  records: RawAuditRecord[];
  serverTime: string;
}

export async function fetchAuditFeedViaGas(params: {
  gasUrl: string;
  employeeId: string;
  pin: string;
  sinceRow: number;
  auditEpoch?: string;
  limit?: number;
}): Promise<AuditFeedResult> {
  const res = await callGasUsersApi(params.gasUrl, {
    action: 'getAuditFeed',
    employeeId: normalizeKeyPart(params.employeeId),
    pin: params.pin.trim(),
    sinceRow: Math.max(1, Math.floor(params.sinceRow || 1)),
    auditEpoch: (params.auditEpoch ?? '').trim(),
    limit: params.limit ?? 400,
  });
  if (!res.ok) {
    return {
      ok: false,
      error: res.error || 'Failed to read shared audit feed.',
      auditEpoch: '',
      totalRows: 1,
      nextRow: Math.max(1, Math.floor(params.sinceRow || 1)),
      hasMore: false,
      reset: false,
      records: [],
      serverTime: '',
    };
  }
  return {
    ok: true,
    auditEpoch: String(res.auditEpoch || 'v1'),
    totalRows: Number(res.totalRows ?? 1),
    nextRow: Number(res.nextRow ?? 1),
    hasMore: Boolean(res.hasMore),
    reset: Boolean(res.reset),
    records: Array.isArray(res.records) ? res.records : [],
    serverTime: String(res.serverTime || ''),
  };
}

export async function fetchDataManifestViaGas(
  gasUrl: string,
  employeeId: string,
  pin: string
): Promise<{ ok: boolean; error?: string; manifest: Record<string, unknown> | null }> {
  const res = await callGasUsersApi(gasUrl, {
    action: 'getDataManifest',
    employeeId: normalizeKeyPart(employeeId),
    pin: pin.trim(),
  });
  return {
    ok: res.ok,
    error: res.error,
    manifest: (res.manifest as Record<string, unknown> | null | undefined) ?? null,
  };
}

export async function fetchDataChunkViaGas(
  gasUrl: string,
  employeeId: string,
  pin: string,
  fileId: string
): Promise<{ ok: boolean; error?: string; content: string }> {
  const res = await callGasUsersApi(gasUrl, {
    action: 'getDataChunk',
    employeeId: normalizeKeyPart(employeeId),
    pin: pin.trim(),
    fileId: fileId.trim(),
  });
  return {
    ok: res.ok,
    error: res.error,
    content: res.content ?? '',
  };
}

export type WipeDistributedMode = 'counts_only' | 'all_rows';

export interface ClearDistributedDataResult {
  ok: boolean;
  error?: string;
  mode: WipeDistributedMode;
  totalFiles: number;
  startIndex: number;
  processed: number;
  nextIndex: number;
  done: boolean;
  cleared: string[];
  errors: Array<{ fileKey: string; reason: string }>;
  controlCleared: boolean;
}

export async function clearDistributedDataViaGas(params: {
  gasUrl: string;
  adminEmployeeId: string;
  adminPin: string;
  mode: WipeDistributedMode;
  includeControl: boolean;
  confirmPhrase: string;
  startIndex: number;
  limit?: number;
}): Promise<ClearDistributedDataResult> {
  const res = await callGasUsersApi(params.gasUrl, {
    action: 'clearDistributedData',
    adminEmployeeId: normalizeKeyPart(params.adminEmployeeId),
    adminPin: params.adminPin.trim(),
    mode: params.mode,
    includeControl: params.includeControl,
    confirmPhrase: params.confirmPhrase.trim(),
    startIndex: params.startIndex,
    limit: params.limit ?? 10,
  });
  if (!res.ok) {
    return {
      ok: false,
      error: res.error || 'Failed to clear distributed spreadsheets.',
      mode: params.mode,
      totalFiles: 0,
      startIndex: params.startIndex,
      processed: params.startIndex,
      nextIndex: params.startIndex,
      done: false,
      cleared: [],
      errors: [],
      controlCleared: false,
    };
  }
  return {
    ok: true,
    mode: res.mode === 'all_rows' ? 'all_rows' : 'counts_only',
    totalFiles: Number(res.totalFiles ?? 0),
    startIndex: Number(res.startIndex ?? params.startIndex),
    processed: Number(res.processed ?? params.startIndex),
    nextIndex: Number(res.nextIndex ?? params.startIndex),
    done: Boolean(res.done),
    cleared: Array.isArray(res.cleared) ? res.cleared : [],
    errors: Array.isArray(res.errors) ? res.errors : [],
    controlCleared: Boolean(res.controlCleared),
  };
}

export async function syncBatchViaGas(params: {
  gasUrl: string;
  employeeId: string;
  pin: string;
  entries: LocalCountEntry[];
}): Promise<SyncBatchResult> {
  const { gasUrl, employeeId, pin, entries } = params;
  if (entries.length === 0) {
    throw new Error('No pending counts to sync.');
  }
  const batch = entries.slice(0, GAS_MAX_BATCH_SIZE);
  const serializedEntries = batch.map((e) => ({
    clientRecordId: e.clientRecordId,
    routeKey: e.routeKey,
    round: e.round,
    mode: e.mode,
    deviceId: e.deviceId || getOrCreateDeviceId(),
    location: normalizeKeyPart(e.location),
    scannedBarcode: e.scannedBarcode || e.itemNumber,
    itemNumber: normalizeKeyPart(e.itemNumber),
    batchNumber: normalizeKeyPart(e.batchNumber),
    licensePlate: normalizeKeyPart(e.licensePlate),
    countedQty: e.countedQty,
    notes: e.notes || '',
    clientTimestamp: e.clientTimestamp,
    isNewItem: e.isNewItem,
    productName: e.productName || '',
    warehouse: e.warehouse || '',
    inventoryStatus: e.inventoryStatus || '',
  }));

  const payloadBytes = new TextEncoder().encode(
    JSON.stringify(serializedEntries)
  ).length;
  if (payloadBytes > GAS_MAX_BATCH_BYTES) {
    throw new Error(
      `Batch size (${(payloadBytes / 1024).toFixed(1)} KB) exceeds the 100 KB limit.`
    );
  }

  const res = await callGasUsersApi(gasUrl, {
    action: 'syncBatch',
    employeeId: normalizeKeyPart(employeeId),
    pin: pin.trim(),
    entries: serializedEntries,
  });

  if (!res.ok) {
    throw new Error(res.error || 'Apps Script sync failed.');
  }

  const accepted = res.accepted ?? [];
  const duplicate = res.duplicate ?? [];
  const rejected = res.rejected ?? [];
  const acceptedSet = new Set(accepted);
  const rejectedMap = new Map(rejected.map((r) => [r.id, r.reason]));
  const nowIso = new Date().toISOString();
  const normEmp = normalizeKeyPart(employeeId);

  const appendedRecords: RawAuditRecord[] = [];
  for (const e of batch) {
    if (!acceptedSet.has(e.clientRecordId) && !rejectedMap.has(e.clientRecordId)) {
      continue;
    }
    const isAcc = acceptedSet.has(e.clientRecordId);
    appendedRecords.push({
      clientRecordId: e.clientRecordId,
      routeKey: e.routeKey,
      round: e.round,
      mode: e.mode,
      userCode: normEmp,
      deviceId: e.deviceId || getOrCreateDeviceId(),
      location: normalizeKeyPart(e.location),
      scannedBarcode: e.scannedBarcode || e.itemNumber,
      itemNumber: normalizeKeyPart(e.itemNumber),
      batchNumber: normalizeKeyPart(e.batchNumber),
      licensePlate: normalizeKeyPart(e.licensePlate),
      countedQty: e.countedQty,
      notes: e.notes || '',
      clientTimestamp: e.clientTimestamp,
      serverTimestamp: nowIso,
      status: isAcc ? 'ACCEPTED' : 'REJECTED',
      reason: isAcc ? '' : rejectedMap.get(e.clientRecordId) ?? '',
      isNewItem: e.isNewItem,
      productName: e.productName || '',
      warehouse: e.warehouse || '',
      inventoryStatus: e.inventoryStatus || '',
    });
  }

  return {
    accepted,
    duplicate,
    rejected,
    payloadBytes,
    batchCount: batch.length,
    spreadsheetId: res.spreadsheetId ?? '',
    rawAuditTab: res.rawAuditTab ?? 'Raw_Audit_Log',
    appendedRecords,
    routedFiles: res.routedFiles ?? [],
    routeErrors: res.routeErrors ?? [],
  };
}

export async function bootstrapAdminViaGas(
  gasUrl: string,
  employeeId: string,
  pin: string
): Promise<GasResponse> {
  const normId = normalizeKeyPart(employeeId);
  if (!normId) throw new Error('Employee ID is required.');
  if (!isValidPin(pin)) throw new Error('PIN must be 4 to 6 digits only.');
  return callGasUsersApi(gasUrl, {
    action: 'bootstrapAdmin',
    employeeId: normId,
    pin: pin.trim(),
  });
}

export async function mutateUserViaGas(
  gasUrl: string,
  payload: {
    action:
      | 'listUsers'
      | 'createUser'
      | 'updatePin'
      | 'setRole'
      | 'setActive'
      | 'deleteUser';
    adminEmployeeId: string;
    adminPin: string;
    employeeId?: string;
    pin?: string;
    role?: UserRole;
    active?: boolean;
  }
): Promise<Array<{ employeeId: string; active: boolean; role: UserRole }>> {
  const res = await callGasUsersApi(gasUrl, {
    ...payload,
    adminEmployeeId: normalizeKeyPart(payload.adminEmployeeId),
    employeeId: payload.employeeId ? normalizeKeyPart(payload.employeeId) : undefined,
  });
  if (!res.ok) {
    throw new Error(res.error || 'Apps Script rejected the request.');
  }
  return res.users ?? [];
}

function countActiveAdmins(list: ConfigOperator[]): number {
  return list.filter((u) => u.active && u.role === 'ADMIN').length;
}

function operatorsToSheetValues(list: ConfigOperator[]): string[][] {
  return [
    [...CONFIG_HEADERS],
    ...list.map((u) => [
      normalizeKeyPart(u.employeeId),
      u.pinSha256,
      u.active ? 'TRUE' : 'FALSE',
      u.role === 'ADMIN' ? 'ADMIN' : 'USER',
    ]),
  ];
}

export async function fetchOperatorsDirect(
  accessToken: string,
  mapping: SpreadsheetMapping
): Promise<ConfigOperator[]> {
  const values = await readSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.configTab,
    'A:F'
  );
  return parseConfigRows(values);
}

export async function bootstrapFirstAdminDirect(
  accessToken: string,
  mapping: SpreadsheetMapping,
  employeeId: string,
  pin: string
): Promise<ConfigOperator[]> {
  const normId = normalizeKeyPart(employeeId);
  if (!normId) throw new Error('Employee ID is required.');
  if (!isValidPin(pin)) throw new Error('PIN must be 4 to 6 digits only.');

  const existing = await fetchOperatorsDirect(accessToken, mapping);
  if (existing.length > 0) {
    throw new Error('Bootstrap locked: Config already has users.');
  }
  const hashed = await hashPinSalted(pin);
  const next: ConfigOperator[] = [
    { employeeId: normId, pinSha256: hashed, active: true, role: 'ADMIN' },
  ];
  await overwriteSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.configTab,
    operatorsToSheetValues(next)
  );
  return next;
}

export async function createUserDirect(
  accessToken: string,
  mapping: SpreadsheetMapping,
  current: ConfigOperator[],
  input: { employeeId: string; pin: string; role: UserRole }
): Promise<ConfigOperator[]> {
  const normId = normalizeKeyPart(input.employeeId);
  if (!normId) throw new Error('Employee ID is required.');
  if (!isValidPin(input.pin)) throw new Error('PIN must be 4 to 6 digits only.');
  if (current.some((u) => u.employeeId === normId)) {
    throw new Error('Employee ID already exists.');
  }
  const hashed = await hashPinSalted(input.pin);
  const next: ConfigOperator[] = [
    ...current,
    {
      employeeId: normId,
      pinSha256: hashed,
      active: true,
      role: input.role,
    },
  ];
  await overwriteSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.configTab,
    operatorsToSheetValues(next)
  );
  return next;
}

export async function updateUserPinDirect(
  accessToken: string,
  mapping: SpreadsheetMapping,
  current: ConfigOperator[],
  employeeId: string,
  newPin: string
): Promise<ConfigOperator[]> {
  const normId = normalizeKeyPart(employeeId);
  if (!isValidPin(newPin)) throw new Error('PIN must be 4 to 6 digits only.');
  const hashed = await hashPinSalted(newPin);
  const next = current.map((u) =>
    u.employeeId === normId ? { ...u, pinSha256: hashed } : u
  );
  await overwriteSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.configTab,
    operatorsToSheetValues(next)
  );
  return next;
}

export async function setUserRoleDirect(
  accessToken: string,
  mapping: SpreadsheetMapping,
  current: ConfigOperator[],
  actorEmployeeId: string,
  employeeId: string,
  role: UserRole
): Promise<ConfigOperator[]> {
  const normId = normalizeKeyPart(employeeId);
  const normActor = normalizeKeyPart(actorEmployeeId);
  const target = current.find((u) => u.employeeId === normId);
  if (!target) throw new Error('User not found.');
  if (target.role === 'ADMIN' && role !== 'ADMIN') {
    if (normId === normActor) {
      throw new Error('You cannot demote your own Admin account.');
    }
    if (target.active && countActiveAdmins(current) <= 1) {
      throw new Error('At least one active Admin must remain.');
    }
  }
  const next = current.map((u) =>
    u.employeeId === normId ? { ...u, role } : u
  );
  await overwriteSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.configTab,
    operatorsToSheetValues(next)
  );
  return next;
}

export async function setUserActiveDirect(
  accessToken: string,
  mapping: SpreadsheetMapping,
  current: ConfigOperator[],
  actorEmployeeId: string,
  employeeId: string,
  active: boolean
): Promise<ConfigOperator[]> {
  const normId = normalizeKeyPart(employeeId);
  const normActor = normalizeKeyPart(actorEmployeeId);
  const target = current.find((u) => u.employeeId === normId);
  if (!target) throw new Error('User not found.');
  if (!active && normId === normActor) {
    throw new Error('You cannot disable your own active account.');
  }
  if (!active && target.role === 'ADMIN' && target.active && countActiveAdmins(current) <= 1) {
    throw new Error('At least one active Admin must remain.');
  }
  const next = current.map((u) =>
    u.employeeId === normId ? { ...u, active } : u
  );
  await overwriteSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.configTab,
    operatorsToSheetValues(next)
  );
  return next;
}

export async function deleteUserDirect(
  accessToken: string,
  mapping: SpreadsheetMapping,
  current: ConfigOperator[],
  actorEmployeeId: string,
  employeeId: string
): Promise<ConfigOperator[]> {
  const normId = normalizeKeyPart(employeeId);
  const normActor = normalizeKeyPart(actorEmployeeId);
  if (normId === normActor) {
    throw new Error('You cannot delete your own active account.');
  }
  const target = current.find((u) => u.employeeId === normId);
  if (!target) throw new Error('User not found.');
  if (target.role === 'ADMIN' && target.active && countActiveAdmins(current) <= 1) {
    throw new Error('At least one active Admin must remain.');
  }
  const next = current.filter((u) => u.employeeId !== normId);
  await overwriteSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.configTab,
    operatorsToSheetValues(next)
  );
  return next;
}
