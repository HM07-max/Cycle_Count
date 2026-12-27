import {
  CONFIG_HEADERS,
  CYCLE_COUNT_HEADERS,
  RAW_AUDIT_LOG_HEADERS,
  type ZoneRouteRule,
} from '../types';
import { buildCompositeKey, normalizeKeyPart } from './crypto';
import { AuthExpiredError } from './googleApi';
import { fileKeyForRoute, routeForZone } from './syncEngine';

export const DEFAULT_QA_ROOT_FOLDER_ID = '1so0_Nrwp1hVF58zac-qMZZ6k8n73LAYP';
export const QA_CONTROL_FILE_NAME = 'QA_CycleCount_Control';
export const QA_SEED_BATCH_SIZE = 300;
const QA_STATE_STORAGE_KEY = 'cc_qa_provision_state_v1';

const FILE_INDEX_HEADERS = [
  'FileKey',
  'Folder',
  'FileName',
  'SpreadsheetId',
  'UpdatedAt',
] as const;

export interface QaRouteFileSpec {
  fileKey: string;
  folder: string;
  fileName: string;
}

export interface QaProvisionConfig {
  rootFolderId: string;
  zoneSpreadsheetId: string;
  zoneSheetName: string;
  onHandSpreadsheetId: string;
  onHandSheetName: string;
  seedTargetVersion: string;
}

export interface QaProvisionState {
  config: QaProvisionConfig;
  controlSpreadsheetId: string;
  setupCursor: number;
  setupDone: boolean;
  seedCursor: number;
  seedTotalUnique: number;
  seedBatchCount: number;
  seedInserted: number;
  seedSkippedDup: number;
  seedUnmappedCount: number;
  seedDoneVersion: string;
  updatedAt: string;
}

export interface QaVerificationReport {
  folderName: string;
  folderId: string;
  controlSpreadsheetId: string | null;
  controlFileName: string | null;
  zoneTitle: string;
  zoneTabs: string[];
  zoneSelectedTab: string;
  zoneRowCount: number;
  onHandTitle: string;
  onHandTabs: string[];
  onHandSelectedTab: string;
  onHandRowCount: number;
  existingIndexedCount: number;
}

