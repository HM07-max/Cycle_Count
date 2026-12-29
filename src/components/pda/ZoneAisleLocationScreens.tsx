import {
  ArrowRight,
  Camera,
  ChevronRight,
  Database,
  Lock,
  MapPin,
  ScanBarcode,
  Search,
} from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import type { SpreadsheetMapping, ZoneRouteRule } from '../../types';
import { formatNumber, normalizeKeyPart } from '../../lib/crypto';
import { AisleRackIcon, MiniRackIcon, ZoneIconByName } from '../WarehouseIcons';
import { PdaHeaderBar, PdaStatusFooter } from './PdaHeaderBar';
import type { AisleSummaryCard, ZoneSummaryCard } from './types';

function formatAisleRange(aisles: Set<string>): string {
  const list = Array.from(aisles).sort();
  if (list.length === 0) return 'No Aisles (Floor Area)';
  if (list.length === 1) return `Aisle ${list[0]}`;
  return `Aisles ${list[0]}–${list[list.length - 1]}`;
}

interface SelectZoneScreenProps {
  mapping: SpreadsheetMapping | null;
  activeUser: string;
  activeRound: string;
  syncedCount: number;
  pendingCount: number;
  rejectedCount: number;
  isOnline: boolean;
  zoneSearch: string;
  onZoneSearchChange: (val: string) => void;
  zoneSummaries: ZoneSummaryCard[];
  filteredZones: ZoneSummaryCard[];
  onSelectZone: (zoneName: string) => void;
  onLocationTap: (loc: string) => void;
  onDirectCount: (loc: string) => void;
  onScanLocation: () => void;
  onGoToSettings: () => void;
  isAdmin?: boolean;
  onGoToQueue: () => void;
  onBack: () => void;
  toastBanner: ReactNode;
}

