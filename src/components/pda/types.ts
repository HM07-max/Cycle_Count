export interface ZoneSummaryCard {
  zone: string;
  count: number;
  aisles: Set<string>;
  warehouse: string;
}

export interface AisleSummaryCard {
  aisle: string;
  count: number;
}

export interface LocationItemCard {
  itemNumber: string;
  productName: string;
  imageUrl: string;
  warehouse: string;
  inventoryStatus: string;
  counted: boolean;
  batches: Set<string>;
  lps: Set<string>;
}

export interface ZeroItemRow {
  batchNumber: string;
  licensePlate: string;
  warehouse: string;
  inventoryStatus: string;
  productName: string;
}

export interface ZeroItemConfirmPayload {
  itemNumber: string;
  productName: string;
  warehouse: string;
  inventoryStatus: string;
  rows: ZeroItemRow[];
}

export interface EmptyLocationStats {
  itemCount: number;
  alreadyCountedCount: number;
  totalRows: number;
}

export interface UnifiedBatchLpRow {
  rowKey: string;
  batchNumber: string;
  licensePlate: string;
  inventoryStatus: string;
  warehouse: string;
  productName: string;
  counted: boolean;
  source: 'on_hand' | 'sheet' | 'local';
}
