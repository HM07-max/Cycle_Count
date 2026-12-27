import {
  CONFIG_HEADERS,
  type ConfigOperator,
  type SpreadsheetMapping,
  type UserRole,
} from '../types';
import {
  hashPinSalted,
  isValidPin,
  normalizeKeyPart,
} from './crypto';
import { overwriteSheetValues, readSheetValues, parseConfigRows } from './googleApi';

const GAS_USERS_URL_KEY = 'cc_gas_users_url_v1';

export function readGasUsersUrl(): string {
  try {
    return (window.localStorage.getItem(GAS_USERS_URL_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function writeGasUsersUrl(url: string): void {
  const trimmed = url.trim();
  try {
    if (!trimmed) {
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

interface GasResponse {
  ok: boolean;
  error?: string;
  needsBootstrap?: boolean;
  user?: { employeeId: string; active: boolean; role: UserRole };
  users?: Array<{ employeeId: string; active: boolean; role: UserRole }>;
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
