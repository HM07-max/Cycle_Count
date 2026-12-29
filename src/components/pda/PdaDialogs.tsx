import { AlertTriangle, Ban, Lock } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { LocalCountEntry } from '../../types';
import type { EmptyLocationStats, ZeroItemConfirmPayload } from './types';

interface AlreadyCountedDialogProps {
  location: string | null;
  activeRound: string;
  isAdmin?: boolean;
  onReplace: (location: string) => void;
  onCancel: () => void;
}

export function AlreadyCountedDialog({
  location,
  activeRound,
  isAdmin = false,
  onReplace,
  onCancel,
}: AlreadyCountedDialogProps) {
  const { t } = useI18n();
  if (!location) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[320px] rounded-xl border border-[#d5dde7] bg-white p-6 text-center shadow-2xl">
        <div
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
            isAdmin ? 'bg-amber-100 text-[#d97706]' : 'bg-emerald-100 text-[#15803d]'
          }`}
        >
          {isAdmin ? (
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          ) : (
            <Lock className="h-6 w-6" aria-hidden="true" />
          )}
        </div>
        <h2 className="mt-3 text-base font-bold text-[#0f172a]">
          {t('locationLockedTitle')}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
          {isAdmin ? (
            <>
              <span className="font-mono font-bold text-[#0f172a]" dir="ltr">
                {location}
              </span>{' '}
              was already counted in {activeRound}. Edit and replace the old quantity?
            </>
          ) : (
            t('locationLockedUserDesc', { location, round: activeRound })
          )}
        </p>
        <div className="mt-5 space-y-2.5">
          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => onReplace(location)}
                className="pda-btn-primary min-h-[44px] w-full text-xs uppercase tracking-wide"
              >
                YES - REPLACE
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[42px] w-full rounded-md bg-[#94a3b8] text-xs font-bold uppercase tracking-wide text-white hover:bg-[#64748b]"
              >
                NO - CANCEL
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="pda-btn-primary min-h-[44px] w-full text-xs tracking-wide"
            >
              {t('okClose')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface ZeroItemDialogProps {
  payload: ZeroItemConfirmPayload | null;
  selectedLocation: string;
  activeRound: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ZeroItemDialog({
  payload,
  selectedLocation,
  activeRound,
  onConfirm,
  onCancel,
}: ZeroItemDialogProps) {
  if (!payload) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[330px] rounded-xl border border-[#d5dde7] bg-white p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-[#dc2626]">
          <Ban className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-3 text-base font-bold text-[#0f172a]">
          Zero This Item?
        </h2>
        <p className="mt-1.5 text-xs text-[#475569]">
          Record <span className="font-mono font-bold">0</span> for{' '}
          <span className="font-mono font-bold text-[#0f172a]" dir="ltr">
            {payload.itemNumber}
          </span>{' '}
          in {selectedLocation} ({activeRound}) across{' '}
          <span className="font-mono font-bold">{payload.rows.length}</span>{' '}
          batch/LP row{payload.rows.length === 1 ? '' : 's'}.
        </p>
        {payload.rows.some((r) => r.batchNumber || r.licensePlate) && (
          <ul className="mt-2.5 max-h-28 overflow-y-auto rounded border border-[#e2e8f0] bg-[#f8fafc] p-2 text-left font-mono text-[10px] text-[#334155]">
            {payload.rows.map((r, idx) => (
              <li key={idx} className="truncate" dir="ltr">
                Batch: {r.batchNumber || '—'} · LP: {r.licensePlate || '—'}
                {r.inventoryStatus ? ` (${r.inventoryStatus})` : ''}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 space-y-2">
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[42px] w-full rounded-md bg-[#dc2626] text-xs font-bold uppercase text-white hover:bg-[#b91c1c]"
          >
            Yes - Zero Item
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] w-full rounded-md bg-[#94a3b8] text-xs font-bold uppercase text-white hover:bg-[#64748b]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

interface EmptyLocationDialogProps {
  open: boolean;
  selectedLocation: string;
  activeRound: string;
  itemSearch: string;
  filteredCount: number;
  stats: EmptyLocationStats;
  onConfirm: () => void;
  onCancel: () => void;
}

export function EmptyLocationDialog({
  open,
  selectedLocation,
  activeRound,
  itemSearch,
  filteredCount,
  stats,
  onConfirm,
  onCancel,
}: EmptyLocationDialogProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[330px] rounded-xl border border-[#d5dde7] bg-white p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-[#d97706]">
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-3 text-base font-bold text-[#0f172a]">
          Confirm Empty Location
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
          {stats.itemCount > 0 ? (
            <>
              Save zero count for <strong>ALL</strong>{' '}
              <span className="font-mono font-bold text-[#0f172a]">
                {stats.itemCount}
              </span>{' '}
              item(s) (
              <span className="font-mono font-bold text-[#0f172a]">
                {stats.totalRows}
              </span>{' '}
              batch/LP row{stats.totalRows === 1 ? '' : 's'}) in{' '}
              <span className="font-mono font-bold text-[#0f172a]" dir="ltr">
                {selectedLocation}
              </span>{' '}
              ({activeRound})?
            </>
          ) : (
            <>
              Save zero count for{' '}
              <span className="font-mono font-bold text-[#0f172a]" dir="ltr">
                {selectedLocation}
              </span>{' '}
              in {activeRound}?
            </>
          )}
        </p>
        {itemSearch.trim() && stats.itemCount > filteredCount && (
          <div className="mt-2 rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#1e40af]">
            Search filter &ldquo;{itemSearch.trim()}&rdquo; is ignored — all{' '}
            {stats.itemCount} items in this location will be zeroed.
          </div>
        )}
        {stats.alreadyCountedCount > 0 && (
          <div className="mt-2 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-[#b91c1c]">
            Warning: {stats.alreadyCountedCount} already-counted item(s) in{' '}
            {activeRound} will be overwritten with 0!
          </div>
        )}
        <div className="mt-5 space-y-2">
          <button
            type="button"
            onClick={onConfirm}
            className="pda-btn-primary min-h-[42px] w-full text-xs uppercase"
          >
            YES - MARK EMPTY
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] w-full rounded-md bg-[#94a3b8] text-xs font-bold uppercase text-white hover:bg-[#64748b]"
          >
            NO - CANCEL
          </button>
        </div>
      </div>
    </div>
  );
}

interface UnexpectedKeyDialogProps {
  entry: LocalCountEntry | null;
  onApprove: (entry: LocalCountEntry) => void;
  onCancel: () => void;
}

export function UnexpectedKeyDialog({
  entry,
  onApprove,
  onCancel,
}: UnexpectedKeyDialogProps) {
  if (!entry) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[330px] rounded-xl border border-[#d5dde7] bg-white p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-[#d97706]">
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        </div>
        <h2 className="mt-3 text-base font-bold text-[#0f172a]">
          Unexpected Item Key
        </h2>
        <p className="mt-1.5 text-xs text-[#475569]">
          Not found in EXPECTED_KEYS. Approve as a new found item (isNewItem)?
        </p>
        <div
          dir="ltr"
          className="mt-2.5 break-all rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-amber-900"
        >
          {entry.compositeKey}
        </div>
        <div className="mt-5 space-y-2">
          <button
            type="button"
            onClick={() => onApprove(entry)}
            className="pda-btn-primary min-h-[44px] w-full text-xs uppercase"
          >
            Yes - Add as New Item
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] w-full rounded-md bg-[#94a3b8] text-xs font-bold uppercase text-white hover:bg-[#64748b]"
          >
            No - Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
