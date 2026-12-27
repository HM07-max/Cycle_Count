import {
  Database,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n';
import { sanitizePinInput } from '../../lib/crypto';
import { ROUNDS, type SpreadsheetMapping } from '../../types';
import {
  WarehouseHeaderMark,
  WarehouseHeroIllustration,
} from '../WarehouseIcons';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginScreenProps {
  mapping: SpreadsheetMapping | null;
  deviceId: string;
  empInput: string;
  onEmpChange: (val: string) => void;
  pinInput: string;
  onPinChange: (val: string) => void;
  showPin: boolean;
  onToggleShowPin: () => void;
  activeRound: string;
  onRoundChange: (round: string) => void;
  lockedRounds: string[];
  hasConfigOperators: boolean;
  canBootstrapAdmin: boolean;
  isBootstrapping: boolean;
  isSubmittingLogin: boolean;
  authError: string | null;
  onSubmit: (e: FormEvent) => void;
  onBootstrapFirstAdmin: (empId: string, pin: string, confirmPin: string) => Promise<void>;
  onGoToSettings: () => void;
}

export function LoginScreen({
  mapping,
  deviceId,
  empInput,
  onEmpChange,
  pinInput,
  onPinChange,
  showPin,
  onToggleShowPin,
  activeRound,
  onRoundChange,
  lockedRounds,
  hasConfigOperators,
  canBootstrapAdmin,
  isBootstrapping,
  isSubmittingLogin,
  authError,
  onSubmit,
  onBootstrapFirstAdmin,
  onGoToSettings,
}: LoginScreenProps) {
  const { t, isRTL } = useI18n();
  const [bootEmpId, setBootEmpId] = useState('');
  const [bootPin, setBootPin] = useState('');
  const [bootConfirmPin, setBootConfirmPin] = useState('');

  const handleBootstrapSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onBootstrapFirstAdmin(bootEmpId, bootPin, bootConfirmPin);
    setBootPin('');
    setBootConfirmPin('');
  };

  return (
    <div className="flex flex-1 flex-col bg-white">
      <header className="flex items-center justify-between gap-2 bg-[#183457] px-4 py-3.5 text-white">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/10">
            <WarehouseHeaderMark className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold leading-tight">
              {t('appName')}
            </h1>
            <p className="truncate text-[11px] text-blue-100/80" dir="auto">
              {mapping ? mapping.spreadsheetName : t('offlineMode')}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <LanguageToggle variant="header" />
          <PWAInstallButton compact />
          {!hasConfigOperators && (
            <button
              type="button"
              onClick={onGoToSettings}
              className="rounded bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
            >
              {t('sheet')}
            </button>
          )}
        </div>
      </header>

      {hasConfigOperators ? (
        <form onSubmit={onSubmit} className="flex flex-1 flex-col px-5 py-6">
          <div className="flex justify-center py-2">
            <WarehouseHeroIllustration className="h-28 w-36" />
          </div>

          <div className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="pda-emp-id"
                className="block text-xs font-bold text-[#1e293b]"
              >
                {t('employeeId')}
              </label>
              <div className="relative mt-1 flex items-center">
                <UserIcon
                  className={`pointer-events-none absolute h-4 w-4 text-[#64748b] ${
                    isRTL ? 'right-3' : 'left-3'
                  }`}
                  aria-hidden="true"
                />
                <input
                  id="pda-emp-id"
                  type="text"
                  value={empInput}
                  onChange={(e) => onEmpChange(e.target.value)}
                  placeholder={t('employeeIdPlaceholder')}
                  dir="ltr"
                  autoComplete="username"
                  className={`min-h-[44px] w-full rounded-md border border-[#cbd5e1] bg-white py-2 font-mono text-sm text-[#0f172a] placeholder:font-sans placeholder:text-[#94a3b8] focus:border-[#1f68d8] focus:outline-none ${
                    isRTL ? 'pr-9 pl-3 text-right' : 'pl-9 pr-3'
                  }`}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="pda-pin"
                className="block text-xs font-bold text-[#1e293b]"
              >
                {t('pinLabel')}
              </label>
              <div className="relative mt-1 flex items-center">
                <Lock
                  className={`pointer-events-none absolute h-4 w-4 text-[#64748b] ${
                    isRTL ? 'right-3' : 'left-3'
                  }`}
                  aria-hidden="true"
                />
                <input
                  id="pda-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{4,6}"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => onPinChange(sanitizePinInput(e.target.value))}
                  placeholder={t('pinPlaceholder')}
                  dir="ltr"
                  autoComplete="current-password"
                  className={`min-h-[44px] w-full rounded-md border border-[#cbd5e1] bg-white py-2 font-mono text-sm tracking-widest text-[#0f172a] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#94a3b8] focus:border-[#1f68d8] focus:outline-none ${
                    isRTL ? 'pr-9 pl-10 text-right' : 'pl-9 pr-10'
                  }`}
                />
                <button
                  type="button"
                  onClick={onToggleShowPin}
                  className={`absolute rounded p-1.5 text-[#64748b] hover:text-[#0f172a] ${
                    isRTL ? 'left-2' : 'right-2'
                  }`}
                  aria-label={showPin ? t('hidePin') : t('showPin')}
                >
                  {showPin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="pda-round"
                className="block text-xs font-bold text-[#1e293b]"
              >
                {t('roundLabel')}
              </label>
              <div className="relative mt-1 flex items-center">
                <RefreshCw
                  className={`pointer-events-none absolute h-4 w-4 text-[#64748b] ${
                    isRTL ? 'right-3' : 'left-3'
                  }`}
                  aria-hidden="true"
                />
                <select
                  id="pda-round"
                  value={activeRound}
                  onChange={(e) => onRoundChange(e.target.value)}
                  className={`min-h-[44px] w-full rounded-md border border-[#cbd5e1] bg-white py-2 font-mono text-sm font-semibold text-[#0f172a] focus:border-[#1f68d8] focus:outline-none ${
                    isRTL ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                >
                  {ROUNDS.map((r) => {
                    const locked = lockedRounds.includes(r);
                    return (
                      <option key={r} value={r} disabled={locked}>
                        {r === 'R0' ? `R0 • ${t('fullCount')}` : r}
                        {locked ? ` (${t('locked')})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-[#dc2626]"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmittingLogin}
              className="pda-btn-primary mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 text-sm uppercase tracking-wide disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {isSubmittingLogin ? t('loading') : t('loginBtn')}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-1 flex-col px-5 py-6">
          <div className="rounded-xl border border-amber-300 bg-[#fffbeb] p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#92400e]">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#d97706]" aria-hidden="true" />
              <span>{t('configRequiredTitle')}</span>
            </div>
            <p className="mt-1.5 text-xs leading-5 text-[#78350f]">
              {t('configRequiredDesc')}
            </p>
          </div>

          {canBootstrapAdmin ? (
            <form
              onSubmit={handleBootstrapSubmit}
              className="mt-4 space-y-3 rounded-xl border border-[#d5dde7] bg-[#f8fafc] p-4"
            >
              <div>
                <h2 className="text-sm font-bold text-[#183457]">
                  {t('bootstrapTitle')}
                </h2>
                <p className="mt-0.5 text-[11px] leading-4 text-[#475569]">
                  {t('bootstrapDesc')}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1e293b]">
                  {t('employeeId')}
                </label>
                <input
                  type="text"
                  value={bootEmpId}
                  onChange={(e) => setBootEmpId(e.target.value)}
                  placeholder="ADMIN-01"
                  dir="ltr"
                  className="mt-1 min-h-[42px] w-full rounded-md border border-[#cbd5e1] bg-white px-3 font-mono text-sm focus:border-[#1f68d8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-[#1e293b]">
                    {t('pinLabel')}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]{4,6}"
                    maxLength={6}
                    value={bootPin}
                    onChange={(e) => setBootPin(sanitizePinInput(e.target.value))}
                    placeholder={t('pinPlaceholder')}
                    dir="ltr"
                    className="mt-1 min-h-[42px] w-full rounded-md border border-[#cbd5e1] bg-white px-3 font-mono text-sm tracking-widest focus:border-[#1f68d8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1e293b]">
                    {t('confirmPinLabel')}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]{4,6}"
                    maxLength={6}
                    value={bootConfirmPin}
                    onChange={(e) =>
                      setBootConfirmPin(sanitizePinInput(e.target.value))
                    }
                    placeholder={t('confirmPinPlaceholder')}
                    dir="ltr"
                    className="mt-1 min-h-[42px] w-full rounded-md border border-[#cbd5e1] bg-white px-3 font-mono text-sm tracking-widest focus:border-[#1f68d8] focus:outline-none"
                  />
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-[#dc2626]"
                >
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isBootstrapping}
                className="pda-btn-primary flex min-h-[46px] w-full items-center justify-center gap-2 text-xs uppercase tracking-wide disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {isBootstrapping ? t('creatingAdmin') : t('createFirstAdminBtn')}
              </button>
            </form>
          ) : (
            <div className="mt-4 rounded-xl border border-[#d5dde7] bg-[#f8fafc] p-4 text-center text-xs text-[#475569]">
              <p>{t('bootstrapNeedGoogle')}</p>
            </div>
          )}

          <button
            type="button"
            onClick={onGoToSettings}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#183457] hover:bg-[#eff6ff]"
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            {t('linkSheetBtn')}
          </button>
        </div>
      )}

      <footer
        dir="ltr"
        className="border-t border-[#d5dde7] bg-[#f8fafc] px-4 py-2 text-center font-mono text-[11px] text-[#475569]"
      >
        {t('device')}: {deviceId} • {mapping?.dataVersion || 'v1.2.0'}
      </footer>
    </div>
  );
}
