import {
  CONFIG_HEADERS,
  CYCLE_COUNT_HEADERS,
  RAW_AUDIT_LOG_HEADERS,
  ROUNDS,
  ZONE_HEADERS,
  type ConfigOperator,
  type CycleCountRow,
  type DriveSpreadsheetItem,
  type RawAuditRecord,
  type SheetTabMeta,
  type SpreadsheetMapping,
  type VarianceType,
  type ZoneRouteRule,
} from '../types';
import { buildCompositeKey, normalizeKeyPart } from './crypto';

export class AuthExpiredError extends Error {
  constructor(message = 'Google session expired. Please sign in again.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

function quoteSheetName(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

async function googleFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  if (!res.ok) {
    let message = `Google API error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        message = `${message}: ${errBody.error.message}`;
      }
    } catch {
      // Keep status message.
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export async function listDriveSpreadsheets(
  accessToken: string,
  searchQuery = ''
): Promise<DriveSpreadsheetItem[]> {
  const safeQuery = searchQuery
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
  const baseFilter =
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false";
  const q = safeQuery
    ? `${baseFilter} and name contains '${safeQuery}'`
    : baseFilter;

  const params = new URLSearchParams({
    q,
    pageSize: '30',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });

  const data = await googleFetch<{ files?: DriveSpreadsheetItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  return data.files ?? [];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<{ title: string; sheets: SheetTabMeta[] }> {
  const params = new URLSearchParams({
    fields: 'properties.title,sheets.properties(sheetId,title,gridProperties)',
  });
  const data = await googleFetch<{
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?${params.toString()}`,
    accessToken
  );

  return {
    title: data.properties?.title ?? spreadsheetId,
    sheets: (data.sheets ?? []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? '',
      rowCount: s.properties?.gridProperties?.rowCount ?? 0,
      columnCount: s.properties?.gridProperties?.columnCount ?? 0,
    })),
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  rangeSuffix = 'A:AN'
): Promise<string[][]> {
  if (!sheetName) return [];
  const fullRange = `${quoteSheetName(sheetName)}!${rangeSuffix}`;
  const data = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(fullRange)}?valueRenderOption=UNFORMATTED_VALUE`,
    accessToken
  );
  return (data.values ?? []).map((row) => row.map((cell) => String(cell ?? '')));
}

export async function appendSheetRows(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  rows: Array<Array<string | number | boolean>>
): Promise<void> {
  if (rows.length === 0) return;
  const fullRange = `${quoteSheetName(sheetName)}!A1`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(fullRange)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: rows }),
    }
  );
}

export async function overwriteSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  rows: Array<Array<string | number | boolean>>
): Promise<void> {
  const clearRange = `${quoteSheetName(sheetName)}!A:AN`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(clearRange)}:clear`,
    accessToken,
    { method: 'POST', body: '{}' }
  );

  if (rows.length === 0) return;
  const writeRange = `${quoteSheetName(sheetName)}!A1`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(writeRange)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    }
  );
}

/**
 * Creates the exact isolated 4-tab test spreadsheet matching Code.gs:
 * - Config (3 cols: Employee ID, PIN_SHA256, Active)
 * - Raw_Audit_Log (21 literal cols)
 * - Cycle_Count (36 literal cols)
 * - Test_Zone (10 literal cols with TEST-LOC-01 -> Zone 01, Aisle A)
 */
