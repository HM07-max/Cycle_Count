import { KeyRound, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useI18n } from '../i18n';
import { getOrCreateDeviceId } from '../lib/crypto';
import {
  isValidGasExecUrl,
  pingGasEndpoint,
  readGasUsersUrl,
  writeGasUsersUrl,
} from '../lib/userService';
import { LanguageToggle } from './pda/LanguageToggle';
import { WarehouseHeaderMark, WarehouseHeroIllustration } from './WarehouseIcons';

interface SignedOutViewProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  canContinueOffline?: boolean;
  onContinueOffline?: () => void;
  onConnectViaGas?: (gasUrl: string) => void;
}

export function SignedOutView({
  onSignIn,
  isSigningIn,
  notice,
  canContinueOffline = false,
  onContinueOffline,
  onConnectViaGas,
}: SignedOutViewProps) {
  const deviceId = getOrCreateDeviceId();
  const { t } = useI18n();

  const [showPinOnly, setShowPinOnly] = useState(false);
  const [gasUrlInput, setGasUrlInput] = useState(() => readGasUsersUrl());
  const [isCheckingGas, setIsCheckingGas] = useState(false);
  const [gasError, setGasError] = useState<string | null>(null);

  const handlePinOnlySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGasError(null);
    const trimmed = gasUrlInput.trim();
    if (!isValidGasExecUrl(trimmed)) {
      setGasError(t('pinOnlyInvalidUrl'));
      return;
    }
    setIsCheckingGas(true);
    try {
      const ping = await pingGasEndpoint(trimmed);
      if (!ping.ok) {
        setGasError(ping.error || t('pinOnlyInvalidUrl'));
        return;
      }
      writeGasUsersUrl(trimmed);
      onConnectViaGas?.(trimmed);
    } finally {
      setIsCheckingGas(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#eef2f6] sm:p-6">
      <div className="flex min-h-screen w-full flex-col overflow-hidden bg-white sm:min-h-0 sm:max-w-[440px] sm:rounded-xl sm:border sm:border-[#d5dde7] sm:shadow-lg">
        <header className="flex items-center justify-between gap-3 bg-[#183457] px-5 py-4 text-white">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/10 text-white">
              <WarehouseHeaderMark className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight leading-tight">
                {t('appName')}
              </h1>
              <p className="truncate text-xs text-blue-100/80">
                {t('appSubtitle')}
              </p>
            </div>
          </div>
          <LanguageToggle variant="header" />
        </header>

        <main className="flex flex-1 flex-col items-center justify-center px-6 py-8">
          <WarehouseHeroIllustration className="h-28 w-36" />

          <h2 className="mt-4 text-center text-lg font-bold text-[#0f172a]">
            {t('connectWorkspace')}
          </h2>
          <p className="mt-1.5 max-w-[300px] text-center text-xs leading-5 text-[#475569]">
            {t('connectWorkspaceDesc')}
          </p>

          {onConnectViaGas && isValidGasExecUrl(readGasUsersUrl()) ? (
            <div className="mt-6 w-full space-y-2.5">
              <button
                type="button"
                onClick={() => onConnectViaGas(readGasUsersUrl())}
                className="pda-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 text-sm font-bold"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>{t('pinOnlyPrimaryBtn')}</span>
              </button>
              <p className="text-center text-[11px] font-medium leading-4 text-[#15803d]">
                {t('pinOnlyDirectNote')}
              </p>

              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-md border border-[#cbd5e1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] transition-colors hover:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>{isSigningIn ? t('signingIn') : t('googleAdminOptionalBtn')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowPinOnly((v) => !v);
                  setGasError(null);
                }}
                className="w-full py-1 text-center text-[11px] font-semibold text-[#64748b] underline-offset-2 hover:text-[#183457] hover:underline"
              >
                {t('pinOnlyChangeServer')}
              </button>

              {showPinOnly && (
                <form
                  onSubmit={handlePinOnlySubmit}
                  className="space-y-2.5 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-3.5"
                >
                  <div className="text-xs font-bold text-[#183457]">
                    {t('pinOnlyTitle')}
                  </div>
                  <p className="text-[11px] leading-4 text-[#475569]">
                    {t('pinOnlyDesc')}
                  </p>
                  <input
                    type="url"
                    value={gasUrlInput}
                    onChange={(e) => setGasUrlInput(e.target.value)}
                    placeholder={t('usersGasPlaceholder')}
                    dir="ltr"
                    required
                    className="min-h-[42px] w-full rounded-md border border-[#cbd5e1] bg-white px-3 font-mono text-[11px] text-[#0f172a] focus:border-[#1f68d8] focus:outline-none"
                  />
                  {gasError && (
                    <div
                      role="alert"
                      className="rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-[#b91c1c]"
                    >
                      {gasError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={isCheckingGas}
                    className="pda-btn-primary flex min-h-[42px] w-full items-center justify-center gap-2 text-xs uppercase disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isCheckingGas ? t('pinOnlyChecking') : t('pinOnlyConnectBtn')}
                    </span>
                  </button>
                </form>
              )}
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="mt-6 flex min-h-[48px] w-full items-center justify-center gap-3 rounded-md border border-[#cbd5e1] bg-white px-5 py-2.5 text-sm font-semibold text-[#0f172a] shadow-sm transition-colors hover:bg-[#f8fafc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f68d8] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="h-5 w-5 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>{isSigningIn ? t('signingIn') : t('signInWithGoogle')}</span>
              </button>

              {onConnectViaGas && (
                <div className="mt-3 w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinOnly((v) => !v);
                      setGasError(null);
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#1f68d8] bg-[#eff6ff] px-4 text-xs font-bold text-[#183457] transition-colors hover:bg-[#dbeafe]"
                  >
                    <KeyRound className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
                    <span>{t('pinOnlyToggle')}</span>
                  </button>

                  {showPinOnly && (
                    <form
                      onSubmit={handlePinOnlySubmit}
                      className="mt-2.5 space-y-2.5 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-3.5"
                    >
                      <div className="text-xs font-bold text-[#183457]">
                        {t('pinOnlyTitle')}
                      </div>
                      <p className="text-[11px] leading-4 text-[#475569]">
                        {t('pinOnlyDesc')}
                      </p>
                      <input
                        type="url"
                        value={gasUrlInput}
                        onChange={(e) => setGasUrlInput(e.target.value)}
                        placeholder={t('usersGasPlaceholder')}
                        dir="ltr"
                        required
                        className="min-h-[42px] w-full rounded-md border border-[#cbd5e1] bg-white px-3 font-mono text-[11px] text-[#0f172a] focus:border-[#1f68d8] focus:outline-none"
                      />
                      {gasError && (
                        <div
                          role="alert"
                          className="rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-[#b91c1c]"
                        >
                          {gasError}
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={isCheckingGas}
                        className="pda-btn-primary flex min-h-[42px] w-full items-center justify-center gap-2 text-xs uppercase disabled:opacity-60"
                      >
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {isCheckingGas ? t('pinOnlyChecking') : t('pinOnlyConnectBtn')}
                        </span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}

          {canContinueOffline && onContinueOffline && (
            <button
              type="button"
              onClick={onContinueOffline}
              className="mt-2.5 flex min-h-[44px] w-full items-center justify-center rounded-md border border-[#183457] bg-[#f8fafc] px-5 text-xs font-bold uppercase tracking-wide text-[#183457] transition-colors hover:bg-[#eff6ff]"
            >
              {t('continueOffline')}
            </button>
          )}

          <div className="mt-4 flex w-full items-start gap-2 rounded-md border border-[#d5dde7] bg-[#f8fafc] px-3 py-2.5 text-[11px] leading-4 text-[#475569]">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[#16a34a]"
              aria-hidden="true"
            />
            <span>{t('freeArchitectureNote')}</span>
          </div>

          {notice && (
            <div
              role="alert"
              className="mt-4 w-full rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#b91c1c]"
            >
              {notice}
            </div>
          )}
        </main>

        <footer
          dir="ltr"
          className="border-t border-[#d5dde7] bg-[#f8fafc] px-4 py-2.5 text-center font-mono text-[11px] text-[#475569]"
        >
          {t('device')}: {deviceId} • v1.2.0
        </footer>
      </div>
    </div>
  );
}
