import {
  ROUND_REGEX,
  ROUNDS,
  type CycleCountRow,
  type LocalCountEntry,
  type RawAuditRecord,
  type SpreadsheetMapping,
  type SyncBatchResult,
  type SyncRejectedItem,
  type VarianceType,
  type ZoneRouteRule,
} from '../types';
import {
  buildCompositeKey,
  generateClientRecordId,
  getOrCreateDeviceId,
  normalizeKeyPart,
} from './crypto';
import {
  appendSheetRows,
  cycleCountRowsToSheetValues,
  overwriteSheetValues,
  parseCycleCountRows,
  parseRawAuditRows,
  readSheetValues,
} from './googleApi';
import { findZoneRuleInDb, hasExpectedCompositeKey } from './offlineDb';

export const MAX_BATCH_SIZE = 40;
export const MAX_BATCH_BYTES = 100_000; // Literal 100,000 bytes limit matching Code.gs

// Literal 53-file route catalog matching setupAllCycleCountFiles()
const ZONE01_AISLES = new Set('ABCDEFGHIJKLMNOPQ'.split(''));
const ZONE02_AISLES = new Set('CDEFGHIJKLMNOPQR'.split(''));
const TOWER_AISLES = new Set('ABCDEFGHIJKL'.split(''));
const DIRECT_ZONES = new Map<string, string>([
  ['AC1', 'AC1'],
  ['AC2', 'AC2'],
  ['GROUND', 'Ground'],
  ['MASSED', 'Massed'],
]);
const DAMAGED_ZONES = new Set(['DAMAGED', 'EXPIRED', 'RTV', 'D-GROUND']);

export function findZone(
  location: string,
  zones: ZoneRouteRule[]
): ZoneRouteRule | null {
  const normLoc = normalizeKeyPart(location);
  if (!normLoc) return null;
  const exact = zones.find((z) => normalizeKeyPart(z.location) === normLoc);
  return exact ?? null;
}

/**
 * Exact routeForZone logic matching Code.gs:
 * - Zone 01 / Zone 1 -> Zone 01|<Aisle>
 * - Zone 02 / Zone 2 -> Zone 02|<Aisle>
 * - Tower -> Tower|<Aisle>
 * - AC1, AC2, Ground, Massed -> direct name
 * - Damaged, Expired, RTV, D-GROUND -> Damaged_Expired_RTV
 * - Unmapped / unknown -> Unmapped_Dock
 */
export function routeForZone(zoneRule: ZoneRouteRule | null): string {
  if (!zoneRule) return 'Unmapped_Dock';

  const rawZone = zoneRule.zone.replace(/\s+/g, ' ').trim();
  const upperZone = rawZone.toUpperCase();
  const aisle = normalizeKeyPart(zoneRule.aisle);

  if (upperZone === 'ZONE 01' || upperZone === 'ZONE 1') {
    if (aisle && ZONE01_AISLES.has(aisle)) return `Zone 01|${aisle}`;
    return aisle ? `Zone 01|${aisle}` : 'Unmapped_Dock';
  }
  if (upperZone === 'ZONE 02' || upperZone === 'ZONE 2') {
    if (aisle && ZONE02_AISLES.has(aisle)) return `Zone 02|${aisle}`;
    return aisle ? `Zone 02|${aisle}` : 'Unmapped_Dock';
  }
  if (upperZone === 'TOWER') {
    if (aisle && TOWER_AISLES.has(aisle)) return `Tower|${aisle}`;
    return aisle ? `Tower|${aisle}` : 'Unmapped_Dock';
  }

  const direct = DIRECT_ZONES.get(upperZone);
  if (direct) return direct;

  if (DAMAGED_ZONES.has(upperZone)) return 'Damaged_Expired_RTV';

  return 'Unmapped_Dock';
}

export function fileKeyForRoute(routeKey: string): string {
  if (!routeKey || routeKey === 'Unmapped_Dock') return 'Unmapped_Dock';
  if (routeKey.startsWith('Zone 01|')) {
    return `Zone01_${routeKey.split('|')[1]}`;
  }
  if (routeKey.startsWith('Zone 02|')) {
    return `Zone02_${routeKey.split('|')[1]}`;
  }
  if (routeKey.startsWith('Tower|')) {
    return `Tower_${routeKey.split('|')[1]}`;
  }
  return routeKey
    .replace(/\|/g, '_')
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9_-]/g, '');
}