export async function createIsolatedTestSpreadsheet(
  accessToken: string,
  title: string,
  initialOperator?: { employeeId: string; pinSha256: string }
): Promise<{ spreadsheetId: string; title: string; webViewLink?: string }> {
  const body = {
    properties: { title },
    sheets: [
      { properties: { title: 'Config', gridProperties: { rowCount: 100, columnCount: CONFIG_HEADERS.length, frozenRowCount: 1 } } },
      { properties: { title: 'Test_Zone', gridProperties: { rowCount: 500, columnCount: ZONE_HEADERS.length, frozenRowCount: 1 } } },
      { properties: { title: 'Raw_Audit_Log', gridProperties: { rowCount: 5000, columnCount: RAW_AUDIT_LOG_HEADERS.length, frozenRowCount: 1 } } },
      { properties: { title: 'Cycle_Count', gridProperties: { rowCount: 2000, columnCount: CYCLE_COUNT_HEADERS.length, frozenRowCount: 1 } } },
    ],
  };

  const created = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  const spreadsheetId = created.spreadsheetId;

  const configRows: Array<Array<string>> = [[...CONFIG_HEADERS]];
  if (initialOperator && initialOperator.employeeId && initialOperator.pinSha256) {
    configRows.push([
      normalizeKeyPart(initialOperator.employeeId),
      initialOperator.pinSha256,
      'TRUE',
      'ADMIN',
    ]);
  }

  // Literal 10-column ZONE schema matching Code.gs
  const zoneRows: Array<Array<string>> = [
    [...ZONE_HEADERS],
    ['WH01', 'TEST-LOC-01', '01', 'BIN', 'Z01', 'Zone 01', 'A', '01', '01', '01'],
  ];

  const batchData = [
    { range: `${quoteSheetName('Config')}!A1`, values: configRows },
    { range: `${quoteSheetName('Test_Zone')}!A1`, values: zoneRows },
    { range: `${quoteSheetName('Raw_Audit_Log')}!A1`, values: [[...RAW_AUDIT_LOG_HEADERS]] },
    { range: `${quoteSheetName('Cycle_Count')}!A1`, values: [[...CYCLE_COUNT_HEADERS]] },
  ];

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: batchData,
      }),
    }
  );

  return {
    spreadsheetId,
    title: created.properties?.title ?? title,
    webViewLink: created.spreadsheetUrl,
  };
}

function headerIndexMap(headerRow: string[] | undefined): Map<string, number> {
  const map = new Map<string, number>();
  if (!headerRow) return map;
  headerRow.forEach((cell, idx) => {
    map.set(cell.trim().toLowerCase(), idx);
  });
  return map;
}

function pickCell(
  row: string[],
  headers: Map<string, number>,
  candidates: string[],
  fallbackIdx?: number
): string {
  for (const name of candidates) {
    const idx = headers.get(name.toLowerCase());
    if (idx !== undefined && idx < row.length) {
      return row[idx] ?? '';
    }
  }
  if (fallbackIdx !== undefined && fallbackIdx < row.length) {
    return row[fallbackIdx] ?? '';
  }
  return '';
}

function parseBool(val: string, defaultValue = true): boolean {
  const norm = val.trim().toLowerCase();
  if (!norm) return defaultValue;
  return norm === 'true' || norm === '1' || norm === 'yes' || norm === 'active' || norm === 'نعم';
}

