export type CountMode = 'ADD' | 'REPLACE';

export type SyncStatus = 'PENDING' | 'ACCEPTED' | 'DUPLICATE' | 'REJECTED';

export type VarianceType = 'Match' | 'Over' | 'Short' | 'Uncounted';

export type UserRole = 'ADMIN' | 'USER';

export type AppRouteTab = 'count' | 'queue' | 'reconcile' | 'users' | 'settings';

export const ROUNDS = Array.from({ length: 21 }, (_, i) => `R${i}`);

export const ROUND_REGEX = /^R(?:[0-9]|1[0-9]|20)$/;

export const CONFIG_HEADERS = [
  'Employee ID',
  'PIN_SHA256',
  'Active',
  'Role',
] as const;

export const ZONE_HEADERS = [
  'warehouse',
  'location',
  'check digits',
  'location profile id',
  'zone id',
  'zone',
  'aisle',
  'rack',
  'level',
  'bin',
] as const;

// Literal 21-column order matching Code.gs RAW_AUDIT_LOG
export const RAW_AUDIT_LOG_HEADERS = [
  'ClientRecordId',
  'RouteKey',
  'Round',
  'Mode',
  'UserCode',
  'DeviceId',
  'Location',
  'ScannedBarcode',
  'Item number',
  'Batch number',
  'License plate',
  'CountedQty',
  'Notes',
  'ClientTimestamp',
  'ServerTimestamp',
  'Status',
  'Reason',
  'IsNewItem',
  'Product name',
  'Warehouse',
  'Inventory status',
] as const;

// Literal 36-column order matching Code.gs CYCLE_COUNT
export const CYCLE_COUNT_HEADERS = [
  'Item number',
  'Product name',
  'Warehouse',
  'Batch number',
  'Location',
  'Inventory status',
  'License plate',
  'On-hand',
  ...ROUNDS.map((r) => `Counted_${r}`),
  'CountStatus',
  'Final_Counted',
  'Quantity',
  'VarianceType',
  'Last_Round',
  'Last_User',
  'Last_Date_Time',
] as const;

export interface DriveSpreadsheetItem {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMapping {
  spreadsheetId: string;
  spreadsheetName: string;
  configTab: string;
  zoneTab: string;
  rawAuditTab: string;
  cycleCountTab: string;
  dataVersion: string;
  lockedRounds: string[];
  lastBootstrappedAt?: string;
}

export interface ConfigOperator {
  employeeId: string;
  pinSha256: string;
  active: boolean;
  role: UserRole;
}

export interface ZoneRouteRule {
  warehouse: string;
  location: string;
  checkDigits: string;
  locationProfileId: string;
  zoneId: string;
  zone: string;
  aisle: string;
  rack: string;
  level: string;
  bin: string;
}

export interface RawAuditRecord {
  clientRecordId: string;
  routeKey: string;
  round: string;
  mode: CountMode;
  userCode: string;
  deviceId: string;
  location: string;
  scannedBarcode: string;
  itemNumber: string;
  batchNumber: string;
  licensePlate: string;
  countedQty: number;
  notes: string;
  clientTimestamp: string;
  serverTimestamp: string;
  status: 'ACCEPTED' | 'REJECTED';
  reason: string;
  isNewItem: boolean;
  productName: string;
  warehouse: string;
  inventoryStatus: string;
}

export interface CycleCountRow {
  compositeKey: string;
  itemNumber: string;
  productName: string;
  warehouse: string;
  batchNumber: string;
  location: string;
  inventoryStatus: string;
  licensePlate: string;
  onHand: number;
  rounds: Record<string, number | null>;
  countStatus: string;
  finalCounted: number | null;
  varianceAbsQty: number | null;
  varianceType: VarianceType;
  lastRound: string;
  lastUser: string;
  lastDateTime: string;
}

export interface LocalCountEntry {
  clientRecordId: string;
  routeKey: string;
  fileKey: string;
  round: string;
  mode: CountMode;
  userCode: string;
  deviceId: string;
  location: string;
  scannedBarcode: string;
  itemNumber: string;
  batchNumber: string;
  licensePlate: string;
  compositeKey: string;
  countedQty: number;
  notes: string;
  clientTimestamp: string;
  isNewItem: boolean;
  productName: string;
  warehouse: string;
  inventoryStatus: string;
  status: SyncStatus;
  rejectionReason?: string;
  syncedAt?: string;
}

export interface SyncRejectedItem {
  id: string;
  reason: string;
}

export interface SyncBatchResult {
  accepted: string[];
  duplicate: string[];
  rejected: SyncRejectedItem[];
  payloadBytes: number;
  batchCount: number;
  spreadsheetId: string;
  rawAuditTab: string;
  appendedRecords?: RawAuditRecord[];
  routedFiles?: string[];
  routeErrors?: Array<{ fileKey: string; reason: string }>;
}

export interface BootstrapSnapshot {
  key: 'current';
  mapping: SpreadsheetMapping;
  operators: ConfigOperator[];
  zones: ZoneRouteRule[];
  expectedKeys: string[];
  cycleCountRows: CycleCountRow[];
  rawAuditRows: RawAuditRecord[];
  updatedAt: string;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => Promise<void> | void;
}

export type CsvDatasetKind = 'master' | 'on_hand' | 'zone';

export interface MasterItemRecord {
  itemNumber: string;
  description: string;
  imageUrl: string;
  barcodes: string[];
}

export interface OnHandCatalogRow {
  compositeKey: string;
  itemNumber: string;
  productName: string;
  warehouse: string;
  batchNumber: string;
  location: string;
  inventoryStatus: string;
  licensePlate: string;
  physicalInventory: number;
  sourceRows: number;
}

export interface ZoneCatalogSummary {
  zone: string;
  count: number;
  warehouse: string;
  aisles: Array<{ aisle: string; count: number }>;
}

export interface CatalogMeta {
  key: 'master' | 'on_hand' | 'zone';
  fileName: string;
  rowCount: number;
  uniqueCount: number;
  extraCount?: number; // e.g., barcodes count, merged duplicates, or blank-zone count
  updatedAt: string;
  zoneSummaries?: ZoneCatalogSummary[];
}

export interface CatalogStats {
  master: CatalogMeta | null;
  onHand: CatalogMeta | null;
  zone: CatalogMeta | null;
}

