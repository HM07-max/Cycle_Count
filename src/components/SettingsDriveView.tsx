import {
  Copy,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ROUNDS,
  type CatalogStats,
  type ConfigOperator,
  type ConfirmDialogState,
  type DriveSpreadsheetItem,
  type SheetTabMeta,
  type SpreadsheetMapping,
  type UserRole,
} from '../types';
import { useI18n } from '../i18n';
import {
  formatTimestamp,
  hashPinSalted,
  isValidPin,
  normalizeKeyPart,
  sanitizePinInput,
  sha256Hex,
} from '../lib/crypto';
import { getSpreadsheetMetadata, listDriveSpreadsheets } from '../lib/googleApi';
import { readPersistedLockedRounds } from '../lib/lockedRounds';
import { CsvCatalogSection } from './pda/CsvCatalogSection';
import { LanguageToggle } from './pda/LanguageToggle';
import { PdaHeaderBar, PdaStatusFooter } from './pda/PdaHeaderBar';
import { PWAInstallButton } from './pda/PWAInstallButton';
import { ClearDistributedDataCard } from './pda/ClearDistributedDataCard';
import { QaProvisionWizard } from './pda/QaProvisionWizard';
import { SharedDataSyncCard } from './pda/SharedDataSyncCard';

interface SettingsDriveViewProps {
  accessToken: string | null;
  onConnectGoogle: () => void;
  mapping: SpreadsheetMapping | null;
  operators: ConfigOperator[];
  zoneCount: number;
  expectedCount: number;
  verifiedOperator: string | null;
  verifiedRole?: UserRole | null;
  gasUrl?: string;
  hasSessionPin?: boolean;
  getSessionPin?: () => string;
  onClearLocalQueue?: () => Promise<void>;
  isOnline: boolean;
  catalogStats: CatalogStats;
  pendingCount: number;
  onCatalogUpdated: () => Promise<void>;
  onSelectMappingAndBootstrap: (mapping: SpreadsheetMapping) => Promise<void>;
  onCreateIsolatedTestSheet: (
    title: string,
    initialOperator?: { employeeId: string; pinSha256: string }
  ) => Promise<void>;
  onAddOperatorToConfig: (employeeId: string, pinSha256: string) => Promise<void>;
  onUpdateLockedRounds: (lockedRounds: string[]) => Promise<void>;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
  onAuthError: (err: unknown) => void;
  onBackToCount: () => void;
}

