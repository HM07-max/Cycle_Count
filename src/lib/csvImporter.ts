import type {
  CatalogMeta,
  CsvDatasetKind,
  MasterItemRecord,
  OnHandCatalogRow,
  ZoneCatalogSummary,
  ZoneRouteRule,
} from '../types';
import { buildCompositeKey, normalizeKeyPart } from './crypto';
import {
  replaceMasterCatalog,
  replaceOnHandCatalog,
  replaceZoneCatalog,
} from './offlineDb';

/**
 * Uploaded DC02 reference CSV files stored under /public/assets/aistudio/
 * Loaded ONLY on explicit user action (never auto-fetched on boot).
 */
export const BUNDLED_DC02_FILES = {
  master: {
    url: `${import.meta.env.BASE_URL}assets/aistudio/Master_Data_163405eb`,
    name: 'Master Data (DC02)',
  },
  onHand: {
    url: `${import.meta.env.BASE_URL}assets/aistudio/On-Hand_10c71993`,
    name: 'On-Hand (DC02)',
  },
  zone: {
    url: `${import.meta.env.BASE_URL}assets/aistudio/Zone_ac11a7fc`,
    name: 'Zone (DC02)',
  },
} as const;

/**
 * Fast RFC-4180 CSV parser handling UTF-8 BOM, quoted fields, embedded commas,
 * and CRLF/LF line endings without overflowing memory on 90k-row files.
 */