function parseNum(val: string): number | null {
  const trimmed = val.replace(/,/g, '').trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function parseConfigRows(values: string[][]): ConfigOperator[] {
  if (values.length <= 1) return [];
  const headers = headerIndexMap(values[0]);
  return values
    .slice(1)
    .map((row) => {
      const employeeId = normalizeKeyPart(
        pickCell(row, headers, ['Employee ID', 'EmployeeId', 'UserCode'], 0)
      );
      const pinSha256 = pickCell(row, headers, ['PIN_SHA256', 'PinHash', 'SHA256'], 1)
        .trim();
      const activeRaw = pickCell(row, headers, ['Active', 'Enabled'], 2);
      const roleRaw = pickCell(row, headers, ['Role', 'UserRole'], 3)
        .trim()
        .toUpperCase();
      return {
        employeeId,
        pinSha256,
        active: parseBool(activeRaw, true),
        role: (roleRaw === 'ADMIN' ? 'ADMIN' : 'USER') as 'ADMIN' | 'USER',
      };
    })
    .filter((op) => op.employeeId.length > 0 && op.pinSha256.length > 0);
}

/**
 * Parses literal 10-column ZONE dataset:
 * warehouse, location, check digits, location profile id, zone id, zone, aisle, rack, level, bin
 */
export function parseZoneRows(values: string[][]): ZoneRouteRule[] {
  if (values.length <= 1) return [];
  const headers = headerIndexMap(values[0]);
  return values
    .slice(1)
    .map((row) => ({
      warehouse: pickCell(row, headers, ['warehouse'], 0).trim(),
      location: normalizeKeyPart(pickCell(row, headers, ['location', 'loc', 'bin'], 1)),
      checkDigits: pickCell(row, headers, ['check digits'], 2).trim(),
      locationProfileId: pickCell(row, headers, ['location profile id'], 3).trim(),
      zoneId: pickCell(row, headers, ['zone id'], 4).trim(),
      zone: pickCell(row, headers, ['zone'], 5).trim(),
      aisle: pickCell(row, headers, ['aisle'], 6).trim(),
      rack: pickCell(row, headers, ['rack'], 7).trim(),
      level: pickCell(row, headers, ['level'], 8).trim(),
      bin: pickCell(row, headers, ['bin'], 9).trim(),
    }))
    .filter((z) => z.location.length > 0);
}

/**
 * Parses literal 21-column Raw_Audit_Log matching Code.gs.
 */
export function parseRawAuditRows(values: string[][]): RawAuditRecord[] {
  if (values.length <= 1) return [];
  const headers = headerIndexMap(values[0]);
  return values
    .slice(1)
    .map((row) => {
      const modeRaw = pickCell(row, headers, ['Mode'], 3).trim().toUpperCase();
      const statusRaw = pickCell(row, headers, ['Status'], 15).trim().toUpperCase();

      return {
        clientRecordId: pickCell(row, headers, ['ClientRecordId'], 0).trim(),
        routeKey: pickCell(row, headers, ['RouteKey'], 1).trim(),
        round: pickCell(row, headers, ['Round'], 2).trim().toUpperCase() || 'R0',
        mode: (modeRaw === 'REPLACE' ? 'REPLACE' : 'ADD') as 'REPLACE' | 'ADD',
        userCode: pickCell(row, headers, ['UserCode'], 4).trim(),
        deviceId: pickCell(row, headers, ['DeviceId'], 5).trim(),
        location: normalizeKeyPart(pickCell(row, headers, ['Location'], 6)),
        scannedBarcode: pickCell(row, headers, ['ScannedBarcode'], 7).trim(),
        itemNumber: normalizeKeyPart(pickCell(row, headers, ['Item number', 'Item'], 8)),
        batchNumber: normalizeKeyPart(pickCell(row, headers, ['Batch number', 'Batch'], 9)),
        licensePlate: normalizeKeyPart(pickCell(row, headers, ['License plate', 'LP'], 10)),
        countedQty: parseNum(pickCell(row, headers, ['CountedQty', 'Qty'], 11)) ?? 0,
        notes: pickCell(row, headers, ['Notes'], 12),
        clientTimestamp: pickCell(row, headers, ['ClientTimestamp'], 13),
        serverTimestamp: pickCell(row, headers, ['ServerTimestamp'], 14),
        status: (statusRaw === 'REJECTED' ? 'REJECTED' : 'ACCEPTED') as
          | 'REJECTED'
          | 'ACCEPTED',
        reason: pickCell(row, headers, ['Reason', 'RejectReason'], 16),
        isNewItem: parseBool(pickCell(row, headers, ['IsNewItem'], 17), false),
        productName: pickCell(row, headers, ['Product name'], 18),
        warehouse: pickCell(row, headers, ['Warehouse'], 19),
        inventoryStatus: pickCell(row, headers, ['Inventory status'], 20),
      };
    })
    .filter((r) => r.clientRecordId.length > 0);
}

/**
 * Parses literal 36-column Cycle_Count matching Code.gs.
 */
export function parseCycleCountRows(values: string[][]): CycleCountRow[] {
  if (values.length <= 1) return [];
  const headers = headerIndexMap(values[0]);
  return values
    .slice(1)
    .map((row) => {
      const itemNumber = normalizeKeyPart(
        pickCell(row, headers, ['Item number', 'Item'], 0)
      );
      const productName = pickCell(row, headers, ['Product name'], 1);
      const warehouse = pickCell(row, headers, ['Warehouse'], 2);
      const batchNumber = normalizeKeyPart(
        pickCell(row, headers, ['Batch number', 'Batch'], 3)
      );
      const location = normalizeKeyPart(pickCell(row, headers, ['Location'], 4));
      const inventoryStatus = pickCell(row, headers, ['Inventory status'], 5);
      const licensePlate = normalizeKeyPart(
        pickCell(row, headers, ['License plate', 'LP'], 6)
      );
      const onHand = parseNum(pickCell(row, headers, ['On-hand', 'On_Hand'], 7)) ?? 0;

      const rounds: Record<string, number | null> = {};
      ROUNDS.forEach((r, idx) => {
        rounds[r] = parseNum(pickCell(row, headers, [`Counted_${r}`], 8 + idx));
      });

      const countStatus = pickCell(row, headers, ['CountStatus'], 29).trim();
      const finalCounted = parseNum(pickCell(row, headers, ['Final_Counted'], 30));
      const varianceAbsQty = parseNum(pickCell(row, headers, ['Quantity'], 31));
      const vtRaw = pickCell(row, headers, ['VarianceType'], 32).trim();
      let varianceType: VarianceType = 'Uncounted';
      if (vtRaw === 'Match' || vtRaw === 'Over' || vtRaw === 'Short') {
        varianceType = vtRaw;
      }

      const lastRound = pickCell(row, headers, ['Last_Round'], 33);
      const lastUser = pickCell(row, headers, ['Last_User'], 34);
      const lastDateTime = pickCell(row, headers, ['Last_Date_Time'], 35);

      return {
        compositeKey: buildCompositeKey(
          location,
          itemNumber,
          batchNumber,
          licensePlate
        ),
        itemNumber,
        productName,
        warehouse,
        batchNumber,
        location,
        inventoryStatus,
        licensePlate,
        onHand,
        rounds,
        countStatus,
        finalCounted,
        varianceAbsQty,
        varianceType,
        lastRound,
        lastUser,
        lastDateTime,
      };
    })
    .filter((r) => r.itemNumber.length > 0 && r.location.length > 0);
}

export async function bootstrapFromSpreadsheet(
  accessToken: string,
  mapping: SpreadsheetMapping
): Promise<{
  operators: ConfigOperator[];
  zones: ZoneRouteRule[];
  rawAuditRows: RawAuditRecord[];
  cycleCountRows: CycleCountRow[];
  expectedKeys: string[];
}> {
  const [configVals, zoneVals, rawVals, cycleVals] = await Promise.all([
    mapping.configTab
      ? readSheetValues(accessToken, mapping.spreadsheetId, mapping.configTab, 'A:F')
      : Promise.resolve([]),
    mapping.zoneTab
      ? readSheetValues(accessToken, mapping.spreadsheetId, mapping.zoneTab, 'A:L')
      : Promise.resolve([]),
    mapping.rawAuditTab
      ? readSheetValues(accessToken, mapping.spreadsheetId, mapping.rawAuditTab, 'A:U')
      : Promise.resolve([]),
    mapping.cycleCountTab
      ? readSheetValues(accessToken, mapping.spreadsheetId, mapping.cycleCountTab, 'A:AJ')
      : Promise.resolve([]),
  ]);

  const operators = parseConfigRows(configVals);
  const zones = parseZoneRows(zoneVals);
  const rawAuditRows = parseRawAuditRows(rawVals);
  const cycleCountRows = parseCycleCountRows(cycleVals);
  const expectedKeys = Array.from(new Set(cycleCountRows.map((r) => r.compositeKey)));

  return { operators, zones, rawAuditRows, cycleCountRows, expectedKeys };
}

/**
 * Serializes CycleCountRow[] into the literal 36-column format matching Code.gs.
 */
export function cycleCountRowsToSheetValues(
  rows: CycleCountRow[]
): Array<Array<string | number>> {
  return [
    [...CYCLE_COUNT_HEADERS],
    ...rows.map((r) => [
      r.itemNumber,
      r.productName,
      r.warehouse,
      r.batchNumber,
      r.location,
      r.inventoryStatus,
      r.licensePlate,
      r.onHand,
      ...ROUNDS.map((round) =>
        r.rounds[round] === null || r.rounds[round] === undefined
          ? ''
          : r.rounds[round]!
      ),
      r.countStatus,
      r.finalCounted === null ? '' : r.finalCounted,
      r.varianceAbsQty === null ? '' : r.varianceAbsQty,
      r.varianceType === 'Uncounted' ? '' : r.varianceType,
      r.lastRound,
      r.lastUser,
      r.lastDateTime,
    ]),
  ];
}