export function extractDriveId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([A-Za-z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];
  const sheetMatch = trimmed.match(/\/d\/([A-Za-z0-9_-]{10,})/);
  if (sheetMatch) return sheetMatch[1];
  const idParam = trimmed.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (idParam) return idParam[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return '';
}

export function buildQaRouteFileCatalog(): QaRouteFileSpec[] {
  const list: QaRouteFileSpec[] = [];
  for (const ch of 'ABCDEFGHIJKLMNOPQ') {
    list.push({
      fileKey: `Zone01_${ch}`,
      folder: 'Zone 01',
      fileName: `QA_Zone01_${ch}`,
    });
  }
  for (const ch of 'CDEFGHIJKLMNOPQR') {
    list.push({
      fileKey: `Zone02_${ch}`,
      folder: 'Zone 02',
      fileName: `QA_Zone02_${ch}`,
    });
  }
  for (const ch of 'ABCDEFGHIJKL') {
    list.push({
      fileKey: `Tower_${ch}`,
      folder: 'Tower',
      fileName: `QA_Tower_${ch}`,
    });
  }
  list.push({ fileKey: 'AC1', folder: 'AC1', fileName: 'QA_AC1' });
  list.push({ fileKey: 'AC2', folder: 'AC2_Ground_Massed', fileName: 'QA_AC2' });
  list.push({
    fileKey: 'Ground',
    folder: 'AC2_Ground_Massed',
    fileName: 'QA_Ground',
  });
  list.push({
    fileKey: 'Massed',
    folder: 'AC2_Ground_Massed',
    fileName: 'QA_Massed',
  });
  list.push({
    fileKey: 'Damaged_Expired_RTV',
    folder: 'Damaged_Expired_RTV',
    fileName: 'QA_Damaged_Expired_RTV',
  });
  list.push({
    fileKey: 'Unmapped_Dock',
    folder: 'Unmapped_Dock',
    fileName: 'QA_Unmapped_Dock',
  });
  return list;
}

export function getInitialQaProvisionState(): QaProvisionState {
  return {
    config: {
      rootFolderId: DEFAULT_QA_ROOT_FOLDER_ID,
      zoneSpreadsheetId: '',
      zoneSheetName: '',
      onHandSpreadsheetId: '',
      onHandSheetName: '',
      seedTargetVersion: 'qa-v1',
    },
    controlSpreadsheetId: '',
    setupCursor: 0,
    setupDone: false,
    seedCursor: 0,
    seedTotalUnique: 0,
    seedBatchCount: 0,
    seedInserted: 0,
    seedSkippedDup: 0,
    seedUnmappedCount: 0,
    seedDoneVersion: '',
    updatedAt: '',
  };
}

export function readQaProvisionState(): QaProvisionState {
  const base = getInitialQaProvisionState();
  try {
    const raw = window.localStorage.getItem(QA_STATE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<QaProvisionState>;
    return {
      ...base,
      ...parsed,
      config: {
        ...base.config,
        ...(parsed.config ?? {}),
        rootFolderId:
          parsed.config?.rootFolderId || DEFAULT_QA_ROOT_FOLDER_ID,
      },
    };
  } catch {
    return base;
  }
}

export function writeQaProvisionState(state: QaProvisionState): void {
  try {
    window.localStorage.setItem(
      QA_STATE_STORAGE_KEY,
      JSON.stringify({ ...state, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage errors
  }
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function quoteSheetTab(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function apiFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit,
  retries = 3
): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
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

    if ((res.status === 429 || res.status === 503 || res.status === 500) && attempt < retries) {
      await sleep(1200 * (attempt + 1));
      continue;
    }

    if (!res.ok) {
      let msg = `Google API error (${res.status})`;
      try {
        const body = await res.json();
        if (body?.error?.message) {
          msg = `${msg}: ${body.error.message}`;
        }
      } catch {
        // Keep status message
      }
      throw new Error(msg);
    }

    return (await res.json()) as T;
  }
  throw new Error('Google API request failed after retries.');
}

async function findChildByName(
  token: string,
  parentId: string,
  name: string,
  mimeType: string
): Promise<{ id: string; name: string } | null> {
  const q = `'${escapeDriveQuery(parentId)}' in parents and name='${escapeDriveQuery(
    name
  )}' and mimeType='${mimeType}' and trashed=false`;
  const params = new URLSearchParams({
    q,
    pageSize: '5',
    fields: 'files(id,name)',
  });
  const data = await apiFetch<{ files?: Array<{ id: string; name: string }> }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );
  return data.files?.[0] ?? null;
}

async function ensureSubfolder(
  token: string,
  parentId: string,
  name: string
): Promise<string> {
  const existing = await findChildByName(
    token,
    parentId,
    name,
    'application/vnd.google-apps.folder'
  );
  if (existing) return existing.id;

  const created = await apiFetch<{ id: string }>(
    'https://www.googleapis.com/drive/v3/files?fields=id,name',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      }),
    }
  );
  return created.id;
}

async function getSheetTabs(
  token: string,
  spreadsheetId: string
): Promise<{ title: string; sheets: Array<{ sheetId: number; title: string; rowCount: number }> }> {
  const params = new URLSearchParams({
    fields: 'properties.title,sheets.properties(sheetId,title,gridProperties.rowCount)',
  });
  const data = await apiFetch<{
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number };
      };
    }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?${params.toString()}`,
    token
  );
  return {
    title: data.properties?.title ?? spreadsheetId,
    sheets: (data.sheets ?? []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? '',
      rowCount: s.properties?.gridProperties?.rowCount ?? 0,
    })),
  };
}

async function readValues(
  token: string,
  spreadsheetId: string,
  tabName: string,
  rangeSuffix = 'A:Z'
): Promise<string[][]> {
  const fullRange = `${quoteSheetTab(tabName)}!${rangeSuffix}`;
  const data = await apiFetch<{ values?: unknown[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(fullRange)}?valueRenderOption=UNFORMATTED_VALUE`,
    token
  );
  return (data.values ?? []).map((r) => r.map((c) => String(c ?? '')));
}

