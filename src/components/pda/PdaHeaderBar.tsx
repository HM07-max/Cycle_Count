import { ArrowLeft, Wifi, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { LanguageToggle } from './LanguageToggle';

interface PdaHeaderBarProps {
  title: string;
  breadcrumb?: string;
  onBack?: () => void;
  userCode?: string | null;
  roundBadge?: string;
  roundBadgeVariant?: 'amber' | 'outlined' | 'blue';
  rightSlot?: ReactNode;
  showLanguageToggle?: boolean;
  showTelemetryStrip?: boolean;
  syncedCount?: number;
  pendingCount?: number;
  rejectedCount?: number;
}

export function PdaHeaderBar({
  title,
  breadcrumb,
  onBack,
  userCode,
  roundBadge,
  roundBadgeVariant = 'amber',
  rightSlot,
  showLanguageToggle = false,
  showTelemetryStrip = false,
  syncedCount = 0,
  pendingCount = 0,
  rejectedCount = 0,
}: PdaHeaderBarProps) {
  const { t, isRTL } = useI18n();

  return (
    <div className="shrink-0">
      {showTelemetryStrip && (
        <div className="flex items-center justify-center gap-3 bg-[#10243e] px-3 py-1 text-[11px] font-semibold tabular-nums text-white">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22c55e]" aria-hidden="true" />
            {t('synced')}: {syncedCount}
          </span>
          <span className="text-white/30" aria-hidden="true">|</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#f5b82e]" aria-hidden="true" />
            {t('pending')}: {pendingCount}
          </span>
          {rejectedCount > 0 && (
            <>
              <span className="text-white/30" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1.5 text-red-200">
                <span className="h-2 w-2 rounded-full bg-[#ef4444]" aria-hidden="true" />
                {t('rejected')}: {rejectedCount}
              </span>
            </>
          )}
        </div>
      )}

      <header className="flex min-h-[58px] items-center justify-between gap-2 bg-[#183457] px-3.5 py-2 text-white">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10 active:bg-white/20"
              aria-label={t('back')}
            >
              <ArrowLeft
                className={`h-5 w-5 ${isRTL ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}
          <div className="min-w-0">
            {breadcrumb && (
              <div
                className="truncate text-[11px] font-medium leading-tight text-blue-100/80"
                dir="auto"
              >
                {breadcrumb}
              </div>
            )}
            <h1 className="truncate text-[15px] font-bold uppercase tracking-wide leading-tight">
              {title}
            </h1>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {rightSlot}
          {showLanguageToggle && <LanguageToggle variant="header" />}
          {roundBadge && (
            <span
              dir="ltr"
              className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold whitespace-nowrap ${
                roundBadgeVariant === 'amber'
                  ? 'bg-[#f5b82e] text-[#183457]'
                  : roundBadgeVariant === 'blue'
                  ? 'bg-[#2563eb] text-white'
                  : 'border border-white/40 bg-white/10 text-white'
              }`}
            >
              {roundBadge}
            </span>
          )}
          {userCode && (
            <span
              className="rounded bg-[#2c598f] px-2 py-0.5 font-mono text-[11px] font-semibold text-white whitespace-nowrap"
              dir="ltr"
            >
              {t('userLabel')}: {userCode}
            </span>
          )}
        </div>
      </header>
    </div>
  );
}

interface PdaStatusFooterProps {
  leftText: string;
  isOnline: boolean;
}

export function PdaStatusFooter({ leftText, isOnline }: PdaStatusFooterProps) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-1.5 border-t border-[#d5dde7] bg-[#f8fafc] px-3 py-1.5 text-[11px] font-medium text-[#475569]">
      <span className="truncate font-mono" dir="auto">
        {leftText}
      </span>
      <span aria-hidden="true">•</span>
      <span
        className={`inline-flex shrink-0 items-center gap-1 font-semibold ${
          isOnline ? 'text-[#15803d]' : 'text-[#b45309]'
        }`}
      >
        {isOnline ? (
          <Wifi className="h-3 w-3" aria-hidden="true" />
        ) : (
          <WifiOff className="h-3 w-3" aria-hidden="true" />
        )}
        {isOnline ? t('connected') : t('offline')}
      </span>
    </div>
  );
}