/**
 * Literal validateMove rules matching Code.gs.
 */
export function validateMove(
  entry: LocalCountEntry,
  zones: ZoneRouteRule[],
  expectedKeys: Set<string>,
  lockedRounds: string[]
): { reason: string | null; serverRouteKey: string; serverFileKey: string } {
  const zoneRule = findZone(entry.location, zones);
  const serverRouteKey = routeForZone(zoneRule);
  const serverFileKey = fileKeyForRoute(serverRouteKey);

  if (!entry.clientRecordId.trim()) {
    return { reason: 'Missing ClientRecordId', serverRouteKey, serverFileKey };
  }
  if (!ROUND_REGEX.test(entry.round)) {
    return {
      reason: `Invalid round: ${entry.round}`,
      serverRouteKey,
      serverFileKey,
    };
  }
  if (lockedRounds.includes(entry.round)) {
    return {
      reason: `Round ${entry.round} is locked`,
      serverRouteKey,
      serverFileKey,
    };
  }
  if (entry.mode !== 'ADD' && entry.mode !== 'REPLACE') {
    return { reason: 'Invalid mode', serverRouteKey, serverFileKey };
  }
  if (!Number.isFinite(entry.countedQty) || entry.countedQty < 0) {
    return { reason: 'Invalid quantity', serverRouteKey, serverFileKey };
  }
  if (!entry.location.trim() || !entry.itemNumber.trim()) {
    return {
      reason: 'Location and Item number are required',
      serverRouteKey,
      serverFileKey,
    };
  }
  if ((entry.notes || '').length > 1000) {
    return {
      reason: 'Notes exceed 1000 characters',
      serverRouteKey,
      serverFileKey,
    };
  }
  // Exact Route mismatch guard from Code.gs
  if (
    zones.length > 0 &&
    entry.routeKey.trim() &&
    entry.routeKey.trim() !== serverRouteKey
  ) {
    return { reason: 'Route mismatch', serverRouteKey, serverFileKey };
  }
  if (
    !entry.isNewItem &&
    expectedKeys.size > 0 &&
    !expectedKeys.has(entry.compositeKey)
  ) {
    return {
      reason:
        'Inventory key is not expected; mark an approved found item as new.',
      serverRouteKey,
      serverFileKey,
    };
  }
  return { reason: null, serverRouteKey, serverFileKey };
}

