import type {
  CatalogMeta,
  MasterItemRecord,
  OnHandCatalogRow,
  ZoneCatalogSummary,
  ZoneRouteRule,
} from '../types';
import { buildCompositeKey, normalizeKeyPart } from './crypto';
import { AuthExpiredError, getSpreadsheetMetadata, readSheetValues } from './googleApi';
import {
  getAllMasterItems,
  getAllOnHandRows,
  getAllZoneRules,
  getCatalogStats,
  replaceMasterCatalog,
  replaceOnHandCatalog,
  replaceZoneCatalog,
} from './offlineDb';
import {
  DEFAULT_QA_ROOT_FOLDER_ID,
  readQaProvisionState,
  writeQaProvisionState,
} from './qaProvisionService';
import { fetchDataChunkViaGas, fetchDataManifestViaGas } from './userService';

const SHARED_DATA_FOLDER_NAME = '_AppSharedData';
const DATA_MANIFEST_TAB = 'Data_Manifest';
const SYNCED_VERSION_KEY = 'cc_synced_data_version_v1';
const CHUNK_TARGET_BYTES = 1_400_000;

export interface SharedChunkRef {
  fileId: string;
  part: number;
  count: number;
  bytes: number;
}

export interface SharedQaSummary {
  setupDone: boolean;
  setupCursor: number;
  seedDoneVersion: string;
  seedTotalUnique: number;
  seedInserted: number;
}

export interface SharedDataManifest {
  version: string;
  publishedAt: string;
  publishedBy: string;
  controlSpreadsheetId: string;
  rootFolderId: string;
  qaSummary: SharedQaSummary;
  counts: {
    zone: number;
    onHand: number;
    master: number;
    masterBarcodes: number;
  };
  chunks: {
    zone: SharedChunkRef[];
    onHand: SharedChunkRef[];
    master: SharedChunkRef[];
  };
}

export interface SharedDataProgress {
  pct: number;
  label: string;
}

export function readSyncedDataVersion(): string {
  try {
    return (window.localStorage.getItem(SYNCED_VERSION_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function writeSyncedDataVersion(version: string): void {
  try {
    if (!version.trim()) {
      window.localStorage.removeItem(SYNCED_VERSION_KEY);
    } else {
      window.localStorage.setItem(SYNCED_VERSION_KEY, version.trim());
    }
  } catch {
    // Ignore storage errors
  }
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveJsonFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Drive API error (${res.status}): ${body.slice(0, 220)}`);
  }
  return (await res.json()) as T;
}

async function ensureSubfolder(
  accessToken: string,
  parentId: string,
  name: string
): Promise<string> {
  const q = encodeURIComponent(
    `'${escapeDriveQuery(parentId)}' in parents and name = '${escapeDriveQuery(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const found = await driveJsonFetch<{ files?: Array<{ id: string }> }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
    accessToken
  );
  if (found.files && found.files[0]?.id) {
    return found.files[0].id;
  }
  const created = await driveJsonFetch<{ id: string }>(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      }),
    }
  );
  return created.id;
}

