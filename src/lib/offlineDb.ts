import type {
  BootstrapSnapshot,
  CatalogMeta,
  CatalogStats,
  LocalCountEntry,
  MasterItemRecord,
  OnHandCatalogRow,
  ZoneRouteRule,
} from '../types';
import { normalizeKeyPart } from './crypto';

const DB_NAME = 'warehouse-cycle-count-db';
const DB_VERSION = 3;

const STORE_COUNTS = 'counts';
const STORE_SNAPSHOTS = 'snapshots';
const STORE_MASTER_ITEMS = 'master_items';
const STORE_MASTER_BARCODES = 'master_barcodes';
const STORE_ZONE_RULES = 'zone_rules';
const STORE_ON_HAND = 'on_hand_rows';
const STORE_CATALOG_META = 'catalog_meta';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_COUNTS)) {
        const countStore = db.createObjectStore(STORE_COUNTS, {
          keyPath: 'clientRecordId',
        });
        countStore.createIndex('status', 'status', { unique: false });
        countStore.createIndex('clientTimestamp', 'clientTimestamp', {
          unique: false,
        });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_MASTER_ITEMS)) {
        db.createObjectStore(STORE_MASTER_ITEMS, { keyPath: 'itemNumber' });
      }
      if (!db.objectStoreNames.contains(STORE_MASTER_BARCODES)) {
        db.createObjectStore(STORE_MASTER_BARCODES, { keyPath: 'barcode' });
      }
      if (!db.objectStoreNames.contains(STORE_ZONE_RULES)) {
        const zoneStore = db.createObjectStore(STORE_ZONE_RULES, {
          keyPath: 'location',
        });
        zoneStore.createIndex('zone', 'zone', { unique: false });
        zoneStore.createIndex('zone_aisle', ['zone', 'aisle'], { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ON_HAND)) {
        const ohStore = db.createObjectStore(STORE_ON_HAND, {
          keyPath: 'compositeKey',
        });
        ohStore.createIndex('location', 'location', { unique: false });
        ohStore.createIndex('itemNumber', 'itemNumber', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CATALOG_META)) {
        db.createObjectStore(STORE_CATALOG_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function clearStore(db: IDBDatabase, storeName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function putBatch<T>(
  db: IDBDatabase,
  storeName: string,
  items: T[]
): Promise<void> {
  if (items.length === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (let i = 0; i < items.length; i++) {
      store.put(items[i]);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ============================================================================
// LOCAL COUNT QUEUE
// ============================================================================

export async function getAllLocalCounts(): Promise<LocalCountEntry[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_COUNTS, 'readonly');
    const store = tx.objectStore(STORE_COUNTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as LocalCountEntry[]) || [];
      items.sort((a, b) => b.clientTimestamp.localeCompare(a.clientTimestamp));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function putLocalCount(entry: LocalCountEntry): Promise<void> {
  const db = await openDb();
  return putBatch(db, STORE_COUNTS, [entry]);
}

export async function putLocalCountsBulk(entries: LocalCountEntry[]): Promise<void> {
  const db = await openDb();
  return putBatch(db, STORE_COUNTS, entries);
}

export async function deleteLocalCount(clientRecordId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_COUNTS, 'readwrite');
    tx.objectStore(STORE_COUNTS).delete(clientRecordId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearLocalCounts(): Promise<void> {
  const db = await openDb();
  return clearStore(db, STORE_COUNTS);
}

export async function deleteNonPendingLocalCounts(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_COUNTS, 'readwrite');
    const store = tx.objectStore(STORE_COUNTS);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const entry = cursor.value as LocalCountEntry;
      if (entry.status !== 'PENDING') {
        cursor.delete();
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getBootstrapSnapshot(): Promise<BootstrapSnapshot | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
    const req = tx.objectStore(STORE_SNAPSHOTS).get('current');
    req.onsuccess = () => resolve((req.result as BootstrapSnapshot) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBootstrapSnapshot(
  snapshot: BootstrapSnapshot
): Promise<void> {
  const db = await openDb();
  return putBatch(db, STORE_SNAPSHOTS, [snapshot]);
}

// ============================================================================
// CATALOG METADATA & STATS
// ============================================================================

export async function getCatalogStats(): Promise<CatalogStats> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG_META, 'readonly');
    const req = tx.objectStore(STORE_CATALOG_META).getAll();
    req.onsuccess = () => {
      const list = (req.result as CatalogMeta[]) || [];
      const map = new Map(list.map((m) => [m.key, m]));
      resolve({
        master: map.get('master') ?? null,
        onHand: map.get('on_hand') ?? null,
        zone: map.get('zone') ?? null,
      });
    };
    req.onerror = () => reject(req.error);
  });
}

export async function clearCatalogDataset(
  key: 'master' | 'on_hand' | 'zone'
): Promise<void> {
  const db = await openDb();
  if (key === 'master') {
    await clearStore(db, STORE_MASTER_ITEMS);
    await clearStore(db, STORE_MASTER_BARCODES);
  } else if (key === 'on_hand') {
    await clearStore(db, STORE_ON_HAND);
  } else {
    await clearStore(db, STORE_ZONE_RULES);
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG_META, 'readwrite');
    tx.objectStore(STORE_CATALOG_META).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ============================================================================
// MASTER DATA (41k items, 42k barcodes, real Image Urls)
// ============================================================================

export async function replaceMasterCatalog(
  items: MasterItemRecord[],
  barcodes: Array<{ barcode: string; itemNumber: string }>,
  meta: CatalogMeta,
  onProgress?: (pct: number, label: string) => void
): Promise<void> {
  const db = await openDb();
  await clearStore(db, STORE_MASTER_ITEMS);
  await clearStore(db, STORE_MASTER_BARCODES);

  const CHUNK = 2500;
  const totalWork = items.length + barcodes.length || 1;
  let done = 0;

  for (let i = 0; i < items.length; i += CHUNK) {
    const slice = items.slice(i, i + CHUNK);
    await putBatch(db, STORE_MASTER_ITEMS, slice);
    done += slice.length;
    onProgress?.(Math.min(99, Math.round((done / totalWork) * 100)), `Items ${done.toLocaleString()} / ${items.length.toLocaleString()}`);
  }
  for (let i = 0; i < barcodes.length; i += CHUNK) {
    const slice = barcodes.slice(i, i + CHUNK);
    await putBatch(db, STORE_MASTER_BARCODES, slice);
    done += slice.length;
    onProgress?.(Math.min(99, Math.round((done / totalWork) * 100)), `Barcodes ${(i + slice.length).toLocaleString()} / ${barcodes.length.toLocaleString()}`);
  }

  await putBatch(db, STORE_CATALOG_META, [meta]);
  onProgress?.(100, 'Master Data ready');
}

/** O(1) lookup by either exact Barcode OR Item number (with UPC/EAN leading-zero fallback) */
export async function lookupMasterByBarcodeOrItem(
  code: string
): Promise<MasterItemRecord | null> {
  const norm = normalizeKeyPart(code);
  if (!norm) return null;
  const db = await openDb();

  const getBarcodeItem = (key: string): Promise<string | null> =>
    new Promise((resolve) => {
      const tx = db.transaction(STORE_MASTER_BARCODES, 'readonly');
      const req = tx.objectStore(STORE_MASTER_BARCODES).get(key);
      req.onsuccess = () =>
        resolve((req.result as { itemNumber?: string } | undefined)?.itemNumber ?? null);
      req.onerror = () => resolve(null);
    });

  // 1. Direct barcode match
  let itemFromBarcode = await getBarcodeItem(norm);

  // 2. Fallback for numeric UPC-A / EAN-13 leading-zero differences
  if (!itemFromBarcode && /^\d+$/.test(norm)) {
    const stripped = norm.replace(/^0+/, '');
    if (stripped && stripped !== norm) {
      itemFromBarcode = await getBarcodeItem(stripped);
    }
    if (!itemFromBarcode && norm.length === 12) {
      itemFromBarcode = await getBarcodeItem(`0${norm}`);
    }
  }

  const targetItem = itemFromBarcode ?? norm;

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_MASTER_ITEMS, 'readonly');
    const req = tx.objectStore(STORE_MASTER_ITEMS).get(targetItem);
    req.onsuccess = () => resolve((req.result as MasterItemRecord) ?? null);
    req.onerror = () => resolve(null);
  });
}

/** Fast B-tree prefix scan on master_barcodes returning matching SKU item numbers */
export async function lookupItemNumbersByBarcodePrefix(
  rawQuery: string,
  allowedItems?: Set<string>,
  limit = 60
): Promise<string[]> {
  const norm = normalizeKeyPart(rawQuery);
  if (!norm || norm.length < 3) return [];
  const db = await openDb();

  const candidates = [norm];
  if (/^\d+$/.test(norm)) {
    const stripped = norm.replace(/^0+/, '');
    if (stripped && stripped !== norm) candidates.push(stripped);
    if (norm.length === 12) candidates.push(`0${norm}`);
  }

  const matched = new Set<string>();
  for (const prefix of candidates) {
    if (matched.size >= limit) break;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MASTER_BARCODES, 'readonly');
      const store = tx.objectStore(STORE_MASTER_BARCODES);
      const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
      const req = store.openCursor(range);
      let scanned = 0;
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || matched.size >= limit || scanned >= 5000) {
          resolve();
          return;
        }
        scanned += 1;
        const val = cursor.value as { itemNumber?: string } | undefined;
        if (val?.itemNumber) {
          const itemNum = normalizeKeyPart(val.itemNumber);
          if (!allowedItems || allowedItems.has(itemNum)) {
            matched.add(itemNum);
          }
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
    });
  }

  return Array.from(matched);
}

/** Batch lookup by itemNumber in a single readonly IndexedDB transaction */
export async function lookupMasterItemsBatch(
  itemNumbers: string[]
): Promise<Record<string, { description: string; imageUrl: string; barcodes: string[] }>> {
  const result: Record<string, { description: string; imageUrl: string; barcodes: string[] }> = {};
  const unique = Array.from(
    new Set(itemNumbers.map((x) => normalizeKeyPart(x)).filter(Boolean))
  );
  if (unique.length === 0) return result;

  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_MASTER_ITEMS, 'readonly');
    const store = tx.objectStore(STORE_MASTER_ITEMS);
    let remaining = unique.length;
    for (const itemNumber of unique) {
      const req = store.get(itemNumber);
      req.onsuccess = () => {
        const rec = req.result as MasterItemRecord | undefined;
        if (rec) {
          result[itemNumber] = {
            description: rec.description,
            imageUrl: rec.imageUrl,
            barcodes: Array.isArray(rec.barcodes) ? rec.barcodes : [],
          };
        }
        remaining -= 1;
        if (remaining === 0) resolve(result);
      };
      req.onerror = () => {
        remaining -= 1;
        if (remaining === 0) resolve(result);
      };
    }
  });
}