export async function syncBatchToSheet(params: {
  accessToken: string;
  mapping: SpreadsheetMapping;
  entries: LocalCountEntry[];
  zones: ZoneRouteRule[];
  expectedKeys: string[];
  hasZoneCatalog?: boolean;
  hasOnHandCatalog?: boolean;
}): Promise<SyncBatchResult> {
  const {
    accessToken,
    mapping,
    entries,
    zones,
    expectedKeys,
    hasZoneCatalog = false,
    hasOnHandCatalog = false,
  } = params;

  if (entries.length === 0) {
    throw new Error('No pending counts to sync.');
  }
  const batch = entries.slice(0, MAX_BATCH_SIZE);
  const payloadBytes = new TextEncoder().encode(JSON.stringify(batch)).length;
  if (payloadBytes > MAX_BATCH_BYTES) {
    throw new Error(
      `Batch size (${(payloadBytes / 1024).toFixed(1)} KB) exceeds the 100 KB limit.`
    );
  }

  // Read existing ClientRecordIds from Raw_Audit_Log (column A) for idempotency.
  const existingValues = await readSheetValues(
    accessToken,
    mapping.spreadsheetId,
    mapping.rawAuditTab,
    'A:U'
  );
  const existingRows = parseRawAuditRows(existingValues);
  const seenIds = new Set(existingRows.map((r) => r.clientRecordId));

  const expectedSet = new Set(expectedKeys);
  const accepted: string[] = [];
  const duplicate: string[] = [];
  const rejected: SyncRejectedItem[] = [];
  const rowsToAppend: Array<Array<string | number | boolean>> = [];
  const appendedRecords: RawAuditRecord[] = [];

  const serverTimestamp = new Date().toISOString();

  for (const entry of batch) {
    if (seenIds.has(entry.clientRecordId)) {
      duplicate.push(entry.clientRecordId);
      continue;
    }

    const sheetZoneRule = findZone(entry.location, zones);
    let effectiveZones = zones;
    if (!sheetZoneRule && hasZoneCatalog) {
      const catalogZoneRule = await findZoneRuleInDb(entry.location);
      if (catalogZoneRule) {
        effectiveZones = [...zones, catalogZoneRule];
      }
    }

    let effectiveExpected = expectedSet;
    if (
      !entry.isNewItem &&
      expectedSet.size > 0 &&
      !expectedSet.has(entry.compositeKey) &&
      hasOnHandCatalog
    ) {
      const inCatalog = await hasExpectedCompositeKey(entry.compositeKey);
      if (inCatalog) {
        effectiveExpected = new Set(expectedSet);
        effectiveExpected.add(entry.compositeKey);
      }
    }

    const { reason, serverRouteKey, serverFileKey } = validateMove(
      entry,
      effectiveZones,
      effectiveExpected,
      mapping.lockedRounds
    );

    const status = reason ? 'REJECTED' : 'ACCEPTED';
    if (reason) {
      rejected.push({ id: entry.clientRecordId, reason });
    } else {
      accepted.push(entry.clientRecordId);
    }
    seenIds.add(entry.clientRecordId);

    const resolvedRouteKey = serverRouteKey || serverFileKey;
    const normLoc = normalizeKeyPart(entry.location);
    const normItem = normalizeKeyPart(entry.itemNumber);
    const normBatch = normalizeKeyPart(entry.batchNumber);
    const normLp = normalizeKeyPart(entry.licensePlate);

    // Literal 21-column order matching Code.gs Raw_Audit_Log
    rowsToAppend.push([
      entry.clientRecordId,
      resolvedRouteKey,
      entry.round,
      entry.mode,
      entry.userCode,
      entry.deviceId || getOrCreateDeviceId(),
      normLoc,
      entry.scannedBarcode || entry.itemNumber,
      normItem,
      normBatch,
      normLp,
      entry.countedQty,
      entry.notes || '',
      entry.clientTimestamp,
      serverTimestamp,
      status,
      reason ?? '',
      entry.isNewItem ? 'TRUE' : 'FALSE',
      entry.productName || '',
      entry.warehouse || '',
      entry.inventoryStatus || '',
    ]);

    appendedRecords.push({
      clientRecordId: entry.clientRecordId,
      routeKey: resolvedRouteKey,
      round: entry.round,
      mode: entry.mode,
      userCode: entry.userCode,
      deviceId: entry.deviceId || getOrCreateDeviceId(),
      location: normLoc,
      scannedBarcode: entry.scannedBarcode || entry.itemNumber,
      itemNumber: normItem,
      batchNumber: normBatch,
      licensePlate: normLp,
      countedQty: entry.countedQty,
      notes: entry.notes || '',
      clientTimestamp: entry.clientTimestamp,
      serverTimestamp,
      status,
      reason: reason ?? '',
      isNewItem: entry.isNewItem,
      productName: entry.productName || '',
      warehouse: entry.warehouse || '',
      inventoryStatus: entry.inventoryStatus || '',
    });
  }

  if (rowsToAppend.length > 0) {
    await appendSheetRows(
      accessToken,
      mapping.spreadsheetId,
      mapping.rawAuditTab,
      rowsToAppend
    );
  }

  // Multi-file routing: mirror ACCEPTED moves into each zone spreadsheet from Control's FileIndex
  const { routedFiles, routeErrors } = await routeAcceptedToZoneFiles({
    accessToken,
    controlSpreadsheetId: mapping.spreadsheetId,
    acceptedRecords: appendedRecords.filter((r) => r.status === 'ACCEPTED'),
  });

  return {
    accepted,
    duplicate,
    rejected,
    payloadBytes,
    batchCount: batch.length,
    spreadsheetId: mapping.spreadsheetId,
    rawAuditTab: mapping.rawAuditTab,
    appendedRecords,
    routedFiles,
    routeErrors,
  };
}

const fileIndexCache = new Map<
  string,
  { map: Record<string, string>; fetchedAt: number }
>();
const FILE_INDEX_TTL_MS = 5 * 60 * 1000;

