import { AlertTriangle, Pause, Play, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { isValidPin, sanitizePinInput } from '../../lib/crypto';
import {
  clearDistributedDataViaGas,
  isValidGasExecUrl,
  type WipeDistributedMode,
} from '../../lib/userService';
import type { UserRole } from '../../types';

interface ClearDistributedDataCardProps {
  gasUrl: string;
  verifiedOperator: string | null;
  verifiedRole: UserRole | null;
  hasSessionPin: boolean;
  getSessionPin: () => string;
  isOnline: boolean;
  onClearLocalQueue: () => Promise<void>;
}

const BATCH_LIMIT = 10;

export function ClearDistributedDataCard({
  gasUrl,
  verifiedOperator,
  verifiedRole,
  hasSessionPin,
  getSessionPin,
  isOnline,
  onClearLocalQueue,
}: ClearDistributedDataCardProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<WipeDistributedMode>('counts_only');
  const [includeControl, setIncludeControl] = useState(true);
  const [includeLocalQueue, setIncludeLocalQueue] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [fallbackPin, setFallbackPin] = useState('');

  const [isRunning, setIsRunning] = useState(false);
  const [nextCursor, setNextCursor] = useState(0);
  const [totalFiles, setTotalFiles] = useState(51);
  const [clearedCount, setClearedCount] = useState(0);
  const [fileErrors, setFileErrors] = useState<Array<{ fileKey: string; reason: string }>>([]);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const pauseRef = useRef(false);

  if (verifiedRole !== 'ADMIN') return null;

  const isGasReady = isValidGasExecUrl(gasUrl);
  const hasConfirmPhrase = confirmInput.trim() === 'DELETE';
  const needsFallbackPin = !hasSessionPin;
  const activePinOk = hasSessionPin || isValidPin(fallbackPin);
  const canStart =
    isOnline && isGasReady && Boolean(verifiedOperator) && hasConfirmPhrase && activePinOk;

  const runBatches = async (startAt: number) => {
    const adminEmp = verifiedOperator || '';
    const adminPin = (hasSessionPin ? getSessionPin() : fallbackPin).trim();
    if (!adminEmp || !isValidPin(adminPin)) {
      setFeedback({ type: 'error', text: t('wipeNeedAdminPin') });
      return;
    }
    if (!isGasReady) {
      setFeedback({ type: 'error', text: t('wipeNeedGasUrl') });
      return;
    }
    if (!hasConfirmPhrase) {
      setFeedback({ type: 'error', text: t('wipeConfirmMismatch') });
      return;
    }

    pauseRef.current = false;
    setIsRunning(true);
    setFeedback(null);
    if (startAt === 0) {
      setClearedCount(0);
      setFileErrors([]);
      setNextCursor(0);
    }

    let cursor = startAt;
    let total = totalFiles;
    let runningCleared = startAt === 0 ? 0 : clearedCount;
    const accumulatedErrors: Array<{ fileKey: string; reason: string }> =
      startAt === 0 ? [] : [...fileErrors];

    try {
      while (true) {
        if (pauseRef.current) {
          setNextCursor(cursor);
          setFeedback({
            type: 'error',
            text: t('wipePausedNotice', { done: cursor, total }),
          });
          return;
        }

        const res = await clearDistributedDataViaGas({
          gasUrl,
          adminEmployeeId: adminEmp,
          adminPin,
          mode,
          includeControl: cursor === 0 ? includeControl : false,
          confirmPhrase: confirmInput.trim(),
          startIndex: cursor,
          limit: BATCH_LIMIT,
        });

        if (!res.ok) {
          setNextCursor(cursor);
          setFeedback({
            type: 'error',
            text: res.error || t('wipeFailedGeneric'),
          });
          return;
        }

        total = res.totalFiles;
        setTotalFiles(total);
        runningCleared += res.cleared.length;
        setClearedCount(runningCleared);

        if (res.errors.length > 0) {
          accumulatedErrors.push(...res.errors);
          setFileErrors([...accumulatedErrors]);
        }

        cursor = res.nextIndex;
        setNextCursor(cursor);

        if (res.done || total === 0) {
          if (includeLocalQueue) {
            await onClearLocalQueue();
          }
          setConfirmInput('');
          setFallbackPin('');
          setNextCursor(0);
          if (accumulatedErrors.length > 0) {
            setFeedback({
              type: 'error',
              text: t('wipeDoneWithErrors', {
                cleared: runningCleared,
                total,
                errors: accumulatedErrors.length,
              }),
            });
          } else {
            setFeedback({
              type: 'success',
              text: t('wipeSuccessNotice', {
                cleared: runningCleared,
                total,
              }),
            });
          }
          return;
        }
      }
    } catch (err) {
      setNextCursor(cursor);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t('wipeFailedGeneric'),
      });
    } finally {
      setIsRunning(false);
    }
  };

  const pct =
    totalFiles > 0 ? Math.min(100, Math.round((nextCursor / totalFiles) * 100)) : 0;

  return (
    <section className="pda-card space-y-3 border-red-300 bg-[#fff5f5] p-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-red-200 pb-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#991b1b]">
          <AlertTriangle className="h-4 w-4 text-[#dc2626]" aria-hidden="true" />
          <span>{t('wipeCardTitle')}</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded bg-[#991b1b] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          {t('roleAdmin')}
        </span>
      </div>

      <p className="text-[11px] leading-4 text-[#7f1d1d]">
        {t('wipeCardDesc')}
      </p>

      {/* Mode Selection */}
      <div className="space-y-2">
        <label
          className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-xs transition-colors ${
            mode === 'counts_only'
              ? 'border-[#dc2626] bg-white'
              : 'border-red-200 bg-white/60'
          }`}
        >
          <input
            type="radio"
            name="wipeMode"
            value="counts_only"
            checked={mode === 'counts_only'}
            disabled={isRunning}
            onChange={() => setMode('counts_only')}
            className="mt-0.5 accent-[#dc2626]"
          />
          <div>
            <div className="font-bold text-[#0f172a]">{t('wipeModeCountsTitle')}</div>
            <div className="mt-0.5 text-[11px] leading-4 text-[#475569]">
              {t('wipeModeCountsDesc')}
            </div>
          </div>
        </label>

        <label
          className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-xs transition-colors ${
            mode === 'all_rows'
              ? 'border-[#dc2626] bg-white'
              : 'border-red-200 bg-white/60'
          }`}
        >
          <input
            type="radio"
            name="wipeMode"
            value="all_rows"
            checked={mode === 'all_rows'}
            disabled={isRunning}
            onChange={() => setMode('all_rows')}
            className="mt-0.5 accent-[#dc2626]"
          />
          <div>
            <div className="font-bold text-[#991b1b]">{t('wipeModeAllTitle')}</div>
            <div className="mt-0.5 text-[11px] leading-4 text-[#475569]">
              {t('wipeModeAllDesc')}
            </div>
          </div>
        </label>
      </div>

      {/* Scope Checkboxes */}
      <div className="space-y-1.5 rounded-md border border-red-200 bg-white/80 p-2.5 text-[11px]">
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#0f172a]">
          <input
            type="checkbox"
            checked={includeControl}
            disabled={isRunning}
            onChange={(e) => setIncludeControl(e.target.checked)}
            className="accent-[#dc2626]"
          />
          <span>{t('wipeIncludeControl')}</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#0f172a]">
          <input
            type="checkbox"
            checked={includeLocalQueue}
            disabled={isRunning}
            onChange={(e) => setIncludeLocalQueue(e.target.checked)}
            className="accent-[#dc2626]"
          />
          <span>{t('wipeIncludeLocalQueue')}</span>
        </label>
      </div>

      {/* Admin PIN input when signed in via Google OAuth only (no in-memory PIN) */}
      {needsFallbackPin && (
        <div>
          <label className="block text-[11px] font-bold text-[#7f1d1d]">
            {t('wipeAdminPinLabel')}
          </label>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={fallbackPin}
            disabled={isRunning}
            onChange={(e) => setFallbackPin(sanitizePinInput(e.target.value))}
            placeholder="PIN (4-6 digits)"
            dir="ltr"
            className="mt-1 min-h-[40px] w-full rounded-md border border-red-300 bg-white px-3 font-mono text-xs focus:border-[#dc2626] focus:outline-none"
          />
        </div>
      )}

      {/* Confirmation phrase */}
      <div>
        <label className="block text-[11px] font-bold text-[#7f1d1d]">
          {t('wipeConfirmLabel')}
        </label>
        <input
          type="text"
          value={confirmInput}
          disabled={isRunning}
          onChange={(e) => setConfirmInput(e.target.value)}
          placeholder="DELETE"
          dir="ltr"
          autoComplete="off"
          className="mt-1 min-h-[40px] w-full rounded-md border border-red-300 bg-white px-3 font-mono text-xs uppercase tracking-wider focus:border-[#dc2626] focus:outline-none"
        />
      </div>

      {/* Progress Bar */}
      {(isRunning || nextCursor > 0) && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#991b1b]">
            <span>{t('wipeProgressLabel', { done: nextCursor, total: totalFiles })}</span>
            <span className="font-mono tabular-nums">{pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-red-100">
            <div
              className="h-full rounded-full bg-[#dc2626] transition-all"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`rounded-md border px-2.5 py-2 text-[11px] font-bold ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-[#dcfce7] text-[#15803d]'
              : 'border-red-300 bg-[#fee2e2] text-[#991b1b]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Per-file Errors Summary */}
      {fileErrors.length > 0 && (
        <ul className="max-h-28 space-y-1 overflow-y-auto rounded border border-red-200 bg-white p-2 font-mono text-[10px] text-[#991b1b]">
          {fileErrors.map((err, idx) => (
            <li key={`${err.fileKey}-${idx}`} dir="ltr">
              {err.fileKey}: {err.reason}
            </li>
          ))}
        </ul>
      )}

      {/* Action Buttons */}
      <div className="flex gap-2">
        {isRunning ? (
          <button
            type="button"
            onClick={() => {
              pauseRef.current = true;
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#991b1b] bg-white px-4 text-xs font-bold uppercase text-[#991b1b] hover:bg-red-50"
          >
            <Pause className="h-4 w-4" aria-hidden="true" />
            <span>{t('wipePauseBtn')}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={!canStart}
              onClick={() => void runBatches(nextCursor > 0 ? nextCursor : 0)}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-[#dc2626] px-4 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#b91c1c] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {nextCursor > 0 ? (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>{t('wipeResumeBtn', { done: nextCursor, total: totalFiles })}</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t('wipeStartBtn')}</span>
                </>
              )}
            </button>
            {nextCursor > 0 && (
              <button
                type="button"
                onClick={() => {
                  setNextCursor(0);
                  setClearedCount(0);
                  setFileErrors([]);
                  setFeedback(null);
                }}
                aria-label={t('wipeResetCursorBtn')}
                className="flex min-h-[44px] w-11 shrink-0 items-center justify-center rounded-md border border-red-300 bg-white text-[#991b1b] hover:bg-red-50"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