// ============================================================================
// ZONE RULES (42,963 locations indexed by zone & aisle)
// ============================================================================

export async function replaceZoneCatalog(
  rules: ZoneRouteRule[],
  meta: CatalogMeta,
  onProgress?: (pct: number, label: string) => void
): Promise<void> {
  const db = await openDb();
  await clearStore(db, STORE_ZONE_RULES);

  const CHUNK = 2500;
  for (let i = 0; i < rules.length; i += CHUNK) {
    const slice = rules.slice(i, i + CHUNK);
    await putBatch(db, STORE_ZONE_RULES, slice);
    const done = Math.min(rules.length, i + slice.length);
    onProgress?.(
      Math.min(99, Math.round((done / (rules.length || 1)) * 100)),
      `Zones ${done.toLocaleString()} / ${rules.length.toLocaleString()}`
    );
  }
  await putBatch(db, STORE_CATALOG_META, [meta]);
  onProgress?.(100, 'Zone catalog ready');
}

export async function findZoneRuleInDb(
  location: string
): Promise<ZoneRouteRule | null> {
  const norm = normalizeKeyPart(location);
  if (!norm) return null;
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_ZONE_RULES, 'readonly');
    const req = tx.objectStore(STORE_ZONE_RULES).get(norm);
    req.onsuccess = () => resolve((req.result as ZoneRouteRule) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function queryZoneLocationsPage(
  zone: string,
  aisle: string,
  searchQuery = '',
  limit = 120,
  excludeLocations?: Set<string>
): Promise<{ rows: ZoneRouteRule[]; total: number }> {
  const db = await openDb();
  const q = searchQuery.trim().toUpperCase();
  const targetAisle = aisle === 'FLOOR' ? '' : aisle;
  const rows: ZoneRouteRule[] = [];
  let total = 0;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ZONE_RULES, 'readonly');
    const store = tx.objectStore(STORE_ZONE_RULES);
    const idx = store.index('zone_aisle');
    const keyRange = IDBKeyRange.only([zone, targetAisle]);
    const req = idx.openCursor(keyRange);

    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve({ rows, total });
        return;
      }
      const row = cursor.value as ZoneRouteRule;
      if (excludeLocations && excludeLocations.has(row.location)) {
        cursor.continue();
        return;
      }
      if (
        !q ||
        row.location.includes(q) ||
        row.rack.toUpperCase().includes(q) ||
        row.bin.toUpperCase().includes(q)
      ) {
        total += 1;
        if (rows.length < limit) {
          rows.push(row);
        }
      }
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