async function uploadJsonFile(
  accessToken: string,
  folderId: string,
  fileName: string,
  jsonContent: string
): Promise<string> {
  const boundary = `cc_shared_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId],
  });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  const created = await driveJsonFetch<{ id: string }>(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  return created.id;
}

async function ensureManifestTabAndWritePointer(
  accessToken: string,
  controlSpreadsheetId: string,
  manifestFileId: string,
  manifest: SharedDataManifest
): Promise<void> {
  const meta = await getSpreadsheetMetadata(accessToken, controlSpreadsheetId);
  const exists = meta.sheets.some((s) => s.title === DATA_MANIFEST_TAB);
  if (!exists) {
    await driveJsonFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(controlSpreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            {
              addSheet: {
                properties: { title: DATA_MANIFEST_TAB },
              },
            },
          ],
        }),
      }
    );
  }

  const rows: string[][] = [
    ['Key', 'Value'],
    ['manifestFileId', manifestFileId],
    ['version', manifest.version],
    ['publishedAt', manifest.publishedAt],
    ['publishedBy', manifest.publishedBy],
    ['rootFolderId', manifest.rootFolderId],
    ['qaSetupDone', manifest.qaSummary.setupDone ? 'TRUE' : 'FALSE'],
    ['qaSetupCursor', String(manifest.qaSummary.setupCursor)],
    ['qaSeedDoneVersion', manifest.qaSummary.seedDoneVersion],
    ['zoneCount', String(manifest.counts.zone)],
    ['onHandCount', String(manifest.counts.onHand)],
    ['masterCount', String(manifest.counts.master)],
  ];

  await driveJsonFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(controlSpreadsheetId)}/values/${encodeURIComponent(`${DATA_MANIFEST_TAB}!A1:B${rows.length}`)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: rows }),
    }
  );
}

function splitIntoChunks<T>(rows: T[]): Array<{ content: string; count: number; bytes: number }> {
  if (rows.length === 0) return [];
  const chunks: Array<{ content: string; count: number; bytes: number }> = [];
  let batch: T[] = [];
  let approxBytes = 2;

  for (let i = 0; i < rows.length; i += 1) {
    const serialized = JSON.stringify(rows[i]);
    if (batch.length > 0 && approxBytes + serialized.length + 1 > CHUNK_TARGET_BYTES) {
      const content = `[${batch.map((r) => JSON.stringify(r)).join(',')}]`;
      chunks.push({ content, count: batch.length, bytes: content.length });
      batch = [];
      approxBytes = 2;
    }
    batch.push(rows[i]);
    approxBytes += serialized.length + 1;
  }

  if (batch.length > 0) {
    const content = `[${batch.map((r) => JSON.stringify(r)).join(',')}]`;
    chunks.push({ content, count: batch.length, bytes: content.length });
  }
  return chunks;
}

function buildZoneSummaries(rules: ZoneRouteRule[]): ZoneCatalogSummary[] {
  const byZone = new Map<
    string,
    { count: number; warehouse: string; aisles: Map<string, number> }
  >();
  for (const r of rules) {
    const zName = (r.zone || '').trim() || 'UNMAPPED';
    const aisleKey = (r.aisle || '').trim() || 'FLOOR';
    let entry = byZone.get(zName);
    if (!entry) {
      entry = { count: 0, warehouse: r.warehouse || '', aisles: new Map() };
      byZone.set(zName, entry);
    }
    entry.count += 1;
    entry.aisles.set(aisleKey, (entry.aisles.get(aisleKey) ?? 0) + 1);
  }
  return Array.from(byZone.entries())
    .map(([zone, val]) => ({
      zone,
      count: val.count,
      warehouse: val.warehouse,
      aisles: Array.from(val.aisles.entries())
        .map(([aisle, count]) => ({ aisle, count }))
        .sort((a, b) => a.aisle.localeCompare(b.aisle)),
    }))
    .sort((a, b) => a.zone.localeCompare(b.zone));
}

function isValidManifest(raw: unknown): raw is SharedDataManifest {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.version === 'string' &&
    obj.version.length > 0 &&
    typeof obj.chunks === 'object' &&
    obj.chunks !== null
  );
}

export async function publishSharedDataToDrive(params: {
  accessToken: string;
  controlSpreadsheetId: string;
  publishedBy: string;
  onProgress?: (progress: SharedDataProgress) => void;
}): Promise<SharedDataManifest> {
  const { accessToken, controlSpreadsheetId, publishedBy, onProgress } = params;
  const qaState = readQaProvisionState();
  const rootFolderId = qaState.config.rootFolderId || DEFAULT_QA_ROOT_FOLDER_ID;
  const version = `v-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}`;

  onProgress?.({ pct: 5, label: 'Reading local catalogs...' });
  const [zoneRules, onHandRows, masterItems] = await Promise.all([
    getAllZoneRules(),
    getAllOnHandRows(),
    getAllMasterItems(),
  ]);

  if (zoneRules.length === 0 && onHandRows.length === 0 && masterItems.length === 0) {
    throw new Error('No local Zone / On-Hand / Master data loaded yet. Import CSV files first.');
  }

  // Convert into compact positional tuples to minimize upload/download size
  const zoneTuples = zoneRules.map((z) => [
    z.warehouse,
    z.location,
    z.checkDigits,
    z.locationProfileId,
    z.zoneId,
    z.zone,
    z.aisle,
    z.rack,
    z.level,
    z.bin,
  ]);
  const onHandTuples = onHandRows.map((o) => [
    o.itemNumber,
    o.productName,
    o.warehouse,
    o.batchNumber,
    o.location,
    o.inventoryStatus,
    o.licensePlate,
    o.physicalInventory,
    o.sourceRows,
  ]);
  const masterTuples = masterItems.map((m) => [
    m.itemNumber,
    m.description,
    m.imageUrl,
    m.barcodes,
  ]);

  let masterBarcodesCount = 0;
  for (const m of masterItems) {
    if (Array.isArray(m.barcodes)) masterBarcodesCount += m.barcodes.length;
  }

  const zoneChunks = splitIntoChunks(zoneTuples);
  const onHandChunks = splitIntoChunks(onHandTuples);
  const masterChunks = splitIntoChunks(masterTuples);
  const totalUploads = zoneChunks.length + onHandChunks.length + masterChunks.length + 1;
  let completedUploads = 0;

  onProgress?.({ pct: 10, label: 'Preparing _AppSharedData folder on Drive...' });
  const folderId = await ensureSubfolder(accessToken, rootFolderId, SHARED_DATA_FOLDER_NAME);

  const uploadGroup = async (
    label: string,
    prefix: string,
    list: Array<{ content: string; count: number; bytes: number }>
  ): Promise<SharedChunkRef[]> => {
    const refs: SharedChunkRef[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const ch = list[i];
      const pct = 10 + Math.round((completedUploads / totalUploads) * 80);
      onProgress?.({
        pct,
        label: `Uploading ${label} (${i + 1}/${list.length})...`,
      });
      const fileId = await uploadJsonFile(
        accessToken,
        folderId,
        `${version}_${prefix}_${i + 1}.json`,
        ch.content
      );
      refs.push({
        fileId,
        part: i + 1,
        count: ch.count,
        bytes: ch.bytes,
      });
      completedUploads += 1;
    }
    return refs;
  };

  const zoneRefs = await uploadGroup('Zone', 'zone', zoneChunks);
  const onHandRefs = await uploadGroup('On-Hand', 'onhand', onHandChunks);
  const masterRefs = await uploadGroup('Master', 'master', masterChunks);

  const manifest: SharedDataManifest = {
    version,
    publishedAt: new Date().toISOString(),
    publishedBy: normalizeKeyPart(publishedBy),
    controlSpreadsheetId,
    rootFolderId,
    qaSummary: {
      setupDone: qaState.setupDone,
      setupCursor: qaState.setupCursor,
      seedDoneVersion: qaState.seedDoneVersion,
      seedTotalUnique: qaState.seedTotalUnique,
      seedInserted: qaState.seedInserted,
    },
    counts: {
      zone: zoneRules.length,
      onHand: onHandRows.length,
      master: masterItems.length,
      masterBarcodes: masterBarcodesCount,
    },
    chunks: {
      zone: zoneRefs,
      onHand: onHandRefs,
      master: masterRefs,
    },
  };

  onProgress?.({ pct: 92, label: 'Publishing manifest...' });
  const manifestFileId = await uploadJsonFile(
    accessToken,
    folderId,
    `${version}_AppData_Manifest.json`,
    JSON.stringify(manifest)
  );

  await ensureManifestTabAndWritePointer(
    accessToken,
    controlSpreadsheetId,
    manifestFileId,
    manifest
  );

  // Best-effort cleanup of older manifest/chunk files inside _AppSharedData
  try {
    const keepIds = new Set<string>([
      manifestFileId,
      ...zoneRefs.map((r) => r.fileId),
      ...onHandRefs.map((r) => r.fileId),
      ...masterRefs.map((r) => r.fileId),
    ]);
    const q = encodeURIComponent(
      `'${escapeDriveQuery(folderId)}' in parents and trashed = false`
    );
    const existing = await driveJsonFetch<{ files?: Array<{ id: string }> }>(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=100`,
      accessToken
    );
    for (const f of existing.files ?? []) {
      if (f.id && !keepIds.has(f.id)) {
        void fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ trashed: true }),
        }).catch(() => undefined);
      }
    }
  } catch {
    // Non-fatal cleanup
  }

  writeSyncedDataVersion(version);
  onProgress?.({ pct: 100, label: `Published ${version}` });
  return manifest;
}