async function appendValues(
  token: string,
  spreadsheetId: string,
  tabName: string,
  rows: Array<Array<string | number | boolean>>
): Promise<void> {
  if (rows.length === 0) return;
  const fullRange = `${quoteSheetTab(tabName)}!A1`;
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(fullRange)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: rows }),
    }
  );
}

async function ensureSpreadsheetTabsWithHeaders(
  token: string,
  spreadsheetId: string,
  tabSpecs: Array<{ title: string; headers: readonly string[] }>
): Promise<void> {
  const meta = await getSheetTabs(token, spreadsheetId);
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  const requests: Array<Record<string, unknown>> = [];

  for (const spec of tabSpecs) {
    if (!existingTitles.has(spec.title)) {
      requests.push({
        addSheet: {
          properties: {
            title: spec.title,
            gridProperties: {
              rowCount: 1000,
              columnCount: Math.max(spec.headers.length, 10),
              frozenRowCount: 1,
            },
          },
        },
      });
    }
  }

  // Delete empty default Sheet1 if we added required tabs
  const defaultSheet = meta.sheets.find((s) => s.title === 'Sheet1');
  if (defaultSheet && requests.length > 0 && !tabSpecs.some((t) => t.title === 'Sheet1')) {
    requests.push({
      deleteSheet: { sheetId: defaultSheet.sheetId },
    });
  }

  if (requests.length > 0) {
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      }
    );
  }

  // Ensure row 1 headers exist on each tab without overwriting non-empty sheets
  for (const spec of tabSpecs) {
    const firstRow = await readValues(token, spreadsheetId, spec.title, '1:1');
    const hasHeader = firstRow.length > 0 && firstRow[0].some((cell) => cell.trim() !== '');
    if (!hasHeader) {
      await apiFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(`${quoteSheetTab(spec.title)}!A1`)}?valueInputOption=RAW`,
        token,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [[...spec.headers]] }),
        }
      );
    }
  }
}

async function createOrFindSpreadsheetInFolder(
  token: string,
  folderId: string,
  fileName: string,
  tabSpecs: Array<{ title: string; headers: readonly string[] }>
): Promise<{ id: string; created: boolean }> {
  const existing = await findChildByName(
    token,
    folderId,
    fileName,
    'application/vnd.google-apps.spreadsheet'
  );
  if (existing) {
    await ensureSpreadsheetTabsWithHeaders(token, existing.id, tabSpecs);
    return { id: existing.id, created: false };
  }

  const created = await apiFetch<{ id: string }>(
    'https://www.googleapis.com/drive/v3/files?fields=id,name',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        name: fileName,
        mimeType: 'application/vnd.google-apps.spreadsheet',
        parents: [folderId],
      }),
    }
  );
  await ensureSpreadsheetTabsWithHeaders(token, created.id, tabSpecs);
  return { id: created.id, created: true };
}

const CONTROL_TAB_SPECS = [
  { title: 'Config', headers: CONFIG_HEADERS },
  { title: 'Raw_Audit_Log', headers: RAW_AUDIT_LOG_HEADERS },
  { title: 'Cycle_Count', headers: CYCLE_COUNT_HEADERS },
  { title: 'FileIndex', headers: FILE_INDEX_HEADERS },
];

const ZONE_FILE_TAB_SPECS = [
  { title: 'Raw_Audit_Log', headers: RAW_AUDIT_LOG_HEADERS },
  { title: 'Cycle_Count', headers: CYCLE_COUNT_HEADERS },
];

async function readFileIndexMap(
  token: string,
  controlId: string
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  try {
    const rows = await readValues(token, controlId, 'FileIndex', 'A2:D');
    for (const r of rows) {
      const fk = (r[0] ?? '').trim();
      const id = (r[3] ?? '').trim();
      if (fk && id) map[fk] = id;
    }
  } catch {
    // Empty or not created yet
  }
  return map;
}

export async function verifyQaEnvironment(
  token: string,
  config: QaProvisionConfig
): Promise<QaVerificationReport> {
  const folderId = extractDriveId(config.rootFolderId);
  if (!folderId) throw new Error('Invalid QA Folder ID or URL.');

  const folder = await apiFetch<{ id: string; name: string; mimeType: string; trashed?: boolean }>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      folderId
    )}?fields=id,name,mimeType,trashed`,
    token
  );
  if (folder.trashed) {
    throw new Error('Selected QA folder is in Trash.');
  }
  if (folder.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error('Provided ID is not a Google Drive folder.');
  }

  const controlFound = await findChildByName(
    token,
    folderId,
    QA_CONTROL_FILE_NAME,
    'application/vnd.google-apps.spreadsheet'
  );
  let existingIndexedCount = 0;
  if (controlFound) {
    const idxMap = await readFileIndexMap(token, controlFound.id);
    existingIndexedCount = Object.keys(idxMap).length;
  }

  const zoneId = extractDriveId(config.zoneSpreadsheetId);
  if (!zoneId) throw new Error('Select or enter a valid Zone QA Spreadsheet ID.');
  const zoneMeta = await getSheetTabs(token, zoneId);
  const zoneTabs = zoneMeta.sheets.map((s) => s.title);
  const zoneSelectedTab =
    zoneTabs.find((t) => t === config.zoneSheetName) ??
    zoneTabs.find((t) => t.toLowerCase().includes('zone')) ??
    zoneTabs[0] ??
    '';
  const zoneTabObj = zoneMeta.sheets.find((s) => s.title === zoneSelectedTab);

  const onHandId = extractDriveId(config.onHandSpreadsheetId);
  if (!onHandId) throw new Error('Select or enter a valid On-Hand QA Spreadsheet ID.');
  const onHandMeta = await getSheetTabs(token, onHandId);
  const onHandTabs = onHandMeta.sheets.map((s) => s.title);
  const onHandSelectedTab =
    onHandTabs.find((t) => t === config.onHandSheetName) ??
    onHandTabs.find((t) => /on.?hand|physical|inventory/i.test(t)) ??
    onHandTabs[0] ??
    '';
  const onHandTabObj = onHandMeta.sheets.find((s) => s.title === onHandSelectedTab);

  return {
    folderId: folder.id,
    folderName: folder.name,
    controlSpreadsheetId: controlFound?.id ?? null,
    controlFileName: controlFound?.name ?? null,
    zoneTitle: zoneMeta.title,
    zoneTabs,
    zoneSelectedTab,
    zoneRowCount: zoneTabObj?.rowCount ?? 0,
    onHandTitle: onHandMeta.title,
    onHandTabs,
    onHandSelectedTab,
    onHandRowCount: onHandTabObj?.rowCount ?? 0,
    existingIndexedCount,
  };
}

