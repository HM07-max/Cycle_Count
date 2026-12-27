import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  Info,
  Plus,
} from 'lucide-react';
import { normalizeKeyPart } from '../../lib/crypto';
import { PalletStackIcon } from '../WarehouseIcons';
import { PdaHeaderBar, PdaStatusFooter } from './PdaHeaderBar';
import type { UnifiedBatchLpRow } from './types';

function statusBadgeClass(st: string): string {
  const up = st.trim().toUpperCase();
  if (up === 'DAMAGED') return 'border-red-300 bg-[#fee2e2] text-[#dc2626]';
  if (up === 'EXPIRED') return 'border-amber-300 bg-[#fef3c7] text-[#b45309]';
  if (up === 'RTV') return 'border-purple-300 bg-[#f3e8ff] text-[#7e22ce]';
  return 'border-emerald-300 bg-[#dcfce7] text-[#15803d]';
}

interface BatchLpScreenProps {
  selectedLocation: string;
  selectedItem: string;
  activeUser: string;
  activeRound: string;
  isOnline: boolean;
  unifiedRows: UnifiedBatchLpRow[];
  selectedBatch: string;
  selectedLp: string;
  selectedInvStatus: string;
  showCustomCombo: boolean;
  onToggleCustomCombo: () => void;
  newBatchInput: string;
  onNewBatchChange: (val: string) => void;
  newLpInput: string;
  onNewLpChange: (val: string) => void;
  customInvStatus: string;
  onCustomInvStatusChange: (val: string) => void;
  onSelectRow: (row: UnifiedBatchLpRow) => void;
  onApplyCustom: () => void;
  onDiscardCustom: () => void;
  onScanLp: () => void;
  onContinue: () => void;
  onBack: () => void;
}

