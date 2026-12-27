import { AlertTriangle, Calendar, Camera, CheckCircle2, Minus, Plus, ScanBarcode, Tag } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MasterItemRecord } from '../../types';
import { PalletStackIcon } from '../WarehouseIcons';

interface AddNewItemPanelProps {
  location: string;
  warehouseDefault?: string;
  isRoundLocked: boolean;
  hasMasterCatalog?: boolean;
  onLookupMaster?: (code: string) => Promise<MasterItemRecord | null>;
  onScanBarcode: () => void;
  onScanBatch: () => void;
  onScanLp: () => void;
  onSaveNewItem: (data: {
    itemNumber: string;
    scannedBarcode: string;
    batchNumber: string;
    expirationDate: string;
    licensePlate: string;
    countedQty: number;
    productName: string;
    warehouse: string;
    inventoryStatus: string;
  }) => void;
  barcodeValue: string;
  onBarcodeChange: (val: string) => void;
  batchValue: string;
  onBatchChange: (val: string) => void;
  lpValue: string;
  onLpChange: (val: string) => void;
}

export function AddNewItemPanel({
  location,
  warehouseDefault = '',
  isRoundLocked,
  hasMasterCatalog = false,
  onLookupMaster,
  onScanBarcode,
  onScanBatch,
  onScanLp,
  onSaveNewItem,
  barcodeValue,
  onBarcodeChange,
  batchValue,
  onBatchChange,
  lpValue,
  onLpChange,
}: AddNewItemPanelProps) {
  const [expDate, setExpDate] = useState('');
  const [qty, setQty] = useState<string>('0');
  const [productName, setProductName] = useState('');
  const [productNameDirty, setProductNameDirty] = useState(false);
  const [matchedMaster, setMatchedMaster] = useState<MasterItemRecord | null>(null);
  const [warehouse, setWarehouse] = useState(warehouseDefault);
  const [warehouseDirty, setWarehouseDirty] = useState(false);
  const [inventoryStatus, setInventoryStatus] = useState('Available');
  const [showMeta, setShowMeta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lookupSeqRef = useRef(0);

  // Keep warehouse synced with warehouseDefault unless operator edited it manually
  useEffect(() => {
    if (!warehouseDirty) {
      setWarehouse(warehouseDefault);
    }
  }, [warehouseDefault, warehouseDirty]);

  // Auto-fill Product name from Master Data when scanning/typing an existing barcode
  useEffect(() => {
    const code = barcodeValue.trim();
    if (!hasMasterCatalog || !onLookupMaster || code.length < 3) {
      setMatchedMaster(null);
      if (!productNameDirty && code.length === 0) {
        setProductName('');
      }
      return;
    }

    const seq = ++lookupSeqRef.current;
    const timer = window.setTimeout(async () => {
      try {
        const rec = await onLookupMaster(code);
        if (lookupSeqRef.current !== seq) return;
        setMatchedMaster(rec);
        if (rec?.description && !productNameDirty) {
          setProductName(rec.description);
        }
      } catch {
        if (lookupSeqRef.current === seq) setMatchedMaster(null);
      }
    }, 160);

    return () => {
      window.clearTimeout(timer);
    };
  }, [barcodeValue, hasMasterCatalog, onLookupMaster, productNameDirty]);

  const numQty = (() => {
    const n = Number(qty);
    return Number.isFinite(n) && qty.trim() !== '' ? n : 0;
  })();

  const adjust = (delta: number) => {
    const next = Math.max(0, Number((numQty + delta).toFixed(4)));
    setQty(String(next));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!barcodeValue.trim()) {
      setError('Item Number / Barcode is required.');
      return;
    }
    if (!Number.isFinite(numQty) || numQty < 0) {
      setError('Invalid quantity.');
      return;
    }
    onSaveNewItem({
      itemNumber: matchedMaster?.itemNumber || barcodeValue.trim(),
      scannedBarcode: barcodeValue.trim(),
      batchNumber: batchValue.trim(),
      expirationDate: expDate.trim(),
      licensePlate: lpValue.trim(),
      countedQty: numQty,
      productName: productName.trim() || matchedMaster?.description || '',
      warehouse: warehouse.trim() || warehouseDefault,
      inventoryStatus: inventoryStatus.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-3 p-3">
      {/* Amber warning banner matching Screenshot 5 right */}
      <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-[#fef3c7] px-3 py-2.5 text-xs font-bold text-[#92400e]">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#d97706]" aria-hidden="true" />
        <span>Empty in System - Add Found Item ({location})</span>
      </div>

      <div className="pda-card space-y-3.5 p-4">
        {/* Item Number / Barcode */}
        <div>
          <label className="block text-xs font-bold text-[#1e293b]">
            Item Number / Barcode *
          </label>
          <div className="mt-1 flex items-center gap-2">
            <div className="relative flex flex-1 items-center">
              <ScanBarcode
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748b]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={barcodeValue}
                onChange={(e) => onBarcodeChange(e.target.value)}
                placeholder="Scan or type item barcode..."
                dir="ltr"
                className="min-h-[44px] w-full rounded-md border border-[#cbd5e1] bg-white py-2 pl-9 pr-3 font-mono text-sm text-[#0f172a] placeholder:font-sans placeholder:text-[#94a3b8] focus:border-[#1f68d8] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onScanBarcode}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-md border border-[#cbd5e1] bg-[#f8fafc] text-[#183457] hover:bg-[#eff6ff]"
              aria-label="Scan barcode with camera"
            >
              <Camera className="h-5 w-5" />
            </button>
          </div>
          {matchedMaster && (
            <div className="mt-1.5 flex items-center gap-2 rounded-md border border-emerald-200 bg-[#ecfdf5] px-2.5 py-1.5 text-[11px] text-[#15803d]">
              {matchedMaster.imageUrl && (
                <img
                  src={matchedMaster.imageUrl}
                  alt={matchedMaster.description || matchedMaster.itemNumber}
                  className="h-8 w-8 shrink-0 rounded border border-emerald-200 bg-white object-cover"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-bold">
                  Matched Master Item: <span className="font-mono">{matchedMaster.itemNumber}</span>
                </div>
                <div className="truncate text-[#166534]" dir="auto">
                  {matchedMaster.description}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Batch Number */}
        <div>
          <label className="block text-xs font-bold text-[#1e293b]">
            Batch Number
          </label>
          <div className="mt-1 flex items-center gap-2">
            <div className="relative flex flex-1 items-center">
              <Tag
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748b]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={batchValue}
                onChange={(e) => onBatchChange(e.target.value)}
                placeholder="Enter Batch Number (e.g. 12-2026)"
                dir="ltr"
                className="min-h-[44px] w-full rounded-md border border-[#cbd5e1] bg-white py-2 pl-9 pr-3 font-mono text-sm text-[#0f172a] placeholder:font-sans placeholder:text-[#94a3b8] focus:border-[#1f68d8] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onScanBatch}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-md border border-[#cbd5e1] bg-[#f8fafc] text-[#183457]"
              aria-label="Scan batch with camera"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Expiration Date (MM/YYYY) */}
        <div>
          <label className="block text-xs font-bold text-[#1e293b]">
            Expiration Date (MM/YYYY)
          </label>
          <div className="relative mt-1 flex items-center">
            <Calendar
              className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748b]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              placeholder="MM / YYYY"
              dir="ltr"
              className="min-h-[44px] w-full rounded-md border border-[#cbd5e1] bg-white py-2 pl-9 pr-3 font-mono text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus:border-[#1f68d8] focus:outline-none"
            />
          </div>
        </div>

        {/* Pallet LP (Optional) */}
        <div>
          <label className="block text-xs font-bold text-[#1e293b]">
            Pallet LP (Optional)
          </label>
          <div className="mt-1 flex items-center gap-2">
            <div className="relative flex flex-1 items-center">
              <span className="pointer-events-none absolute left-2.5 flex items-center">
                <PalletStackIcon className="h-5 w-5" />
              </span>
              <input
                type="text"
                value={lpValue}
                onChange={(e) => onLpChange(e.target.value)}
                placeholder="Enter LP / Pallet ID (e.g. PL-00011)"
                dir="ltr"
                className="min-h-[44px] w-full rounded-md border border-[#cbd5e1] bg-white py-2 pl-9 pr-3 font-mono text-sm text-[#0f172a] placeholder:font-sans placeholder:text-[#94a3b8] focus:border-[#1f68d8] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onScanLp}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-md border border-[#cbd5e1] bg-[#f8fafc] text-[#183457]"
              aria-label="Scan pallet LP with camera"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Counted Qty (Pieces) */}
        <div>
          <label className="block text-xs font-bold text-[#1e293b]">
            Counted Qty (Pieces)
          </label>
          <div className="mt-1 flex items-center overflow-hidden rounded-md border border-[#cbd5e1] bg-white">
            <button
              type="button"
              onClick={() => adjust(-1)}
              className="flex h-[46px] w-[52px] shrink-0 items-center justify-center border-r border-[#cbd5e1] bg-[#f8fafc] text-[#183457] hover:bg-[#e2e8f0]"
              aria-label="Decrease quantity"
            >
              <Minus className="h-5 w-5" />
            </button>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              dir="ltr"
              className="h-[46px] w-full min-w-0 px-3 text-center font-mono text-base font-bold tabular-nums text-[#0f172a] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => adjust(1)}
              className="flex h-[46px] w-[52px] shrink-0 items-center justify-center border-l border-[#cbd5e1] bg-[#f8fafc] text-[#183457] hover:bg-[#e2e8f0]"
              aria-label="Increase quantity"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Optional Metadata Toggle */}
        <div>
          <button
            type="button"
            onClick={() => setShowMeta((v) => !v)}
            className="text-xs font-semibold text-[#1f68d8] hover:underline"
          >
            {showMeta ? 'Hide extra item details' : '+ Product name / Warehouse / Status'}
          </button>
          {showMeta && (
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={productName}
                onChange={(e) => {
                  setProductName(e.target.value);
                  setProductNameDirty(e.target.value.trim().length > 0);
                }}
                placeholder="Product name"
                dir="auto"
                className="min-h-[38px] rounded-md border border-[#cbd5e1] px-2.5 text-xs focus:border-[#1f68d8] focus:outline-none"
              />
              <input
                type="text"
                value={warehouse}
                onChange={(e) => {
                  setWarehouse(e.target.value);
                  setWarehouseDirty(true);
                }}
                placeholder="Warehouse"
                dir="ltr"
                className="min-h-[38px] rounded-md border border-[#cbd5e1] px-2.5 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
              />
              <input
                type="text"
                value={inventoryStatus}
                onChange={(e) => setInventoryStatus(e.target.value)}
                placeholder="Inventory status"
                dir="ltr"
                className="min-h-[38px] rounded-md border border-[#cbd5e1] px-2.5 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-[#dc2626]"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={isRoundLocked}
        className="pda-btn-primary mt-auto flex min-h-[48px] w-full items-center justify-center gap-2 px-4 text-xs uppercase tracking-wide"
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        Save New Item
      </button>
    </form>
  );
}