export function SelectZoneScreen({
  mapping,
  activeUser,
  activeRound,
  syncedCount,
  pendingCount,
  rejectedCount,
  isOnline,
  zoneSearch,
  onZoneSearchChange,
  zoneSummaries,
  filteredZones,
  onSelectZone,
  onLocationTap,
  onDirectCount,
  onScanLocation,
  onGoToSettings,
  isAdmin = false,
  onGoToQueue,
  onBack,
  toastBanner,
}: SelectZoneScreenProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title={t('selectZone')}
        onBack={onBack}
        userCode={activeUser}
        roundBadge={activeRound}
        roundBadgeVariant="outlined"
        showLanguageToggle
        showTelemetryStrip
        syncedCount={syncedCount}
        pendingCount={pendingCount}
        rejectedCount={rejectedCount}
      />

      {toastBanner}

      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="pda-card flex items-center gap-2 px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[#64748b]" aria-hidden="true" />
          <input
            type="text"
            value={zoneSearch}
            onChange={(e) => onZoneSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && zoneSearch.trim()) {
                e.preventDefault();
                const q = zoneSearch.trim().toLowerCase();
                const exactZone = zoneSummaries.find(
                  (z) => z.zone.toLowerCase() === q
                );
                if (exactZone) {
                  onSelectZone(exactZone.zone);
                } else if (filteredZones.length === 1) {
                  onSelectZone(filteredZones[0].zone);
                } else if (filteredZones.length === 0) {
                  onLocationTap(zoneSearch.trim());
                }
              }
            }}
            placeholder={t('searchZonePlaceholder')}
            dir="auto"
            className="min-w-0 flex-1 bg-transparent text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none"
          />
          <button
            type="button"
            onClick={onScanLocation}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#cbd5e1] bg-[#f8fafc] text-[#183457] hover:bg-[#eff6ff]"
            aria-label="Scan location barcode"
          >
            <Camera className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            const target = zoneSearch.trim();
            if (target) {
              onLocationTap(target);
            } else {
              onScanLocation();
            }
          }}
          className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-md border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#183457] hover:bg-[#eff6ff]"
        >
          <ScanBarcode className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
          {zoneSearch.trim()
            ? `${normalizeKeyPart(zoneSearch)}`
            : t('openAnyLocation')}
        </button>

        {filteredZones.length === 0 ? (
          <div className="pda-card flex flex-col items-center p-6 text-center">
            <ZoneIconByName zoneName="Zone 01" className="h-14 w-14 opacity-80" />
            <h2 className="mt-3 text-sm font-bold text-[#0f172a]">
              {mapping ? 'No Zones Loaded in Sheet' : 'No Google Sheet Connected'}
            </h2>
            <p className="mt-1 max-w-[280px] text-xs leading-5 text-[#475569]">
              {isAdmin
                ? 'Connect a spreadsheet with a ZONE tab (or create the isolated 4-tab QA sheet) to browse zones, aisles, and bins — or scan a location directly below.'
                : t('openAnyLocation')}
            </p>

            <div className="mt-4 w-full space-y-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={onGoToSettings}
                  className="pda-btn-primary flex min-h-[44px] w-full items-center justify-center gap-2 text-xs uppercase tracking-wide"
                >
                  <Database className="h-4 w-4" aria-hidden="true" />
                  {t('linkSheetBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onDirectCount(normalizeKeyPart(zoneSearch || 'TEST-LOC-01'))
                }
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-[#cbd5e1] bg-white text-xs font-bold uppercase text-[#183457] hover:bg-[#f8fafc]"
              >
                <ScanBarcode className="h-4 w-4" aria-hidden="true" />
                Direct Count (
                {zoneSearch.trim() ? normalizeKeyPart(zoneSearch) : 'TEST-LOC-01'})
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredZones.map((z, idx) => (
              <button
                key={z.zone}
                type="button"
                onClick={() => onSelectZone(z.zone)}
                className="pda-card flex w-full items-center gap-3.5 px-3.5 py-3 text-left transition-colors hover:border-[#1f68d8] hover:bg-[#f8fbff] active:scale-[0.99]"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center">
                  <ZoneIconByName zoneName={z.zone} className="h-12 w-12" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-base font-bold text-[#0f172a]" dir="auto">
                      {z.zone}
                    </span>
                    {idx === 0 && (
                      <span className="rounded bg-[#dcfce7] px-2 py-0.5 text-[11px] font-bold text-[#15803d]">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-medium text-[#475569]">
                    {formatAisleRange(z.aisles)}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#64748b] tabular-nums">
                    {formatNumber(z.count)} {z.count === 1 ? 'Location' : 'Locations'}
                  </div>
                </div>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-[#94a3b8]"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        )}

        {pendingCount > 0 && (
          <button
            type="button"
            onClick={onGoToQueue}
            className="mt-auto flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-amber-300 bg-[#fef3c7] px-3 text-xs font-bold text-[#92400e]"
          >
            <span>{t('pendingSyncBanner', { count: pendingCount })}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <PdaStatusFooter
        leftText={`${mapping?.spreadsheetName || 'Local Mode'} • ${zoneSummaries.length} Zones`}
        isOnline={isOnline}
      />
    </div>
  );
}

interface SelectAisleScreenProps {
  selectedZone: string;
  activeUser: string;
  activeRound: string;
  isOnline: boolean;
  aisleSearch: string;
  onAisleSearchChange: (val: string) => void;
  aisleSummaries: AisleSummaryCard[];
  filteredAisles: AisleSummaryCard[];
  onSelectAisle: (aisle: string) => void;
  onScanAisle: () => void;
  onBack: () => void;
}

export function SelectAisleScreen({
  selectedZone,
  activeUser,
  activeRound,
  isOnline,
  aisleSearch,
  onAisleSearchChange,
  aisleSummaries,
  filteredAisles,
  onSelectAisle,
  onScanAisle,
  onBack,
}: SelectAisleScreenProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title={t('selectAisle')}
        breadcrumb={`${selectedZone} >`}
        onBack={onBack}
        userCode={activeUser}
        roundBadge={activeRound}
        roundBadgeVariant="outlined"
        showLanguageToggle
      />

      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="pda-card flex items-center gap-2 px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[#64748b]" aria-hidden="true" />
          <input
            type="text"
            value={aisleSearch}
            onChange={(e) => onAisleSearchChange(e.target.value)}
            placeholder={t('searchAislePlaceholder')}
            className="min-w-0 flex-1 bg-transparent text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none"
          />
          <button
            type="button"
            onClick={onScanAisle}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#cbd5e1] bg-[#f8fafc] text-[#183457]"
            aria-label="Scan aisle"
          >
            <Camera className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {filteredAisles.map((a) => (
            <button
              key={a.aisle}
              type="button"
              onClick={() => onSelectAisle(a.aisle)}
              className="pda-card flex flex-col items-center justify-center gap-1.5 px-3 py-4 text-center transition-colors hover:border-[#1f68d8] hover:bg-[#f8fbff] active:scale-[0.98]"
            >
              <AisleRackIcon className="h-11 w-14" />
              <span className="text-sm font-bold text-[#0f172a]">
                {a.aisle === 'FLOOR' ? 'Floor Area' : `Aisle ${a.aisle}`}
              </span>
              <span className="font-mono text-[11px] text-[#64748b] tabular-nums">
                {formatNumber(a.count)} {a.count === 1 ? 'Location' : 'Locations'}
              </span>
            </button>
          ))}
        </div>
      </div>

      <PdaStatusFooter
        leftText={`${selectedZone} • ${filteredAisles.length} of ${aisleSummaries.length} Aisles`}
        isOnline={isOnline}
      />
    </div>
  );
}

interface SelectLocationScreenProps {
  selectedZone: string;
  selectedAisle: string;
  activeUser: string;
  isAdmin: boolean;
  isOnline: boolean;
  locationSearch: string;
  onLocationSearchChange: (val: string) => void;
  locationRows: ZoneRouteRule[];
  totalLocationCount: number;
  countedLocationsSet: Set<string>;
  locationsWithStockSet: Set<string>;
  alreadyCountedLoc: string | null;
  onLocationTap: (loc: string) => void;
  onLoadMore: () => void;
  onScanLocation: () => void;
  onBack: () => void;
  toastBanner: ReactNode;
}

export function SelectLocationScreen({
  selectedZone,
  selectedAisle,
  activeUser,
  isAdmin,
  isOnline,
  locationSearch,
  onLocationSearchChange,
  locationRows,
  totalLocationCount,
  countedLocationsSet,
  locationsWithStockSet,
  alreadyCountedLoc,
  onLocationTap,
  onLoadMore,
  onScanLocation,
  onBack,
  toastBanner,
}: SelectLocationScreenProps) {
  const { t } = useI18n();
  const locationInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-focus top search/scan input when entering screen or after dismissing lock dialog
  useEffect(() => {
    if (alreadyCountedLoc) return;
    const focusNow = () => {
      locationInputRef.current?.focus();
    };
    const raf = window.requestAnimationFrame(focusNow);
    const timer = window.setTimeout(focusNow, 100);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [selectedZone, selectedAisle, alreadyCountedLoc]);

  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title={t('selectLocation')}
        breadcrumb={`${selectedZone} > ${selectedAisle === 'FLOOR' ? 'Floor' : `Aisle ${selectedAisle}`}`}
        onBack={onBack}
        userCode={activeUser}
        showLanguageToggle
      />

      {toastBanner}

      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="pda-card flex items-center gap-2 px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[#64748b]" aria-hidden="true" />
          <input
            ref={locationInputRef}
            type="text"
            value={locationSearch}
            onChange={(e) => onLocationSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && locationSearch.trim()) {
                e.preventDefault();
                const raw = locationSearch.trim();
                const norm = normalizeKeyPart(raw);
                const exact = locationRows.find(
                  (r) => normalizeKeyPart(r.location) === norm
                );
                if (exact) {
                  onLocationTap(exact.location);
                } else if (locationRows.length === 1 && !countedLocationsSet.has(norm)) {
                  onLocationTap(locationRows[0].location);
                } else {
                  onLocationTap(raw);
                }
              }
            }}
            placeholder={t('searchLocationPlaceholder')}
            enterKeyHint="search"
            dir="ltr"
            autoFocus
            className="min-w-0 flex-1 bg-transparent font-mono text-sm text-[#0f172a] placeholder:font-sans placeholder:text-[#94a3b8] focus:outline-none"
          />
          <button
            type="button"
            onClick={onScanLocation}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#cbd5e1] bg-[#f8fafc] text-[#183457]"
            aria-label="Scan location barcode"
          >
            <Camera className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between px-0.5 text-[11px] font-semibold text-[#475569]">
          <span className="font-mono tabular-nums">
            Showing {locationRows.length} of {totalLocationCount} locations
          </span>
          {locationRows.length < totalLocationCount && (
            <span className="text-[#1f68d8]">More available</span>
          )}
        </div>

        <div className="space-y-2">
          {!isAdmin && locationRows.length === 0 && !locationSearch.trim() && (
            <div className="pda-card flex flex-col items-center p-6 text-center">
              <Lock className="h-8 w-8 text-[#16a34a]" aria-hidden="true" />
              <p className="mt-2 text-xs font-bold text-[#0f172a]">
                {t('allLocationsCountedMsg')}
              </p>
            </div>
          )}
          {locationRows.map((loc) => {
            const normLoc = normalizeKeyPart(loc.location);
            const isCounted = countedLocationsSet.has(normLoc);
            const hasStock = locationsWithStockSet.has(normLoc);
            const status: 'counted' | 'open' | 'empty' = isCounted
              ? 'counted'
              : hasStock
              ? 'open'
              : 'empty';

            return (
              <button
                key={normLoc}
                type="button"
                onClick={() => onLocationTap(normLoc)}
                className="pda-card flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition-colors hover:border-[#1f68d8] hover:bg-[#f8fbff] active:scale-[0.99]"
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="font-mono text-base font-bold text-[#0f172a]"
                    dir="ltr"
                  >
                    {normLoc}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#475569]">
                    {[
                      loc.aisle ? `Aisle ${loc.aisle}` : '',
                      loc.rack ? `Rack ${loc.rack}` : '',
                      loc.level ? `Level ${loc.level}` : '',
                      loc.bin ? `Bin ${loc.bin}` : '',
                    ]
                      .filter(Boolean)
                      .join(' • ') || loc.zone}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[#64748b]">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <MiniRackIcon className="h-3.5 w-3.5" />
                    </div>
                    {status === 'counted' && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#16a34a] px-2 py-0.5 text-[10px] font-bold text-white">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        Counted Locked
                      </span>
                    )}
                    {status === 'open' && (
                      <span className="inline-flex items-center rounded bg-[#1f68d8] px-2.5 py-0.5 text-[10px] font-bold text-white">
                        Open
                      </span>
                    )}
                    {status === 'empty' && (
                      <span className="inline-flex items-center rounded bg-[#94a3b8] px-2 py-0.5 text-[10px] font-bold text-white">
                        Empty in System
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-[#94a3b8]"
                  aria-hidden="true"
                />
              </button>
            );
          })}

          {locationRows.length < totalLocationCount && (
            <button
              type="button"
              onClick={onLoadMore}
              className="flex min-h-[42px] w-full items-center justify-center rounded-md border border-[#183457] bg-white text-xs font-bold uppercase tracking-wide text-[#183457] hover:bg-[#eff6ff]"
            >
              Load More Locations ({locationRows.length} of {totalLocationCount})
            </button>
          )}
        </div>
      </div>

      <PdaStatusFooter
        leftText={`${selectedZone} > ${selectedAisle === 'FLOOR' ? 'Floor' : `Aisle ${selectedAisle}`} • ${locationRows.length}/${totalLocationCount}`}
        isOnline={isOnline}
      />
    </div>
  );
}
