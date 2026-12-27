import {
  CheckCircle2,
  Database,
  Download,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  CatalogStats,
  ConfirmDialogState,
  CsvDatasetKind,
} from '../../types';
import {
  fetchAndImportBundledFile,
  importCsvFileAuto,
} from '../../lib/csvImporter';
import { clearCatalogDataset } from '../../lib/offlineDb';
import { formatNumber, formatTimestamp } from '../../lib/crypto';

interface CsvCatalogSectionProps {
  catalogStats: CatalogStats;
  pendingCount: number;
  onCatalogUpdated: () => Promise<void>;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
}

export function CsvCatalogSection({
  catalogStats,
  pendingCount,
  onCatalogUpdated,
  requestConfirm,
}: CsvCatalogSectionProps) {
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const masterRef = useRef<HTMLInputElement>(null);
  const onHandRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLInputElement>(null);

  const runImport = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    setProgressPct(0);
    setProgressLabel('Starting...');
    try {
      const msg = await fn();
      await onCatalogUpdated();
      setSuccessMsg(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
      setProgressPct(0);
      setProgressLabel('');
    }
  };

  const handleFileChange = (kind: CsvDatasetKind, file: File | undefined) => {
    if (!file) return;
    const execute = () =>
      runImport(async () => {
        const res = await importCsvFileAuto(file, kind, (pct, label) => {
          setProgressPct(pct);
          setProgressLabel(label);
        });
        return `Imported ${res.meta.uniqueCount.toLocaleString()} records from ${file.name}.`;
      });

    if (kind === 'on_hand' && pendingCount > 0) {
      requestConfirm({
        title: 'Replace On-Hand Stock?',
        description: `You have ${pendingCount} unsynced Pending count(s). Sync them first before updating On-Hand for a new cycle count, or continue to replace local stock now.`,
        confirmLabel: 'REPLACE ON-HAND',
        onConfirm: execute,
      });
      return;
    }

    void execute();
  };

  const handleLoadBundledDc02 = () => {
    const execute = () =>
      runImport(async () => {
        await fetchAndImportBundledFile('master', (pct, label) => {
          setProgressPct(Math.round(pct * 0.3));
          setProgressLabel(`[1/3] ${label}`);
        });
        await fetchAndImportBundledFile('zone', (pct, label) => {
          setProgressPct(30 + Math.round(pct * 0.25));
          setProgressLabel(`[2/3] ${label}`);
        });
        await fetchAndImportBundledFile('on_hand', (pct, label) => {
          setProgressPct(55 + Math.round(pct * 0.45));
          setProgressLabel(`[3/3] ${label}`);
        });
        return 'Loaded DC02 Master Data, Zone, and On-Hand into offline IndexedDB.';
      });

    if (pendingCount > 0) {
      requestConfirm({
        title: 'Load DC02 Reference Files?',
        description: `You have ${pendingCount} unsynced Pending count(s). Replacing On-Hand updates expected stock locally without deleting your queue.`,
        confirmLabel: 'LOAD ALL 3 FILES',
        onConfirm: execute,
      });
      return;
    }

    void execute();
  };

  const handleClear = (key: CsvDatasetKind, label: string) => {
    requestConfirm({
      title: `Clear ${label}?`,
      description: `Removes ${label} from local IndexedDB storage. Your pending count queue is NOT affected.`,
      confirmLabel: 'CLEAR DATA',
      variant: 'danger',
      onConfirm: async () => {
        await clearCatalogDataset(key);
        await onCatalogUpdated();
      },
    });
  };

  const datasets: Array<{
    key: CsvDatasetKind;
    title: string;
    subtitle: string;
    meta: CatalogStats['master'];
    extraLabel: string;
    inputRef: typeof masterRef;
  }> = [
    {
      key: 'master',
      title: 'Master Data',
      subtitle: 'Barcodes, descriptions & Image URLs',
      meta: catalogStats.master,
      extraLabel: 'Barcodes',
      inputRef: masterRef,
    },
    {
      key: 'on_hand',
      title: 'On-Hand Stock',
      subtitle: 'Replace anytime for a new cycle count',
      meta: catalogStats.onHand,
      extraLabel: 'Merged dups',
      inputRef: onHandRef,
    },
    {
      key: 'zone',
      title: 'Zone & Locations',
      subtitle: 'Zone, Aisle, Rack, Level, Bin map',
      meta: catalogStats.zone,
      extraLabel: 'Blank zone',
      inputRef: zoneRef,
    },
  ];

  return (
    <section className="pda-card p-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] pb-2.5">
        <span className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
          <Database className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
          Offline CSV Catalog (IndexedDB)
        </span>
        <span className="rounded bg-[#eff6ff] px-2 py-0.5 text-[10px] font-bold text-[#1f68d8]">
          100% FREE
        </span>
      </div>

      <p className="mt-2 text-[11px] leading-4 text-[#475569]">
        Import or update any CSV independently. Updating <strong>On-Hand</strong> refreshes stock for a new cycle count without re-uploading Master or Zone.
      </p>

      {/* One-tap loader for the 3 attached DC02 files */}
      <button
        type="button"
        disabled={busy}
        onClick={handleLoadBundledDc02}
        className="pda-btn-primary mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 px-3 text-xs uppercase tracking-wide"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4" aria-hidden="true" />
        )}
        {busy ? 'Importing...' : 'Load Uploaded DC02 Files (All 3)'}
      </button>

      {busy && (
        <div className="mt-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#183457]">
            <span className="truncate">{progressLabel}</span>
            <span className="font-mono tabular-nums">{progressPct}%</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#e2e8f0]">
            <div
              className="h-full bg-[#1f68d8] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {successMsg && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-md border border-emerald-200 bg-[#dcfce7] px-2.5 py-2 text-[11px] font-bold text-[#15803d]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div className="mt-2.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] font-semibold text-[#dc2626]">
          {error}
        </div>
      )}

      {/* 3 Independent Dataset Cards */}
      <div className="mt-3 space-y-2">
        {datasets.map((ds) => (
          <div
            key={ds.key}
            className="rounded-md border border-[#d5dde7] bg-[#f8fafc] p-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[#0f172a]">
                    {ds.title}
                  </span>
                  {ds.meta ? (
                    <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 text-[9px] font-bold text-[#15803d]">
                      LOADED
                    </span>
                  ) : (
                    <span className="rounded bg-[#e2e8f0] px-1.5 py-0.5 text-[9px] font-bold text-[#475569]">
                      EMPTY
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[10px] text-[#64748b]">
                  {ds.meta
                    ? `${formatNumber(ds.meta.uniqueCount)} unique • ${formatNumber(ds.meta.rowCount)} rows${
                        ds.meta.extraCount
                          ? ` • ${ds.extraLabel}: ${formatNumber(ds.meta.extraCount)}`
                          : ''
                      }`
                    : ds.subtitle}
                </div>
                {ds.meta && (
                  <div className="font-mono text-[9px] text-[#64748b]">
                    Updated: {formatTimestamp(ds.meta.updatedAt)}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <input
                  ref={ds.inputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    handleFileChange(ds.key, file);
                  }}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => ds.inputRef.current?.click()}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded border border-[#183457] bg-white px-2.5 text-[10px] font-bold uppercase text-[#183457] hover:bg-[#eff6ff] disabled:opacity-50"
                >
                  <Upload className="h-3 w-3" />
                  {ds.meta ? 'Update' : 'Upload'}
                </button>
                {ds.meta && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleClear(ds.key, ds.title)}
                    className="flex h-[32px] w-[32px] items-center justify-center rounded border border-red-200 bg-white text-[#dc2626] hover:bg-red-50 disabled:opacity-50"
                    aria-label={`Clear ${ds.title}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