// ============================================================================
// ON-HAND ROWS (88,575 rows indexed by location & itemNumber)
// ============================================================================

export async function replaceOnHandCatalog(
  rows: OnHandCatalogRow[],
  meta: CatalogMeta,
  onProgress?: (pct: number, label: string) => void
): Promise<void> {
  const db = await openDb();
  await clearStore(db, STORE_ON_HAND);

  const CHUNK = 2500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    await putBatch(db, STORE_ON_HAND, slice);
    const done = Math.min(rows.length, i + slice.length);
    onProgress?.(
      Math.min(99, Math.round((done / (rows.length || 1)) * 100)),
      `On-Hand ${done.toLocaleString()} / ${rows.length.toLocaleString()}`
    );
  }
  await putBatch(db, STORE_CATALOG_META, [meta]);
  onProgress?.(100, 'On-Hand catalog ready');
}

export async function getOnHandByLocation(
  location: string
): Promise<OnHandCatalogRow[]> {
  const norm = normalizeKeyPart(location);
  if (!norm) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ON_HAND, 'readonly');
    const idx = tx.objectStore(STORE_ON_HAND).index('location');
    const req = idx.getAll(norm);
    req.onsuccess = () => resolve((req.result as OnHandCatalogRow[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function hasExpectedCompositeKey(
  compositeKey: string
): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_ON_HAND, 'readonly');
    const req = tx.objectStore(STORE_ON_HAND).count(compositeKey);
    req.onsuccess = () => resolve(req.result > 0);
    req.onerror = () => resolve(false);
  });
}