async function readControlFileIndexCached(
  accessToken: string,
  controlSpreadsheetId: string
): Promise<Record<string, string>> {
  const cached = fileIndexCache.get(controlSpreadsheetId);
  if (cached && Date.now() - cached.fetchedAt < FILE_INDEX_TTL_MS) {
    return cached.map;
  }
  const map: Record<string, string> = {};
  try {
    const rows = await readSheetValues(
      accessToken,
      controlSpreadsheetId,
      'FileIndex',
      'A2:D'
    );
    for (const r of rows) {
      const fk = String(r[0] ?? '').trim();
      const id = String(r[3] ?? '').trim();
      if (fk && id) map[fk] = id;
    }
    fileIndexCache.set(controlSpreadsheetId, { map, fetchedAt: Date.now() });
  } catch {
    // Single-sheet spreadsheet without FileIndex tab: skip multi-file routing silently
    return {};
  }
  return map;
}

function recordToRawAuditRow(
  rec: RawAuditRecord
): Array<string | number | boolean> {
  return [
    rec.clientRecordId,
    rec.routeKey,
    rec.round,
    rec.mode,
    rec.userCode,
    rec.deviceId,
    rec.location,
    rec.scannedBarcode,
    rec.itemNumber,
    rec.batchNumber,
    rec.licensePlate,
    rec.countedQty,
    rec.notes,
    rec.clientTimestamp,
    rec.serverTimestamp,
    rec.status,
    rec.reason,
    rec.isNewItem ? 'TRUE' : 'FALSE',
    rec.productName,
    rec.warehouse,
    rec.inventoryStatus,
  ];
}

async function routeAcceptedToZoneFiles(params: {
  accessToken: string;
  controlSpreadsheetId: string;
  acceptedRecords: RawAuditRecord[];
}): Promise<{
  routedFiles: string[];
  routeErrors: Array<{ fileKey: string; reason: string }>;
}> {
  const { accessToken, controlSpreadsheetId, acceptedRecords } = params;
  const routedFiles: string[] = [];
  const routeErrors: Array<{ fileKey: string; reason: string }> = [];
  if (acceptedRecords.length === 0) return { routedFiles, routeErrors };

  const fileIndex = await readControlFileIndexCached(
    accessToken,
    controlSpreadsheetId
  );
  if (Object.keys(fileIndex).length === 0) {
    return { routedFiles, routeErrors };
  }

  const grouped = new Map<string, RawAuditRecord[]>();
  for (const rec of acceptedRecords) {
    const fk = fileKeyForRoute(rec.routeKey);
    const arr = grouped.get(fk) ?? [];
    arr.push(rec);
    grouped.set(fk, arr);
  }

  for (const [fk, recs] of grouped.entries()) {
    const targetId = fileIndex[fk] ?? fileIndex.Unmapped_Dock;
    if (!targetId || targetId === controlSpreadsheetId) {
      routeErrors.push({
        fileKey: fk,
        reason: 'Missing target spreadsheet ID in FileIndex',
      });
      continue;
    }

    try {
      // 1. Idempotency check against target zone file's Raw_Audit_Log
      const existingRawValues = await readSheetValues(
        accessToken,
        targetId,
        'Raw_Audit_Log',
        'A:U'
      );
      const existingRaw = parseRawAuditRows(existingRawValues);
      const seenZoneIds = new Set(existingRaw.map((r) => r.clientRecordId));
      const newRecs = recs.filter((r) => !seenZoneIds.has(r.clientRecordId));

      if (newRecs.length > 0) {
        await appendSheetRows(
          accessToken,
          targetId,
          'Raw_Audit_Log',
          newRecs.map(recordToRawAuditRow)
        );
      }

      // 2. Reconcile & update matching Cycle_Count rows inside the zone file
      const ccValues = await readSheetValues(
        accessToken,
        targetId,
        'Cycle_Count',
        'A:AN'
      );
      const baseRows = parseCycleCountRows(ccValues);
      // Only overwrite automatically if composite keys are unique in the tab (no multi-status split collision)
      const uniqueKeys = new Set(baseRows.map((r) => r.compositeKey));
      if (uniqueKeys.size === baseRows.length) {
        const reconciled = reconcileCycleCount(baseRows, [
          ...existingRaw,
          ...newRecs,
        ]);
        await overwriteSheetValues(
          accessToken,
          targetId,
          'Cycle_Count',
          cycleCountRowsToSheetValues(reconciled)
        );
      } else {
        // Fallback: preserve all distinct InventoryStatus rows safely by matching compositeKey + status
        const updatedRows = updateRowsPreservingStatus(baseRows, [
          ...existingRaw,
          ...newRecs,
        ]);
        await overwriteSheetValues(
          accessToken,
          targetId,
          'Cycle_Count',
          cycleCountRowsToSheetValues(updatedRows)
        );
      }

      routedFiles.push(fk);
    } catch (err) {
      routeErrors.push({
        fileKey: fk,
        reason: err instanceof Error ? err.message : 'Zone route write failed',
      });
    }
  }

  return { routedFiles, routeErrors };
}