export function BatchLpScreen({
  selectedLocation,
  selectedItem,
  activeUser,
  activeRound,
  isOnline,
  unifiedRows,
  selectedBatch,
  selectedLp,
  selectedInvStatus,
  showCustomCombo,
  onToggleCustomCombo,
  newBatchInput,
  onNewBatchChange,
  newLpInput,
  onNewLpChange,
  customInvStatus,
  onCustomInvStatusChange,
  onSelectRow,
  onApplyCustom,
  onDiscardCustom,
  onScanLp,
  onContinue,
  onBack,
}: BatchLpScreenProps) {
  const appliedBatch = selectedBatch === 'NO-BATCH' ? '' : selectedBatch;
  const appliedStatus = selectedInvStatus || 'Available';
  const currentRowKey = `${appliedBatch}|${selectedLp}|${appliedStatus.trim().toUpperCase()}`;

  // Guard: prevent continuing with an old selection while unapplied custom edits exist
  const hasPendingCustomEdit =
    showCustomCombo &&
    (normalizeKeyPart(newBatchInput) !== normalizeKeyPart(appliedBatch) ||
      normalizeKeyPart(newLpInput) !== normalizeKeyPart(selectedLp) ||
      customInvStatus.trim().toUpperCase() !== appliedStatus.trim().toUpperCase());

  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title="Select Batch / LP / Status"
        breadcrumb={`${selectedLocation} • Item ${selectedItem}`}
        onBack={onBack}
        userCode={activeUser}
      />

      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="pda-card p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#475569]">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              System Combinations ({unifiedRows.length})
            </div>
            <PalletStackIcon className="h-4 w-4" />
          </div>

          {unifiedRows.length === 0 ? (
            <p className="mt-2.5 rounded-md border border-dashed border-[#cbd5e1] bg-[#f8fafc] px-3 py-3 text-center text-xs text-[#64748b]">
              No existing Batch/LP rows for this item here. Enter custom details
              below or continue blank.
            </p>
          ) : (
            <div className="mt-2.5 space-y-2">
              {unifiedRows.map((row) => {
                const isSel = currentRowKey === row.rowKey;
                return (
                  <button
                    key={row.rowKey}
                    type="button"
                    onClick={() => onSelectRow(row)}
                    className={`flex min-h-[54px] w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-colors ${
                      isSel
                        ? 'border-[#1f68d8] bg-[#eff6ff] ring-1 ring-[#1f68d8]'
                        : 'border-[#d5dde7] bg-white hover:bg-[#f8fafc]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          isSel
                            ? 'border-[#1f68d8] bg-[#1f68d8] text-white'
                            : 'border-[#94a3b8]'
                        }`}
                      >
                        {isSel && <Check className="h-3 w-3" aria-hidden="true" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="font-mono text-xs font-bold text-[#0f172a]"
                            dir="ltr"
                          >
                            Batch: {row.batchNumber || '—'}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusBadgeClass(row.inventoryStatus)}`}
                          >
                            {row.inventoryStatus || 'Available'}
                          </span>
                          {row.counted && (
                            <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 text-[9px] font-bold text-[#15803d]">
                              Counted
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-0.5 font-mono text-[11px] text-[#475569]"
                          dir="ltr"
                        >
                          LP: {row.licensePlate || 'No Pallet / LP'}
                          {row.warehouse ? ` · ${row.warehouse}` : ''}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="pda-card p-3.5">
          <button
            type="button"
            onClick={onToggleCustomCombo}
            className="flex min-h-[34px] w-full items-center justify-between text-xs font-bold text-[#183457]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
              Enter Custom Batch / LP / Status
            </span>
            <span className="text-[11px] text-[#1f68d8]">
              {showCustomCombo ? 'Hide' : 'Open'}
            </span>
          </button>

          {showCustomCombo && (
            <div className="mt-3 space-y-2.5 border-t border-[#e2e8f0] pt-3">
              <div>
                <label className="text-[11px] font-bold text-[#475569]">
                  Batch Number
                </label>
                <input
                  type="text"
                  value={newBatchInput}
                  onChange={(e) => onNewBatchChange(e.target.value)}
                  placeholder="e.g. 05-2026"
                  dir="ltr"
                  className="mt-1 min-h-[40px] w-full rounded-md border border-[#cbd5e1] px-3 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#475569]">
                  Pallet / LP (Optional)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={newLpInput}
                    onChange={(e) => onNewLpChange(e.target.value)}
                    placeholder="Enter / scan LP..."
                    dir="ltr"
                    className="min-h-[40px] flex-1 rounded-md border border-[#cbd5e1] px-3 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={onScanLp}
                    className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-md border border-[#cbd5e1] bg-[#f8fafc] text-[#183457]"
                    aria-label="Scan LP"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#475569]">
                  Inventory Status
                </label>
                <select
                  value={customInvStatus}
                  onChange={(e) => onCustomInvStatusChange(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-md border border-[#cbd5e1] bg-white px-3 text-xs font-semibold text-[#0f172a] focus:border-[#1f68d8] focus:outline-none"
                >
                  <option value="Available">Available</option>
                  <option value="Damaged">Damaged</option>
                  <option value="Expired">Expired</option>
                  <option value="RTV">RTV</option>
                </select>
              </div>
              <div className="flex gap-2">
                {hasPendingCustomEdit && (
                  <button
                    type="button"
                    onClick={onDiscardCustom}
                    className="min-h-[40px] rounded-md border border-[#cbd5e1] bg-white px-3 text-xs font-bold uppercase text-[#475569] hover:bg-[#f8fafc]"
                  >
                    Discard
                  </button>
                )}
                <button
                  type="button"
                  onClick={onApplyCustom}
                  className="min-h-[40px] flex-1 rounded-md border border-[#1f68d8] bg-[#eff6ff] text-xs font-bold uppercase text-[#1f68d8] hover:bg-[#dbeafe]"
                >
                  Apply Custom Selection
                </button>
              </div>
            </div>
          )}
        </div>

        {hasPendingCustomEdit && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-amber-300 bg-[#fef3c7] px-3 py-2 text-[11px] font-semibold text-[#92400e]"
          >
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d97706]"
              aria-hidden="true"
            />
            <span>
              You edited custom Batch / LP / Status fields. Tap{' '}
              <strong>Apply Custom Selection</strong> (or{' '}
              <strong>Discard</strong>) before continuing so your old selection
              is not saved by mistake.
            </span>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-md border border-[#cbd5e1] bg-white px-3 py-2 text-[11px] text-[#475569]">
          <Info
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1f68d8]"
            aria-hidden="true"
          />
          <div>
            <div className="font-mono font-bold text-[#0f172a]" dir="ltr">
              Batch: {appliedBatch || '—'} • LP: {selectedLp || '—'} • Status:{' '}
              {appliedStatus}
            </div>
            <div>Uncounted batches and pallets auto-zero in R0.</div>
          </div>
        </div>

        <button
          type="button"
          disabled={hasPendingCustomEdit}
          onClick={onContinue}
          className="pda-btn-primary mt-auto flex min-h-[48px] w-full items-center justify-center gap-2 text-xs uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-50"
        >
          Confirm &amp; Continue
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <PdaStatusFooter
        leftText={`User: ${activeUser} • Mode: ${activeRound}`}
        isOnline={isOnline}
      />
    </div>
  );
}
