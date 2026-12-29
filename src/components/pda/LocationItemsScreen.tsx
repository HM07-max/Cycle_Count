import {
  AlertTriangle,
  Ban,
  Camera,
  Check,
  CheckCircle2,
  Plus,
  ScanBarcode,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import type { CountMode } from '../../types';
import { formatNumber } from '../../lib/crypto';
import { EmptyLocationDialog, ZeroItemDialog } from './PdaDialogs';
import { PdaHeaderBar, PdaStatusFooter } from './PdaHeaderBar';
import type {
  EmptyLocationStats,
  LocationItemCard,
  ZeroItemConfirmPayload,
} from './types';

const VIRTUAL_THRESHOLD = 60;
const VIRTUAL_ROW_HEIGHT = 114; // px slot (card ~104px + 10px gap)
const VIRTUAL_OVERSCAN = 6;
const VIRTUAL_VIEWPORT_HEIGHT = 460;

interface LocationItemsScreenProps {
  selectedLocation: string;
  activeUser: string;
  activeRound: string;
  mode: CountMode;
  isOnline: boolean;
  isRoundLocked: boolean;
  itemSearch: string;
  onItemSearchChange: (val: string) => void;
  onQuickBarcodeEnter: (raw: string) => void;
  items: LocationItemCard[];
  onVisibleRangeChange: (start: number, end: number) => void;
  onOpenItem: (item: LocationItemCard) => void;
  onRequestZeroItem: (item: LocationItemCard) => void;
  confirmZeroItem: ZeroItemConfirmPayload | null;
  onConfirmZeroItem: () => void;
  onCancelZeroItem: () => void;
  confirmEmptyLocation: boolean;
  onOpenEmptyLocation: () => void;
  emptyLocationStats: EmptyLocationStats;
  onConfirmEmptyLocation: () => void;
  onCancelEmptyLocation: () => void;
  onAddItemClick: () => void;
  onFinishLocation: () => void;
  onScanItem: () => void;
  onBack: () => void;
  toastBanner: ReactNode;
}

export function LocationItemsScreen({
  selectedLocation,
  activeUser,
  activeRound,
  mode,
  isOnline,
  isRoundLocked,
  itemSearch,
  onItemSearchChange,
  onQuickBarcodeEnter,
  items,
  onVisibleRangeChange,
  onOpenItem,
  onRequestZeroItem,
  confirmZeroItem,
  onConfirmZeroItem,
  onCancelZeroItem,
  confirmEmptyLocation,
  onOpenEmptyLocation,
  emptyLocationStats,
  onConfirmEmptyLocation,
  onCancelEmptyLocation,
  onAddItemClick,
  onFinishLocation,
  onScanItem,
  onBack,
  toastBanner,
}: LocationItemsScreenProps) {
  const { t } = useI18n();
  const isVirtualized = items.length > VIRTUAL_THRESHOLD;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const itemInputRef = useRef<HTMLInputElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(VIRTUAL_VIEWPORT_HEIGHT);

  // Auto-focus top item/barcode input for instant hardware scanner entry
  useEffect(() => {
    if (confirmZeroItem || confirmEmptyLocation) return;
    const focusNow = () => {
      itemInputRef.current?.focus();
    };
    const raf = window.requestAnimationFrame(focusNow);
    const timer = window.setTimeout(focusNow, 100);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [selectedLocation, confirmZeroItem, confirmEmptyLocation]);

  // Reset scroll position when location or search changes
  useEffect(() => {
    setScrollTop(0);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [selectedLocation, itemSearch]);

  // Measure actual scroll container height if mounted
  useEffect(() => {
    if (!isVirtualized) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateHeight = () => {
      if (el.clientHeight > 0) setContainerHeight(el.clientHeight);
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isVirtualized]);

  const { startIndex, endIndex } = useMemo(() => {
    if (!isVirtualized) {
      return { startIndex: 0, endIndex: items.length };
    }
    const rawStart = Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN;
    const visibleCount = Math.ceil(containerHeight / VIRTUAL_ROW_HEIGHT);
    const rawEnd =
      Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) + visibleCount + VIRTUAL_OVERSCAN;
    return {
      startIndex: Math.max(0, rawStart),
      endIndex: Math.min(items.length, Math.max(rawEnd, 20)),
    };
  }, [isVirtualized, scrollTop, containerHeight, items.length]);

  useEffect(() => {
    onVisibleRangeChange(startIndex, endIndex);
  }, [startIndex, endIndex, onVisibleRangeChange]);

  const visibleSlice = useMemo(
    () => items.slice(startIndex, endIndex),
    [items, startIndex, endIndex]
  );

  const renderItemCard = (item: LocationItemCard) => (
    <div className="pda-card flex h-full flex-col justify-between p-3">
      <button
        type="button"
        onClick={() => onOpenItem(item)}
        className="flex w-full items-start justify-between gap-2 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sm font-bold text-[#0f172a]" dir="ltr">
              Item {item.itemNumber}
            </span>
            {item.inventoryStatus &&
              item.inventoryStatus.toUpperCase() !== 'AVAILABLE' && (
                <span className="rounded bg-[#fee2e2] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#dc2626]">
                  {item.inventoryStatus}
                </span>
              )}
          </div>
          <div className="mt-0.5 truncate text-xs text-[#475569]" dir="auto">
            {item.productName ||
              `${selectedLocation} • ${item.batches.size || 1} batch(es)`}
          </div>
        </div>
        {item.counted ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#dcfce7] px-2 py-0.5 text-[11px] font-bold text-[#15803d]">
            <Check className="h-3 w-3" aria-hidden="true" />
            {t('counted')}
          </span>
        ) : (
          <span className="shrink-0 rounded bg-[#f1f5f9] px-2 py-0.5 text-[11px] font-semibold text-[#475569]">
            {t('notCounted')}
          </span>
        )}
      </button>

      {!item.counted && (
        <button
          type="button"
          disabled={isRoundLocked}
          onClick={() => onRequestZeroItem(item)}
          className="mt-2 flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-md border border-[#ef4444] bg-white text-xs font-bold text-[#dc2626] hover:bg-red-50 disabled:opacity-50"
        >
          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
          {t('zeroItem')}
        </button>
      )}
    </div>
  );

  const displayedEnd = Math.min(endIndex, items.length);
  const displayedStart = items.length === 0 ? 0 : startIndex + 1;

  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title={t('locationItems')}
        breadcrumb={selectedLocation}
        onBack={onBack}
        userCode={activeUser}
        roundBadge={`${activeRound} • ${mode}`}
        roundBadgeVariant="amber"
      />

      {toastBanner}

      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="pda-card p-3">
          <div className="text-[11px] font-semibold text-[#475569]">
            {t('scanItemPlaceholder')}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="relative flex flex-1 items-center">
              <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-[#64748b]" />
              <input
                ref={itemInputRef}
                type="text"
                value={itemSearch}
                onChange={(e) => onItemSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && itemSearch.trim()) {
                    e.preventDefault();
                    onQuickBarcodeEnter(itemSearch.trim());
                  }
                }}
                placeholder={t('scanItemPlaceholder')}
                enterKeyHint="search"
                dir="ltr"
                autoFocus
                className="min-w-0 flex-1 rounded-md border border-[#cbd5e1] bg-white pl-8 pr-2 font-mono text-xs text-[#0f172a] focus:border-[#1f68d8] focus:outline-none min-h-[40px]"
              />
            </div>
            <button
              type="button"
              onClick={onScanItem}
              className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-md border border-[#cbd5e1] bg-[#f8fafc] text-[#183457] hover:bg-[#eff6ff]"
              aria-label="Scan item barcode with camera"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="pda-card flex flex-col items-center p-6 text-center">
            <ScanBarcode className="h-9 w-9 text-[#94a3b8]" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-[#0f172a]">
              {t('noExpectedItems')}
            </p>
            <p className="mt-1 text-xs text-[#475569]">
              <span className="font-mono" dir="ltr">{selectedLocation}</span>
            </p>
          </div>
        ) : isVirtualized ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5 text-[11px] font-semibold text-[#475569]">
              <span className="font-mono tabular-nums">
                {formatNumber(items.length)} items (rows {formatNumber(displayedStart)}–
                {formatNumber(displayedEnd)})
              </span>
              <span className="text-[#1f68d8]">Virtualized scroll</span>
            </div>

            <div
              ref={scrollContainerRef}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              className="h-[58vh] min-h-[300px] max-h-[540px] overflow-y-auto rounded-lg pr-0.5"
              style={{ WebkitOverflowScrolling: 'touch' }}
              role="list"
              aria-label={`Items in ${selectedLocation}`}
            >
              <div
                className="relative w-full"
                style={{ height: `${items.length * VIRTUAL_ROW_HEIGHT}px` }}
              >
                {visibleSlice.map((item, offsetIdx) => {
                  const idx = startIndex + offsetIdx;
                  return (
                    <div
                      key={item.itemNumber}
                      role="listitem"
                      className="absolute inset-x-0 pb-2.5"
                      style={{
                        top: `${idx * VIRTUAL_ROW_HEIGHT}px`,
                        height: `${VIRTUAL_ROW_HEIGHT}px`,
                      }}
                    >
                      {renderItemCard(item)}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5 text-[11px] font-semibold text-[#475569]">
              <span className="font-mono tabular-nums">
                Showing {items.length} of {items.length} item(s)
              </span>
            </div>
            {items.map((item) => (
              <div key={item.itemNumber}>{renderItemCard(item)}</div>
            ))}
          </div>
        )}

        <div className="mt-auto space-y-2 pt-2">
          <button
            type="button"
            onClick={onFinishLocation}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-[#16a34a] text-xs font-bold uppercase tracking-wide text-white hover:bg-[#15803d]"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {t('finishLocation')}
          </button>
          <p className="text-center text-[10px] text-[#64748b]">
            {t('finishLocationHint')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isRoundLocked}
              onClick={onAddItemClick}
              className="pda-btn-primary flex min-h-[44px] w-full items-center justify-center gap-1.5 text-xs uppercase tracking-wide"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('addItem')}
            </button>
            <button
              type="button"
              disabled={isRoundLocked}
              onClick={onOpenEmptyLocation}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md bg-[#2d3b4e] text-xs font-bold uppercase tracking-wide text-white hover:bg-[#1e293b] disabled:opacity-50"
            >
              <AlertTriangle className="h-4 w-4 text-[#f5b82e]" aria-hidden="true" />
              {t('emptyLocation')}
            </button>
          </div>
        </div>
      </div>

      <PdaStatusFooter
        leftText={`${selectedLocation} • Blind Count Mode`}
        isOnline={isOnline}
      />

      <ZeroItemDialog
        payload={confirmZeroItem}
        selectedLocation={selectedLocation}
        activeRound={activeRound}
        onConfirm={onConfirmZeroItem}
        onCancel={onCancelZeroItem}
      />

      <EmptyLocationDialog
        open={confirmEmptyLocation}
        selectedLocation={selectedLocation}
        activeRound={activeRound}
        itemSearch={itemSearch}
        filteredCount={items.length}
        stats={emptyLocationStats}
        onConfirm={onConfirmEmptyLocation}
        onCancel={onCancelEmptyLocation}
      />
    </div>
  );
}