export async function runQaSetupFiles(params: {
  token: string;
  state: QaProvisionState;
  shouldPause: () => boolean;
  onProgress: (nextState: QaProvisionState, statusText: string) => void;
}): Promise<QaProvisionState> {
  const { token, shouldPause, onProgress } = params;
  const folderId = extractDriveId(params.state.config.rootFolderId);
  if (!folderId) throw new Error('Invalid QA Folder ID.');

  let next: QaProvisionState = {
    ...params.state,
    config: { ...params.state.config, rootFolderId: folderId },
  };

  // 1. Ensure Control Spreadsheet inside QA folder
  onProgress(next, QA_CONTROL_FILE_NAME);
  const controlRes = await createOrFindSpreadsheetInFolder(
    token,
    folderId,
    QA_CONTROL_FILE_NAME,
    CONTROL_TAB_SPECS
  );
  next = { ...next, controlSpreadsheetId: controlRes.id };
  writeQaProvisionState(next);

  const indexedMap = await readFileIndexMap(token, controlRes.id);
  const catalog = buildQaRouteFileCatalog();
  const folderCache: Record<string, string> = {};

  let cursor = Math.max(0, Math.min(next.setupCursor, catalog.length));
  if (cursor >= catalog.length && Object.keys(indexedMap).length < catalog.length) {
    cursor = 0;
  }

  while (cursor < catalog.length) {
    if (shouldPause()) {
      next = { ...next, setupCursor: cursor, setupDone: false };
      writeQaProvisionState(next);
      return next;
    }

    const spec = catalog[cursor];
    onProgress(next, `${spec.folder} / ${spec.fileName}`);

    if (!indexedMap[spec.fileKey]) {
      if (!folderCache[spec.folder]) {
        folderCache[spec.folder] = await ensureSubfolder(
          token,
          folderId,
          spec.folder
        );
      }
      const res = await createOrFindSpreadsheetInFolder(
        token,
        folderCache[spec.folder],
        spec.fileName,
        ZONE_FILE_TAB_SPECS
      );
      indexedMap[spec.fileKey] = res.id;
      await appendValues(token, controlRes.id, 'FileIndex', [
        [spec.fileKey, spec.folder, spec.fileName, res.id, new Date().toISOString()],
      ]);
      // Gentle pause to respect Google Drive/Sheets burst quotas
      await sleep(160);
    }

    cursor += 1;
    next = {
      ...next,
      setupCursor: cursor,
      setupDone: cursor >= catalog.length,
    };
    writeQaProvisionState(next);
    onProgress(next, `${spec.folder} / ${spec.fileName}`);
  }

  next = { ...next, setupCursor: catalog.length, setupDone: true };
  writeQaProvisionState(next);
  return next;
}

