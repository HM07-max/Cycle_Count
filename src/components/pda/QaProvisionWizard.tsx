import {
  CheckCircle2,
  FolderPlus,
  Link2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sprout,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import {
  buildQaRouteFileCatalog,
  DEFAULT_QA_ROOT_FOLDER_ID,
  extractDriveId,
  getInitialQaProvisionState,
  QA_CONTROL_FILE_NAME,
  QA_SEED_BATCH_SIZE,
  readQaProvisionState,
  runQaSeedBatches,
  runQaSetupFiles,
  verifyQaEnvironment,
  writeQaProvisionState,
  type QaProvisionState,
  type QaVerificationReport,
} from '../../lib/qaProvisionService';
import type {
  ConfirmDialogState,
  DriveSpreadsheetItem,
  SpreadsheetMapping,
} from '../../types';

interface QaProvisionWizardProps {
  accessToken: string | null;
  isOnline: boolean;
  driveFiles: DriveSpreadsheetItem[];
  onConnectGoogle: () => void;
  onAuthError: (err: unknown) => void;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
  onSelectMappingAndBootstrap: (mapping: SpreadsheetMapping) => Promise<void>;
}

const TOTAL_ROUTE_FILES = buildQaRouteFileCatalog().length; // 51

export function QaProvisionWizard({
  accessToken,
  isOnline,
  driveFiles,
  onConnectGoogle,
  onAuthError,
  requestConfirm,
  onSelectMappingAndBootstrap,
}: QaProvisionWizardProps) {
  const { t } = useI18n();
  const [state, setState] = useState<QaProvisionState>(() =>
    readQaProvisionState()
  );
  const [report, setReport] = useState<QaVerificationReport | null>(null);
  const [runningPhase, setRunningPhase] = useState<'verify' | 'setup' | 'seed' | null>(null);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const pauseRef = useRef(false);

  useEffect(() => {
    writeQaProvisionState(state);
  }, [state]);

  const updateConfig = (
    patch: Partial<QaProvisionState['config']>
  ) => {
    setState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
  };

  const handleVerify = async () => {
    if (!accessToken) {
      onConnectGoogle();
      return;
    }
    setRunningPhase('verify');
    setError(null);
    setStatusText('');
    try {
      const rep = await verifyQaEnvironment(accessToken, state.config);
      setReport(rep);
      setState((prev) => ({
        ...prev,
        controlSpreadsheetId:
          rep.controlSpreadsheetId ?? prev.controlSpreadsheetId,
        config: {
          ...prev.config,
          rootFolderId: rep.folderId,
          zoneSpreadsheetId:
            extractDriveId(prev.config.zoneSpreadsheetId) ||
            prev.config.zoneSpreadsheetId,
          zoneSheetName: rep.zoneSelectedTab,
          onHandSpreadsheetId:
            extractDriveId(prev.config.onHandSpreadsheetId) ||
            prev.config.onHandSpreadsheetId,
          onHandSheetName: rep.onHandSelectedTab,
        },
        setupCursor:
          rep.existingIndexedCount > prev.setupCursor
            ? rep.existingIndexedCount
            : prev.setupCursor,
        setupDone: rep.existingIndexedCount >= TOTAL_ROUTE_FILES || prev.setupDone,
      }));
    } catch (err) {
      onAuthError(err);
      setError(err instanceof Error ? err.message : 'QA verification failed.');
    } finally {
      setRunningPhase(null);
    }
  };

  const startSetupFiles = async () => {
    if (!accessToken) return;
    pauseRef.current = false;
    setRunningPhase('setup');
    setError(null);
    try {
      const finalState = await runQaSetupFiles({
        token: accessToken,
        state,
        shouldPause: () => pauseRef.current,
        onProgress: (nextState, text) => {
          setState(nextState);
          setStatusText(text);
        },
      });
      setState(finalState);
      if (finalState.setupDone) {
        setStatusText(t('qaWizardSetupDone'));
      }
    } catch (err) {
      onAuthError(err);
      setError(err instanceof Error ? err.message : 'QA setup failed.');
    } finally {
      setRunningPhase(null);
    }
  };

  const handleRequestSetup = () => {
    if (!accessToken) {
      onConnectGoogle();
      return;
    }
    const folderId = extractDriveId(state.config.rootFolderId);
    if (!folderId) {
      setError('Invalid QA folder ID or URL.');
      return;
    }
    requestConfirm({
      title: t('qaWizardConfirmCreateTitle'),
      description: t('qaWizardConfirmCreateDesc'),
      details: [
        `Folder ID: ${folderId}`,
        `Control: ${QA_CONTROL_FILE_NAME} (Config / Raw_Audit_Log / Cycle_Count / FileIndex)`,
        `Route Files: ${TOTAL_ROUTE_FILES} (Total 52 spreadsheets)`,
        `Cursor: ${state.setupCursor} / ${TOTAL_ROUTE_FILES}`,
      ],
      confirmLabel: 'START SETUP',
      onConfirm: startSetupFiles,
    });
  };

  const startSeedBatches = async () => {
    if (!accessToken) return;
    pauseRef.current = false;
    setRunningPhase('seed');
    setError(null);
    try {
      const finalState = await runQaSeedBatches({
        token: accessToken,
        state,
        shouldPause: () => pauseRef.current,
        onProgress: (nextState, text) => {
          setState(nextState);
          setStatusText(text);
        },
      });
      setState(finalState);
      if (finalState.seedDoneVersion) {
        setStatusText(
          t('qaWizardSeedDone', { version: finalState.seedDoneVersion })
        );
      }
    } catch (err) {
      onAuthError(err);
      setError(err instanceof Error ? err.message : 'QA seeding failed.');
    } finally {
      setRunningPhase(null);
    }
  };

  const handleRequestSeed = () => {
    if (!accessToken) {
      onConnectGoogle();
      return;
    }
    if (!state.setupDone || !state.controlSpreadsheetId) {
      setError('Complete Step 2 (Create 51 + Control) first.');
      return;
    }
    requestConfirm({
      title: t('qaWizardConfirmSeedTitle'),
      description: t('qaWizardConfirmSeedDesc'),
      details: [
        `Zone: ${state.config.zoneSheetName || 'auto'}`,
        `On-Hand: ${state.config.onHandSheetName || 'auto'}`,
        `Batch Size: ${QA_SEED_BATCH_SIZE} unique keys/batch`,
        `Version: ${state.config.seedTargetVersion || 'qa-v1'}`,
      ],
      confirmLabel: 'START SEEDING',
      onConfirm: startSeedBatches,
    });
  };

  const handleLinkControl = async () => {
    if (!state.controlSpreadsheetId) return;
    await onSelectMappingAndBootstrap({
      spreadsheetId: state.controlSpreadsheetId,
      spreadsheetName: QA_CONTROL_FILE_NAME,
      configTab: 'Config',
      zoneTab: '',
      rawAuditTab: 'Raw_Audit_Log',
      cycleCountTab: 'Cycle_Count',
      dataVersion: state.config.seedTargetVersion.trim() || 'qa-v1',
      lockedRounds: [],
      lastBootstrappedAt: new Date().toISOString(),
    });
  };

  const handleResetLocal = () => {
    requestConfirm({
      title: t('qaWizardConfirmResetTitle'),
      description: t('qaWizardConfirmResetDesc'),
      confirmLabel: 'RESET',
      variant: 'danger',
      onConfirm: () => {
        const fresh = getInitialQaProvisionState();
        fresh.config = { ...state.config };
        setState(fresh);
        setReport(null);
        setStatusText('');
        setError(null);
      },
    });
  };

  const setupPct = Math.round(
    (Math.min(state.setupCursor, TOTAL_ROUTE_FILES) / TOTAL_ROUTE_FILES) * 100
  );
  const seedPct =
    state.seedTotalUnique > 0
      ? Math.round(
          (Math.min(state.seedCursor, state.seedTotalUnique) /
            state.seedTotalUnique) *
            100
        )
      : state.seedDoneVersion
        ? 100
        : 0;

  return (
    <section className="pda-card border-[#93c5fd] bg-white p-3.5">
      <div className="flex items-start justify-between gap-2 border-b border-[#e2e8f0] pb-2.5">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
            <FolderPlus className="h-4 w-4 text-[#1f68d8]" />
            <span>{t('qaWizardTitle')}</span>
          </div>
          <p className="mt-1 text-[11px] leading-4 text-[#475569]">
            {t('qaWizardSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetLocal}
          disabled={runningPhase !== null}
          title={t('qaWizardResetLocalBtn')}
          className="rounded border border-[#cbd5e1] p-1.5 text-[#64748b] hover:bg-[#f1f5f9] disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {!accessToken && (
        <div className="mt-2.5 rounded border border-amber-300 bg-[#fffbeb] p-2.5 text-[11px] text-[#92400e]">
          {t('qaWizardNeedAuth')}
          <button
            type="button"
            onClick={onConnectGoogle}
            disabled={!isOnline}
            className="pda-btn-primary mt-2 flex min-h-[36px] w-full items-center justify-center text-xs uppercase"
          >
            {isOnline ? t('connectGoogle') : t('noNetwork')}
          </button>
        </div>
      )}

      <div className="mt-3 space-y-2.5">
        {/* Target QA Folder */}
        <div>
          <label className="text-[10px] font-bold uppercase text-[#475569]">
            {t('qaWizardFolderLabel')}
          </label>
          <input
            type="text"
            dir="ltr"
            value={state.config.rootFolderId}
            onChange={(e) => updateConfig({ rootFolderId: e.target.value })}
            placeholder={DEFAULT_QA_ROOT_FOLDER_ID}
            className="mt-0.5 min-h-[38px] w-full rounded border border-[#cbd5e1] bg-[#f8fafc] px-2.5 font-mono text-[11px] focus:border-[#1f68d8] focus:bg-white focus:outline-none"
          />
        </div>

        {/* Zone source sheet */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-[10px] font-bold uppercase text-[#475569]">
              {t('qaWizardZoneLabel')}
            </label>
            <input
              type="text"
              dir="ltr"
              value={state.config.zoneSpreadsheetId}
              onChange={(e) =>
                updateConfig({ zoneSpreadsheetId: e.target.value })
              }
              placeholder="Spreadsheet ID or URL"
              list="qa-drive-sheets"
              className="mt-0.5 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2.5 font-mono text-[11px] focus:border-[#1f68d8] focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-[#475569]">
              {t('qaWizardZoneTabLabel')}
            </label>
            <input
              type="text"
              dir="ltr"
              value={state.config.zoneSheetName}
              onChange={(e) => updateConfig({ zoneSheetName: e.target.value })}
              placeholder="Zone"
              list="qa-zone-tabs"
              className="mt-0.5 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2.5 font-mono text-[11px] focus:border-[#1f68d8] focus:outline-none"
            />
          </div>
        </div>

        {/* On-Hand source sheet */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-[10px] font-bold uppercase text-[#475569]">
              {t('qaWizardOnHandLabel')}
            </label>
            <input
              type="text"
              dir="ltr"
              value={state.config.onHandSpreadsheetId}
              onChange={(e) =>
                updateConfig({ onHandSpreadsheetId: e.target.value })
              }
              placeholder="Spreadsheet ID or URL"
              list="qa-drive-sheets"
              className="mt-0.5 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2.5 font-mono text-[11px] focus:border-[#1f68d8] focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-[#475569]">
              {t('qaWizardOnHandTabLabel')}
            </label>
            <input
              type="text"
              dir="ltr"
              value={state.config.onHandSheetName}
              onChange={(e) => updateConfig({ onHandSheetName: e.target.value })}
              placeholder="On-Hand"
              list="qa-onhand-tabs"
              className="mt-0.5 min-h-[38px] w-full rounded border border-[#cbd5e1] px-2.5 font-mono text-[11px] focus:border-[#1f68d8] focus:outline-none"
            />
          </div>
        </div>

        <datalist id="qa-drive-sheets">
          {driveFiles.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </datalist>
        {report && (
          <>
            <datalist id="qa-zone-tabs">
              {report.zoneTabs.map((tab) => (
                <option key={tab} value={tab} />
              ))}
            </datalist>
            <datalist id="qa-onhand-tabs">
              {report.onHandTabs.map((tab) => (
                <option key={tab} value={tab} />
              ))}
            </datalist>
          </>
        )}

        {/* Seed version */}
        <div className="flex items-center gap-2">
          <label className="shrink-0 text-[10px] font-bold uppercase text-[#475569]">
            {t('qaWizardVersionLabel')}
          </label>
          <input
            type="text"
            dir="ltr"
            value={state.config.seedTargetVersion}
            onChange={(e) =>
              updateConfig({ seedTargetVersion: e.target.value })
            }
            placeholder="qa-v1"
            className="min-h-[34px] w-28 rounded border border-[#cbd5e1] px-2 font-mono text-[11px]"
          />
        </div>

        {/* Verification Report */}
        {report && (
          <div className="rounded-md border border-emerald-200 bg-[#f0fdf4] p-2.5 text-[11px] text-[#166534]">
            <div className="font-bold">
              ✓ {report.folderName}{' '}
              <span className="font-mono text-[10px] text-[#15803d]" dir="ltr">
                ({report.folderId.slice(0, 8)}...)
              </span>
            </div>
            <div className="mt-1 space-y-0.5 font-mono text-[10px]" dir="ltr">
              <div>
                Zone: {report.zoneTitle} / {report.zoneSelectedTab} (~{report.zoneRowCount} rows)
              </div>
              <div>
                On-Hand: {report.onHandTitle} / {report.onHandSelectedTab} (~{report.onHandRowCount} rows)
              </div>
              <div>
                Indexed Files: {report.existingIndexedCount} / {TOTAL_ROUTE_FILES}
              </div>
            </div>
          </div>
        )}

        {/* Live Status / Error */}
        {error && (
          <div className="rounded border border-red-200 bg-[#fef2f2] px-2.5 py-2 text-[11px] font-semibold text-[#dc2626]">
            {error}
          </div>
        )}
        {statusText && !error && (
          <div
            dir="ltr"
            className="truncate rounded border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#1d4ed8]"
          >
            {statusText}
          </div>
        )}

        {/* Step 1: Verify */}
        <button
          type="button"
          onClick={handleVerify}
          disabled={!accessToken || !isOnline || runningPhase !== null}
          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md border border-[#183457] bg-white text-xs font-bold text-[#183457] hover:bg-[#f8fafc] disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />
          {runningPhase === 'verify' ? t('loading') : t('qaWizardVerifyBtn')}
        </button>

        {/* Step 2: Setup 51 + Control */}
        <div className="space-y-1.5 rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#0f172a]">
            <span dir="ltr">
              CC_SETUP_CURSOR: {state.setupCursor} / {TOTAL_ROUTE_FILES}
            </span>
            {state.setupDone && (
              <span className="inline-flex items-center gap-1 rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] text-[#15803d]">
                <CheckCircle2 className="h-3 w-3" />
                DONE
              </span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#e2e8f0]">
            <div
              className="h-full bg-[#1f68d8] transition-all"
              style={{ width: `${setupPct}%` }}
            />
          </div>
          {runningPhase === 'setup' ? (
            <button
              type="button"
              onClick={() => {
                pauseRef.current = true;
              }}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-md bg-[#f59e0b] text-xs font-bold text-white"
            >
              <Pause className="h-3.5 w-3.5" />
              {t('qaWizardPauseBtn')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRequestSetup}
              disabled={!accessToken || !isOnline || runningPhase !== null}
              className="pda-btn-primary flex min-h-[40px] w-full items-center justify-center gap-1.5 text-xs uppercase disabled:opacity-50"
            >
              {state.setupCursor > 0 && !state.setupDone ? (
                <Play className="h-3.5 w-3.5" />
              ) : (
                <FolderPlus className="h-4 w-4" />
              )}
              {state.setupCursor > 0 && !state.setupDone
                ? t('qaWizardResumeCreateBtn', { cursor: state.setupCursor })
                : t('qaWizardCreateBtn')}
            </button>
          )}
        </div>

        {/* Step 3: Seed On-Hand (300/batch) */}
        <div className="space-y-1.5 rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#0f172a]">
            <span dir="ltr">
              Seed: {state.seedCursor}
              {state.seedTotalUnique > 0 ? ` / ${state.seedTotalUnique}` : ''}
            </span>
            {state.seedDoneVersion && (
              <span className="inline-flex items-center gap-1 rounded bg-[#dcfce7] px-1.5 py-0.5 font-mono text-[10px] text-[#15803d]">
                <CheckCircle2 className="h-3 w-3" />
                {state.seedDoneVersion}
              </span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#e2e8f0]">
            <div
              className="h-full bg-[#16a34a] transition-all"
              style={{ width: `${seedPct}%` }}
            />
          </div>
          <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px]">
            <div className="rounded bg-white p-1 border border-[#e2e8f0]">
              <div className="font-bold text-[#0f172a]">{state.seedBatchCount}</div>
              <div className="font-sans text-[9px] text-[#64748b]">
                {t('qaWizardStatBatches')}
              </div>
            </div>
            <div className="rounded bg-white p-1 border border-[#e2e8f0]">
              <div className="font-bold text-[#15803d]">{state.seedInserted}</div>
              <div className="font-sans text-[9px] text-[#64748b]">
                {t('qaWizardStatInserted')}
              </div>
            </div>
            <div className="rounded bg-white p-1 border border-[#e2e8f0]">
              <div className="font-bold text-[#b45309]">{state.seedSkippedDup}</div>
              <div className="font-sans text-[9px] text-[#64748b]">
                {t('qaWizardStatSkipped')}
              </div>
            </div>
            <div className="rounded bg-white p-1 border border-[#e2e8f0]">
              <div className="font-bold text-[#dc2626]">
                {state.seedUnmappedCount}
              </div>
              <div className="font-sans text-[9px] text-[#64748b]">
                {t('qaWizardStatUnmapped')}
              </div>
            </div>
          </div>

          {runningPhase === 'seed' ? (
            <button
              type="button"
              onClick={() => {
                pauseRef.current = true;
              }}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-md bg-[#f59e0b] text-xs font-bold text-white"
            >
              <Pause className="h-3.5 w-3.5" />
              {t('qaWizardPauseBtn')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRequestSeed}
              disabled={
                !accessToken ||
                !isOnline ||
                !state.setupDone ||
                runningPhase !== null
              }
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-[#16a34a] text-xs font-bold uppercase text-white hover:bg-[#15803d] disabled:opacity-50"
            >
              <Sprout className="h-4 w-4" />
              {state.seedCursor > 0 && !state.seedDoneVersion
                ? t('qaWizardResumeSeedBtn', {
                    cursor: state.seedCursor,
                    total: state.seedTotalUnique || '?',
                  })
                : t('qaWizardSeedBtn')}
            </button>
          )}
        </div>

        {/* Step 4: Link QA Control Sheet */}
        {state.controlSpreadsheetId && (
          <button
            type="button"
            onClick={handleLinkControl}
            disabled={!accessToken || runningPhase !== null}
            className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md border border-[#1f68d8] bg-[#eff6ff] text-xs font-bold text-[#1f68d8] hover:bg-[#dbeafe] disabled:opacity-50"
          >
            <Link2 className="h-4 w-4" />
            {t('qaWizardLinkControlBtn')}
          </button>
        )}

        <p className="text-[10px] leading-4 text-[#64748b]">
          {t('qaWizardBackupNote')}
        </p>
      </div>
    </section>
  );
}
