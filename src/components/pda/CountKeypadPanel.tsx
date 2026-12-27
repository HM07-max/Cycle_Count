import {
  Camera,
  CheckCircle2,
  Delete,
  Image as ImageIcon,
  Keyboard,
  Minus,
  Plus,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ConfirmDialogState, CountMode } from '../../types';
import { formatNumber } from '../../lib/crypto';
import { ItemPlaceholderIllustration } from '../WarehouseIcons';

interface CountKeypadPanelProps {
  location: string;
  itemNumber: string;
  productName: string;
  batchNumber: string;
  licensePlate: string;
  scannedBarcode: string;
  round: string;
  mode: CountMode;
  onModeChange: (mode: CountMode) => void;
  countedQty: string;
  onQtyChange: (next: string) => void;
  notes: string;
  onNotesChange: (next: string) => void;
  isRecognized: boolean;
  isNewItem: boolean;
  imageUrl?: string;
  inventoryStatus?: string;
  lastSavedQtyForRound?: number | null;
  formError: string | null;
  onScanBarcodeClick: () => void;
  onSave: (overrideQty?: number) => void;
  onChangeBarcode?: (val: string) => void;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
  isRoundLocked: boolean;
}

export function CountKeypadPanel({
  location,
  itemNumber,
  productName,
  batchNumber,
  licensePlate,
  scannedBarcode,
  round,
  mode,
  onModeChange,
  countedQty,
  onQtyChange,
  notes,
  onNotesChange,
  isRecognized,
  isNewItem,
  imageUrl,
  inventoryStatus,
  lastSavedQtyForRound,
  formError,
  onScanBarcodeClick,
  onSave,
  onChangeBarcode,
  requestConfirm,
  isRoundLocked,
}: CountKeypadPanelProps) {
  const [showKeypad, setShowKeypad] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const numericValue = (() => {
    const n = Number(countedQty);
    return Number.isFinite(n) && countedQty.trim() !== '' ? n : 0;
  })();

  const adjustQty = (delta: number) => {
    const next = Math.max(0, Number((numericValue + delta).toFixed(4)));
    onQtyChange(String(next));
  };

  const pressDigit = (d: string) => {
    if (d === '.') {
      if (countedQty.includes('.')) return;
      onQtyChange(countedQty.trim() === '' ? '0.' : `${countedQty}.`);
      return;
    }
    if (countedQty === '' || countedQty === '0') {
      onQtyChange(d);
    } else if (countedQty.length < 10) {
      onQtyChange(countedQty + d);
    }
  };

  const pressClear = () => {
    onQtyChange('0');
  };

  const pressBackspace = () => {
    if (countedQty.length <= 1) onQtyChange('0');
    else onQtyChange(countedQty.slice(0, -1));
  };

  const displayQty = countedQty.trim() === '' ? '0' : countedQty;

  return (
    <div className="flex flex-1 flex-col gap-2.5 p-3">
      {/* Compact Scan Item / Barcode bar (Screenshot 7) */}
      {onChangeBarcode && (
        <div className="pda-card flex items-center gap-2 px-3 py-2">
          <input
            type="text"
            value={scannedBarcode}
            onChange={(e) => onChangeBarcode(e.target.value)}
            placeholder="Scan Item / Barcode..."
            dir="ltr"
            className="min-w-0 flex-1 bg-transparent font-mono text-xs font-medium text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none"
          />
          {isRecognized && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#dcfce7] px-2 py-0.5 text-[10px] font-bold text-[#15803d]">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Recognized
            </span>
          )}
          <button
            type="button"
            onClick={onScanBarcodeClick}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#cbd5e1] bg-[#f8fafc] text-[#183457] hover:bg-[#eff6ff]"
            aria-label="Scan barcode with camera"
          >
            <Camera className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Item Info Card (Screenshots 5 & 8) */}
      <div className="pda-card p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-bold text-[#0f172a]" dir="ltr">
                Item: {itemNumber || '—'}
              </span>
              {isNewItem ? (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  NEW ITEM
                </span>
              ) : isRecognized ? (
                <span className="inline-flex items-center gap-1 rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] font-bold text-[#15803d]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Expected
                </span>
              ) : null}
            </div>

            <p className="mt-0.5 truncate text-xs text-[#475569]" dir="auto">
              {productName || `Location: ${location}`}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded border border-[#cbd5e1] bg-[#f8fafc] px-2 py-0.5 font-mono font-medium text-[#1e293b]">
                Batch: {batchNumber || '—'}
              </span>
              <span className="rounded border border-[#cbd5e1] bg-[#f8fafc] px-2 py-0.5 font-mono font-medium text-[#1e293b]">
                LP: {licensePlate || '—'}
              </span>
              {inventoryStatus && (
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                    inventoryStatus.toUpperCase().includes('DAMAGED') ||
                    inventoryStatus.toUpperCase().includes('EXPIRED') ||
                    inventoryStatus.toUpperCase().includes('RTV')
                      ? 'bg-[#fee2e2] text-[#dc2626]'
                      : 'bg-[#dcfce7] text-[#15803d]'
                  }`}
                >
                  {inventoryStatus}
                </span>
              )}
            </div>
          </div>

          {/* Thumbnail slot (Screenshot 8) */}
          <button
            type="button"
            onClick={() => setShowImageModal(true)}
            className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#d5dde7] bg-white hover:border-[#1f68d8]"
            aria-label="Show item image"
          >
            {imageUrl && !imgFailed ? (
              <img
                src={imageUrl}
                alt={productName || itemNumber}
                onError={() => setImgFailed(true)}
                className="h-full w-full object-contain p-0.5"
              />
            ) : (
              <ItemPlaceholderIllustration className="h-14 w-14" />
            )}
          </button>
        </div>

        {/* Show Image button + Mode Toggle row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e8f0] pt-2.5">
          <button
            type="button"
            onClick={() => setShowImageModal(true)}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-[#cbd5e1] bg-[#f8fafc] px-3 text-xs font-semibold text-[#183457] hover:bg-[#eff6ff]"
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Show Image
          </button>

          <div className="flex items-center gap-1 rounded-md bg-[#e2e8f0] p-0.5">
            {(['ADD', 'REPLACE'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onModeChange(m)}
                className={`min-h-[28px] rounded px-2.5 text-[11px] font-bold transition-colors ${
                  mode === m
                    ? 'bg-[#183457] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {mode === 'REPLACE' && lastSavedQtyForRound !== null && lastSavedQtyForRound !== undefined && (
          <div className="mt-2 rounded bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
            Previous qty in {round}: <span className="font-mono">{formatNumber(lastSavedQtyForRound)}</span>
          </div>
        )}
      </div>

      {/* Counted Qty Stepper & Quick Increments (Screenshots 5, 7, 8) */}
      <div className="pda-card px-3.5 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
            Counted Qty
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="text-[11px] font-semibold text-[#1f68d8] hover:underline"
            >
              {showNotes ? 'Hide Notes' : notes ? 'Edit Notes' : '+ Notes'}
            </button>
            <button
              type="button"
              onClick={() => setShowKeypad((v) => !v)}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                showKeypad ? 'bg-[#dbeafe] text-[#1f68d8]' : 'text-[#475569]'
              }`}
              aria-label="Toggle numeric keypad"
            >
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              Pad
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => adjustQty(-1)}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#183457] bg-[#f8fafc] text-[#183457] transition-transform active:scale-95 hover:bg-[#e2e8f0]"
            aria-label="Decrease quantity by 1"
          >
            <Minus className="h-6 w-6" aria-hidden="true" />
          </button>

          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={countedQty}
            onChange={(e) => onQtyChange(e.target.value)}
            aria-label="Counted quantity"
            dir="ltr"
            placeholder="0"
            className="w-full min-w-0 bg-transparent text-center font-mono text-4xl font-bold tabular-nums text-[#0f172a] focus:outline-none"
          />

          <button
            type="button"
            onClick={() => adjustQty(1)}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#1f68d8] text-white shadow-sm transition-transform active:scale-95 hover:bg-[#1954b0]"
            aria-label="Increase quantity by 1"
          >
            <Plus className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        {/* Quick increment pills (Screenshot 8) */}
        <div className="mt-2.5 flex items-center justify-center gap-2">
          {[1, 10, 100].map((inc) => (
            <button
              key={inc}
              type="button"
              onClick={() => adjustQty(inc)}
              className="min-h-[34px] min-w-[64px] rounded-full border border-[#cbd5e1] bg-[#f1f5f9] px-3 font-mono text-xs font-bold text-[#183457] transition-colors hover:bg-[#dbeafe] hover:border-[#93c5fd] hover:text-[#1f68d8] active:scale-95"
            >
              +{inc}
            </button>
          ))}
        </div>

        {showNotes && (
          <div className="mt-2.5">
            <input
              type="text"
              maxLength={1000}
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="Optional notes (up to 1000 chars)..."
              dir="auto"
              className="min-h-[38px] w-full rounded-md border border-[#cbd5e1] bg-[#f8fafc] px-3 text-xs text-[#0f172a] focus:border-[#1f68d8] focus:bg-white focus:outline-none"
            />
          </div>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-[#dc2626]"
        >
          {formError}
        </div>
      )}

      {/* Embedded Numeric Keypad with decimal (.) and Clear (C) */}
      {showKeypad && (
        <div className="pda-card grid grid-cols-3 gap-1.5 p-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => pressDigit(digit)}
              className="min-h-[48px] rounded-md border border-[#d5dde7] bg-white font-mono text-xl font-semibold text-[#0f172a] transition-colors hover:bg-[#f1f5f9] active:bg-[#dbeafe]"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => pressDigit('.')}
            className="min-h-[48px] rounded-md border border-[#d5dde7] bg-[#f8fafc] font-mono text-xl font-bold text-[#0f172a] transition-colors hover:bg-[#e2e8f0] active:bg-[#dbeafe]"
            aria-label="Decimal point"
          >
            .
          </button>
          <button
            type="button"
            onClick={() => pressDigit('0')}
            className="min-h-[48px] rounded-md border border-[#d5dde7] bg-white font-mono text-xl font-semibold text-[#0f172a] transition-colors hover:bg-[#f1f5f9] active:bg-[#dbeafe]"
          >
            0
          </button>
          <button
            type="button"
            onClick={pressBackspace}
            className="flex min-h-[48px] items-center justify-center rounded-md border border-[#d5dde7] bg-[#f1f5f9] text-[#334155] transition-colors hover:bg-[#e2e8f0] active:bg-[#cbd5e1]"
            aria-label="Backspace"
          >
            <Delete className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={pressClear}
            className="col-span-2 flex min-h-[44px] items-center justify-center rounded-md border border-[#cbd5e1] bg-[#f1f5f9] font-mono text-sm font-bold text-[#334155] transition-colors hover:bg-[#e2e8f0] active:bg-[#cbd5e1]"
            aria-label="Clear quantity"
          >
            C · Clear
          </button>
          <button
            type="button"
            onClick={() => setShowKeypad(false)}
            className="flex min-h-[44px] items-center justify-center gap-1 rounded-md border border-[#cbd5e1] bg-white px-2 text-xs font-bold text-[#475569] transition-colors hover:bg-[#f8fafc]"
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Hide</span>
          </button>
        </div>
      )}

      {/* Bottom Split Actions: Zero Count (with confirm) + Save Count */}
      <div className="mt-auto grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          disabled={isRoundLocked}
          onClick={() => {
            requestConfirm({
              title: 'Record Zero Count?',
              description: `Save counted quantity as 0 for item ${itemNumber || '—'} in ${location} (${round}, mode: ${mode})?`,
              details: [
                `Batch: ${batchNumber || '—'}`,
                `LP: ${licensePlate || '—'}`,
              ],
              confirmLabel: 'YES - ZERO COUNT',
              variant: 'danger',
              onConfirm: () => {
                onSave(0);
              },
            });
          }}
          className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-md bg-[#2d3b4e] px-3 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#1e293b] active:scale-[0.99] disabled:opacity-50"
        >
          <XCircle className="h-4 w-4" aria-hidden="true" />
          Zero Count
        </button>
        <button
          type="button"
          disabled={isRoundLocked}
          onClick={() => onSave()}
          className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-md bg-[#1f68d8] px-3 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#1954b0] active:scale-[0.99] disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Save Count ({displayQty})
        </button>
      </div>

      {/* Show Image Modal */}
      {showImageModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Product Image"
        >
          <div className="w-full max-w-xs overflow-hidden rounded-xl border border-[#d5dde7] bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#183457] px-4 py-2.5 text-white">
              <span className="truncate font-mono text-xs font-bold">
                {itemNumber || 'ITEM IMAGE'}
              </span>
              <button
                type="button"
                onClick={() => setShowImageModal(false)}
                className="rounded p-1 hover:bg-white/10"
                aria-label="Close image"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col items-center p-5 text-center">
              {imageUrl && !imgFailed ? (
                <img
                  src={imageUrl}
                  alt={productName || itemNumber}
                  onError={() => setImgFailed(true)}
                  className="max-h-60 w-full rounded-lg border border-[#e2e8f0] bg-white object-contain p-2"
                />
              ) : (
                <ItemPlaceholderIllustration className="h-32 w-32" />
              )}
              <p className="mt-3 text-sm font-bold text-[#0f172a]" dir="auto">
                {productName || itemNumber || 'No description'}
              </p>
              {(!imageUrl || imgFailed) && (
                <p className="mt-1 text-[11px] text-[#64748b]">
                  {imgFailed
                    ? 'Image unavailable offline — connect to load photo.'
                    : 'No image URL linked for this item yet.'}
                </p>
              )}
              <button
                type="button"
                onClick={() => setShowImageModal(false)}
                className="mt-4 min-h-[40px] w-full rounded-md bg-[#1f68d8] text-xs font-bold uppercase text-white hover:bg-[#1954b0]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