function updateRowsPreservingStatus(
  baseRows: CycleCountRow[],
  rawAuditRows: RawAuditRecord[]
): CycleCountRow[] {
  const makeKey = (
    loc: string,
    item: string,
    batch: string,
    lp: string,
    invStatus: string
  ) => `${buildCompositeKey(loc, item, batch, lp)}|${normalizeKeyPart(invStatus)}`;

  const byKey = new Map<string, CycleCountRow>();
  for (const row of baseRows) {
    byKey.set(
      makeKey(row.location, row.itemNumber, row.batchNumber, row.licensePlate, row.inventoryStatus),
      { ...row, rounds: { ...row.rounds } }
    );
  }

  const acceptedSorted = rawAuditRows
    .filter((r) => r.status === 'ACCEPTED')
    .sort((a, b) =>
      (a.serverTimestamp || a.clientTimestamp).localeCompare(
        b.serverTimestamp || b.clientTimestamp
      )
    );

  for (const rec of acceptedSorted) {
    const exactKey = makeKey(
      rec.location,
      rec.itemNumber,
      rec.batchNumber,
      rec.licensePlate,
      rec.inventoryStatus
    );
    let target = byKey.get(exactKey);
    if (!target) {
      const comp = buildCompositeKey(
        rec.location,
        rec.itemNumber,
        rec.batchNumber,
        rec.licensePlate
      );
      target = Array.from(byKey.values()).find((r) => r.compositeKey === comp);
    }
    if (!target) {
      const emptyRounds: Record<string, number | null> = {};
      ROUNDS.forEach((r) => {
        emptyRounds[r] = null;
      });
      target = {
        compositeKey: buildCompositeKey(
          rec.location,
          rec.itemNumber,
          rec.batchNumber,
          rec.licensePlate
        ),
        itemNumber: normalizeKeyPart(rec.itemNumber),
        productName: rec.productName || (rec.isNewItem ? 'New Item' : ''),
        warehouse: rec.warehouse || '',
        batchNumber: normalizeKeyPart(rec.batchNumber),
        location: normalizeKeyPart(rec.location),
        inventoryStatus: rec.inventoryStatus || '',
        licensePlate: normalizeKeyPart(rec.licensePlate),
        onHand: 0,
        rounds: emptyRounds,
        countStatus: '',
        finalCounted: null,
        varianceAbsQty: null,
        varianceType: 'Uncounted',
        lastRound: '',
        lastUser: '',
        lastDateTime: '',
      };
      byKey.set(exactKey, target);
    }

    const roundKey = ROUND_REGEX.test(rec.round) ? rec.round : 'R0';
    const current = target.rounds[roundKey];
    if (rec.mode === 'REPLACE' || current === null || current === undefined) {
      target.rounds[roundKey] = rec.countedQty;
    } else {
      target.rounds[roundKey] = Number((current + rec.countedQty).toFixed(4));
    }
    target.countStatus = 'Counted';
    target.lastRound = roundKey;
    target.lastUser = rec.userCode;
    target.lastDateTime = rec.serverTimestamp || rec.clientTimestamp;
  }

  const out: CycleCountRow[] = [];
  for (const row of byKey.values()) {
    let finalCounted: number | null = null;
    let lastRound = '';
    for (let i = ROUNDS.length - 1; i >= 0; i -= 1) {
      const rk = ROUNDS[i];
      const v = row.rounds[rk];
      if (v !== null && v !== undefined) {
        finalCounted = v;
        lastRound = rk;
        break;
      }
    }
    if (finalCounted === null) {
      out.push({ ...row, countStatus: row.countStatus || 'Uncounted', varianceType: 'Uncounted' });
    } else {
      const diff = Number((finalCounted - row.onHand).toFixed(4));
      out.push({
        ...row,
        countStatus: 'Counted',
        finalCounted,
        varianceAbsQty: Math.abs(diff),
        varianceType: diff === 0 ? 'Match' : diff > 0 ? 'Over' : 'Short',
        lastRound: lastRound || row.lastRound,
      });
    }
  }
  return out;
}

