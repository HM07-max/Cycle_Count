import { Download } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25'
            : 'pda-btn-primary flex min-h-[40px] w-full items-center justify-center gap-2 px-4 text-xs uppercase tracking-wide'
        }
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{compact ? 'Install' : 'Install App (Offline PDA)'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25'
              : 'flex min-h-[40px] w-full items-center justify-center gap-2 rounded-md border border-[#183457] bg-white px-4 text-xs font-bold uppercase tracking-wide text-[#183457] hover:bg-[#f8fafc]'
          }
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{compact ? 'Install' : 'Install on iPhone / iPad'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Install instructions for iOS"
          >
            <div className="w-full max-w-xs rounded-xl border border-[#d5dde7] bg-white p-5 text-center shadow-2xl">
              <h3 className="text-sm font-bold text-[#0f172a]">
                Install on iPhone / iPad
              </h3>
              <p className="mt-2 text-xs leading-5 text-[#475569]">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="pda-btn-primary mt-4 min-h-[40px] w-full text-xs uppercase"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