export async function getOnHandForLocationsBatch(
  locations: string[]
): Promise<Set<string>> {
  const db = await openDb();
  const result = new Set<string>();
  if (locations.length === 0) return result;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_ON_HAND, 'readonly');
    const idx = tx.objectStore(STORE_ON_HAND).index('location');
    let remaining = locations.length;
    for (const loc of locations) {
      const req = idx.count(loc);
      req.onsuccess = () => {
        if (req.result > 0) result.add(loc);
        remaining -= 1;
        if (remaining === 0) resolve(result);
      };
      req.onerror = () => {
        remaining -= 1;
        if (remaining === 0) resolve(result);
      };
    }
  });
}

export async function getAllZoneRules(): Promise<ZoneRouteRule[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ZONE_RULES, 'readonly');
    const req = tx.objectStore(STORE_ZONE_RULES).getAll();
    req.onsuccess = () => resolve((req.result as ZoneRouteRule[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllOnHandRows(): Promise<OnHandCatalogRow[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ON_HAND, 'readonly');
    const req = tx.objectStore(STORE_ON_HAND).getAll();
    req.onsuccess = () => resolve((req.result as OnHandCatalogRow[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllMasterItems(): Promise<MasterItemRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MASTER_ITEMS, 'readonly');
    const req = tx.objectStore(STORE_MASTER_ITEMS).getAll();
    req.onsuccess = () => resolve((req.result as MasterItemRecord[]) || []);
    req.onerror = () => reject(req.error);
  });
}
