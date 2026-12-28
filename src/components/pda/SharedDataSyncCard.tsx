import { CloudDownload, CloudUpload, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../../i18n';
import type {
  CatalogStats,
  ConfirmDialogState,
  SpreadsheetMapping,
  UserRole,
} from '../../types';
import {
  fetchSharedDataManifestViaDrive,
  publishSharedDataToDrive,
  pullSharedDataFromManifest,
  readSyncedDataVersion,
  type SharedDataProgress,
} from '../../lib/sharedDataService';

interface SharedDataSyncCardProps {
  accessToken: string | null;
  mapping: SpreadsheetMapping | null;
  verifiedOperator: string | null;
  verifiedRole: UserRole | null;
  isOnline: boolean;
  catalogStats: CatalogStats;
  onCatalogUpdated: () => Promise<void>;
  onAuthError: (err: unknown) => void;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
}

export function SharedDataSyncCard({
  accessToken,
  mapping,
  verifiedOperator,
  verifiedRole,
  isOnline,
  catalogStats,
  onCatalogUpdated,
  onAuthError,
  requestConfirm,
}: SharedDataSyncCardProps) {
  const { t } = useI18n();
  const [busyMode, setBusyMode] = useState<'publish' | 'pull' | null>(null);
  const [progress, setProgress] = useState<SharedDataProgress | null>(null);
  const [syncedVersion, setSyncedVersion] = useState<string>(() =>
    readSyncedDataVersion()
  );
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Strictly visible to Admin accounts (or initial setup before operator login if Google-linked)
  const isAdmin = verifiedRole === 'ADMIN';
  if (!isAdmin) return null;

  const hasLocalCatalog = Boolean(
    catalogStats.zone?.uniqueCount ||
      catalogStats.onHand?.uniqueCount ||
      catalogStats.master?.uniqueCount
  );
  const canPublish = Boolean(accessToken && mapping && isOnline && hasLocalCatalog);
  const canPull = Boolean(accessToken && mapping && isOnline);

  const handlePublishClick = () => {
    if (!accessToken || !mapping) {
      setFeedback({ type: 'error', text: t('sharedDataNeedGoogle') });
      return;
    }
    if (!hasLocalCatalog) {
      setFeedback({ type: 'error', text: t('sharedDataNeedCatalog') });
      return;
    }

    requestConfirm({
      title: t('sharedDataConfirmTitle'),
      description: t('sharedDataConfirmDesc'),
      details: [
        `Control Sheet: ${mapping.spreadsheetName}`,
        `Zone: ${(catalogStats.zone?.uniqueCount ?? 0).toLocaleString()}`,
        `On-Hand: ${(catalogStats.onHand?.uniqueCount ?? 0).toLocaleString()}`,
        `Master: ${(catalogStats.master?.uniqueCount ?? 0).toLocaleString()}`,
      ],
      confirmLabel: t('sharedDataPublishBtn'),
      onConfirm: async () => {
        setBusyMode('publish');
        setFeedback(null);
        setProgress({ pct: 2, label: '...' });
        try {
          const manifest = await publishSharedDataToDrive({
            accessToken,
            controlSpreadsheetId: mapping.spreadsheetId,
            publishedBy: verifiedOperator || 'ADMIN',
            onProgress: setProgress,
          });
          setSyncedVersion(manifest.version);
          setFeedback({
            type: 'success',
            text: t('sharedDataPublishedNotice', { version: manifest.version }),
          });
        } catch (err) {
          onAuthError(err);
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Failed to publish shared data.',
          });
        } finally {
          setBusyMode(null);
        }
      },
    });
  };

  const handlePullNow = async () => {
    if (!accessToken || !mapping) {
      setFeedback({ type: 'error', text: t('sharedDataNeedGoogle') });
      return;
    }
    setBusyMode('pull');
    setFeedback(null);
    setProgress({ pct: 5, label: 'Checking manifest...' });
    try {
      const manifest = await fetchSharedDataManifestViaDrive(
        accessToken,
        mapping.spreadsheetId
      );
      if (!manifest) {
        setProgress(null);
        setFeedback({ type: 'error', text: t('sharedDataNoPublished') });
        return;
      }
      await pullSharedDataFromManifest({
        manifest,
        source: { mode: 'drive', accessToken },
        onProgress: setProgress,
      });
      await onCatalogUpdated();
      setSyncedVersion(manifest.version);
      setFeedback({
        type: 'success',
        text: t('sharedDataPulledNotice', { version: manifest.version }),
      });
    } catch (err) {
      onAuthError(err);
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to pull shared data.',
      });
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <section className="pda-card space-y-2.5 border-[#93c5fd] bg-[#f8fbff] p-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-[#dbeafe] pb-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#183457]">
          <CloudUpload className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
          <span>{t('sharedDataTitle')}</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded bg-[#183457] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          {t('roleAdmin')}
        </span>
      </div>

      <p className="text-[11px] leading-4 text-[#475569]">
        {t('sharedDataDesc')}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#dbeafe] bg-white px-2.5 py-2 text-[11px]">
        <span className="font-semibold text-[#475569]">
          {t('sharedDataVersionLabel')}
        </span>
        <span className="font-mono font-bold text-[#183457]" dir="ltr">
          {syncedVersion || t('sharedDataNotSynced')}
        </span>
      </div>

      {progress && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-semibold text-[#1e3a8a]">
            <span className="truncate">{progress.label}</span>
            <span className="font-mono tabular-nums">{progress.pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#dbeafe]">
            <div
              className="h-full rounded-full bg-[#1f68d8] transition-all"
              style={{ width: `${Math.max(4, Math.min(100, progress.pct))}%` }}
            />
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-md border px-2.5 py-2 text-[11px] font-bold ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-[#dcfce7] text-[#15803d]'
              : 'border-red-300 bg-[#fee2e2] text-[#dc2626]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!accessToken || !mapping ? (
        <p className="rounded border border-amber-200 bg-[#fffbeb] px-2.5 py-2 text-[11px] text-[#92400e]">
          {t('sharedDataNeedGoogle')}
        </p>
      ) : null}

      <button
        type="button"
        onClick={handlePublishClick}
        disabled={busyMode !== null || !canPublish}
        className="pda-btn-primary flex min-h-[44px] w-full items-center justify-center gap-2 text-xs font-bold uppercase tracking-wide disabled:opacity-50"
      >
        <CloudUpload className="h-4 w-4" aria-hidden="true" />
        <span>
          {busyMode === 'publish'
            ? t('sharedDataPublishing')
            : t('sharedDataPublishBtn')}
        </span>
      </button>

      <button
        type="button"
        onClick={() => void handlePullNow()}
        disabled={busyMode !== null || !canPull}
        className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-md border border-[#183457] bg-white px-3 text-xs font-bold text-[#183457] hover:bg-[#eff6ff] disabled:opacity-50"
      >
        <CloudDownload className="h-4 w-4" aria-hidden="true" />
        <span>
          {busyMode === 'pull'
            ? t('sharedDataPulling')
            : t('sharedDataPullBtn')}
        </span>
      </button>
    </section>
  );
}
