import {
  ChevronDown,
  ChevronUp,
  Download,
  FlaskConical,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import {
  RAW_AUDIT_LOG_HEADERS,
  ROUNDS,
  type ConfirmDialogState,
  type CountMode,
  type LocalCountEntry,
  type SpreadsheetMapping,
  type SyncBatchResult,
  type SyncStatus,
} from '../types';
import {
  downloadCsv,
  formatNumber,
  generateClientRecordId,
  getOrCreateDeviceId,
  normalizeKeyPart,
} from '../lib/crypto';
import { buildSyntheticTestBatch, MAX_BATCH_SIZE } from '../lib/syncEngine';
import { PdaHeaderBar, PdaStatusFooter } from './pda/PdaHeaderBar';

interface SyncQueueViewProps {
  localCounts: LocalCountEntry[];
  mapping: SpreadsheetMapping | null;
  verifiedOperator: string | null;
  isOnline: boolean;
  hasGoogleAuth: boolean;
  canSyncViaGas?: boolean;
  isGasConfigured?: boolean;
  onConnectGoogle: () => void;
  onGoToLogin?: () => void;
  isSyncing: boolean;
  autoSyncLabel?: string | null;
  lastSyncResult: SyncBatchResult | null;
  onSyncPendingBatch: (entries: LocalCountEntry[]) => Promise<SyncBatchResult | null>;
  onAddSyntheticTestBatch: (entries: LocalCountEntry[]) => Promise<void>;
  onResetForDuplicateTest: (clientRecordId: string) => Promise<void>;
  onRequeueEntry: (oldId: string, updated: LocalCountEntry) => Promise<void>;
  onRequeueRouteMismatches?: () => Promise<void>;
  onDeleteEntry: (clientRecordId: string) => Promise<void>;
  onClearAllEntries: () => Promise<void>;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
  onGoToSettings: () => void;
  onBackToCount: () => void;
}

export function SyncQueueView({
  localCounts,
  mapping,
  verifiedOperator,
  isOnline,
  hasGoogleAuth,
  canSyncViaGas = false,
  isGasConfigured = false,
  onConnectGoogle,
  onGoToLogin,
  isSyncing,
  autoSyncLabel = null,
  lastSyncResult,
  onSyncPendingBatch,
  onAddSyntheticTestBatch,
  onResetForDuplicateTest,
  onRequeueEntry,
  onRequeueRouteMismatches,
  onDeleteEntry,
  onClearAllEntries,
  requestConfirm,
  onGoToSettings,
  onBackToCount,
}: SyncQueueViewProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<'ALL' | SyncStatus>('PENDING');
  const [search, setSearch] = useState('');
  const [editingEntry, setEditingEntry] = useState<LocalCountEntry | null>(null);
  const [editQtyText, setEditQtyText] = useState('0');
  const [editError, setEditError] = useState<string | null>(null);
  const [showTools, setShowTools] = useState(false);

  // Optional GAS /exec direct tester
  const [gasUrl, setGasUrl] = useState('');
  const [gasEmpId, setGasEmpId] = useState('TEST-OP-001');
  const [gasPin, setGasPin] = useState('');
  const [gasLastAcceptedId, setGasLastAcceptedId] = useState('');
  const [gasCheckOutput, setGasCheckOutput] = useState<string | null>(null);
  const [gasChecking, setGasChecking] = useState(false);

  const deviceId = useMemo(() => getOrCreateDeviceId(), []);

  const pendingCounts = useMemo(
    () => localCounts.filter((c) => c.status === 'PENDING'),
    [localCounts]
  );

  const statusCounts = useMemo(() => {
    const counts = {
      ALL: localCounts.length,
      PENDING: 0,
      ACCEPTED: 0,
      DUPLICATE: 0,
      REJECTED: 0,
    };
    for (const c of localCounts) {
      counts[c.status] += 1;
    }
    return counts;
  }, [localCounts]);

  const routeMismatchCount = useMemo(
    () =>
      localCounts.filter(
        (c) =>
          c.status === 'REJECTED' &&
          (c.rejectionReason ?? '').trim().toLowerCase() === 'route mismatch'
      ).length,
    [localCounts]
  );

  const handleRequeueRouteMismatchesClick = () => {
    if (!onRequeueRouteMismatches || routeMismatchCount === 0) return;
    requestConfirm({
      title: `Re-queue ${routeMismatchCount} Route Mismatch Move(s)?`,
      description:
        'Each rejected move will receive a new CC-FIX ClientRecordId, re-resolve its route from the Sheet / local Zone CSV catalog, and return to Pending for sync.',
      confirmLabel: 'RE-QUEUE ALL',
      onConfirm: onRequeueRouteMismatches,
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return localCounts.filter((c) => {
      if (filter !== 'ALL' && c.status !== filter) return false;
      if (!q) return true;
      return (
        c.clientRecordId.toLowerCase().includes(q) ||
        c.itemNumber.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.userCode.toLowerCase().includes(q) ||
        c.routeKey.toLowerCase().includes(q) ||
        (c.rejectionReason ?? '').toLowerCase().includes(q)
      );
    });
  }, [localCounts, filter, search]);

  const lastAccepted = useMemo(
    () => localCounts.find((c) => c.status === 'ACCEPTED'),
    [localCounts]
  );

  const canSyncNow = hasGoogleAuth || canSyncViaGas;

  const handleSyncClick = () => {
    if (!canSyncNow) {
      if (isGasConfigured && onGoToLogin) {
        onGoToLogin();
      } else {
        onConnectGoogle();
      }
      return;
    }
    if (!canSyncViaGas && !mapping) {
      onGoToSettings();
      return;
    }
    const batch = pendingCounts.slice(0, MAX_BATCH_SIZE);
    if (batch.length === 0) return;
    requestConfirm({
      title: `Sync ${batch.length} Count(s)?`,
      description: canSyncViaGas
        ? 'Verified with your active Employee ID + PIN via Apps Script before appending rows to Control and Zone sheets.'
        : 'Duplicate ClientRecordIds are checked automatically before appending 21-column rows to Raw_Audit_Log.',
      details: [
        `Target: ${mapping?.spreadsheetName || (canSyncViaGas ? 'Apps Script Control Sheet' : '—')}`,
        `Tab: ${mapping?.rawAuditTab || 'Raw_Audit_Log'}`,
        `Batch: ${batch.length} (max 40 / 100 KB)`,
      ],
      confirmLabel: 'SYNC NOW',
      onConfirm: async () => {
        await onSyncPendingBatch(batch);
      },
    });
  };

  const handleGenerateQaBatch = async () => {
    const qaEntries = buildSyntheticTestBatch('TEST-OP-001', 'TEST-LOC-01', 'R0');
    await onAddSyntheticTestBatch(qaEntries);
  };

  const handleDuplicateResend = () => {
    if (!canSyncNow) {
      if (isGasConfigured && onGoToLogin) {
        onGoToLogin();
      } else {
        onConnectGoogle();
      }
      return;
    }
    if (!lastAccepted || (!canSyncViaGas && !mapping)) return;
    requestConfirm({
      title: 'Test Duplicate Protection?',
      description:
        'Re-sends the last accepted ClientRecordId to verify it lands in duplicate without duplicating in Raw_Audit_Log.',
      details: [
        `ClientRecordId: ${lastAccepted.clientRecordId}`,
        `Tab: ${mapping?.rawAuditTab || 'Raw_Audit_Log'}`,
      ],
      confirmLabel: 'RESEND FOR TEST',
      onConfirm: async () => {
        await onResetForDuplicateTest(lastAccepted.clientRecordId);
        await onSyncPendingBatch([{ ...lastAccepted, status: 'PENDING' }]);
      },
    });
  };

  const hasActiveSearch = search.trim().length > 0;
  const exportRows = filtered;
  const exportLabel = hasActiveSearch
    ? `EXPORT ${filter} FILTERED CSV (${exportRows.length})`
    : `EXPORT ${filter} CSV (${exportRows.length})`;

  const handleExportCsv = () => {
    if (exportRows.length === 0) return;
    const suffix = hasActiveSearch ? '-filtered' : '';
    downloadCsv(
      `Raw_Audit_Log-${filter.toLowerCase()}${suffix}-${new Date().toISOString().slice(0, 10)}.csv`,
      RAW_AUDIT_LOG_HEADERS,
      exportRows.map((r) => [
        r.clientRecordId,
        r.routeKey,
        r.round,
        r.mode,
        r.userCode,
        r.deviceId,
        r.location,
        r.scannedBarcode,
        r.itemNumber,
        r.batchNumber,
        r.licensePlate,
        r.countedQty,
        r.notes,
        r.clientTimestamp,
        r.syncedAt ?? '',
        r.status,
        r.rejectionReason ?? '',
        r.isNewItem ? 'TRUE' : 'FALSE',
        r.productName,
        r.warehouse,
        r.inventoryStatus,
      ])
    );
  };

  const handleClearAll = () => {
    requestConfirm({
      title: `Clear All Local Counts (${localCounts.length})?`,
      description:
        'Deletes local IndexedDB queue entries only. Does not modify Google Sheets.',
      confirmLabel: 'CLEAR QUEUE',
      variant: 'danger',
      onConfirm: async () => {
        await onClearAllEntries();
      },
    });
  };

  const handleGasGet = async (action: 'ping' | 'manifest') => {
    const trimmed = gasUrl.trim();
    if (!trimmed) return;
    setGasChecking(true);
    setGasCheckOutput(null);
    try {
      const sep = trimmed.includes('?') ? '&' : '?';
      const res = await fetch(`${trimmed}${sep}action=${action}`, { method: 'GET' });
      const text = await res.text();
      setGasCheckOutput(text.slice(0, 1500));
    } catch (err) {
      setGasCheckOutput(
        err instanceof Error ? `Connection error: ${err.message}` : 'Request failed.'
      );
    } finally {
      setGasChecking(false);
    }
  };

  const handleGasSyncBatchTest = async (duplicateMode: boolean) => {
    const trimmed = gasUrl.trim();
    const userCode = gasEmpId.trim().toUpperCase();
    const pin = gasPin.trim();
    if (!trimmed || !userCode || !pin) {
      setGasCheckOutput('Enter /exec URL, Employee ID, and PIN first.');
      return;
    }

    const now = new Date().toISOString();
    const accId =
      duplicateMode && gasLastAcceptedId
        ? gasLastAcceptedId
        : generateClientRecordId('QA-GAS-ACC');

    const moves = duplicateMode
      ? [
          {
            ClientRecordId: accId,
            routeKey: 'Zone 01|A',
            round: 'R0',
            mode: 'ADD',
            location: 'TEST-LOC-01',
            scannedBarcode: 'TEST-ITEM-01',
            itemNumber: 'TEST-ITEM-01',
            batchNumber: 'B01',
            licensePlate: 'LP01',
            countedQty: 1,
            notes: 'QA duplicate resend',
            clientTimestamp: now,
            isNewItem: true,
          },
        ]
      : [
          {
            ClientRecordId: accId,
            routeKey: 'Zone 01|A',
            round: 'R0',
            mode: 'ADD',
            location: 'TEST-LOC-01',
            scannedBarcode: 'TEST-ITEM-01',
            itemNumber: 'TEST-ITEM-01',
            batchNumber: 'B01',
            licensePlate: 'LP01',
            countedQty: 1,
            notes: 'QA accepted move',
            clientTimestamp: now,
            isNewItem: true,
          },
          {
            ClientRecordId: generateClientRecordId('QA-GAS-REJ'),
            routeKey: 'Zone 01|A',
            round: 'R0',
            mode: 'ADD',
            location: 'TEST-LOC-01',
            scannedBarcode: 'TEST-ITEM-01',
            itemNumber: 'TEST-ITEM-01',
            batchNumber: 'B-ERR',
            licensePlate: 'LP-ERR',
            countedQty: -1,
            notes: 'QA rejected move (Invalid quantity)',
            clientTimestamp: now,
            isNewItem: false,
          },
        ];

    setGasChecking(true);
    setGasCheckOutput(null);
    setGasPin('');
    try {
      const res = await fetch(trimmed, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        redirect: 'follow',
        body: JSON.stringify({
          action: 'sync_batch',
          userCode,
          pin,
          moves,
        }),
      });
      const text = await res.text();
      setGasCheckOutput(text.slice(0, 1800));
      if (!duplicateMode) {
        try {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed?.accepted) && parsed.accepted.length > 0) {
            setGasLastAcceptedId(String(parsed.accepted[0]));
          }
        } catch {
          // Non-JSON response shown above
        }
      }
    } catch (err) {
      setGasCheckOutput(
        err instanceof Error ? `POST error: ${err.message}` : 'POST failed.'
      );
    } finally {
      setGasChecking(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title={t('syncQueueTitle')}
        breadcrumb={`DataVersion: ${mapping?.dataVersion || 'local'}`}
        onBack={onBackToCount}
        userCode={verifiedOperator || undefined}
        showLanguageToggle
      />

      <div className="flex flex-1 flex-col gap-3 p-3">
        {autoSyncLabel && (
          <div className="rounded-md border border-[#cbd5e1] bg-white px-3 py-1.5 text-center text-[11px] font-semibold text-[#183457]">
            {autoSyncLabel}
          </div>
        )}

        {/* Exact 3 KPI Cards */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setFilter('ACCEPTED')}
            className={`rounded-lg border px-2 py-3 text-center transition-colors ${
              filter === 'ACCEPTED'
                ? 'border-[#16a34a] bg-[#dcfce7] ring-1 ring-[#16a34a]'
                : 'border-[#bbf7d0] bg-[#ecfdf5]'
            }`}
          >
            <div className="font-mono text-2xl font-bold tabular-nums text-[#15803d]">
              {statusCounts.ACCEPTED}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-[#15803d]">
              {t('synced')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter('PENDING')}
            className={`rounded-lg border px-2 py-3 text-center transition-colors ${
              filter === 'PENDING'
                ? 'border-[#d97706] bg-[#fef3c7] ring-1 ring-[#d97706]'
                : 'border-[#fde68a] bg-[#fffbeb]'
            }`}
          >
            <div className="font-mono text-2xl font-bold tabular-nums text-[#b45309]">
              {statusCounts.PENDING}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-[#b45309]">
              {t('pending')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter('REJECTED')}
            className={`rounded-lg border px-2 py-3 text-center transition-colors ${
              filter === 'REJECTED'
                ? statusCounts.REJECTED > 0
                  ? 'border-[#dc2626] bg-[#fee2e2] ring-1 ring-[#dc2626]'
                  : 'border-[#64748b] bg-[#e2e8f0] ring-1 ring-[#64748b]'
                : statusCounts.REJECTED > 0
                ? 'border-[#fecaca] bg-[#fef2f2]'
                : 'border-[#d5dde7] bg-white'
            }`}
          >
            <div
              className={`font-mono text-2xl font-bold tabular-nums ${
                statusCounts.REJECTED > 0 ? 'text-[#dc2626]' : 'text-[#475569]'
              }`}
            >
              {statusCounts.REJECTED}
            </div>
            <div
              className={`mt-0.5 text-[11px] font-bold ${
                statusCounts.REJECTED > 0 ? 'text-[#dc2626]' : 'text-[#475569]'
              }`}
            >
              {t('rejected')}
            </div>
          </button>
        </div>

        {/* Last Sync Summary Banner */}
        {lastSyncResult && (
          <div className="pda-card px-3 py-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono font-semibold">
              <span className="text-[#15803d]">acc: {lastSyncResult.accepted.length}</span>
              <span className="text-[#b45309]">dup: {lastSyncResult.duplicate.length}</span>
              <span className="text-[#dc2626]">rej: {lastSyncResult.rejected.length}</span>
              <span className="text-[#64748b]">
                {(lastSyncResult.payloadBytes / 1024).toFixed(1)} KB
              </span>
            </div>
          </div>
        )}

        {/* Queue Section Header & Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#1e293b]">
            {filter === 'PENDING'
              ? `Pending Counts (${statusCounts.PENDING})`
              : filter === 'ALL'
              ? `All Counts (${statusCounts.ALL})`
              : `${filter} Counts (${filtered.length})`}
          </h2>
          <div className="flex items-center gap-1">
            {(['PENDING', 'ALL', 'DUPLICATE'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase transition-colors ${
                  filter === tab
                    ? 'bg-[#183457] text-white'
                    : 'bg-white text-[#475569] border border-[#d5dde7]'
                }`}
              >
                {tab === 'DUPLICATE' ? `DUP (${statusCounts.DUPLICATE})` : tab}
              </button>
            ))}
          </div>
        </div>

        {/* One-tap recovery for Route mismatch rejected entries */}
        {routeMismatchCount > 0 && onRequeueRouteMismatches && (
          <button
            type="button"
            onClick={handleRequeueRouteMismatchesClick}
            disabled={isSyncing}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-md border border-amber-300 bg-[#fef3c7] px-3 text-xs font-bold uppercase tracking-wide text-[#92400e] hover:bg-[#fde68a] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('requeueRouteMismatch', { count: routeMismatchCount })}
          </button>
        )}

        {/* Search Input */}
        {localCounts.length > 5 && (
          <div className="pda-card flex items-center gap-2 px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-[#64748b]" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item, location, reason..."
              className="min-w-0 flex-1 bg-transparent text-xs text-[#0f172a] focus:outline-none"
            />
          </div>
        )}

        {/* Queue Card List matching Screenshot 4 right */}
        <div className="pda-card divide-y divide-[#e2e8f0] overflow-hidden">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-xs font-bold text-[#334155]">No matching records</p>
              <p className="mt-1 text-[11px] text-[#64748b]">
                Record counts offline or generate a QA test batch in Tools below.
              </p>
            </div>
          ) : (
            filtered.map((row) => (
              <div
                key={row.clientRecordId}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-xs font-bold text-[#0f172a]" dir="ltr">
                    {row.location} • {row.itemNumber}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[#475569]" dir="ltr">
                    Qty: {formatNumber(row.countedQty)} • {row.round}/{row.mode}
                    {row.batchNumber ? ` • Batch: ${row.batchNumber}` : ''}
                    {row.licensePlate ? ` • LP: ${row.licensePlate}` : ''}
                  </div>
                  {row.rejectionReason && (
                    <div className="mt-0.5 text-[11px] font-semibold text-[#dc2626]">
                      {row.rejectionReason}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      row.status === 'ACCEPTED'
                        ? 'bg-[#dcfce7] text-[#15803d]'
                        : row.status === 'REJECTED'
                        ? 'bg-[#fee2e2] text-[#dc2626]'
                        : 'bg-[#fef3c7] text-[#b45309]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        row.status === 'ACCEPTED'
                          ? 'bg-[#16a34a]'
                          : row.status === 'REJECTED'
                          ? 'bg-[#dc2626]'
                          : 'bg-[#d97706]'
                      }`}
                    />
                    {row.status === 'PENDING'
                      ? 'Pending'
                      : row.status === 'ACCEPTED'
                      ? 'Synced'
                      : row.status === 'DUPLICATE'
                      ? 'Dup'
                      : 'Rejected'}
                  </span>

                  {row.status === 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEntry(row);
                        setEditQtyText(String(row.countedQty));
                        setEditError(null);
                      }}
                      className="rounded p-1 text-[#1f68d8] hover:bg-[#eff6ff]"
                      aria-label="Edit rejected record"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      requestConfirm({
                        title: 'Delete Local Record?',
                        description:
                          row.status === 'PENDING'
                            ? 'This unsynced Pending count will be permanently removed from this device.'
                            : 'Removes this record from local IndexedDB history only. Google Sheets is not modified.',
                        details: [
                          `Location: ${row.location}`,
                          `Item: ${row.itemNumber} (Qty: ${formatNumber(row.countedQty)})`,
                          `Status: ${row.status}`,
                        ],
                        confirmLabel: 'DELETE RECORD',
                        variant: 'danger',
                        onConfirm: async () => {
                          await onDeleteEntry(row.clientRecordId);
                        },
                      });
                    }}
                    className="rounded p-1 text-[#94a3b8] hover:bg-red-50 hover:text-[#dc2626]"
                    aria-label="Delete local record"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Primary Action Buttons matching Screenshot 4 right */}
        <div className="space-y-2 pt-1">
          {!canSyncNow ? (
            <button
              type="button"
              onClick={() => {
                if (isGasConfigured && onGoToLogin) {
                  onGoToLogin();
                } else {
                  onConnectGoogle();
                }
              }}
              disabled={!isOnline}
              className="pda-btn-primary flex min-h-[46px] w-full items-center justify-center gap-2 text-xs uppercase tracking-wide"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {!isOnline
                ? 'OFFLINE — SYNC UNAVAILABLE'
                : isGasConfigured
                  ? t('pinOnlySyncBtnLabel')
                  : 'CONNECT GOOGLE TO SYNC'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSyncClick}
              disabled={isSyncing || !isOnline || pendingCounts.length === 0}
              className="pda-btn-primary flex min-h-[46px] w-full items-center justify-center gap-2 text-xs uppercase tracking-wide"
            >
              <RefreshCw
                className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isSyncing
                ? t('syncing')
                : `${t('syncNow')}${pendingCounts.length > 0 ? ` (${Math.min(pendingCounts.length, MAX_BATCH_SIZE)})` : ''}`}
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exportRows.length === 0}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#183457] bg-white px-4 text-xs font-bold uppercase tracking-wide text-[#183457] hover:bg-[#f8fafc] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportLabel}
          </button>
        </div>

        {/* Collapsible QA & GAS /exec Tools */}
        <div className="pda-card overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTools((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-[#183457]"
          >
            <span className="inline-flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
              QA Test Batch &amp; Apps Script Tester
            </span>
            {showTools ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showTools && (
            <div className="space-y-3 border-t border-[#e2e8f0] p-3.5 text-xs">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleGenerateQaBatch}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#cbd5e1] bg-[#f8fafc] px-3 font-semibold text-[#183457] hover:bg-[#eff6ff]"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-[#1f68d8]" />
                  Add QA accepted/rejected
                </button>
                {lastAccepted && (
                  <button
                    type="button"
                    onClick={handleDuplicateResend}
                    disabled={isSyncing || !isOnline || !mapping}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-amber-300 bg-[#fef3c7] px-3 font-semibold text-[#92400e] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Test Duplicate
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={localCounts.length === 0}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 font-semibold text-[#dc2626] hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Local Queue
                </button>
              </div>

              <div className="border-t border-[#e2e8f0] pt-3">
                <div className="font-bold text-[#1e293b]">
                  Direct GAS Web App (`/exec`) Tester
                </div>
                <p className="mt-0.5 text-[11px] text-[#64748b]">
                  Uses `text/plain; charset=utf-8` &amp; clears PIN from memory immediately before POST.
                </p>
                <div className="mt-2 grid gap-2">
                  <input
                    type="url"
                    value={gasUrl}
                    onChange={(e) => setGasUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/<ID>/exec"
                    dir="ltr"
                    className="min-h-[36px] rounded-md border border-[#cbd5e1] px-2.5 font-mono text-[11px]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={gasEmpId}
                      onChange={(e) => setGasEmpId(e.target.value)}
                      placeholder="Employee ID"
                      dir="ltr"
                      className="min-h-[36px] rounded-md border border-[#cbd5e1] px-2.5 font-mono text-[11px]"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      value={gasPin}
                      onChange={(e) => setGasPin(e.target.value)}
                      placeholder="PIN (cleared on send)"
                      dir="ltr"
                      className="min-h-[36px] rounded-md border border-[#cbd5e1] px-2.5 font-mono text-[11px]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleGasGet('ping')}
                      disabled={gasChecking || !gasUrl.trim()}
                      className="min-h-[32px] rounded border border-[#cbd5e1] bg-white px-2.5 font-semibold text-[#183457] disabled:opacity-50"
                    >
                      GET ping
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGasGet('manifest')}
                      disabled={gasChecking || !gasUrl.trim()}
                      className="min-h-[32px] rounded border border-[#cbd5e1] bg-white px-2.5 font-semibold text-[#183457] disabled:opacity-50"
                    >
                      GET manifest
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGasSyncBatchTest(false)}
                      disabled={gasChecking || !gasUrl.trim() || !gasPin.trim()}
                      className="min-h-[32px] rounded bg-[#1f68d8] px-2.5 font-semibold text-white disabled:opacity-50"
                    >
                      POST acc/rej
                    </button>
                    {gasLastAcceptedId && (
                      <button
                        type="button"
                        onClick={() => handleGasSyncBatchTest(true)}
                        disabled={gasChecking || !gasUrl.trim() || !gasPin.trim()}
                        className="min-h-[32px] rounded border border-amber-300 bg-[#fef3c7] px-2.5 font-semibold text-[#92400e] disabled:opacity-50"
                      >
                        POST dup
                      </button>
                    )}
                  </div>
                  {gasCheckOutput && (
                    <pre
                      dir="ltr"
                      className="overflow-x-auto rounded border border-[#d5dde7] bg-[#f8fafc] p-2 font-mono text-[10px] text-[#0f172a]"
                    >
                      {gasCheckOutput}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <PdaStatusFooter
        leftText={`User: ${verifiedOperator || 'OP'} • Device: ${deviceId}`}
        isOnline={isOnline}
      />

      {/* Edit & Re-queue Rejected Move Modal */}
      {editingEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[340px] rounded-xl border border-[#d5dde7] bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-[#0f172a]">
              Edit &amp; Re-queue Move
            </h3>
            {editingEntry.rejectionReason && (
              <p className="mt-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-[#dc2626]">
                {editingEntry.rejectionReason}
              </p>
            )}

            <div className="mt-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-[#334155]">Round</label>
                  <select
                    value={editingEntry.round}
                    onChange={(e) =>
                      setEditingEntry({ ...editingEntry, round: e.target.value })
                    }
                    className="mt-1 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2 font-mono"
                  >
                    {ROUNDS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#334155]">Mode</label>
                  <select
                    value={editingEntry.mode}
                    onChange={(e) =>
                      setEditingEntry({
                        ...editingEntry,
                        mode: e.target.value as CountMode,
                      })
                    }
                    className="mt-1 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2 font-mono"
                  >
                    <option value="ADD">ADD</option>
                    <option value="REPLACE">REPLACE</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-[#334155]">Location</label>
                  <input
                    type="text"
                    value={editingEntry.location}
                    onChange={(e) =>
                      setEditingEntry({
                        ...editingEntry,
                        location: normalizeKeyPart(e.target.value),
                      })
                    }
                    dir="ltr"
                    className="mt-1 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#334155]">CountedQty</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={editQtyText}
                    onChange={(e) => {
                      setEditQtyText(e.target.value);
                      setEditError(null);
                    }}
                    dir="ltr"
                    className="mt-1 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2 font-mono font-bold"
                  />
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 pt-1 font-medium text-[#334155]">
                <input
                  type="checkbox"
                  checked={editingEntry.isNewItem}
                  onChange={(e) =>
                    setEditingEntry({
                      ...editingEntry,
                      isNewItem: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-[#cbd5e1]"
                />
                <span>Mark as new item (isNewItem)</span>
              </label>

              {editError && (
                <div
                  role="alert"
                  className="rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#dc2626]"
                >
                  {editError}
                </div>
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setEditError(null);
                }}
                className="min-h-[40px] rounded-md bg-[#94a3b8] text-xs font-bold uppercase text-white hover:bg-[#64748b]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const raw = editQtyText.trim();
                  const parsed = Number(raw);
                  if (raw === '' || !Number.isFinite(parsed) || parsed < 0) {
                    setEditError('Enter a valid non-negative number (0 or greater).');
                    return;
                  }
                  if (!editingEntry.location.trim()) {
                    setEditError('Location is required.');
                    return;
                  }
                  const oldId = editingEntry.clientRecordId;
                  await onRequeueEntry(oldId, {
                    ...editingEntry,
                    countedQty: parsed,
                    clientRecordId: generateClientRecordId('CC-FIX'),
                    clientTimestamp: new Date().toISOString(),
                    status: 'PENDING',
                    rejectionReason: undefined,
                    syncedAt: undefined,
                  });
                  setEditingEntry(null);
                  setEditError(null);
                }}
                className="pda-btn-primary min-h-[40px] text-xs uppercase"
              >
                Save &amp; Re-queue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