export function SettingsDriveView({
  accessToken,
  onConnectGoogle,
  mapping,
  operators,
  zoneCount,
  expectedCount,
  verifiedOperator,
  verifiedRole = null,
  gasUrl = '',
  hasSessionPin = false,
  getSessionPin = () => '',
  onClearLocalQueue = async () => undefined,
  isOnline,
  catalogStats,
  pendingCount,
  onCatalogUpdated,
  onSelectMappingAndBootstrap,
  onCreateIsolatedTestSheet,
  onAddOperatorToConfig,
  onUpdateLockedRounds,
  requestConfirm,
  onAuthError,
  onBackToCount,
}: SettingsDriveViewProps) {
  const { t } = useI18n();
  const [qaRefreshKey, setQaRefreshKey] = useState(0);
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetItem[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<DriveSpreadsheetItem | null>(
    null
  );
  const [tabs, setTabs] = useState<SheetTabMeta[]>([]);
  const [loadingTabs, setLoadingTabs] = useState(false);

  const [configTab, setConfigTab] = useState(mapping?.configTab ?? '');
  const [zoneTab, setZoneTab] = useState(mapping?.zoneTab ?? '');
  const [rawAuditTab, setRawAuditTab] = useState(mapping?.rawAuditTab ?? '');
  const [cycleCountTab, setCycleCountTab] = useState(mapping?.cycleCountTab ?? '');
  const [dataVersion, setDataVersion] = useState(mapping?.dataVersion ?? 'v1');

  // Create isolated test sheet form
  const [newSheetTitle, setNewSheetTitle] = useState(
    `CycleCount-QA-${new Date().toISOString().slice(0, 10)}`
  );
  const [newOpId, setNewOpId] = useState('TEST-OP-001');
  const [newOpPin, setNewOpPin] = useState('');

  // Hash utility + add operator
  const [hashPinInput, setHashPinInput] = useState('');
  const [generatedHash, setGeneratedHash] = useState('');
  const [hashCopied, setHashCopied] = useState(false);
  const [addOpId, setAddOpId] = useState('');
  const [addOpPin, setAddOpPin] = useState('');

  const loadDriveFiles = async (query = '') => {
    if (!accessToken) {
      setDriveFiles([]);
      setDriveError(null);
      return;
    }
    setLoadingDrive(true);
    setDriveError(null);
    try {
      const files = await listDriveSpreadsheets(accessToken, query);
      setDriveFiles(files);
    } catch (err) {
      onAuthError(err);
      setDriveError(
        err instanceof Error ? err.message : 'Failed to list Google Drive files.'
      );
    } finally {
      setLoadingDrive(false);
    }
  };

  useEffect(() => {
    if (accessToken) {
      loadDriveFiles('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const handleInspectFile = async (file: DriveSpreadsheetItem) => {
    if (!accessToken) {
      onConnectGoogle();
      return;
    }
    setSelectedFile(file);
    setLoadingTabs(true);
    try {
      const meta = await getSpreadsheetMetadata(accessToken, file.id);
      setTabs(meta.sheets);
      const titles = meta.sheets.map((s) => s.title);
      const pick = (candidates: string[]) =>
        titles.find((t) =>
          candidates.some((c) => t.toLowerCase().includes(c.toLowerCase()))
        ) ?? titles[0] ?? '';

      setConfigTab(pick(['config']));
      setZoneTab(pick(['test_zone', 'zone']));
      setRawAuditTab(pick(['raw_audit_log', 'raw_audit', 'audit']));
      setCycleCountTab(pick(['cycle_count', 'cycle']));
    } catch (err) {
      onAuthError(err);
      setDriveError(
        err instanceof Error ? err.message : 'Failed to inspect sheet tabs.'
      );
    } finally {
      setLoadingTabs(false);
    }
  };

  const handleConnectSelected = async () => {
    const id = selectedFile?.id ?? mapping?.spreadsheetId;
    const name = selectedFile?.name ?? mapping?.spreadsheetName ?? id ?? '';
    if (!id) return;
    // Always read target spreadsheet's own persisted locks instead of inheriting another sheet's lockedRounds
    const targetLockedRounds =
      readPersistedLockedRounds(id) ??
      (mapping?.spreadsheetId === id ? mapping.lockedRounds : []);
    await onSelectMappingAndBootstrap({
      spreadsheetId: id,
      spreadsheetName: name,
      configTab,
      zoneTab,
      rawAuditTab,
      cycleCountTab,
      dataVersion: dataVersion.trim() || 'v1',
      lockedRounds: targetLockedRounds,
      lastBootstrappedAt: new Date().toISOString(),
    });
  };

  const handleCreateTestSheet = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = newSheetTitle.trim();
    if (!trimmedTitle) return;

    let initialOp: { employeeId: string; pinSha256: string } | undefined;
    if (newOpId.trim() && newOpPin.trim()) {
      if (!isValidPin(newOpPin)) {
        setDriveError(t('errInvalidPinFormat'));
        return;
      }
      const pinSha256 = await hashPinSalted(newOpPin.trim());
      initialOp = {
        employeeId: normalizeKeyPart(newOpId),
        pinSha256,
      };
    }

    requestConfirm({
      title: 'Create Isolated QA Spreadsheet?',
      description:
        'Creates a new 4-tab Google Sheet in your Drive without touching any production files.',
      details: [
        `Title: ${trimmedTitle}`,
        'Tabs: Config (4) · Test_Zone (10) · Raw_Audit_Log (21) · Cycle_Count (36)',
        'Seed Route: WH01 / TEST-LOC-01 -> Zone 01 | A',
        initialOp
          ? `Operator: ${initialOp.employeeId} (SHA-256 hash only)`
          : 'No initial operator added (can add later)',
      ],
      confirmLabel: 'CREATE QA SHEET',
      onConfirm: async () => {
        await onCreateIsolatedTestSheet(trimmedTitle, initialOp);
        setNewOpPin('');
        await loadDriveFiles('');
      },
    });
  };

  const handleComputeHash = async (value: string) => {
    setHashPinInput(value);
    if (!value.trim()) {
      setGeneratedHash('');
      return;
    }
    const digest = await sha256Hex(value.trim());
    setGeneratedHash(digest);
  };

  const handleAddOperator = async (e: FormEvent) => {
    e.preventDefault();
    if (!mapping || !addOpId.trim() || !addOpPin.trim()) return;
    if (!isValidPin(addOpPin)) {
      setDriveError(t('errInvalidPinFormat'));
      return;
    }
    const empId = normalizeKeyPart(addOpId);
    const pinSha256 = await hashPinSalted(addOpPin.trim());
    requestConfirm({
      title: `Add Operator to ${mapping.configTab}?`,
      description:
        'Writes Employee ID and Salted SHA-256 PIN hash only. Plaintext PIN is never stored or transmitted.',
      details: [
        `Employee ID: ${empId}`,
        `PIN_SHA256: ${pinSha256.slice(0, 18)}...${pinSha256.slice(-8)}`,
        'Active: TRUE • Role: USER',
      ],
      confirmLabel: 'ADD OPERATOR',
      onConfirm: async () => {
        await onAddOperatorToConfig(empId, pinSha256);
        setAddOpId('');
        setAddOpPin('');
      },
    });
  };

  const toggleLockedRound = async (r: string) => {
    if (!mapping) return;
    const exists = mapping.lockedRounds.includes(r);
    const next = exists
      ? mapping.lockedRounds.filter((x) => x !== r)
      : [...mapping.lockedRounds, r].sort(
          (a, b) => Number(a.slice(1)) - Number(b.slice(1))
        );
    await onUpdateLockedRounds(next);
  };

  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title="Drive & Settings"
        breadcrumb={mapping ? mapping.spreadsheetName : 'Connect Spreadsheet'}
        onBack={onBackToCount}
        userCode={verifiedOperator || undefined}
        showLanguageToggle
      />

      <div className="flex flex-1 flex-col gap-3 p-3">
        {/* Language switcher (Arabic RTL / English LTR) */}
        <section className="pda-card p-3.5">
          <LanguageToggle variant="card" />
        </section>

        {/* In-App PWA Install Prompt (renders only when installable or on iOS Safari) */}
        <PWAInstallButton />

        {/* Admin-only Shared Data Publish / Pull Card */}
        <SharedDataSyncCard
          accessToken={accessToken}
          mapping={mapping}
          verifiedOperator={verifiedOperator}
          verifiedRole={verifiedRole}
          isOnline={isOnline}
          catalogStats={catalogStats}
          onCatalogUpdated={async () => {
            await onCatalogUpdated();
            setQaRefreshKey((k) => k + 1);
          }}
          onAuthError={onAuthError}
          requestConfirm={requestConfirm}
        />

        {/* Offline CSV Catalog (Master / On-Hand / Zone) */}
        <CsvCatalogSection
          catalogStats={catalogStats}
          pendingCount={pendingCount}
          onCatalogUpdated={onCatalogUpdated}
          requestConfirm={requestConfirm}
        />

        {/* Google Reconnect Card when working offline without active token */}
        {!accessToken && (
          <section className="pda-card border-amber-300 bg-[#fffbeb] p-3.5">
            <div className="text-xs font-bold text-[#92400e]">
              Working Offline — Google Session Not Connected
            </div>
            <p className="mt-1 text-[11px] leading-4 text-[#78350f]">
              Your local IndexedDB catalog and count queue stay available offline. Connect Google only when browsing Drive, creating sheets, or syncing batches.
            </p>
            <button
              type="button"
              onClick={onConnectGoogle}
              disabled={!isOnline}
              className="pda-btn-primary mt-2.5 flex min-h-[40px] w-full items-center justify-center text-xs uppercase tracking-wide"
            >
              {isOnline ? 'Connect Google Account' : 'Offline — Reconnect When Online'}
            </button>
          </section>
        )}

        {/* Connected Sheet Summary */}
        {mapping && (
          <section className="pda-card p-3.5">
            <div className="text-[11px] font-bold uppercase text-[#64748b]">
              Connected Sheet
            </div>
            <div className="mt-0.5 truncate text-sm font-bold text-[#0f172a]">
              {mapping.spreadsheetName}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[11px] text-[#475569]">
              <span>Zone: {zoneCount}</span>
              <span>•</span>
              <span>Expected: {expectedCount}</span>
              <span>•</span>
              <span>Operators: {operators.length}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSelectMappingAndBootstrap(mapping)}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-md border border-[#183457] bg-white text-xs font-bold text-[#183457] hover:bg-[#f8fafc]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload Data
              </button>
              <a
                href={`https://docs.google.com/spreadsheets/d/${mapping.spreadsheetId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-md border border-[#cbd5e1] bg-[#f8fafc] text-xs font-bold text-[#1f68d8] hover:bg-[#eff6ff]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open in Sheets
              </a>
            </div>
          </section>
        )}

        {/* Full QA Folder + 51 Route Files + Control + Batched On-Hand Seeding Wizard */}
        <QaProvisionWizard
          key={qaRefreshKey}
          accessToken={accessToken}
          isOnline={isOnline}
          driveFiles={driveFiles}
          onConnectGoogle={onConnectGoogle}
          onAuthError={onAuthError}
          requestConfirm={requestConfirm}
          onSelectMappingAndBootstrap={onSelectMappingAndBootstrap}
        />

        {/* Admin-only Batched Wipe for 51 Distributed Route Sheets */}
        <ClearDistributedDataCard
          gasUrl={gasUrl}
          verifiedOperator={verifiedOperator}
          verifiedRole={verifiedRole}
          hasSessionPin={hasSessionPin}
          getSessionPin={getSessionPin}
          isOnline={isOnline}
          onClearLocalQueue={onClearLocalQueue}
        />

        {/* Create Isolated 4-Tab QA Spreadsheet */}
        <section className="pda-card p-3.5">
          <div className="flex items-center gap-2 border-b border-[#e2e8f0] pb-2.5 text-sm font-bold text-[#0f172a]">
            <FilePlus2 className="h-4 w-4 text-[#1f68d8]" />
            Create Isolated QA Sheet (4 Tabs)
          </div>
          <p className="mt-2 text-[11px] leading-4 text-[#475569]">
            Creates <span className="font-mono">Config</span> (4),{' '}
            <span className="font-mono">Test_Zone</span> (10),{' '}
            <span className="font-mono">Raw_Audit_Log</span> (21), and{' '}
            <span className="font-mono">Cycle_Count</span> (36).
          </p>

          <form onSubmit={handleCreateTestSheet} className="mt-3 space-y-2.5">
            <input
              type="text"
              value={newSheetTitle}
              onChange={(e) => setNewSheetTitle(e.target.value)}
              dir="ltr"
              className="min-h-[40px] w-full rounded-md border border-[#cbd5e1] px-3 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newOpId}
                onChange={(e) => setNewOpId(e.target.value)}
                placeholder="TEST-OP-001"
                dir="ltr"
                className="min-h-[40px] rounded-md border border-[#cbd5e1] px-3 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newOpPin}
                onChange={(e) => setNewOpPin(sanitizePinInput(e.target.value))}
                placeholder="PIN (4-6 digits)"
                dir="ltr"
                className="min-h-[40px] rounded-md border border-[#cbd5e1] px-3 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!newSheetTitle.trim()}
              className="pda-btn-primary flex min-h-[44px] w-full items-center justify-center gap-2 text-xs uppercase"
            >
              <FilePlus2 className="h-4 w-4" />
              Create &amp; Link QA Sheet
            </button>
          </form>
        </section>

        {/* Browse Google Drive Spreadsheets */}
        <section className="pda-card p-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] pb-2.5">
            <span className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
              <FolderOpen className="h-4 w-4 text-[#1f68d8]" />
              Browse Google Drive
            </span>
            <button
              type="button"
              onClick={() => loadDriveFiles(driveSearch)}
              disabled={loadingDrive}
              className="rounded border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-1 text-[11px] font-bold text-[#183457] disabled:opacity-50"
            >
              {loadingDrive ? '...' : 'Refresh'}
            </button>
          </div>

          <div className="mt-2.5 flex items-center gap-2 rounded-md border border-[#cbd5e1] px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-[#64748b]" />
            <input
              type="text"
              value={driveSearch}
              onChange={(e) => setDriveSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') loadDriveFiles(driveSearch);
              }}
              placeholder="Search spreadsheet name..."
              className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>

          {driveError && (
            <div className="mt-2 rounded border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-[#dc2626]">
              {driveError}
            </div>
          )}

          {loadingDrive ? (
            <div className="mt-2.5 space-y-2">
              {[1, 2].map((n) => (
                <div key={n} className="h-10 animate-pulse rounded bg-[#e2e8f0]" />
              ))}
            </div>
          ) : driveFiles.length === 0 ? (
            <p className="py-5 text-center text-xs text-[#64748b]">
              No spreadsheets found. Create an isolated QA sheet above.
            </p>
          ) : (
            <ul className="mt-2.5 max-h-48 divide-y divide-[#e2e8f0] overflow-y-auto rounded-md border border-[#d5dde7]">
              {driveFiles.map((file) => {
                const isSel = selectedFile?.id === file.id;
                return (
                  <li key={file.id}>
                    <button
                      type="button"
                      onClick={() => handleInspectFile(file)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs ${
                        isSel ? 'bg-[#eff6ff] font-bold text-[#1f68d8]' : 'hover:bg-[#f8fafc]'
                      }`}
                    >
                      <span className="truncate">{file.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[#64748b]">
                        {formatTimestamp(file.modifiedTime)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {(selectedFile || loadingTabs) && (
            <div className="mt-3 rounded-md border border-[#d5dde7] bg-[#f8fafc] p-3">
              <div className="text-xs font-bold text-[#0f172a]">
                Map Tabs: {selectedFile?.name}
              </div>
              {loadingTabs ? (
                <p className="mt-1 text-[11px] text-[#64748b]">Loading tabs...</p>
              ) : (
                <div className="mt-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Config', val: configTab, set: setConfigTab },
                      { label: 'ZONE', val: zoneTab, set: setZoneTab },
                      { label: 'Raw_Audit_Log', val: rawAuditTab, set: setRawAuditTab },
                      { label: 'Cycle_Count', val: cycleCountTab, set: setCycleCountTab },
                    ].map((f) => (
                      <div key={f.label}>
                        <label className="text-[10px] font-bold text-[#475569]">
                          {f.label}
                        </label>
                        <select
                          value={f.val}
                          onChange={(e) => f.set(e.target.value)}
                          className="mt-0.5 min-h-[34px] w-full rounded border border-[#cbd5e1] bg-white px-2 font-mono text-[11px]"
                        >
                          <option value="">— None —</option>
                          {tabs.map((t) => (
                            <option key={t.sheetId} value={t.title}>
                              {t.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={dataVersion}
                      onChange={(e) => setDataVersion(e.target.value)}
                      placeholder="v1"
                      dir="ltr"
                      className="min-h-[38px] w-20 rounded border border-[#cbd5e1] bg-white px-2 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleConnectSelected}
                      disabled={!rawAuditTab}
                      className="pda-btn-primary min-h-[38px] flex-1 text-xs uppercase"
                    >
                      Link &amp; Bootstrap
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Locked Rounds */}
        <section className="pda-card p-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] pb-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
              <Lock className="h-4 w-4 text-[#1f68d8]" />
              Locked Rounds
            </div>
            <span className="rounded border border-amber-300 bg-[#fffbeb] px-2 py-0.5 text-[10px] font-bold text-[#92400e]">
              Device-local only
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-[#475569]">
            Saved locally on this device (IndexedDB + localStorage per sheet). Not synced to Google Sheets or other devices.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {ROUNDS.map((r) => {
              const locked = mapping?.lockedRounds.includes(r) ?? false;
              return (
                <button
                  key={r}
                  type="button"
                  disabled={!mapping}
                  onClick={() => toggleLockedRound(r)}
                  className={`min-h-[32px] min-w-[44px] rounded border px-1.5 font-mono text-[11px] font-bold disabled:opacity-40 ${
                    locked
                      ? 'border-red-300 bg-[#fee2e2] text-[#dc2626]'
                      : 'border-[#cbd5e1] bg-white text-[#334155]'
                  }`}
                >
                  {locked ? `🔒${r}` : r}
                </button>
              );
            })}
          </div>
          {mapping && (
            <div className="mt-2 font-mono text-[10px] text-[#64748b]">
              {mapping.lockedRounds.length > 0
                ? `Locked on this device: ${mapping.lockedRounds.join(', ')}`
                : 'No rounds locked on this device.'}
            </div>
          )}
        </section>

        {/* SHA-256 PIN Hash Utility & Add Operator */}
        <section className="pda-card p-3.5">
          <div className="flex items-center gap-2 border-b border-[#e2e8f0] pb-2.5 text-sm font-bold text-[#0f172a]">
            <KeyRound className="h-4 w-4 text-[#1f68d8]" />
            SHA-256 Operator Tool
          </div>

          <div className="mt-2.5 flex gap-2">
            <input
              type="password"
              value={hashPinInput}
              onChange={(e) => handleComputeHash(e.target.value)}
              placeholder="PIN to hash locally..."
              dir="ltr"
              className="min-h-[38px] flex-1 rounded-md border border-[#cbd5e1] px-2.5 font-mono text-xs"
            />
            <button
              type="button"
              disabled={!generatedHash}
              onClick={async () => {
                if (!generatedHash) return;
                try {
                  await navigator.clipboard?.writeText(generatedHash);
                  setHashCopied(true);
                  window.setTimeout(() => setHashCopied(false), 2000);
                } catch {
                  // Ignore clipboard failure
                }
              }}
              className={`inline-flex min-h-[38px] items-center gap-1 rounded-md border px-3 text-xs font-bold transition-colors disabled:opacity-50 ${
                hashCopied
                  ? 'border-emerald-300 bg-[#dcfce7] text-[#15803d]'
                  : 'border-[#cbd5e1] bg-[#f8fafc] text-[#183457]'
              }`}
            >
              <Copy className="h-3.5 w-3.5" />
              {hashCopied ? 'Copied!' : 'Copy'}
            </button>
          </div>
          {generatedHash && (
            <div
              dir="ltr"
              className="mt-2 break-all rounded border border-[#d5dde7] bg-[#f8fafc] p-2 font-mono text-[10px]"
            >
              {generatedHash}
            </div>
          )}

          {mapping && (
            <form
              onSubmit={handleAddOperator}
              className="mt-3 space-y-2 border-t border-[#e2e8f0] pt-3"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0f172a]">
                <UserPlus className="h-3.5 w-3.5 text-[#1f68d8]" />
                Add Operator to {mapping.configTab}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={addOpId}
                  onChange={(e) => setAddOpId(e.target.value)}
                  placeholder="Employee ID"
                  dir="ltr"
                  className="min-h-[38px] rounded border border-[#cbd5e1] px-2.5 font-mono text-xs"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={addOpPin}
                  onChange={(e) => setAddOpPin(sanitizePinInput(e.target.value))}
                  placeholder="PIN (4-6 digits)"
                  dir="ltr"
                  className="min-h-[38px] rounded border border-[#cbd5e1] px-2.5 font-mono text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={!addOpId.trim() || !addOpPin.trim()}
                className="pda-btn-primary min-h-[40px] w-full text-xs uppercase"
              >
                Add Operator (SHA-256)
              </button>
            </form>
          )}
        </section>
      </div>

      <PdaStatusFooter
        leftText={`User: ${verifiedOperator || 'OP'} • Operators: ${operators.length}`}
        isOnline={isOnline}
      />
    </div>
  );
}