function cell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return '';
  return String(row[idx] ?? '');
}

function headerIndex(headers: string[], candidates: string[]): number {
  const norm = headers.map((h) => normalizeKeyPart(h).replace(/[^A-Z0-9]/g, ''));
  for (const c of candidates) {
    const want = normalizeKeyPart(c).replace(/[^A-Z0-9]/g, '');
    const idx = norm.indexOf(want);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseDecimalSafe(val: string): number {
  const cleaned = String(val ?? '').replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : 0;
}

interface AggregatedSeedItem {
  seedKey: string;
  itemNumber: string;
  productName: string;
  warehouse: string;
  batchNumber: string;
  location: string;
  inventoryStatus: string;
  licensePlate: string;
  onHand: number;
}

async function loadZoneMap(
  token: string,
  spreadsheetId: string,
  tabName: string
): Promise<Map<string, ZoneRouteRule>> {
  const rows = await readValues(token, spreadsheetId, tabName, 'A:Z');
  const map = new Map<string, ZoneRouteRule>();
  if (rows.length <= 1) return map;
  const h = rows[0];
  const locIdx = headerIndex(h, ['location', 'loc', 'wmslocationid']);
  const zoneIdx = headerIndex(h, ['zone', 'zone id', 'zoneid']);
  const aisleIdx = headerIndex(h, ['aisle', 'aisleid']);
  const whIdx = headerIndex(h, ['warehouse', 'wh', 'inventlocationid']);
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r) continue;
    const loc = normalizeKeyPart(cell(r, locIdx));
    if (!loc) continue;
    map.set(loc, {
      warehouse: cell(r, whIdx).trim(),
      location: loc,
      checkDigits: '',
      locationProfileId: '',
      zoneId: '',
      zone: cell(r, zoneIdx).trim(),
      aisle: normalizeKeyPart(cell(r, aisleIdx)),
      rack: '',
      level: '',
      bin: '',
    });
  }
  return map;
}

