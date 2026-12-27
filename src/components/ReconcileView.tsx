import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  UploadCloud,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CYCLE_COUNT_HEADERS,
  ROUNDS,
  type ConfirmDialogState,
  type CycleCountRow,
  type LocalCountEntry,
  type RawAuditRecord,
  type SpreadsheetMapping,
  type VarianceType,
} from '../types';
import { downloadCsv, formatNumber, formatTimestamp } from '../lib/crypto';
import { reconcileCycleCount } from '../lib/syncEngine';
import { PdaHeaderBar, PdaStatusFooter } from './pda/PdaHeaderBar';

const PAGE_SIZE = 50;

interface ReconcileViewProps {
  mapping: SpreadsheetMapping | null;
  cycleCountRows: CycleCountRow[];
  rawAuditRows: RawAuditRecord[];
  localCounts: LocalCountEntry[];
  verifiedOperator: string | null;
  isOnline: boolean;
  hasGoogleAuth: boolean;
  onConnectGoogle: () => void;
  isRefreshing: boolean;
  onRefreshFromSheet: () => Promise<void>;
  onWriteReconciledToSheet: (rows: CycleCountRow[]) => Promise<void>;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
  onGoToSettings: () => void;
  onBackToCount: () => void;
}

export function ReconcileView({
  mapping,
  cycleCountRows,
  rawAuditRows,
  localCounts,
  verifiedOperator,
  isOnline,
  hasGoogleAuth,
  onConnectGoogle,
  isRefreshing,
  onRefreshFromSheet,
  onWriteReconciledToSheet,
  requestConfirm,
  onGoToSettings,
  onBackToCount,
}: ReconcileViewProps) {
  const [filter, setFilter] = useState<'ALL' | VarianceType>('ALL');
  const [search, setSearch] = useState('');
  const [includePendingPreview, setIncludePendingPreview] = useState(true);
  const [page, setPage] = useState(0);

  const pendingCounts = useMemo(
    () => localCounts.filter((c) => c.status === 'PENDING'),
    [localCounts]
  );

  // Keys that have unsynced local Pending moves (for clear row-level badge)
  const pendingCompositeKeys = useMemo(
    () => new Set(pendingCounts.map((c) => c.compositeKey)),
    [pendingCounts]
  );

  // Strictly synced reconciliation — ALWAYS what gets written to Google Sheets
  const syncedReconciled = useMemo(
    () => reconcileCycleCount(cycleCountRows, rawAuditRows),
    [cycleCountRows, rawAuditRows]
  );

  // Preview reconciliation optionally merging local PENDING entries
  const reconciled = useMemo(() => {
    if (!includePendingPreview || pendingCounts.length === 0) {
      return syncedReconciled;
    }
    const existingIds = new Set(rawAuditRows.map((r) => r.clientRecordId));
    const previewAudit: RawAuditRecord[] = pendingCounts
      .filter((c) => !existingIds.has(c.clientRecordId))
      .map((c) => ({
        clientRecordId: c.clientRecordId,
        routeKey: c.routeKey,
        round: c.round,
        mode: c.mode,
        userCode: c.userCode,
        deviceId: c.deviceId,
        location: c.location,
        scannedBarcode: c.scannedBarcode,
        itemNumber: c.itemNumber,
        batchNumber: c.batchNumber,
        licensePlate: c.licensePlate,
        countedQty: c.countedQty,
        notes: c.notes,
        clientTimestamp: c.clientTimestamp,
        serverTimestamp: c.clientTimestamp,
        status: 'ACCEPTED',
        reason: '',
        isNewItem: c.isNewItem,
        productName: c.productName,
        warehouse: c.warehouse,
        inventoryStatus: c.inventoryStatus,
      }));
    return reconcileCycleCount(cycleCountRows, [...rawAuditRows, ...previewAudit]);
  }, [syncedReconciled, includePendingPreview, pendingCounts, cycleCountRows, rawAuditRows]);

  const stats = useMemo(() => {
    const res = { Match: 0, Over: 0, Short: 0, Uncounted: 0 };
    for (const r of reconciled) {
      res[r.varianceType] += 1;
    }
    return res;
  }, [reconciled]);

  // Show ALL active rounds across R0–R20 (no 6-round cap)
  const activeRounds = useMemo(() => {
    const set = new Set<string>(['R0', 'R1', 'R2']);
    for (const r of reconciled) {
      for (const rk of ROUNDS) {
        if (r.rounds[rk] !== null && r.rounds[rk] !== undefined) set.add(rk);
      }
    }
    return ROUNDS.filter((rk) => set.has(rk));
  }, [reconciled]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reconciled.filter((r) => {
      if (filter !== 'ALL' && r.varianceType !== filter) return false;
      if (!q) return true;
      return (
        r.compositeKey.toLowerCase().includes(q) ||
        r.itemNumber.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.warehouse.toLowerCase().includes(q) ||
        r.batchNumber.toLowerCase().includes(q) ||
        r.licensePlate.toLowerCase().includes(q)
      );
    });
  }, [reconciled, filter, search]);

  useEffect(() => {
    setPage(0);
  }, [filter, search, includePendingPreview]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageStart = safePage * PAGE_SIZE;
  const pageEnd = Math.min(filtered.length, pageStart + PAGE_SIZE);
  const pagedRows = useMemo(
    () => filtered.slice(pageStart, pageEnd),
    [filtered, pageStart, pageEnd]
  );

  const showingPendingOverlay = includePendingPreview && pendingCounts.length > 0;

  const handleWriteBack = () => {
    if (!hasGoogleAuth) {
      onConnectGoogle();
      return;
    }
    if (!mapping) {
      onGoToSettings();
      return;
    }
    const syncedStats = { Match: 0, Over: 0, Short: 0 };
    for (const r of syncedReconciled) {
      if (r.varianceType === 'Match') syncedStats.Match += 1;
      else if (r.varianceType === 'Over') syncedStats.Over += 1;
      else if (r.varianceType === 'Short') syncedStats.Short += 1;
    }
    const details = [
      `File: ${mapping.spreadsheetName}`,
      `Synced Rows: ${syncedReconciled.length}`,
      `Match: ${syncedStats.Match} · Over: ${syncedStats.Over} · Short: ${syncedStats.Short}`,
    ];
    if (pendingCounts.length > 0) {
      details.push(
        `Note: ${pendingCounts.length} local Pending move(s) are excluded until synced.`
      );
    }
    requestConfirm({
      title: `Update ${mapping.cycleCountTab}?`,
      description:
        'Rewrites the 36-column Cycle_Count sheet from SYNCED Raw_Audit_Log records only (R0 zeroing + |On-hand - Final_Counted|).',
      details,
      confirmLabel: 'UPDATE CYCLE_COUNT',
      onConfirm: async () => {
        await onWriteReconciledToSheet(syncedReconciled);
      },
    });
  };

  const handleExportCsv = () => {
    const modeSuffix = showingPendingOverlay ? '-preview-with-pending' : '-synced';
    downloadCsv(
      `Cycle_Count${modeSuffix}-${new Date().toISOString().slice(0, 10)}.csv`,
      CYCLE_COUNT_HEADERS,
      filtered.map((r) => [
        r.itemNumber,
        r.productName,
        r.warehouse,
        r.batchNumber,
        r.location,
        r.inventoryStatus,
        r.licensePlate,
        r.onHand,
        ...ROUNDS.map((rk) => r.rounds[rk] ?? ''),
        r.countStatus,
        r.finalCounted ?? '',
        r.varianceAbsQty ?? '',
        r.varianceType === 'Uncounted' ? '' : r.varianceType,
        r.lastRound,
        r.lastUser,
        r.lastDateTime,
      ])
    );
  };

  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title="Reconciliation"
        breadcrumb="36-Column Cycle_Count"
        onBack={onBackToCount}
        userCode={verifiedOperator || undefined}
      />

      <div className="flex flex-1 flex-col gap-3 p-3">
        {/* Pending Preview Banner */}
        {pendingCounts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-[#fffbeb] px-3 py-2 text-[11px] text-[#92400e]">
            <span className="font-semibold">
              {showingPendingOverlay
                ? `Preview includes ${pendingCounts.length} local Pending move(s) (not yet written to Sheet).`
                : `${pendingCounts.length} local Pending move(s) hidden (showing synced Sheet data only).`}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold">
              <input
                type="checkbox"
                checked={includePendingPreview}
                onChange={(e) => setIncludePendingPreview(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-amber-400"
              />
              <span>Include Pending Preview</span>
            </label>
          </div>
        )}

        {/* KPI Strip */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setFilter('Match')}
            className={`rounded-lg border px-1 py-2.5 text-center ${
              filter === 'Match'
                ? 'border-[#16a34a] bg-[#dcfce7] ring-1 ring-[#16a34a]'
                : 'border-[#bbf7d0] bg-[#ecfdf5]'
            }`}
          >
            <div className="font-mono text-lg font-bold tabular-nums text-[#15803d]">
              {stats.Match}
            </div>
            <div className="text-[10px] font-bold text-[#15803d]">Match</div>
          </button>
          <button
            type="button"
            onClick={() => setFilter('Over')}
            className={`rounded-lg border px-1 py-2.5 text-center ${
              filter === 'Over'
                ? 'border-[#d97706] bg-[#fef3c7] ring-1 ring-[#d97706]'
                : 'border-[#fde68a] bg-[#fffbeb]'
            }`}
          >
            <div className="font-mono text-lg font-bold tabular-nums text-[#b45309]">
              {stats.Over}
            </div>
            <div className="text-[10px] font-bold text-[#b45309]">Over</div>
          </button>
          <button
            type="button"
            onClick={() => setFilter('Short')}
            className={`rounded-lg border px-1 py-2.5 text-center ${
              filter === 'Short'
                ? 'border-[#dc2626] bg-[#fee2e2] ring-1 ring-[#dc2626]'
                : 'border-[#fecaca] bg-[#fef2f2]'
            }`}
          >
            <div className="font-mono text-lg font-bold tabular-nums text-[#dc2626]">
              {stats.Short}
            </div>
            <div className="text-[10px] font-bold text-[#dc2626]">Short</div>
          </button>
          <button
            type="button"
            onClick={() => setFilter('Uncounted')}
            className={`rounded-lg border px-1 py-2.5 text-center ${
              filter === 'Uncounted'
                ? 'border-[#475569] bg-[#e2e8f0] ring-1 ring-[#475569]'
                : 'border-[#d5dde7] bg-white'
            }`}
          >
            <div className="font-mono text-lg font-bold tabular-nums text-[#475569]">
              {stats.Uncounted}
            </div>
            <div className="text-[10px] font-bold text-[#475569]">Open</div>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => (hasGoogleAuth ? onRefreshFromSheet() : onConnectGoogle())}
            disabled={!mapping || isRefreshing || !isOnline}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-md border border-[#183457] bg-white text-xs font-bold uppercase text-[#183457] hover:bg-[#f8fafc] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            {hasGoogleAuth ? 'Refresh' : 'Connect Google'}
          </button>
          <button
            type="button"
            onClick={handleWriteBack}
            disabled={!mapping || syncedReconciled.length === 0 || !isOnline}
            className="pda-btn-primary flex min-h-[42px] items-center justify-center gap-1.5 text-xs uppercase"
          >
            <UploadCloud className="h-4 w-4" />
            {hasGoogleAuth ? 'Update Sheet (Synced)' : 'Reconnect & Update'}
          </button>
        </div>

        {/* Filter + Search + CSV */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'Match', 'Over', 'Short', 'Uncounted'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilter(t)}
              className={`rounded px-2 py-1 text-[10px] font-bold uppercase ${
                filter === t
                  ? 'bg-[#183457] text-white'
                  : 'border border-[#d5dde7] bg-white text-[#475569]'
              }`}
            >
              {t}
            </button>
          ))}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="ml-auto inline-flex items-center gap-1 rounded border border-[#cbd5e1] bg-white px-2.5 py-1 text-[10px] font-bold text-[#183457] disabled:opacity-50"
          >
            <Download className="h-3 w-3" />
            {showingPendingOverlay ? 'Preview CSV' : 'CSV'} ({filtered.length})
          </button>
        </div>

        <div className="pda-card flex items-center gap-2 px-3 py-1.5">
          <Search className="h-3.5 w-3.5 text-[#64748b]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search item, location, batch, LP, key..."
            className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
          />
        </div>

        {/* Table / Empty State */}
        <div className="pda-card overflow-hidden">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#94a3b8]" />
              <p className="mt-2 text-xs font-bold text-[#334155]">
                No reconciliation rows yet
              </p>
              <p className="mt-1 text-[11px] text-[#64748b]">
                {mapping
                  ? 'Sync accepted counts to Raw_Audit_Log or record local counts offline to preview.'
                  : 'Link a Google Sheet from Settings first, or record local counts offline.'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-[11px] text-[#475569]">
                <span className="font-mono font-semibold tabular-nums">
                  Showing {pageStart + 1}–{pageEnd} of {filtered.length} · Rounds: {activeRounds.length}
                </span>
                {totalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      disabled={safePage === 0}
                      className="inline-flex h-7 items-center rounded border border-[#cbd5e1] bg-white px-2 text-[10px] font-bold text-[#183457] disabled:opacity-40"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <span className="px-1.5 font-mono text-[10px] font-bold tabular-nums">
                      {safePage + 1}/{totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      disabled={safePage >= totalPages - 1}
                      className="inline-flex h-7 items-center rounded border border-[#cbd5e1] bg-white px-2 text-[10px] font-bold text-[#183457] disabled:opacity-40"
                      aria-label="Next page"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-[11px]">
                  <thead className="border-b border-[#d5dde7] bg-[#f8fafc] text-[#475569]">
                    <tr>
                      <th className="px-3 py-2 font-bold">Item / Location</th>
                      <th className="px-2 py-2 font-bold text-right">On-hand</th>
                      {activeRounds.map((rk) => (
                        <th key={rk} className="px-2 py-2 font-mono font-bold text-right">
                          {rk}
                        </th>
                      ))}
                      <th className="px-2 py-2 font-bold text-right">Final</th>
                      <th className="px-2 py-2 font-bold text-right">|Diff|</th>
                      <th className="px-2 py-2 font-bold">Status</th>
                      <th className="px-2 py-2 font-bold">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e2e8f0]">
                    {pagedRows.map((row) => {
                      const hasPending =
                        showingPendingOverlay && pendingCompositeKeys.has(row.compositeKey);
                      return (
                        <tr
                          key={row.compositeKey}
                          className={hasPending ? 'bg-[#fffbeb]/70 hover:bg-[#fef3c7]/60' : 'hover:bg-[#f8fbff]'}
                        >
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-[#0f172a]">
                                {row.itemNumber}
                              </span>
                              {hasPending && (
                                <span className="rounded bg-[#fef3c7] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#b45309] border border-amber-300">
                                  PENDING
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[10px] text-[#64748b]">
                              {row.location}
                              {row.batchNumber ? ` · ${row.batchNumber}` : ''}
                              {row.licensePlate ? ` · ${row.licensePlate}` : ''}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums">
                            {formatNumber(row.onHand)}
                          </td>
                          {activeRounds.map((rk) => (
                            <td
                              key={rk}
                              className="px-2 py-2 text-right font-mono tabular-nums text-[#475569]"
                            >
                              {formatNumber(row.rounds[rk])}
                            </td>
                          ))}
                          <td className="px-2 py-2 text-right font-mono font-bold tabular-nums text-[#0f172a]">
                            {formatNumber(row.finalCounted)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-bold tabular-nums">
                            {formatNumber(row.varianceAbsQty)}
                          </td>
                          <td className="px-2 py-2 font-bold">
                            <span
                              className={
                                row.varianceType === 'Match'
                                  ? 'text-[#15803d]'
                                  : row.varianceType === 'Over'
                                  ? 'text-[#b45309]'
                                  : row.varianceType === 'Short'
                                  ? 'text-[#dc2626]'
                                  : 'text-[#64748b]'
                              }
                            >
                              {row.varianceType}
                            </span>
                          </td>
                          <td className="px-2 py-2 font-mono text-[10px] text-[#64748b]">
                            {formatTimestamp(row.lastDateTime)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-[11px] text-[#475569]">
                  <span className="font-mono tabular-nums">
                    Page {safePage + 1} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      disabled={safePage === 0}
                      className="rounded border border-[#cbd5e1] bg-white px-2.5 py-1 text-[10px] font-bold text-[#183457] disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      disabled={safePage >= totalPages - 1}
                      className="rounded border border-[#cbd5e1] bg-white px-2.5 py-1 text-[10px] font-bold text-[#183457] disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <PdaStatusFooter
        leftText={`Synced Logs: ${rawAuditRows.filter((r) => r.status === 'ACCEPTED').length} • Local Pending: ${pendingCounts.length} • Rows: ${reconciled.length}`}
        isOnline={isOnline}
      />
    </div>
  );
}