export function parseCsvRows(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const len = input.length;
  for (let i = 0; i < len; i++) {
    const ch = input.charCodeAt(i);

    if (inQuotes) {
      if (ch === 34) {
        // '"'
        if (i + 1 < len && input.charCodeAt(i + 1) === 34) {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += input[i];
      }
      continue;
    }

    if (ch === 34) {
      inQuotes = true;
    } else if (ch === 44) {
      // ','
      row.push(field);
      field = '';
    } else if (ch === 13) {
      // '\r'
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      if (i + 1 < len && input.charCodeAt(i + 1) === 10) i++;
    } else if (ch === 10) {
      // '\n'
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += input[i];
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

function headerIndex(headers: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headers.forEach((h, i) => {
    map.set(h.trim().toLowerCase(), i);
  });
  return map;
}

function col(
  row: string[],
  map: Map<string, number>,
  names: string[],
  fallbackIdx: number
): string {
  for (const name of names) {
    const idx = map.get(name.toLowerCase());
    if (idx !== undefined && idx < row.length) {
      return row[idx] ?? '';
    }
  }
  return fallbackIdx < row.length ? row[fallbackIdx] ?? '' : '';
}

export function detectCsvKind(headers: string[]): CsvDatasetKind | null {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const has = (sub: string) => lower.some((h) => h.includes(sub));

  if (has('physical inventory') || has('on-hand') || has('on_hand')) {
    return 'on_hand';
  }
  if (has('bar code') || has('barcode') || has('image url')) {
    return 'master';
  }
  if (has('location profile') || has('zone id') || (has('aisle') && has('rack'))) {
    return 'zone';
  }
  return null;
}

export async function importMasterCsvText(
  text: string,
  fileName: string,
  onProgress?: (pct: number, label: string) => void
): Promise<CatalogMeta> {
  onProgress?.(5, 'Parsing Master Data CSV...');
  const rows = parseCsvRows(text);
  if (rows.length <= 1) {
    throw new Error('Master Data CSV is empty.');
  }

  const hmap = headerIndex(rows[0]);
  const itemMap = new Map<string, MasterItemRecord>();
  const barcodePairs: Array<{ barcode: string; itemNumber: string }> = [];
  const seenBarcodes = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const itemNumber = normalizeKeyPart(
      col(r, hmap, ['Item number', 'Item'], 0)
    );
    if (!itemNumber) continue;
    const barcode = normalizeKeyPart(
      col(r, hmap, ['Bar code', 'Barcode'], 1)
    );
    const description = col(r, hmap, ['Description', 'Product name'], 2).trim();
    const rawImageUrl = col(r, hmap, ['Image Url', 'Image URL', 'Image'], 3).trim();
    const imageUrl = /^https?:\/\//i.test(rawImageUrl) ? rawImageUrl : '';

    let rec = itemMap.get(itemNumber);
    if (!rec) {
      rec = { itemNumber, description, imageUrl, barcodes: [] };
      itemMap.set(itemNumber, rec);
    } else {
      if (!rec.description && description) rec.description = description;
      if (!rec.imageUrl && imageUrl) rec.imageUrl = imageUrl;
    }

    if (barcode && !seenBarcodes.has(barcode)) {
      seenBarcodes.add(barcode);
      barcodePairs.push({ barcode, itemNumber });
      rec.barcodes.push(barcode);
    }
  }

  const items = Array.from(itemMap.values());
  const meta: CatalogMeta = {
    key: 'master',
    fileName,
    rowCount: rows.length - 1,
    uniqueCount: items.length,
    extraCount: barcodePairs.length,
    updatedAt: new Date().toISOString(),
  };

  await replaceMasterCatalog(items, barcodePairs, meta, onProgress);
  return meta;
}

export async function importZoneCsvText(
  text: string,
  fileName: string,
  onProgress?: (pct: number, label: string) => void
): Promise<CatalogMeta> {
  onProgress?.(5, 'Parsing Zone CSV...');
  const rows = parseCsvRows(text);
  if (rows.length <= 1) {
    throw new Error('Zone CSV is empty.');
  }

  const hmap = headerIndex(rows[0]);
  const rulesMap = new Map<string, ZoneRouteRule>();
  const summaryMap = new Map<
    string,
    { zone: string; count: number; warehouse: string; aisles: Map<string, number> }
  >();
  let blankZoneCount = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const location = normalizeKeyPart(col(r, hmap, ['Location', 'loc'], 1));
    if (!location) continue;
    const rawZone = col(r, hmap, ['Zone'], 5).trim();
    if (!rawZone) blankZoneCount += 1;
    const zone = rawZone || 'Unmapped';
    const warehouse = col(r, hmap, ['Warehouse'], 0).trim();
    const aisle = normalizeKeyPart(col(r, hmap, ['Aisle'], 6));

    const rule: ZoneRouteRule = {
      warehouse,
      location,
      checkDigits: col(r, hmap, ['Check digits'], 2).trim(),
      locationProfileId: col(r, hmap, ['Location profile ID'], 3).trim(),
      zoneId: col(r, hmap, ['Zone ID'], 4).trim(),
      zone,
      aisle,
      rack: col(r, hmap, ['Rack'], 7).trim(),
      level: col(r, hmap, ['level', 'Level'], 8).trim(),
      bin: col(r, hmap, ['Bin', 'bin'], 9).trim(),
    };
    rulesMap.set(location, rule);

    let s = summaryMap.get(zone);
    if (!s) {
      s = { zone, count: 0, warehouse, aisles: new Map() };
      summaryMap.set(zone, s);
    }
    s.count += 1;
    const aisleKey = aisle || 'FLOOR';
    s.aisles.set(aisleKey, (s.aisles.get(aisleKey) ?? 0) + 1);
  }

  const rules = Array.from(rulesMap.values());
  const zoneSummaries: ZoneCatalogSummary[] = Array.from(summaryMap.values())
    .map((s) => ({
      zone: s.zone,
      count: s.count,
      warehouse: s.warehouse,
      aisles: Array.from(s.aisles.entries())
        .map(([aisle, count]) => ({ aisle, count }))
        .sort((a, b) => a.aisle.localeCompare(b.aisle)),
    }))
    .sort((a, b) => {
      // Put primary warehouse zones first, Unmapped last
      if (a.zone === 'Unmapped') return 1;
      if (b.zone === 'Unmapped') return -1;
      return b.count - a.count;
    });

  const meta: CatalogMeta = {
    key: 'zone',
    fileName,
    rowCount: rows.length - 1,
    uniqueCount: rules.length,
    extraCount: blankZoneCount,
    updatedAt: new Date().toISOString(),
    zoneSummaries,
  };

  await replaceZoneCatalog(rules, meta, onProgress);
  return meta;
}

export async function importOnHandCsvText(
  text: string,
  fileName: string,
  onProgress?: (pct: number, label: string) => void
): Promise<CatalogMeta> {
  onProgress?.(5, 'Parsing On-Hand CSV...');
  const rows = parseCsvRows(text);
  if (rows.length <= 1) {
    throw new Error('On-Hand CSV is empty.');
  }

  const hmap = headerIndex(rows[0]);
  const map = new Map<string, OnHandCatalogRow>();
  let mergedDuplicates = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const itemNumber = normalizeKeyPart(
      col(r, hmap, ['Item number', 'Item'], 0)
    );
    const location = normalizeKeyPart(col(r, hmap, ['Location'], 4));
    if (!itemNumber || !location) continue;

    const batchNumber = normalizeKeyPart(
      col(r, hmap, ['Batch number', 'Batch'], 3)
    );
    const licensePlate = normalizeKeyPart(
      col(r, hmap, ['License plate', 'LP'], 6)
    );
    const qtyRaw = Number(
      col(r, hmap, ['Physical inventory', 'On-hand', 'On_Hand'], 7)
        .replace(/,/g, '')
        .trim()
    );
    const qty = Number.isFinite(qtyRaw) ? qtyRaw : 0;
    const invStatus = col(r, hmap, ['Inventory status'], 5).trim();
    const compositeKey = buildCompositeKey(
      location,
      itemNumber,
      batchNumber,
      licensePlate
    );

    const existing = map.get(compositeKey);
    if (existing) {
      mergedDuplicates += 1;
      existing.physicalInventory = Number(
        (existing.physicalInventory + qty).toFixed(4)
      );
      existing.sourceRows += 1;
      if (invStatus) {
        if (!existing.inventoryStatus) {
          existing.inventoryStatus = invStatus;
        } else if (!existing.inventoryStatus.includes(invStatus)) {
          existing.inventoryStatus = `${existing.inventoryStatus}/${invStatus}`;
        }
      }
    } else {
      map.set(compositeKey, {
        compositeKey,
        itemNumber,
        productName: col(r, hmap, ['Product name', 'Description'], 1).trim(),
        warehouse: col(r, hmap, ['Warehouse'], 2).trim(),
        batchNumber,
        location,
        inventoryStatus: invStatus,
        licensePlate,
        physicalInventory: qty,
        sourceRows: 1,
      });
    }
  }

  const aggregated = Array.from(map.values());
  const meta: CatalogMeta = {
    key: 'on_hand',
    fileName,
    rowCount: rows.length - 1,
    uniqueCount: aggregated.length,
    extraCount: mergedDuplicates,
    updatedAt: new Date().toISOString(),
  };

  await replaceOnHandCatalog(aggregated, meta, onProgress);
  return meta;
}

export async function importCsvFileAuto(
  file: File,
  expectedKind?: CsvDatasetKind,
  onProgress?: (pct: number, label: string) => void
): Promise<{ kind: CsvDatasetKind; meta: CatalogMeta }> {
  onProgress?.(2, `Reading ${file.name}...`);
  const text = await file.text();
  const firstLine = text.slice(0, 2000).split(/\r?\n/)[0] ?? '';
  const detected =
    expectedKind ?? detectCsvKind(firstLine.replace(/^\uFEFF/, '').split(','));

  if (!detected) {
    throw new Error(
      `Could not detect CSV type for "${file.name}". Expected Master Data, On-Hand, or Zone headers.`
    );
  }

  if (detected === 'master') {
    const meta = await importMasterCsvText(text, file.name, onProgress);
    return { kind: 'master', meta };
  }
  if (detected === 'zone') {
    const meta = await importZoneCsvText(text, file.name, onProgress);
    return { kind: 'zone', meta };
  }
  const meta = await importOnHandCsvText(text, file.name, onProgress);
  return { kind: 'on_hand', meta };
}

export async function fetchAndImportBundledFile(
  kind: CsvDatasetKind,
  onProgress?: (pct: number, label: string) => void
): Promise<CatalogMeta> {
  const info =
    kind === 'master'
      ? BUNDLED_DC02_FILES.master
      : kind === 'zone'
      ? BUNDLED_DC02_FILES.zone
      : BUNDLED_DC02_FILES.onHand;

  onProgress?.(2, `Downloading ${info.name}...`);
  const res = await fetch(info.url);
  if (!res.ok) {
    throw new Error(`Could not load ${info.name} (HTTP ${res.status}).`);
  }
  const text = await res.text();
  if (kind === 'master') return importMasterCsvText(text, info.name, onProgress);
  if (kind === 'zone') return importZoneCsvText(text, info.name, onProgress);
  return importOnHandCsvText(text, info.name, onProgress);
}