async function loadAggregatedOnHand(
  token: string,
  spreadsheetId: string,
  tabName: string
): Promise<AggregatedSeedItem[]> {
  const rows = await readValues(token, spreadsheetId, tabName, 'A:Z');
  if (rows.length <= 1) return [];
  const h = rows[0];
  const itemIdx = headerIndex(h, ['item number', 'itemnumber', 'item', 'sku']);
  const nameIdx = headerIndex(h, ['product name', 'productname', 'description', 'item name']);
  const whIdx = headerIndex(h, ['warehouse', 'wh', 'inventlocationid']);
  const batchIdx = headerIndex(h, ['batch number', 'batchnumber', 'batch', 'lot']);
  const locIdx = headerIndex(h, ['location', 'loc', 'wmslocationid']);
  const statusIdx = headerIndex(h, ['inventory status', 'inventorystatus', 'status']);
  const lpIdx = headerIndex(h, ['license plate', 'licenseplate', 'lp', 'licenseplateid']);
  const qtyIdx = headerIndex(h, [
    'physical inventory',
    'physicalinventory',
    'on-hand',
    'onhand',
    'qty',
    'available physical',
  ]);

  if (locIdx < 0 || itemIdx < 0) {
    throw new Error(
      `Missing required columns in On-Hand tab "${tabName}". Found headers: ${h
        .filter(Boolean)
        .slice(0, 12)
        .join(', ')}`
    );
  }

  const map = new Map<string, AggregatedSeedItem>();
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r) continue;
    const loc = normalizeKeyPart(cell(r, locIdx));
    const item = normalizeKeyPart(cell(r, itemIdx));
    if (!loc || !item) continue;
    const batch = normalizeKeyPart(cell(r, batchIdx));
    const lp = normalizeKeyPart(cell(r, lpIdx));
    const invStatus = cell(r, statusIdx).trim();
    const qty = parseDecimalSafe(cell(r, qtyIdx));
    const seedKey = `${buildCompositeKey(loc, item, batch, lp)}|${normalizeKeyPart(invStatus)}`;
    const existing = map.get(seedKey);
    if (!existing) {
      map.set(seedKey, {
        seedKey,
        itemNumber: item,
        productName: cell(r, nameIdx).trim(),
        warehouse: cell(r, whIdx).trim(),
        batchNumber: batch,
        location: loc,
        inventoryStatus: invStatus,
        licensePlate: lp,
        onHand: qty,
      });
    } else {
      existing.onHand = Math.round((existing.onHand + qty) * 1e6) / 1e6;
    }
  }
  return Array.from(map.values());
}

function buildSeedRow(rec: AggregatedSeedItem): Array<string | number> {
  const blanks = Array.from({ length: 21 }, () => '');
  return [
    rec.itemNumber,
    rec.productName,
    rec.warehouse,
    rec.batchNumber,
    rec.location,
    rec.inventoryStatus,
    rec.licensePlate,
    rec.onHand,
    ...blanks,
    'Uncounted',
    '',
    '',
    'Uncounted',
    '',
    '',
    '',
  ];
}