/**
 * Exact updateOneRoute reconciliation logic matching Code.gs:
 * - Processes ACCEPTED rows from Raw_Audit_Log chronologically (ADD sums, REPLACE overrides).
 * - Adds approved new items (isNewItem=true) as new rows with On-hand = 0.
 * - Special R0 rule: for every (Location, Item number) counted in R0, all uncounted
 *   Batch/License plate rows for that same (Location, Item number) get Counted_R0 = 0.
 * - Quantity = |On-hand - Final_Counted| (absolute value).
 * - VarianceType = 'Over' | 'Short' | 'Match'.
 * - Tracks CountStatus, Last_Round, Last_User, Last_Date_Time.
 */
export function reconcileCycleCount(
  baseRows: CycleCountRow[],
  rawAuditRows: RawAuditRecord[]
): CycleCountRow[] {
  const byKey = new Map<string, CycleCountRow>();

  for (const row of baseRows) {
    byKey.set(row.compositeKey, {
      ...row,
      rounds: { ...row.rounds },
    });
  }

  const acceptedSorted = rawAuditRows
    .filter((r) => r.status === 'ACCEPTED')
    .sort((a, b) =>
      (a.serverTimestamp || a.clientTimestamp).localeCompare(
        b.serverTimestamp || b.clientTimestamp
      )
    );

  // Track which (Location|Item number) pairs received at least one R0 count
  const r0TouchedLocItem = new Set<string>();

  for (const rec of acceptedSorted) {
    const compKey = buildCompositeKey(
      rec.location,
      rec.itemNumber,
      rec.batchNumber,
      rec.licensePlate
    );

    let target = byKey.get(compKey);
    if (!target) {
      const emptyRounds: Record<string, number | null> = {};
      ROUNDS.forEach((r) => {
        emptyRounds[r] = null;
      });
      target = {
        compositeKey: compKey,
        itemNumber: normalizeKeyPart(rec.itemNumber),
        productName: rec.productName || (rec.isNewItem ? 'New Item' : ''),
        warehouse: rec.warehouse || '',
        batchNumber: normalizeKeyPart(rec.batchNumber),
        location: normalizeKeyPart(rec.location),
        inventoryStatus: rec.inventoryStatus || '',
        licensePlate: normalizeKeyPart(rec.licensePlate),
        onHand: 0,
        rounds: emptyRounds,
        countStatus: '',
        finalCounted: null,
        varianceAbsQty: null,
        varianceType: 'Uncounted',
        lastRound: '',
        lastUser: '',
        lastDateTime: '',
      };
      byKey.set(compKey, target);
    } else {
      if (!target.productName && rec.productName) target.productName = rec.productName;
      if (!target.warehouse && rec.warehouse) target.warehouse = rec.warehouse;
      if (!target.inventoryStatus && rec.inventoryStatus) {
        target.inventoryStatus = rec.inventoryStatus;
      }
    }

    const roundKey = ROUND_REGEX.test(rec.round) ? rec.round : 'R0';
    const current = target.rounds[roundKey];
    if (rec.mode === 'REPLACE' || current === null || current === undefined) {
      target.rounds[roundKey] = rec.countedQty;
    } else {
      target.rounds[roundKey] = Number((current + rec.countedQty).toFixed(4));
    }

    if (roundKey === 'R0') {
      r0TouchedLocItem.add(
        `${normalizeKeyPart(rec.location)}|${normalizeKeyPart(rec.itemNumber)}`
      );
    }

    target.countStatus = 'Counted';
    target.lastRound = roundKey;
    target.lastUser = rec.userCode;
    target.lastDateTime = rec.serverTimestamp || rec.clientTimestamp;
  }

  // Apply special R0 zeroing rule matching Code.gs
  if (r0TouchedLocItem.size > 0) {
    for (const row of byKey.values()) {
      const locItemKey = `${normalizeKeyPart(row.location)}|${normalizeKeyPart(
        row.itemNumber
      )}`;
      if (
        r0TouchedLocItem.has(locItemKey) &&
        (row.rounds.R0 === null || row.rounds.R0 === undefined)
      ) {
        row.rounds.R0 = 0;
        if (!row.countStatus) {
          row.countStatus = 'Counted';
        }
      }
    }
  }

  const result: CycleCountRow[] = [];
  for (const row of byKey.values()) {
    let finalCounted: number | null = null;
    for (let i = ROUNDS.length - 1; i >= 0; i--) {
      const val = row.rounds[ROUNDS[i]];
      if (val !== null && val !== undefined) {
        finalCounted = val;
        break;
      }
    }

    let varianceAbsQty: number | null = null;
    let varianceType: VarianceType = 'Uncounted';
    if (finalCounted !== null) {
      // Exact Code.gs formula: Quantity = |On-hand - Final_Counted|
      varianceAbsQty = Number(Math.abs(row.onHand - finalCounted).toFixed(4));
      if (finalCounted === row.onHand) varianceType = 'Match';
      else if (finalCounted > row.onHand) varianceType = 'Over';
      else varianceType = 'Short';
    }

    result.push({
      ...row,
      countStatus: finalCounted !== null ? 'Counted' : row.countStatus,
      finalCounted,
      varianceAbsQty,
      varianceType,
    });
  }

  return result.sort((a, b) => a.compositeKey.localeCompare(b.compositeKey));
}

