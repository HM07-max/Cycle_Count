import { CheckCircle2 } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  type CatalogStats,
  type ConfigOperator,
  type ConfirmDialogState,
  type CountMode,
  type CycleCountRow,
  type LocalCountEntry,
  type OnHandCatalogRow,
  type RawAuditRecord,
  type SpreadsheetMapping,
  type UserRole,
  type ZoneRouteRule,
} from '../types';
import { useI18n } from '../i18n';
import {
  buildCompositeKey,
  generateClientRecordId,
  getOrCreateDeviceId,
  isValidPin,
  normalizeKeyPart,
  verifyPinHash,
} from '../lib/crypto';
import {
  isValidGasExecUrl,
  loginViaGas,
  readGasUsersUrl,
} from '../lib/userService';
import { fileKeyForRoute, findZone, routeForZone } from '../lib/syncEngine';
import {
  findZoneRuleInDb,
  getOnHandByLocation,
  getOnHandForLocationsBatch,
  hasExpectedCompositeKey,
  lookupItemNumbersByBarcodePrefix,
  lookupMasterByBarcodeOrItem,
  lookupMasterItemsBatch,
  queryZoneLocationsPage,
} from '../lib/offlineDb';
import { AddNewItemPanel } from './pda/AddNewItemPanel';
import { BatchLpScreen } from './pda/BatchLpScreen';
import { CountKeypadPanel } from './pda/CountKeypadPanel';
import { LocationItemsScreen } from './pda/LocationItemsScreen';
import { LoginScreen } from './pda/LoginScreen';
import { AlreadyCountedDialog, UnexpectedKeyDialog } from './pda/PdaDialogs';
import { PdaHeaderBar, PdaStatusFooter } from './pda/PdaHeaderBar';
import {
  SelectAisleScreen,
  SelectLocationScreen,
  SelectZoneScreen,
} from './pda/ZoneAisleLocationScreens';
import type {
  LocationItemCard,
  UnifiedBatchLpRow,
  ZeroItemConfirmPayload,
  ZoneSummaryCard,
} from './pda/types';

// Code-split html5-qrcode (~350 KB) so it only loads when the camera button is tapped
const BarcodeScannerModal = lazy(() =>
  import('./BarcodeScannerModal').then((m) => ({
    default: m.BarcodeScannerModal,
  }))
);

type PdaScreen =
  | 'login'
  | 'zone'
  | 'aisle'
  | 'location'
  | 'items'
  | 'batch_lp'
  | 'item_count'
  | 'add_item';

type ScanTarget =
  | 'aisle_search'
  | 'location_search'
  | 'item_scan'
  | 'lp_input'
  | 'count_barcode'
  | 'add_barcode'
  | 'add_batch'
  | 'add_lp'
  | null;

interface CountEntryViewProps {
  mapping: SpreadsheetMapping | null;
  operators: ConfigOperator[];
  zones: ZoneRouteRule[];
  cycleCountRows: CycleCountRow[];
  rawAuditRows: RawAuditRecord[];
  expectedKeys: string[];
  catalogStats: CatalogStats;
  localCounts: LocalCountEntry[];
  verifiedOperator: string | null;
  verifiedRole: UserRole | null;
  activeRound: string;
  isOnline: boolean;
  gasUrl?: string;
  canBootstrapAdmin: boolean;
  syncedCount: number;
  pendingCount: number;
  rejectedCount: number;
  onRoundChange: (round: string) => void;
  onOperatorVerified: (
    employeeId: string | null,
    role?: UserRole | null,
    sessionPin?: string
  ) => void;
  onBootstrapFirstAdmin: (employeeId: string, pin: string) => Promise<void>;
  onLocationComplete: () => void;
  onSaveLocalCount: (entry: LocalCountEntry) => Promise<void>;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
  onGoToSettings: () => void;
  onGoToQueue: () => void;
}

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