export async function runQaSeedBatches(params: {
  token: string;
  state: QaProvisionState;
  shouldPause: () => boolean;
  onProgress: (nextState: QaProvisionState, statusText: string) => void;
}): Promise<QaProvisionState> {
  const { token, shouldPause, onProgress } = params;
  let next = { ...params.state };
  if (!next.setupDone || !next.controlSpreadsheetId) {
    throw new Error('Finish creating the 51+1 QA files first.');
  }

  const targetVersion = next.config.seedTargetVersion.trim() || 'qa-v1';
  if (next.seedDoneVersion === targetVersion) {
    return next;
  }

  const zoneId = extractDriveId(next.config.zoneSpreadsheetId);
  const onHandId = extractDriveId(next.config.onHandSpreadsheetId);
  if (!zoneId || !onHandId) {
    throw new Error('Zone and On-Hand spreadsheet IDs are required.');
  }

  onProgress(next, 'Reading FileIndex, Zone, and On-Hand...');
  const [fileMap, zoneMap, onHandItems] = await Promise.all([
    readFileIndexMap(token, next.controlSpreadsheetId),
    loadZoneMap(token, zoneId, next.config.zoneSheetName),
    loadAggregatedOnHand(token, onHandId, next.config.onHandSheetName),
  ]);

  next = { ...next, seedTotalUnique: onHandItems.length };
  writeQaProvisionState(next);

  const existingKeysCache: Record<string, Set<string>> = {};

  while (next.seedCursor < onHandItems.length) {
    if (shouldPause()) {
      writeQaProvisionState(next);
      return next;
    }

    const slice = onHandItems.slice(
      next.seedCursor,
      next.seedCursor + QA_SEED_BATCH_SIZE
    );
    const grouped = new Map<string, AggregatedSeedItem[]>();
    let batchUnmapped = 0;

    for (const rec of slice) {
      const zRule = zoneMap.get(rec.location) ?? null;
      const route = routeForZone(zRule);
      const fk = fileKeyForRoute(route);
      if (fk === 'Unmapped_Dock') batchUnmapped += 1;
      const arr = grouped.get(fk) ?? [];
      arr.push(rec);
      grouped.set(fk, arr);
    }

    let insertedThisBatch = 0;
    let skippedThisBatch = 0;

    for (const [fk, recs] of grouped.entries()) {
      const targetId = fileMap[fk] ?? fileMap.Unmapped_Dock;
      if (!targetId) continue;

      if (!existingKeysCache[targetId]) {
        const existingRows = await readValues(
          token,
          targetId,
          'Cycle_Count',
          'A2:G'
        );
        const set = new Set<string>();
        for (const r of existingRows) {
          set.add(
            `${buildCompositeKey(r[4] ?? '', r[0] ?? '', r[3] ?? '', r[6] ?? '')}|${normalizeKeyPart(
              r[5] ?? ''
            )}`
          );
        }
        existingKeysCache[targetId] = set;
      }

      const keySet = existingKeysCache[targetId];
      const toAppend: Array<Array<string | number>> = [];
      for (const rec of recs) {
        if (keySet.has(rec.seedKey)) {
          skippedThisBatch += 1;
          continue;
        }
        keySet.add(rec.seedKey);
        toAppend.push(buildSeedRow(rec));
        insertedThisBatch += 1;
      }

      if (toAppend.length > 0) {
        await appendValues(token, targetId, 'Cycle_Count', toAppend);
        await sleep(120);
      }
    }

    const nextCursor = next.seedCursor + slice.length;
    const done = nextCursor >= onHandItems.length;
    next = {
      ...next,
      seedCursor: nextCursor,
      seedBatchCount: next.seedBatchCount + 1,
      seedInserted: next.seedInserted + insertedThisBatch,
      seedSkippedDup: next.seedSkippedDup + skippedThisBatch,
      seedUnmappedCount: next.seedUnmappedCount + batchUnmapped,
      seedDoneVersion: done ? targetVersion : '',
    };
    writeQaProvisionState(next);
    onProgress(
      next,
      `Batch #${next.seedBatchCount} • ${nextCursor} / ${onHandItems.length}`
    );
  }

  if (onHandItems.length === 0) {
    next = { ...next, seedDoneVersion: targetVersion };
    writeQaProvisionState(next);
  }

  return next;
}