/**
 * Generates exact synthetic isolated test cases matching the user's QA plan:
 * - Operator: TEST-OP-001
 * - Location: TEST-LOC-01 -> Zone 01|A (Zone01_A)
 * - Accepted move: isNewItem = true, countedQty = 1
 * - Rejected move: countedQty = -1 ('Invalid quantity')
 */
export function buildSyntheticTestBatch(
  operatorId = 'TEST-OP-001',
  testLocation = 'TEST-LOC-01',
  round = 'R0'
): LocalCountEntry[] {
  const now = new Date().toISOString();
  const deviceId = getOrCreateDeviceId();
  const loc = normalizeKeyPart(testLocation);
  const userCode = normalizeKeyPart(operatorId);

  const acceptedId = generateClientRecordId('QA-ACC');
  const rejectedId = generateClientRecordId('QA-REJ');

  const accItem = 'TEST-ITEM-01';
  const accBatch = 'B01';
  const accLp = 'LP01';

  const acceptedEntry: LocalCountEntry = {
    clientRecordId: acceptedId,
    routeKey: 'Zone 01|A',
    fileKey: 'Zone01_A',
    round,
    mode: 'ADD',
    userCode,
    deviceId,
    location: loc,
    scannedBarcode: accItem,
    itemNumber: accItem,
    batchNumber: accBatch,
    licensePlate: accLp,
    compositeKey: buildCompositeKey(loc, accItem, accBatch, accLp),
    countedQty: 1,
    notes: 'QA accepted move (isNewItem=true, qty=1)',
    clientTimestamp: now,
    isNewItem: true,
    productName: 'Test Item Accepted',
    warehouse: 'WH01',
    inventoryStatus: 'Available',
    status: 'PENDING',
  };

  const rejectedEntry: LocalCountEntry = {
    clientRecordId: rejectedId,
    routeKey: 'Zone 01|A',
    fileKey: 'Zone01_A',
    round,
    mode: 'ADD',
    userCode,
    deviceId,
    location: loc,
    scannedBarcode: accItem,
    itemNumber: accItem,
    batchNumber: 'B-ERR',
    licensePlate: 'LP-ERR',
    compositeKey: buildCompositeKey(loc, accItem, 'B-ERR', 'LP-ERR'),
    countedQty: -1,
    notes: 'QA rejected move (countedQty=-1 -> Invalid quantity)',
    clientTimestamp: now,
    isNewItem: false,
    productName: 'Test Item Invalid Qty',
    warehouse: 'WH01',
    inventoryStatus: 'Available',
    status: 'PENDING',
  };

  return [acceptedEntry, rejectedEntry];
}