export function CountEntryView({
  mapping,
  operators,
  zones,
  cycleCountRows,
  rawAuditRows,
  expectedKeys,
  catalogStats,
  localCounts,
  verifiedOperator,
  verifiedRole,
  activeRound,
  isOnline,
  gasUrl,
  canBootstrapAdmin,
  syncedCount,
  pendingCount,
  rejectedCount,
  onRoundChange,
  onOperatorVerified,
  onBootstrapFirstAdmin,
  onLocationComplete,
  onSaveLocalCount,
  requestConfirm,
  onGoToSettings,
  onGoToQueue,
}: CountEntryViewProps) {
  const { t } = useI18n();
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const lockedRounds = mapping?.lockedRounds ?? [];
  const isRoundLocked = lockedRounds.includes(activeRound);
  const [gasNeedsBootstrap, setGasNeedsBootstrap] = useState(false);
  const effectiveGasUrl = gasUrl ?? readGasUsersUrl();
  const canUseGasOnline = isOnline && isValidGasExecUrl(effectiveGasUrl);
  const hasConfigOperators =
    !gasNeedsBootstrap && (operators.length > 0 || canUseGasOnline);

  const [screen, setScreen] = useState<PdaScreen>(
    verifiedOperator ? 'zone' : 'login'
  );

  // Login state
  const [empInput, setEmpInput] = useState(verifiedOperator ?? '');
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);

  // Drill-down selections
  const [selectedZone, setSelectedZone] = useState('');
  const [selectedAisle, setSelectedAisle] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [selectedItem, setSelectedItem] = useState('');
  const [selectedProductName, setSelectedProductName] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('');
  const [selectedInvStatus, setSelectedInvStatus] = useState('');
  const [selectedImageUrl, setSelectedImageUrl] = useState('');
  const [selectedBatch, setSelectedBatch] = useState('');
  const [selectedLp, setSelectedLp] = useState('');
  const [newBatchInput, setNewBatchInput] = useState('');
  const [newLpInput, setNewLpInput] = useState('');
  const [customInvStatus, setCustomInvStatus] = useState('Available');
  const [showCustomCombo, setShowCustomCombo] = useState(false);

  // Race-condition sequence guard for async barcode/item lookups
  const lookupSeqRef = useRef(0);

  // Live IndexedDB catalog query state
  const [dbLocationRows, setDbLocationRows] = useState<ZoneRouteRule[]>([]);
  const [dbLocationTotal, setDbLocationTotal] = useState(0);
  const [locationLimit, setLocationLimit] = useState(120);
  const [visibleItemRange, setVisibleItemRange] = useState<{
    start: number;
    end: number;
  }>({ start: 0, end: 30 });
  const [dbLocationsWithStock, setDbLocationsWithStock] = useState<Set<string>>(
    () => new Set()
  );
  const [dbLocationOnHand, setDbLocationOnHand] = useState<OnHandCatalogRow[]>([]);
  const [dbMatchedZone, setDbMatchedZone] = useState<ZoneRouteRule | null>(null);
  const [dbKeyExpected, setDbKeyExpected] = useState(false);
  const [dbMasterMap, setDbMasterMap] = useState<
    Record<string, { description: string; imageUrl: string; barcodes?: string[] }>
  >({});
  const [barcodeMatchedItems, setBarcodeMatchedItems] = useState<string[]>([]);

  const hasZoneCatalog = Boolean(catalogStats.zone?.zoneSummaries?.length);
  const hasOnHandCatalog = Boolean(catalogStats.onHand?.uniqueCount);
  const hasMasterCatalog = Boolean(catalogStats.master?.uniqueCount);

  // Search boxes
  const [zoneSearch, setZoneSearch] = useState('');
  const [aisleSearch, setAisleSearch] = useState('');
  const [locationSearch, setLocationSearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');

  // Counting form state
  const [mode, setMode] = useState<CountMode>('ADD');
  const [scannedBarcode, setScannedBarcode] = useState('');
  const [countedQty, setCountedQty] = useState('0');
  const [notes, setNotes] = useState('');
  const [isNewItem, setIsNewItem] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  // Add new item state
  const [addBarcode, setAddBarcode] = useState('');
  const [addBatch, setAddBatch] = useState('');
  const [addLp, setAddLp] = useState('');

  // Dialogs & scanner
  const [scanTarget, setScanTarget] = useState<ScanTarget>(null);
  const [alreadyCountedLoc, setAlreadyCountedLoc] = useState<string | null>(null);
  const [confirmZeroItem, setConfirmZeroItem] =
    useState<ZeroItemConfirmPayload | null>(null);
  const [confirmEmptyLocation, setConfirmEmptyLocation] = useState(false);
  const [pendingUnexpectedEntry, setPendingUnexpectedEntry] =
    useState<LocalCountEntry | null>(null);

  const expectedSet = useMemo(() => new Set(expectedKeys), [expectedKeys]);
  const activeUser = verifiedOperator || normalizeKeyPart(empInput) || 'OP';
  const isAdmin = verifiedRole === 'ADMIN';

  const countedLocationsSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of localCounts) {
      if (c.round === activeRound && c.status !== 'REJECTED') {
        s.add(normalizeKeyPart(c.location));
      }
    }
    for (const a of rawAuditRows) {
      if (a.round === activeRound && a.status !== 'REJECTED') {
        s.add(normalizeKeyPart(a.location));
      }
    }
    for (const r of cycleCountRows) {
      const v = r.rounds[activeRound];
      if (v !== null && v !== undefined) {
        s.add(normalizeKeyPart(r.location));
      }
    }
    return s;
  }, [localCounts, rawAuditRows, cycleCountRows, activeRound]);

  const triggerSavedToast = (msg: string) => {
    setSavedToast(msg);
    window.setTimeout(() => {
      setSavedToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // --- Computed Zone / Aisle / Location data ---
  const zoneSummaries = useMemo<ZoneSummaryCard[]>(() => {
    if (catalogStats.zone?.zoneSummaries?.length) {
      return catalogStats.zone.zoneSummaries.map((zs) => ({
        zone: zs.zone,
        count: zs.count,
        aisles: new Set(zs.aisles.map((a) => a.aisle).filter((a) => a !== 'FLOOR')),
        warehouse: zs.warehouse,
      }));
    }
    const map = new Map<string, ZoneSummaryCard>();
    for (const z of zones) {
      const zName = z.zone.trim() || 'Unmapped';
      const existing = map.get(zName) ?? {
        zone: zName,
        count: 0,
        aisles: new Set<string>(),
        warehouse: z.warehouse,
      };
      existing.count += 1;
      if (z.aisle.trim()) existing.aisles.add(normalizeKeyPart(z.aisle));
      if (!existing.warehouse && z.warehouse) existing.warehouse = z.warehouse;
      map.set(zName, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.zone.localeCompare(b.zone));
  }, [catalogStats.zone, zones]);

  const filteredZones = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    if (!q) return zoneSummaries;
    return zoneSummaries.filter((z) => z.zone.toLowerCase().includes(q));
  }, [zoneSummaries, zoneSearch]);

  const aisleSummaries = useMemo(() => {
    if (catalogStats.zone?.zoneSummaries?.length) {
      const match = catalogStats.zone.zoneSummaries.find(
        (z) => z.zone === selectedZone
      );
      return match ? match.aisles : [];
    }
    const map = new Map<string, number>();
    for (const z of zones) {
      if (selectedZone && z.zone.trim() !== selectedZone) continue;
      const a = normalizeKeyPart(z.aisle) || 'FLOOR';
      map.set(a, (map.get(a) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([aisle, count]) => ({ aisle, count }))
      .sort((a, b) => a.aisle.localeCompare(b.aisle));
  }, [catalogStats.zone, zones, selectedZone]);

  const filteredAisles = useMemo(() => {
    const q = aisleSearch.trim().toLowerCase();
    if (!q) return aisleSummaries;
    return aisleSummaries.filter((a) => a.aisle.toLowerCase().includes(q));
  }, [aisleSummaries, aisleSearch]);

  useEffect(() => {
    setLocationLimit(120);
  }, [selectedZone, selectedAisle, locationSearch]);

  // Query IndexedDB Zone locations (paged with exact total count)
  useEffect(() => {
    if (!hasZoneCatalog || screen !== 'location' || !selectedZone) return;
    let cancelled = false;
    (async () => {
      try {
        const { rows, total } = await queryZoneLocationsPage(
          selectedZone,
          selectedAisle,
          locationSearch,
          locationLimit,
          isAdmin ? undefined : countedLocationsSet
        );
        if (cancelled) return;
        setDbLocationRows(rows);
        setDbLocationTotal(total);
        if (hasOnHandCatalog && rows.length > 0) {
          const withStock = await getOnHandForLocationsBatch(
            rows.map((r) => r.location)
          );
          if (!cancelled) setDbLocationsWithStock(withStock);
        } else {
          setDbLocationsWithStock(new Set());
        }
      } catch {
        if (!cancelled) {
          setDbLocationRows([]);
          setDbLocationTotal(0);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    hasZoneCatalog,
    hasOnHandCatalog,
    screen,
    selectedZone,
    selectedAisle,
    locationSearch,
    locationLimit,
    isAdmin,
    countedLocationsSet,
  ]);

  // Query IndexedDB On-Hand rows + Zone rule for selectedLocation
  useEffect(() => {
    if (!selectedLocation.trim()) {
      setDbLocationOnHand([]);
      setDbMatchedZone(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (hasZoneCatalog) {
          const zr = await findZoneRuleInDb(selectedLocation);
          if (!cancelled) setDbMatchedZone(zr);
        }
        if (hasOnHandCatalog) {
          const oh = await getOnHandByLocation(selectedLocation);
          if (!cancelled) setDbLocationOnHand(oh);
        } else {
          setDbLocationOnHand([]);
        }
      } catch {
        if (!cancelled) setDbLocationOnHand([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedLocation, hasZoneCatalog, hasOnHandCatalog]);

  const locationsWithStockSet = useMemo(() => {
    if (hasOnHandCatalog) return dbLocationsWithStock;
    const s = new Set<string>();
    for (const r of cycleCountRows) {
      if (r.onHand > 0) s.add(normalizeKeyPart(r.location));
    }
    return s;
  }, [hasOnHandCatalog, dbLocationsWithStock, cycleCountRows]);

  const locationPageData = useMemo(() => {
    if (hasZoneCatalog) {
      return { rows: dbLocationRows, total: dbLocationTotal };
    }
    const filtered = zones.filter((z) => {
      if (selectedZone && z.zone.trim() !== selectedZone) return false;
      if (selectedAisle) {
        const a = normalizeKeyPart(z.aisle) || 'FLOOR';
        if (a !== selectedAisle) return false;
      }
      return true;
    });
    const q = locationSearch.trim().toLowerCase();
    const matched = filtered.filter((z) => {
      if (!isAdmin && countedLocationsSet.has(normalizeKeyPart(z.location))) {
        return false;
      }
      if (!q) return true;
      return (
        z.location.toLowerCase().includes(q) ||
        z.aisle.toLowerCase().includes(q) ||
        z.rack.toLowerCase().includes(q) ||
        z.bin.toLowerCase().includes(q)
      );
    });
    return { rows: matched.slice(0, locationLimit), total: matched.length };
  }, [
    hasZoneCatalog,
    dbLocationRows,
    dbLocationTotal,
    zones,
    selectedZone,
    selectedAisle,
    locationSearch,
    locationLimit,
    isAdmin,
    countedLocationsSet,
  ]);

  // Distinct items at selectedLocation UNFILTERED (BUG-02: Empty Location ignores search)
  const allLocationItemsUnfiltered = useMemo<LocationItemCard[]>(() => {
    const normLoc = normalizeKeyPart(selectedLocation);
    const map = new Map<string, LocationItemCard>();

    for (const oh of dbLocationOnHand) {
      const item = oh.itemNumber;
      const masterInfo = dbMasterMap[item];
      const ex = map.get(item) ?? {
        itemNumber: item,
        productName: oh.productName || masterInfo?.description || '',
        imageUrl: masterInfo?.imageUrl || '',
        warehouse: oh.warehouse,
        inventoryStatus: oh.inventoryStatus,
        counted: false,
        batches: new Set<string>(),
        lps: new Set<string>(),
      };
      if (oh.batchNumber) ex.batches.add(oh.batchNumber);
      if (oh.licensePlate) ex.lps.add(oh.licensePlate);
      map.set(item, ex);
    }

    for (const r of cycleCountRows) {
      if (normalizeKeyPart(r.location) !== normLoc) continue;
      const item = normalizeKeyPart(r.itemNumber);
      const masterInfo = dbMasterMap[item];
      const ex = map.get(item) ?? {
        itemNumber: item,
        productName: r.productName || masterInfo?.description || '',
        imageUrl: masterInfo?.imageUrl || '',
        warehouse: r.warehouse,
        inventoryStatus: r.inventoryStatus,
        counted: false,
        batches: new Set<string>(),
        lps: new Set<string>(),
      };
      if (!ex.productName && r.productName) ex.productName = r.productName;
      if (r.batchNumber) ex.batches.add(normalizeKeyPart(r.batchNumber));
      if (r.licensePlate) ex.lps.add(normalizeKeyPart(r.licensePlate));
      const val = r.rounds[activeRound];
      if (val !== null && val !== undefined) ex.counted = true;
      map.set(item, ex);
    }

    for (const c of localCounts) {
      if (
        normalizeKeyPart(c.location) !== normLoc ||
        c.status === 'REJECTED'
      ) {
        continue;
      }
      const item = normalizeKeyPart(c.itemNumber);
      const masterInfo = dbMasterMap[item];
      const ex = map.get(item) ?? {
        itemNumber: item,
        productName: c.productName || masterInfo?.description || '',
        imageUrl: masterInfo?.imageUrl || '',
        warehouse: c.warehouse,
        inventoryStatus: c.inventoryStatus,
        counted: false,
        batches: new Set<string>(),
        lps: new Set<string>(),
      };
      if (c.batchNumber) ex.batches.add(normalizeKeyPart(c.batchNumber));
      if (c.licensePlate) ex.lps.add(normalizeKeyPart(c.licensePlate));
      if (c.round === activeRound) ex.counted = true;
      map.set(item, ex);
    }

    for (const a of rawAuditRows) {
      if (
        normalizeKeyPart(a.location) !== normLoc ||
        a.status === 'REJECTED'
      ) {
        continue;
      }
      const item = normalizeKeyPart(a.itemNumber);
      const masterInfo = dbMasterMap[item];
      const ex = map.get(item) ?? {
        itemNumber: item,
        productName: a.productName || masterInfo?.description || '',
        imageUrl: masterInfo?.imageUrl || '',
        warehouse: a.warehouse,
        inventoryStatus: a.inventoryStatus,
        counted: false,
        batches: new Set<string>(),
        lps: new Set<string>(),
      };
      if (a.batchNumber) ex.batches.add(normalizeKeyPart(a.batchNumber));
      if (a.licensePlate) ex.lps.add(normalizeKeyPart(a.licensePlate));
      if (a.round === activeRound) ex.counted = true;
      map.set(item, ex);
    }

    return Array.from(map.values());
  }, [
    dbLocationOnHand,
    dbMasterMap,
    cycleCountRows,
    localCounts,
    rawAuditRows,
    selectedLocation,
    activeRound,
  ]);

  // Resolve barcode queries against IndexedDB master_barcodes while typing/scanning
  useEffect(() => {
    const raw = itemSearch.trim();
    if (!hasMasterCatalog || screen !== 'items' || !raw) {
      setBarcodeMatchedItems([]);
      return;
    }
    let cancelled = false;
    const allowedSet = new Set(allLocationItemsUnfiltered.map((it) => it.itemNumber));
    const timer = window.setTimeout(async () => {
      try {
        const matched = new Set<string>();
        const exact = await lookupMasterByBarcodeOrItem(raw);
        if (exact?.itemNumber) {
          const normExact = normalizeKeyPart(exact.itemNumber);
          if (allowedSet.has(normExact)) matched.add(normExact);
        }
        if (raw.length >= 3) {
          const prefixItems = await lookupItemNumbersByBarcodePrefix(raw, allowedSet, 60);
          for (const itemNum of prefixItems) matched.add(itemNum);
        }
        if (!cancelled) {
          setBarcodeMatchedItems(Array.from(matched));
        }
      } catch {
        if (!cancelled) setBarcodeMatchedItems([]);
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hasMasterCatalog, screen, itemSearch, allLocationItemsUnfiltered]);

  const locationItemCards = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return allLocationItemsUnfiltered;
    const matchedByBarcode = new Set(barcodeMatchedItems);
    return allLocationItemsUnfiltered.filter((it) => {
      if (it.itemNumber.toLowerCase().includes(q)) return true;
      if (it.productName.toLowerCase().includes(q)) return true;
      if (matchedByBarcode.has(it.itemNumber)) return true;
      const itemBarcodes = dbMasterMap[it.itemNumber]?.barcodes;
      if (itemBarcodes?.some((bc) => bc.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [allLocationItemsUnfiltered, itemSearch, barcodeMatchedItems, dbMasterMap]);

  const handleVisibleRangeChange = useCallback((start: number, end: number) => {
    setVisibleItemRange((prev) =>
      prev.start === start && prev.end === end ? prev : { start, end }
    );
  }, []);

  // Enrich ONLY the visible virtualized/scrolled rows from Master Data (works smoothly on 6,360-item V-D)
  useEffect(() => {
    if (!hasMasterCatalog || screen !== 'items' || locationItemCards.length === 0) {
      return;
    }
    const slice = locationItemCards.slice(
      visibleItemRange.start,
      Math.min(locationItemCards.length, visibleItemRange.end)
    );
    const missing = slice
      .map((it) => it.itemNumber)
      .filter((num) => !(num in dbMasterMap));
    if (missing.length === 0) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lookupMasterItemsBatch(missing).then((fetched) => {
        if (cancelled || Object.keys(fetched).length === 0) return;
        setDbMasterMap((prev) => ({ ...prev, ...fetched }));
      });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hasMasterCatalog, screen, locationItemCards, visibleItemRange, dbMasterMap]);

  // BUG-01: Real (batch, lp, warehouse, status) rows for an item in selectedLocation
  const getRealRowsForItem = (
    itemNumber: string,
    fallbackProductName = '',
    fallbackWarehouse = '',
    fallbackStatus = ''
  ) => {
    const normLoc = normalizeKeyPart(selectedLocation);
    const normItem = normalizeKeyPart(itemNumber);
    const map = new Map<
      string,
      {
        batchNumber: string;
        licensePlate: string;
        warehouse: string;
        inventoryStatus: string;
        productName: string;
      }
    >();

    for (const oh of dbLocationOnHand) {
      if (oh.itemNumber !== normItem) continue;
      const ck = buildCompositeKey(normLoc, normItem, oh.batchNumber, oh.licensePlate);
      if (!map.has(ck)) {
        map.set(ck, {
          batchNumber: oh.batchNumber,
          licensePlate: oh.licensePlate,
          warehouse: oh.warehouse || fallbackWarehouse,
          inventoryStatus: oh.inventoryStatus || fallbackStatus,
          productName:
            oh.productName || dbMasterMap[normItem]?.description || fallbackProductName,
        });
      }
    }

    for (const r of cycleCountRows) {
      if (
        normalizeKeyPart(r.location) !== normLoc ||
        normalizeKeyPart(r.itemNumber) !== normItem
      ) {
        continue;
      }
      const bn = normalizeKeyPart(r.batchNumber);
      const lp = normalizeKeyPart(r.licensePlate);
      const ck = buildCompositeKey(normLoc, normItem, bn, lp);
      if (!map.has(ck)) {
        map.set(ck, {
          batchNumber: bn,
          licensePlate: lp,
          warehouse: r.warehouse || fallbackWarehouse,
          inventoryStatus: r.inventoryStatus || fallbackStatus,
          productName:
            r.productName || dbMasterMap[normItem]?.description || fallbackProductName,
        });
      }
    }

    const rows = Array.from(map.values());
    if (rows.length > 0) return rows;
    return [
      {
        batchNumber: '',
        licensePlate: '',
        warehouse: fallbackWarehouse,
        inventoryStatus: fallbackStatus,
        productName: fallbackProductName,
      },
    ];
  };

  const emptyLocationStats = useMemo(() => {
    const alreadyCountedCount = allLocationItemsUnfiltered.filter(
      (i) => i.counted
    ).length;
    const normLoc = normalizeKeyPart(selectedLocation);
    let totalRows = 0;
    for (const it of allLocationItemsUnfiltered) {
      const seen = new Set<string>();
      for (const oh of dbLocationOnHand) {
        if (oh.itemNumber === it.itemNumber) {
          seen.add(
            buildCompositeKey(normLoc, it.itemNumber, oh.batchNumber, oh.licensePlate)
          );
        }
      }
      for (const r of cycleCountRows) {
        if (
          normalizeKeyPart(r.location) === normLoc &&
          normalizeKeyPart(r.itemNumber) === it.itemNumber
        ) {
          seen.add(
            buildCompositeKey(
              normLoc,
              it.itemNumber,
              normalizeKeyPart(r.batchNumber),
              normalizeKeyPart(r.licensePlate)
            )
          );
        }
      }
      totalRows += seen.size > 0 ? seen.size : 1;
    }
    return {
      itemCount: allLocationItemsUnfiltered.length,
      alreadyCountedCount,
      totalRows,
    };
  }, [allLocationItemsUnfiltered, dbLocationOnHand, cycleCountRows, selectedLocation]);

  // Unified (Batch, LP, InventoryStatus) rows for selectedLocation + selectedItem
  const unifiedBatchLpRows = useMemo<UnifiedBatchLpRow[]>(() => {
    const normLoc = normalizeKeyPart(selectedLocation);
    const normItem = normalizeKeyPart(selectedItem);
    const map = new Map<string, UnifiedBatchLpRow>();

    for (const oh of dbLocationOnHand) {
      if (oh.itemNumber !== normItem) continue;
      const bn = oh.batchNumber || '';
      const lp = oh.licensePlate || '';
      const st = (oh.inventoryStatus || '').trim();
      const rowKey = `${bn}|${lp}|${st.toUpperCase()}`;
      if (!map.has(rowKey)) {
        map.set(rowKey, {
          rowKey,
          batchNumber: bn,
          licensePlate: lp,
          inventoryStatus: st || 'Available',
          warehouse: oh.warehouse || '',
          productName: oh.productName || '',
          counted: false,
          source: 'on_hand',
        });
      }
    }

    for (const r of cycleCountRows) {
      if (
        normalizeKeyPart(r.location) !== normLoc ||
        normalizeKeyPart(r.itemNumber) !== normItem
      ) {
        continue;
      }
      const bn = normalizeKeyPart(r.batchNumber);
      const lp = normalizeKeyPart(r.licensePlate);
      const st = (r.inventoryStatus || '').trim();
      const rowKey = `${bn}|${lp}|${st.toUpperCase()}`;
      const isCounted =
        r.rounds[activeRound] !== null && r.rounds[activeRound] !== undefined;
      const existing = map.get(rowKey);
      if (existing) {
        if (isCounted) existing.counted = true;
        if (!existing.productName && r.productName) existing.productName = r.productName;
        if (!existing.warehouse && r.warehouse) existing.warehouse = r.warehouse;
      } else {
        map.set(rowKey, {
          rowKey,
          batchNumber: bn,
          licensePlate: lp,
          inventoryStatus: st || 'Available',
          warehouse: r.warehouse || '',
          productName: r.productName || '',
          counted: isCounted,
          source: 'sheet',
        });
      }
    }

    for (const c of localCounts) {
      if (
        normalizeKeyPart(c.location) !== normLoc ||
        normalizeKeyPart(c.itemNumber) !== normItem ||
        c.status === 'REJECTED'
      ) {
        continue;
      }
      const bn = normalizeKeyPart(c.batchNumber);
      const lp = normalizeKeyPart(c.licensePlate);
      const st = (c.inventoryStatus || '').trim();
      const rowKey = `${bn}|${lp}|${st.toUpperCase()}`;
      const existing = map.get(rowKey);
      if (existing) {
        if (c.round === activeRound) existing.counted = true;
      } else {
        map.set(rowKey, {
          rowKey,
          batchNumber: bn,
          licensePlate: lp,
          inventoryStatus: st || 'Available',
          warehouse: c.warehouse || '',
          productName: c.productName || '',
          counted: c.round === activeRound,
          source: 'local',
        });
      }
    }

    for (const a of rawAuditRows) {
      if (
        normalizeKeyPart(a.location) !== normLoc ||
        normalizeKeyPart(a.itemNumber) !== normItem ||
        a.status === 'REJECTED'
      ) {
        continue;
      }
      const bn = normalizeKeyPart(a.batchNumber);
      const lp = normalizeKeyPart(a.licensePlate);
      const st = (a.inventoryStatus || '').trim();
      const rowKey = `${bn}|${lp}|${st.toUpperCase()}`;
      const existing = map.get(rowKey);
      if (existing) {
        if (a.round === activeRound) existing.counted = true;
        if (!existing.productName && a.productName) existing.productName = a.productName;
        if (!existing.warehouse && a.warehouse) existing.warehouse = a.warehouse;
      } else {
        map.set(rowKey, {
          rowKey,
          batchNumber: bn,
          licensePlate: lp,
          inventoryStatus: st || 'Available',
          warehouse: a.warehouse || '',
          productName: a.productName || '',
          counted: a.round === activeRound,
          source: 'sheet',
        });
      }
    }

    return Array.from(map.values());
  }, [
    dbLocationOnHand,
    cycleCountRows,
    localCounts,
    rawAuditRows,
    selectedLocation,
    selectedItem,
    activeRound,
  ]);

  const matchedZone = useMemo(
    () => dbMatchedZone ?? findZone(selectedLocation, zones),
    [dbMatchedZone, selectedLocation, zones]
  );

  const currentCompositeKey = useMemo(
    () =>
      buildCompositeKey(
        selectedLocation,
        selectedItem || scannedBarcode,
        selectedBatch === 'NO-BATCH' ? '' : selectedBatch,
        selectedLp
      ),
    [selectedLocation, selectedItem, scannedBarcode, selectedBatch, selectedLp]
  );

  useEffect(() => {
    if (!hasOnHandCatalog || !currentCompositeKey || currentCompositeKey === '|||') {
      setDbKeyExpected(false);
      return;
    }
    let cancelled = false;
    hasExpectedCompositeKey(currentCompositeKey).then((exists) => {
      if (!cancelled) setDbKeyExpected(exists);
    });
    return () => {
      cancelled = true;
    };
  }, [hasOnHandCatalog, currentCompositeKey]);

  const isExpectedKey =
    Boolean(selectedLocation.trim() && (selectedItem || scannedBarcode).trim()) &&
    (expectedSet.has(currentCompositeKey) || dbKeyExpected);

  const lastSavedQtyForRound = useMemo(() => {
    let bestQty: number | null = null;
    let bestTs = '';

    for (const c of localCounts) {
      if (
        c.compositeKey === currentCompositeKey &&
        c.round === activeRound &&
        c.status !== 'REJECTED'
      ) {
        const ts = c.clientTimestamp || '';
        if (bestQty === null || ts >= bestTs) {
          bestQty = c.countedQty;
          bestTs = ts;
        }
      }
    }

    for (const a of rawAuditRows) {
      if (a.round !== activeRound || a.status === 'REJECTED') continue;
      const key = buildCompositeKey(
        a.location,
        a.itemNumber,
        a.batchNumber,
        a.licensePlate
      );
      if (key !== currentCompositeKey) continue;
      const ts = a.serverTimestamp || a.clientTimestamp || '';
      if (bestQty === null || ts > bestTs) {
        bestQty = a.countedQty;
        bestTs = ts;
      }
    }

    return bestQty;
  }, [localCounts, rawAuditRows, currentCompositeKey, activeRound]);

  // --- Strict Authentication (NO arbitrary/random login allowed) ---
  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (Date.now() < lockUntil) {
      const remaining = Math.ceil((lockUntil - Date.now()) / 1000);
      setAuthError(t('errLockoutWait', { secs: remaining }));
      return;
    }

    const empId = normalizeKeyPart(empInput);
    if (!empId) {
      setAuthError(t('errEnterEmpId'));
      return;
    }

    if (isRoundLocked) {
      setAuthError(t('errRoundLocked', { round: activeRound }));
      return;
    }

    if (!hasConfigOperators) {
      setAuthError(t('errNoConfigUsers'));
      return;
    }

    if (!isValidPin(pinInput)) {
      setAuthError(t('errInvalidPinFormat'));
      return;
    }

    const submittedPin = pinInput.trim();
    setIsSubmittingLogin(true);
    try {
      let authenticated = false;
      let resolvedRole: UserRole = 'USER';
      let disabledAccount = false;

      const activeGasUrl = gasUrl ?? readGasUsersUrl();
      let triedGas = false;
      if (isOnline && isValidGasExecUrl(activeGasUrl)) {
        try {
          triedGas = true;
          const res = await loginViaGas(activeGasUrl, empId, submittedPin);
          if (res.ok && res.user) {
            authenticated = true;
            resolvedRole = res.user.role === 'ADMIN' ? 'ADMIN' : 'USER';
            setGasNeedsBootstrap(false);
          } else if (res.error?.toLowerCase().includes('disabled')) {
            disabledAccount = true;
          } else if (res.needsBootstrap) {
            setGasNeedsBootstrap(true);
            setAuthError(t('errNoConfigUsers'));
            return;
          }
        } catch {
          // Network/endpoint failure -> fall back to cached Config hash offline
          triedGas = false;
        }
      }

      if (!triedGas && !authenticated && !disabledAccount) {
        const op = operators.find((o) => o.employeeId === empId);
        if (op) {
          if (op.pinSha256 !== 'SERVER_MANAGED') {
            const matched = await verifyPinHash(submittedPin, op.pinSha256);
            if (matched) {
              if (!op.active) {
                disabledAccount = true;
              } else {
                authenticated = true;
                resolvedRole = op.role === 'ADMIN' ? 'ADMIN' : 'USER';
              }
            }
          }
        }
      }

      if (disabledAccount) {
        setPinInput('');
        setAuthError(t('errAccountDisabled'));
        return;
      }

      if (!authenticated) {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        setPinInput('');
        if (nextFails >= MAX_PIN_ATTEMPTS) {
          setLockUntil(Date.now() + LOCKOUT_MS);
          setAuthError(t('errLockoutStarted'));
        } else {
          setAuthError(
            t('errInvalidCreds', { left: MAX_PIN_ATTEMPTS - nextFails })
          );
        }
        return;
      }

      setFailedAttempts(0);
      setLockUntil(0);
      setPinInput('');
      // Pass submittedPin strictly in memory so App can sync via Apps Script without storing plaintext
      onOperatorVerified(empId, resolvedRole, submittedPin);
      setScreen('zone');
    } finally {
      setIsSubmittingLogin(false);
    }
  };

  const handleBootstrapFirstAdmin = async (
    empId: string,
    pin: string,
    confirmPin: string
  ) => {
    setAuthError(null);
    const normId = normalizeKeyPart(empId);
    if (!normId) {
      setAuthError(t('errEnterEmpId'));
      return;
    }
    if (!isValidPin(pin)) {
      setAuthError(t('errInvalidPinFormat'));
      return;
    }
    if (pin !== confirmPin) {
      setAuthError(t('errPinMismatch'));
      return;
    }
    setIsBootstrapping(true);
    try {
      await onBootstrapFirstAdmin(normId, pin);
      setEmpInput(normId);
      setScreen('zone');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Bootstrap failed.');
    } finally {
      setIsBootstrapping(false);
    }
  };

  const handleSelectZone = (zoneName: string) => {
    setSelectedZone(zoneName);
    setSelectedAisle('');
    setAisleSearch('');
    const catZone = catalogStats.zone?.zoneSummaries?.find(
      (z) => z.zone === zoneName
    );
    if (catZone) {
      if (catZone.aisles.length === 1 && catZone.aisles[0].aisle === 'FLOOR') {
        setSelectedAisle('FLOOR');
        setScreen('location');
      } else {
        setScreen('aisle');
      }
      return;
    }
    const zoneAisles = new Set(
      zones
        .filter((z) => z.zone.trim() === zoneName)
        .map((z) => normalizeKeyPart(z.aisle) || 'FLOOR')
    );
    if (zoneAisles.size === 1 && zoneAisles.has('FLOOR')) {
      setSelectedAisle('FLOOR');
      setScreen('location');
    } else {
      setScreen('aisle');
    }
  };

  const handleLocationTap = (loc: string) => {
    const normLoc = normalizeKeyPart(loc);
    if (countedLocationsSet.has(normLoc)) {
      setLocationSearch('');
      setAlreadyCountedLoc(normLoc);
      return;
    }
    setSelectedLocation(normLoc);
    setLocationSearch('');
    setMode('ADD');
    setItemSearch('');
    setScreen('items');
  };

  const handleOpenItem = async (
    itemNumber: string,
    productName = '',
    warehouse = '',
    invStatus = '',
    imageUrl = ''
  ) => {
    const seq = ++lookupSeqRef.current;
    const norm = normalizeKeyPart(itemNumber);
    let resolvedDesc = productName || dbMasterMap[norm]?.description || '';
    let resolvedImg = imageUrl || dbMasterMap[norm]?.imageUrl || '';
    if ((!resolvedDesc || !resolvedImg) && hasMasterCatalog) {
      const m = await lookupMasterByBarcodeOrItem(norm);
      if (lookupSeqRef.current !== seq) return;
      if (m) {
        if (!resolvedDesc) resolvedDesc = m.description;
        if (!resolvedImg) resolvedImg = m.imageUrl;
      }
    }

    setSelectedItem(norm);
    setScannedBarcode(norm);
    setSelectedProductName(resolvedDesc);
    setSelectedImageUrl(resolvedImg);
    setSelectedWarehouse(warehouse || matchedZone?.warehouse || '');
    setIsNewItem(false);
    setShowCustomCombo(false);

    const dbMatches = dbLocationOnHand.filter((r) => r.itemNumber === norm);
    let initBatch = '';
    let initLp = '';
    let initStatus = invStatus || 'Available';
    let initWh = warehouse || matchedZone?.warehouse || '';

    if (dbMatches.length > 0) {
      initBatch = dbMatches[0].batchNumber || '';
      initLp = dbMatches[0].licensePlate || '';
      initStatus = dbMatches[0].inventoryStatus || invStatus || 'Available';
      initWh = dbMatches[0].warehouse || initWh;
    } else {
      const normLoc = normalizeKeyPart(selectedLocation);
      const matching = cycleCountRows.filter(
        (r) =>
          normalizeKeyPart(r.location) === normLoc &&
          normalizeKeyPart(r.itemNumber) === norm
      );
      if (matching.length > 0) {
        initBatch = matching[0].batchNumber
          ? normalizeKeyPart(matching[0].batchNumber)
          : '';
        initLp = matching[0].licensePlate
          ? normalizeKeyPart(matching[0].licensePlate)
          : '';
        initStatus = matching[0].inventoryStatus || invStatus || 'Available';
      }
    }

    setSelectedBatch(initBatch);
    setSelectedLp(initLp);
    setSelectedInvStatus(initStatus);
    setSelectedWarehouse(initWh);
    setNewBatchInput(initBatch);
    setNewLpInput(initLp);
    setCustomInvStatus(initStatus);
    setScreen('batch_lp');
  };

  const handleQuickBarcodeEnter = async (rawCode: string) => {
    const code = normalizeKeyPart(rawCode);
    if (!code) return;
    const seq = ++lookupSeqRef.current;

    let resolvedItem = code;
    let resolvedDesc = '';
    let resolvedImg = '';
    if (hasMasterCatalog) {
      const master = await lookupMasterByBarcodeOrItem(code);
      if (lookupSeqRef.current !== seq) return;
      if (master) {
        resolvedItem = master.itemNumber;
        resolvedDesc = master.description;
        resolvedImg = master.imageUrl;
      }
    }

    const found = allLocationItemsUnfiltered.find(
      (i) => i.itemNumber === resolvedItem
    );
    if (found) {
      await handleOpenItem(
        found.itemNumber,
        found.productName || resolvedDesc,
        found.warehouse,
        found.inventoryStatus,
        found.imageUrl || resolvedImg
      );
    } else if (resolvedDesc) {
      setSelectedItem(resolvedItem);
      setScannedBarcode(code);
      setSelectedProductName(resolvedDesc);
      setSelectedImageUrl(resolvedImg);
      setSelectedWarehouse(matchedZone?.warehouse || '');
      setSelectedInvStatus('Available');
      setSelectedBatch('');
      setSelectedLp('');
      setNewBatchInput('');
      setNewLpInput('');
      setShowCustomCombo(true);
      setCustomInvStatus('Available');
      setIsNewItem(false);
      setScreen('batch_lp');
    } else {
      setAddBarcode(code);
      setAddBatch('');
      setAddLp('');
      setScreen('add_item');
    }
  };

  const persistEntry = async (entry: LocalCountEntry, goBackToItems = true) => {
    await onSaveLocalCount(entry);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(40);
      } catch {
        // Ignore unsupported vibration
      }
    }
    setPendingUnexpectedEntry(null);
    setFormError(null);
    triggerSavedToast(
      `Saved offline: ${entry.itemNumber} (${entry.countedQty}) · ${entry.round}`
    );
    if (goBackToItems) {
      setCountedQty('0');
      setNotes('');
      setIsNewItem(false);
      setItemSearch('');
      setScreen('items');
    }
  };

  const handleSaveCount = async (overrideQty?: number) => {
    setFormError(null);
    const parsedQty = overrideQty !== undefined ? overrideQty : Number(countedQty);
    const effItem = normalizeKeyPart(selectedItem || scannedBarcode);
    const effBatch =
      selectedBatch === 'NO-BATCH' ? '' : normalizeKeyPart(selectedBatch);
    const effLp = normalizeKeyPart(selectedLp);

    if (!selectedLocation.trim()) {
      setFormError('Select or scan a Location first.');
      return;
    }
    if (!effItem) {
      setFormError('Item barcode / number is required.');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setFormError('Invalid quantity.');
      return;
    }
    if (notes.length > 1000) {
      setFormError('Notes cannot exceed 1000 characters.');
      return;
    }
    if (isRoundLocked) {
      setFormError(`Round ${activeRound} is locked.`);
      return;
    }

    const zr = dbMatchedZone ?? findZone(selectedLocation, zones);
    const routeKey = routeForZone(zr);
    const compKey = buildCompositeKey(selectedLocation, effItem, effBatch, effLp);

    const entry: LocalCountEntry = {
      clientRecordId: generateClientRecordId('CC'),
      routeKey,
      fileKey: fileKeyForRoute(routeKey),
      round: activeRound,
      mode,
      userCode: activeUser,
      deviceId,
      location: normalizeKeyPart(selectedLocation),
      scannedBarcode: scannedBarcode.trim() || effItem,
      itemNumber: effItem,
      batchNumber: effBatch,
      licensePlate: effLp,
      compositeKey: compKey,
      countedQty: parsedQty,
      notes: notes.trim(),
      clientTimestamp: new Date().toISOString(),
      isNewItem,
      productName: selectedProductName,
      warehouse: selectedWarehouse || zr?.warehouse || '',
      inventoryStatus: selectedInvStatus,
      status: 'PENDING',
    };

    const hasAnyExpected = expectedKeys.length > 0 || hasOnHandCatalog;
    if (hasAnyExpected && !isNewItem) {
      const inSheet = expectedSet.has(compKey);
      const inLocalOh = hasOnHandCatalog
        ? await hasExpectedCompositeKey(compKey)
        : false;
      if (!inSheet && !inLocalOh) {
        setPendingUnexpectedEntry(entry);
        return;
      }
    }

    await persistEntry(entry, true);
  };

  const handleSaveNewItemFromForm = async (data: {
    itemNumber: string;
    scannedBarcode: string;
    batchNumber: string;
    expirationDate: string;
    licensePlate: string;
    countedQty: number;
    productName: string;
    warehouse: string;
    inventoryStatus: string;
  }) => {
    const zr = dbMatchedZone ?? findZone(selectedLocation, zones);
    const routeKey = routeForZone(zr);
    const normItem = normalizeKeyPart(data.itemNumber);
    const normBatch = normalizeKeyPart(data.batchNumber);
    const normLp = normalizeKeyPart(data.licensePlate);
    const noteParts = [data.expirationDate ? `EXP: ${data.expirationDate}` : '']
      .filter(Boolean)
      .join(' | ');

    const entry: LocalCountEntry = {
      clientRecordId: generateClientRecordId('CC'),
      routeKey,
      fileKey: fileKeyForRoute(routeKey),
      round: activeRound,
      mode: 'ADD',
      userCode: activeUser,
      deviceId,
      location: normalizeKeyPart(selectedLocation),
      scannedBarcode: data.scannedBarcode || normItem,
      itemNumber: normItem,
      batchNumber: normBatch,
      licensePlate: normLp,
      compositeKey: buildCompositeKey(
        selectedLocation,
        normItem,
        normBatch,
        normLp
      ),
      countedQty: data.countedQty,
      notes: noteParts,
      clientTimestamp: new Date().toISOString(),
      isNewItem: true,
      productName: data.productName,
      warehouse: data.warehouse || zr?.warehouse || '',
      inventoryStatus: data.inventoryStatus,
      status: 'PENDING',
    };

    setAddBarcode('');
    setAddBatch('');
    setAddLp('');
    await persistEntry(entry, true);
  };

  const handleZeroSingleItem = async () => {
    if (!confirmZeroItem) return;
    const zr = dbMatchedZone ?? findZone(selectedLocation, zones);
    const routeKey = routeForZone(zr);
    const targetRows = confirmZeroItem.rows;
    const nowIso = new Date().toISOString();

    for (const r of targetRows) {
      const entry: LocalCountEntry = {
        clientRecordId: generateClientRecordId('CC-Z'),
        routeKey,
        fileKey: fileKeyForRoute(routeKey),
        round: activeRound,
        mode: 'REPLACE',
        userCode: activeUser,
        deviceId,
        location: normalizeKeyPart(selectedLocation),
        scannedBarcode: confirmZeroItem.itemNumber,
        itemNumber: confirmZeroItem.itemNumber,
        batchNumber: r.batchNumber,
        licensePlate: r.licensePlate,
        compositeKey: buildCompositeKey(
          selectedLocation,
          confirmZeroItem.itemNumber,
          r.batchNumber,
          r.licensePlate
        ),
        countedQty: 0,
        notes: 'Zero Item action',
        clientTimestamp: nowIso,
        isNewItem: false,
        productName: r.productName || confirmZeroItem.productName,
        warehouse: r.warehouse || confirmZeroItem.warehouse || zr?.warehouse || '',
        inventoryStatus: r.inventoryStatus || confirmZeroItem.inventoryStatus || '',
        status: 'PENDING',
      };
      await onSaveLocalCount(entry);
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(40);
      } catch {
        // Ignore unsupported vibration
      }
    }
    const zeroedCount = targetRows.length;
    const itemNum = confirmZeroItem.itemNumber;
    setConfirmZeroItem(null);
    triggerSavedToast(
      `Zeroed ${itemNum} (${zeroedCount} batch/LP row${zeroedCount === 1 ? '' : 's'}) · ${activeRound}`
    );
  };

  const handleZeroEmptyLocation = async () => {
    setConfirmEmptyLocation(false);
    const zr = dbMatchedZone ?? findZone(selectedLocation, zones);
    const routeKey = routeForZone(zr);
    const nowIso = new Date().toISOString();

    if (allLocationItemsUnfiltered.length > 0) {
      let totalSavedRows = 0;
      for (const it of allLocationItemsUnfiltered) {
        const rows = getRealRowsForItem(
          it.itemNumber,
          it.productName,
          it.warehouse || zr?.warehouse || '',
          it.inventoryStatus
        );
        for (const r of rows) {
          const entry: LocalCountEntry = {
            clientRecordId: generateClientRecordId('CC-EMP'),
            routeKey,
            fileKey: fileKeyForRoute(routeKey),
            round: activeRound,
            mode: 'REPLACE',
            userCode: activeUser,
            deviceId,
            location: normalizeKeyPart(selectedLocation),
            scannedBarcode: it.itemNumber,
            itemNumber: it.itemNumber,
            batchNumber: r.batchNumber,
            licensePlate: r.licensePlate,
            compositeKey: buildCompositeKey(
              selectedLocation,
              it.itemNumber,
              r.batchNumber,
              r.licensePlate
            ),
            countedQty: 0,
            notes: 'Empty Location confirmed',
            clientTimestamp: nowIso,
            isNewItem: false,
            productName: r.productName || it.productName,
            warehouse: r.warehouse || it.warehouse || zr?.warehouse || '',
            inventoryStatus: r.inventoryStatus || it.inventoryStatus,
            status: 'PENDING',
          };
          await onSaveLocalCount(entry);
          totalSavedRows += 1;
        }
      }
      triggerSavedToast(
        `Marked ${allLocationItemsUnfiltered.length} item(s) / ${totalSavedRows} row(s) as 0 in ${selectedLocation}`
      );
    } else {
      const entry: LocalCountEntry = {
        clientRecordId: generateClientRecordId('CC-EMP'),
        routeKey,
        fileKey: fileKeyForRoute(routeKey),
        round: activeRound,
        mode: 'REPLACE',
        userCode: activeUser,
        deviceId,
        location: normalizeKeyPart(selectedLocation),
        scannedBarcode: 'EMPTY-LOCATION',
        itemNumber: 'EMPTY-LOCATION',
        batchNumber: '',
        licensePlate: '',
        compositeKey: buildCompositeKey(selectedLocation, 'EMPTY-LOCATION', '', ''),
        countedQty: 0,
        notes: 'Empty Location confirmed',
        clientTimestamp: nowIso,
        isNewItem: true,
        productName: 'Empty Location Marker',
        warehouse: zr?.warehouse || '',
        inventoryStatus: '',
        status: 'PENDING',
      };
      await onSaveLocalCount(entry);
      triggerSavedToast(`Recorded ${selectedLocation} as Empty (0)`);
    }
    setScreen('location');
  };

  const handleItemCountBarcodeChange = (rawVal: string, minLength = 4) => {
    const seq = ++lookupSeqRef.current;
    const norm = normalizeKeyPart(rawVal);

    setScannedBarcode(rawVal);
    setSelectedItem(norm);
    setSelectedProductName('');
    setSelectedImageUrl('');
    setSelectedBatch('');
    setSelectedLp('');
    setSelectedInvStatus('');
    setIsNewItem(false);

    if (!norm || norm.length < minLength) return;

    const resolveFromLocalLocation = (targetItem: string) => {
      const normLoc = normalizeKeyPart(selectedLocation);
      const ohMatches = dbLocationOnHand.filter((r) => r.itemNumber === targetItem);
      if (ohMatches.length === 1) {
        setSelectedBatch(ohMatches[0].batchNumber || '');
        setSelectedLp(ohMatches[0].licensePlate || '');
        setSelectedInvStatus(ohMatches[0].inventoryStatus || 'Available');
        if (ohMatches[0].warehouse) setSelectedWarehouse(ohMatches[0].warehouse);
        return;
      }
      if (ohMatches.length === 0) {
        const sheetMatches = cycleCountRows.filter(
          (r) =>
            normalizeKeyPart(r.location) === normLoc &&
            normalizeKeyPart(r.itemNumber) === targetItem
        );
        if (sheetMatches.length === 1) {
          setSelectedBatch(normalizeKeyPart(sheetMatches[0].batchNumber));
          setSelectedLp(normalizeKeyPart(sheetMatches[0].licensePlate));
          setSelectedInvStatus(sheetMatches[0].inventoryStatus || 'Available');
          if (sheetMatches[0].warehouse) {
            setSelectedWarehouse(sheetMatches[0].warehouse);
          }
        }
      }
    };

    if (hasMasterCatalog) {
      lookupMasterByBarcodeOrItem(norm).then((m) => {
        if (lookupSeqRef.current !== seq) return;
        if (m) {
          setSelectedItem(m.itemNumber);
          setSelectedProductName(m.description);
          setSelectedImageUrl(m.imageUrl);
          resolveFromLocalLocation(m.itemNumber);
        } else {
          resolveFromLocalLocation(norm);
        }
      });
    } else {
      resolveFromLocalLocation(norm);
    }
  };

  const handleCameraScanResult = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    switch (scanTarget) {
      case 'aisle_search':
        setAisleSearch(clean);
        break;
      case 'location_search': {
        const norm = normalizeKeyPart(clean);
        setLocationSearch(norm);
        handleLocationTap(norm);
        break;
      }
      case 'item_scan':
        handleQuickBarcodeEnter(clean);
        break;
      case 'lp_input':
        // Keep newLpInput staged so operator confirms via Apply Custom Selection
        setNewLpInput(normalizeKeyPart(clean));
        break;
      case 'count_barcode':
        handleItemCountBarcodeChange(clean, 1);
        break;
      case 'add_barcode':
        setAddBarcode(normalizeKeyPart(clean));
        break;
      case 'add_batch':
        setAddBatch(normalizeKeyPart(clean));
        break;
      case 'add_lp':
        setAddLp(normalizeKeyPart(clean));
        break;
      default:
        break;
    }
  };

  const scannerLabel = (() => {
    switch (scanTarget) {
      case 'aisle_search':
        return 'Aisle';
      case 'location_search':
        return 'Location';
      case 'lp_input':
      case 'add_lp':
        return 'Pallet LP';
      case 'add_batch':
        return 'Batch Number';
      default:
        return 'Item Barcode';
    }
  })();

  const toastBanner = savedToast ? (
    <div
      role="status"
      className="mx-3 mt-2.5 flex items-center gap-2 rounded-md border border-emerald-300 bg-[#dcfce7] px-3 py-2 text-xs font-bold text-[#15803d]"
    >
      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{savedToast}</span>
    </div>
  ) : null;

  const renderScreen = () => {
    if (screen === 'login') {
      return (
        <LoginScreen
          mapping={mapping}
          deviceId={deviceId}
          empInput={empInput}
          onEmpChange={setEmpInput}
          pinInput={pinInput}
          onPinChange={setPinInput}
          showPin={showPin}
          onToggleShowPin={() => setShowPin((v) => !v)}
          activeRound={activeRound}
          onRoundChange={onRoundChange}
          lockedRounds={lockedRounds}
          hasConfigOperators={hasConfigOperators}
          canBootstrapAdmin={canBootstrapAdmin}
          isBootstrapping={isBootstrapping}
          isSubmittingLogin={isSubmittingLogin}
          authError={authError}
          onSubmit={handleLoginSubmit}
          onBootstrapFirstAdmin={handleBootstrapFirstAdmin}
          onGoToSettings={onGoToSettings}
        />
      );
    }

    if (screen === 'zone') {
      return (
        <SelectZoneScreen
          mapping={mapping}
          activeUser={activeUser}
          activeRound={activeRound}
          syncedCount={syncedCount}
          pendingCount={pendingCount}
          rejectedCount={rejectedCount}
          isOnline={isOnline}
          zoneSearch={zoneSearch}
          onZoneSearchChange={setZoneSearch}
          zoneSummaries={zoneSummaries}
          filteredZones={filteredZones}
          onSelectZone={handleSelectZone}
          onLocationTap={handleLocationTap}
          onDirectCount={(direct) => handleLocationTap(direct)}
          onScanLocation={() => setScanTarget('location_search')}
          onGoToSettings={onGoToSettings}
          isAdmin={isAdmin}
          onGoToQueue={onGoToQueue}
          onBack={() => setScreen('login')}
          toastBanner={toastBanner}
        />
      );
    }

    if (screen === 'aisle') {
      return (
        <SelectAisleScreen
          selectedZone={selectedZone}
          activeUser={activeUser}
          activeRound={activeRound}
          isOnline={isOnline}
          aisleSearch={aisleSearch}
          onAisleSearchChange={setAisleSearch}
          aisleSummaries={aisleSummaries}
          filteredAisles={filteredAisles}
          onSelectAisle={(aisle) => {
            setSelectedAisle(aisle);
            setLocationSearch('');
            setScreen('location');
          }}
          onScanAisle={() => setScanTarget('aisle_search')}
          onBack={() => setScreen('zone')}
        />
      );
    }

    if (screen === 'location') {
      return (
        <SelectLocationScreen
          selectedZone={selectedZone}
          selectedAisle={selectedAisle}
          activeUser={activeUser}
          isAdmin={isAdmin}
          isOnline={isOnline}
          locationSearch={locationSearch}
          onLocationSearchChange={setLocationSearch}
          locationRows={locationPageData.rows}
          totalLocationCount={locationPageData.total}
          countedLocationsSet={countedLocationsSet}
          locationsWithStockSet={locationsWithStockSet}
          alreadyCountedLoc={alreadyCountedLoc}
          onLocationTap={handleLocationTap}
          onLoadMore={() => setLocationLimit((prev) => prev + 120)}
          onScanLocation={() => setScanTarget('location_search')}
          onBack={() =>
            aisleSummaries.length <= 1 && aisleSummaries[0]?.aisle === 'FLOOR'
              ? setScreen('zone')
              : setScreen('aisle')
          }
          toastBanner={toastBanner}
        />
      );
    }

    if (screen === 'items') {
      return (
        <LocationItemsScreen
          selectedLocation={selectedLocation}
          activeUser={activeUser}
          activeRound={activeRound}
          mode={mode}
          isOnline={isOnline}
          isRoundLocked={isRoundLocked}
          itemSearch={itemSearch}
          onItemSearchChange={setItemSearch}
          onQuickBarcodeEnter={handleQuickBarcodeEnter}
          items={locationItemCards}
          onVisibleRangeChange={handleVisibleRangeChange}
          onOpenItem={(item) =>
            handleOpenItem(
              item.itemNumber,
              item.productName,
              item.warehouse,
              item.inventoryStatus,
              item.imageUrl
            )
          }
          onRequestZeroItem={(item) => {
            const rows = getRealRowsForItem(
              item.itemNumber,
              item.productName,
              item.warehouse,
              item.inventoryStatus
            );
            setConfirmZeroItem({
              itemNumber: item.itemNumber,
              productName: item.productName,
              warehouse: item.warehouse,
              inventoryStatus: item.inventoryStatus,
              rows,
            });
          }}
          confirmZeroItem={confirmZeroItem}
          onConfirmZeroItem={handleZeroSingleItem}
          onCancelZeroItem={() => setConfirmZeroItem(null)}
          confirmEmptyLocation={confirmEmptyLocation}
          onOpenEmptyLocation={() => setConfirmEmptyLocation(true)}
          emptyLocationStats={emptyLocationStats}
          onConfirmEmptyLocation={handleZeroEmptyLocation}
          onCancelEmptyLocation={() => setConfirmEmptyLocation(false)}
          onAddItemClick={() => {
            setAddBarcode(itemSearch.trim());
            setAddBatch('');
            setAddLp('');
            setScreen('add_item');
          }}
          onFinishLocation={() => {
            onLocationComplete();
            setLocationSearch('');
            setScreen(hasZoneCatalog || zones.length > 0 ? 'location' : 'zone');
          }}
          onScanItem={() => setScanTarget('item_scan')}
          onBack={() => {
            onLocationComplete();
            setLocationSearch('');
            setScreen(hasZoneCatalog || zones.length > 0 ? 'location' : 'zone');
          }}
          toastBanner={toastBanner}
        />
      );
    }

    if (screen === 'batch_lp') {
      return (
        <BatchLpScreen
          selectedLocation={selectedLocation}
          selectedItem={selectedItem}
          activeUser={activeUser}
          activeRound={activeRound}
          isOnline={isOnline}
          unifiedRows={unifiedBatchLpRows}
          selectedBatch={selectedBatch}
          selectedLp={selectedLp}
          selectedInvStatus={selectedInvStatus}
          showCustomCombo={showCustomCombo}
          onToggleCustomCombo={() => {
            setShowCustomCombo((prev) => {
              const next = !prev;
              if (next) {
                setNewBatchInput(
                  selectedBatch === 'NO-BATCH' ? '' : selectedBatch
                );
                setNewLpInput(selectedLp);
                setCustomInvStatus(selectedInvStatus || 'Available');
              }
              return next;
            });
          }}
          newBatchInput={newBatchInput}
          onNewBatchChange={setNewBatchInput}
          newLpInput={newLpInput}
          onNewLpChange={setNewLpInput}
          customInvStatus={customInvStatus}
          onCustomInvStatusChange={setCustomInvStatus}
          onSelectRow={(row) => {
            setSelectedBatch(row.batchNumber);
            setSelectedLp(row.licensePlate);
            setSelectedInvStatus(row.inventoryStatus);
            setNewBatchInput(row.batchNumber);
            setNewLpInput(row.licensePlate);
            setCustomInvStatus(row.inventoryStatus || 'Available');
            if (row.warehouse) setSelectedWarehouse(row.warehouse);
            if (row.productName && !selectedProductName) {
              setSelectedProductName(row.productName);
            }
            setShowCustomCombo(false);
          }}
          onApplyCustom={() => {
            setSelectedBatch(normalizeKeyPart(newBatchInput));
            setSelectedLp(normalizeKeyPart(newLpInput));
            setSelectedInvStatus(customInvStatus);
            setShowCustomCombo(false);
          }}
          onDiscardCustom={() => {
            setNewBatchInput(selectedBatch === 'NO-BATCH' ? '' : selectedBatch);
            setNewLpInput(selectedLp);
            setCustomInvStatus(selectedInvStatus || 'Available');
            setShowCustomCombo(false);
          }}
          onScanLp={() => setScanTarget('lp_input')}
          onContinue={() => {
            setCountedQty('0');
            setFormError(null);
            setScreen('item_count');
          }}
          onBack={() => setScreen('items')}
        />
      );
    }

    if (screen === 'item_count') {
      return (
        <div className="flex flex-1 flex-col bg-[#eef2f6]">
          <PdaHeaderBar
            title="Item Count"
            breadcrumb={selectedLocation}
            onBack={() => setScreen('batch_lp')}
            userCode={activeUser}
            roundBadge={`${activeRound} • ${mode}`}
            roundBadgeVariant="amber"
            showTelemetryStrip
            syncedCount={syncedCount}
            pendingCount={pendingCount}
            rejectedCount={rejectedCount}
          />

          <CountKeypadPanel
            location={selectedLocation}
            itemNumber={selectedItem}
            productName={selectedProductName}
            batchNumber={selectedBatch === 'NO-BATCH' ? '' : selectedBatch}
            licensePlate={selectedLp}
            scannedBarcode={scannedBarcode}
            round={activeRound}
            mode={mode}
            onModeChange={setMode}
            countedQty={countedQty}
            onQtyChange={setCountedQty}
            notes={notes}
            onNotesChange={setNotes}
            isRecognized={isExpectedKey}
            isNewItem={isNewItem}
            imageUrl={selectedImageUrl}
            inventoryStatus={selectedInvStatus}
            lastSavedQtyForRound={lastSavedQtyForRound}
            formError={formError}
            onScanBarcodeClick={() => setScanTarget('count_barcode')}
            onChangeBarcode={(val) => handleItemCountBarcodeChange(val, 4)}
            onSave={handleSaveCount}
            requestConfirm={requestConfirm}
            isRoundLocked={isRoundLocked}
          />

          <PdaStatusFooter
            leftText={`User: ${activeUser} • Mode: ${mode}`}
            isOnline={isOnline}
          />

          <UnexpectedKeyDialog
            entry={pendingUnexpectedEntry}
            onApprove={(entry) =>
              persistEntry({ ...entry, isNewItem: true }, true)
            }
            onCancel={() => setPendingUnexpectedEntry(null)}
          />
        </div>
      );
    }

    return (
      <div className="flex flex-1 flex-col bg-[#eef2f6]">
        <PdaHeaderBar
          title="Add New Item"
          breadcrumb={selectedLocation}
          onBack={() => setScreen('items')}
          userCode={activeUser}
        />

        <AddNewItemPanel
          location={selectedLocation}
          warehouseDefault={matchedZone?.warehouse || ''}
          isRoundLocked={isRoundLocked}
          hasMasterCatalog={hasMasterCatalog}
          onLookupMaster={lookupMasterByBarcodeOrItem}
          barcodeValue={addBarcode}
          onBarcodeChange={setAddBarcode}
          batchValue={addBatch}
          onBatchChange={setAddBatch}
          lpValue={addLp}
          onLpChange={setAddLp}
          onScanBarcode={() => setScanTarget('add_barcode')}
          onScanBatch={() => setScanTarget('add_batch')}
          onScanLp={() => setScanTarget('add_lp')}
          onSaveNewItem={handleSaveNewItemFromForm}
        />

        <PdaStatusFooter
          leftText={`Location: ${selectedLocation} • Mode: Add Item`}
          isOnline={isOnline}
        />
      </div>
    );
  };

  return (
    <>
      {renderScreen()}
      <AlreadyCountedDialog
        location={alreadyCountedLoc}
        activeRound={activeRound}
        isAdmin={isAdmin}
        onReplace={(loc) => {
          if (!isAdmin) {
            setAlreadyCountedLoc(null);
            return;
          }
          setAlreadyCountedLoc(null);
          setSelectedLocation(loc);
          setMode('REPLACE');
          setItemSearch('');
          setScreen('items');
        }}
        onCancel={() => setAlreadyCountedLoc(null)}
      />
      {scanTarget !== null && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            open
            label={scannerLabel}
            onScan={handleCameraScanResult}
            onClose={() => setScanTarget(null)}
          />
        </Suspense>
      )}
    </>
  );
}