export async function fetchSharedDataManifestViaDrive(
  accessToken: string,
  controlSpreadsheetId: string
): Promise<SharedDataManifest | null> {
  try {
    const rows = await readSheetValues(
      accessToken,
      controlSpreadsheetId,
      DATA_MANIFEST_TAB,
      'A2:B30'
    );
    const map = new Map<string, string>();
    for (const r of rows) {
      const k = String(r[0] ?? '').trim();
      const v = String(r[1] ?? '').trim();
      if (k) map.set(k, v);
    }
    const manifestFileId = map.get('manifestFileId');
    if (!manifestFileId) return null;
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(manifestFileId)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.status === 401) throw new AuthExpiredError();
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return isValidManifest(json) ? json : null;
  } catch (err) {
    if (err instanceof AuthExpiredError) throw err;
    return null;
  }
}

export async function fetchSharedDataManifestViaGasSafe(
  gasUrl: string,
  employeeId: string,
  pin: string
): Promise<SharedDataManifest | null> {
  const res = await fetchDataManifestViaGas(gasUrl, employeeId, pin);
  if (!res.ok || !res.manifest) return null;
  return isValidManifest(res.manifest) ? res.manifest : null;
}

export async function pullSharedDataFromManifest(params: {
  manifest: SharedDataManifest;
  source:
    | { mode: 'drive'; accessToken: string }
    | { mode: 'gas'; gasUrl: string; employeeId: string; pin: string };
  onProgress?: (progress: SharedDataProgress) => void;
}): Promise<void> {
  const { manifest, source, onProgress } = params;

  const downloadChunk = async (fileId: string): Promise<string> => {
    if (source.mode === 'drive') {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${source.accessToken}` },
        }
      );
      if (res.status === 401) throw new AuthExpiredError();
      if (!res.ok) {
        throw new Error(`Failed to download shared data chunk (${res.status}).`);
      }
      return res.text();
    }
    const res = await fetchDataChunkViaGas(
      source.gasUrl,
      source.employeeId,
      source.pin,
      fileId
    );
    if (!res.ok || !res.content) {
      throw new Error(res.error || 'Failed to download shared data chunk via Apps Script.');
    }
    return res.content;
  };

  const zoneChunks = manifest.chunks.zone ?? [];
  const onHandChunks = manifest.chunks.onHand ?? [];
  const masterChunks = manifest.chunks.master ?? [];
  const totalChunks = zoneChunks.length + onHandChunks.length + masterChunks.length;
  let doneChunks = 0;

  const tick = (label: string) => {
    const pct = totalChunks > 0 ? Math.min(98, Math.round((doneChunks / totalChunks) * 90)) : 50;
    onProgress?.({ pct, label });
  };

  // 1. Zone catalog
  if (zoneChunks.length > 0) {
    const allZones: ZoneRouteRule[] = [];
    for (let i = 0; i < zoneChunks.length; i += 1) {
      tick(`Zone (${i + 1}/${zoneChunks.length})...`);
      const text = await downloadChunk(zoneChunks[i].fileId);
      const tuples = JSON.parse(text) as Array<string[]>;
      for (const t of tuples) {
        allZones.push({
          warehouse: t[0] ?? '',
          location: normalizeKeyPart(t[1] ?? ''),
          checkDigits: t[2] ?? '',
          locationProfileId: t[3] ?? '',
          zoneId: t[4] ?? '',
          zone: t[5] ?? '',
          aisle: t[6] ?? '',
          rack: t[7] ?? '',
          level: t[8] ?? '',
          bin: t[9] ?? '',
        });
      }
      doneChunks += 1;
    }
    const meta: CatalogMeta = {
      key: 'zone',
      fileName: `Shared ${manifest.version}`,
      rowCount: allZones.length,
      uniqueCount: allZones.length,
      updatedAt: manifest.publishedAt,
      zoneSummaries: buildZoneSummaries(allZones),
    };
    await replaceZoneCatalog(allZones, meta);
  }

  // 2. On-Hand catalog
  if (onHandChunks.length > 0) {
    const allOnHand: OnHandCatalogRow[] = [];
    for (let i = 0; i < onHandChunks.length; i += 1) {
      tick(`On-Hand (${i + 1}/${onHandChunks.length})...`);
      const text = await downloadChunk(onHandChunks[i].fileId);
      const tuples = JSON.parse(text) as Array<[string, string, string, string, string, string, string, number, number]>;
      for (const t of tuples) {
        const itemNumber = normalizeKeyPart(t[0] ?? '');
        const batchNumber = normalizeKeyPart(t[3] ?? '');
        const location = normalizeKeyPart(t[4] ?? '');
        const licensePlate = normalizeKeyPart(t[6] ?? '');
        allOnHand.push({
          compositeKey: buildCompositeKey(location, itemNumber, batchNumber, licensePlate),
          itemNumber,
          productName: t[1] ?? '',
          warehouse: t[2] ?? '',
          batchNumber,
          location,
          inventoryStatus: t[5] ?? '',
          licensePlate,
          physicalInventory: Number(t[7] ?? 0) || 0,
          sourceRows: Number(t[8] ?? 1) || 1,
        });
      }
      doneChunks += 1;
    }
    const meta: CatalogMeta = {
      key: 'on_hand',
      fileName: `Shared ${manifest.version}`,
      rowCount: allOnHand.length,
      uniqueCount: allOnHand.length,
      updatedAt: manifest.publishedAt,
    };
    await replaceOnHandCatalog(allOnHand, meta);
  }

  // 3. Master catalog + rebuild barcode index
  if (masterChunks.length > 0) {
    const allMaster: MasterItemRecord[] = [];
    const allBarcodes: Array<{ barcode: string; itemNumber: string }> = [];
    for (let i = 0; i < masterChunks.length; i += 1) {
      tick(`Master (${i + 1}/${masterChunks.length})...`);
      const text = await downloadChunk(masterChunks[i].fileId);
      const tuples = JSON.parse(text) as Array<[string, string, string, string[]]>;
      for (const t of tuples) {
        const itemNumber = normalizeKeyPart(t[0] ?? '');
        const barcodes = Array.isArray(t[3]) ? t[3] : [];
        allMaster.push({
          itemNumber,
          description: t[1] ?? '',
          imageUrl: t[2] ?? '',
          barcodes,
        });
        for (const bc of barcodes) {
          const normBc = normalizeKeyPart(bc);
          if (normBc) allBarcodes.push({ barcode: normBc, itemNumber });
        }
      }
      doneChunks += 1;
    }
    const meta: CatalogMeta = {
      key: 'master',
      fileName: `Shared ${manifest.version}`,
      rowCount: allMaster.length,
      uniqueCount: allMaster.length,
      extraCount: allBarcodes.length,
      updatedAt: manifest.publishedAt,
    };
    await replaceMasterCatalog(allMaster, allBarcodes, meta);
  }

  // 4. Mirror QA provisioning progress so phones/PDAs immediately show 51/51 instead of 0
  if (manifest.qaSummary) {
    const currentQa = readQaProvisionState();
    writeQaProvisionState({
      ...currentQa,
      config: {
        ...currentQa.config,
        rootFolderId: manifest.rootFolderId || currentQa.config.rootFolderId,
      },
      controlSpreadsheetId:
        manifest.controlSpreadsheetId || currentQa.controlSpreadsheetId,
      setupDone: manifest.qaSummary.setupDone,
      setupCursor: manifest.qaSummary.setupCursor,
      seedDoneVersion: manifest.qaSummary.seedDoneVersion,
      seedTotalUnique: manifest.qaSummary.seedTotalUnique,
      seedInserted: manifest.qaSummary.seedInserted,
    });
  }

  // Ensure local stats cache is warm
  await getCatalogStats();
  writeSyncedDataVersion(manifest.version);
  onProgress?.({ pct: 100, label: `Synced ${manifest.version}` });
}
