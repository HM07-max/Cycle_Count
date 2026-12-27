import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';
import { Camera, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

interface BarcodeScannerModalProps {
  open: boolean;
  label: string;
  onScan: (value: string) => void;
  onClose: () => void;
}

export function BarcodeScannerModal({
  open,
  label,
  onScan,
  onClose,
}: BarcodeScannerModalProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const containerId = `barcode-reader-${reactId}`;
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let handledScan = false;
    let scanner: Html5Qrcode | null = null;
    setError(null);
    setStarting(true);

    const stopAndClear = (s: Html5Qrcode) => {
      const clearSafely = () => {
        try {
          s.clear();
        } catch {
          // Ignore clear errors after unmount.
        }
      };

      try {
        const state = s.getState();
        if (
          state === Html5QrcodeScannerState.SCANNING ||
          state === Html5QrcodeScannerState.PAUSED
        ) {
          s.stop().catch(() => {}).finally(clearSafely);
        } else {
          clearSafely();
        }
      } catch {
        // html5-qrcode throws synchronously if stop/getState runs when not scanning.
        clearSafely();
      }
    };

    const startScanner = async () => {
      try {
        if (cancelled) return;
        const instance = new Html5Qrcode(containerId);
        scanner = instance;
        await instance.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 260, height: 150 },
          },
          (decodedText) => {
            if (cancelled || handledScan) return;
            const cleaned = decodedText.trim();
            if (!cleaned) return;
            handledScan = true;
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(60);
              } catch {
                // Ignore vibration failure
              }
            }
            onScan(cleaned);
            onClose();
          },
          () => {
            // Frame read miss is expected during continuous scanning.
          }
        );
        if (cancelled) {
          stopAndClear(instance);
          return;
        }
        setStarting(false);
      } catch (err) {
        if (scanner) {
          stopAndClear(scanner);
        }
        if (!cancelled) {
          setStarting(false);
          setError(
            err instanceof Error
              ? `Camera error: ${err.message}`
              : 'Could not access the camera. Check browser permissions.'
          );
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      if (scanner) {
        stopAndClear(scanner);
        scanner = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, containerId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Scan ${label}`}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-[#d5dde7] bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[#183457] px-4 py-3 text-white">
          <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Scan {label}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-blue-100 hover:bg-white/10 hover:text-white"
            aria-label="Close camera"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="bg-black p-2">
          <div
            id={containerId}
            className="min-h-[260px] w-full overflow-hidden rounded-md bg-slate-950"
          />
        </div>

        <div className="px-4 py-3 text-center">
          {starting && !error && (
            <p className="text-xs text-[#475569]">Starting rear camera...</p>
          )}
          {!starting && !error && (
            <p className="text-xs text-[#475569]">
              Align the barcode or QR code inside the frame for automatic capture.
            </p>
          )}
          {error && (
            <p className="text-xs font-semibold text-[#dc2626]">{error}</p>
          )}
          <button
            type="button"
            onClick={onClose}
            className="mt-3 min-h-[42px] w-full rounded-md bg-[#94a3b8] px-4 text-xs font-bold uppercase tracking-wide text-white hover:bg-[#64748b]"
          >
            Close Camera
          </button>
        </div>
      </div>
    </div>
  );
}
