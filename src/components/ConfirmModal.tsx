import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import type { ConfirmDialogState } from '../types';

interface ConfirmModalProps {
  state: ConfirmDialogState | null;
  onClose: () => void;
}

/**
 * Confirmation dialog styled after the uploaded Screenshot 4 warning modal:
 * centered amber triangle icon, bold title, concise body, stacked full-width
 * royal-blue Confirm button & slate-gray Cancel button.
 */
export function ConfirmModal({ state, onClose }: ConfirmModalProps) {
  const [submitting, setSubmitting] = useState(false);

  if (!state || !state.open) return null;

  const isDanger = state.variant === 'danger';

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await state.onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-[340px] rounded-xl border border-[#d5dde7] bg-white p-6 text-center shadow-2xl">
        <div
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
            isDanger ? 'bg-red-100 text-[#dc2626]' : 'bg-amber-100 text-[#d97706]'
          }`}
        >
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        </div>

        <h2
          id="confirm-modal-title"
          className="mt-3 text-base font-bold text-[#0f172a]"
        >
          {state.title}
        </h2>

        <p
          dir="auto"
          className="mt-2 text-xs leading-relaxed text-[#475569]"
        >
          {state.description}
        </p>

        {state.details && state.details.length > 0 && (
          <ul
            dir="auto"
            className="mt-3 space-y-1 rounded-md border border-[#e2e8f0] bg-[#f8fafc] p-2.5 text-left font-mono text-[11px] text-[#334155]"
          >
            {state.details.map((item, idx) => (
              <li key={idx} className="leading-relaxed break-all">
                {item}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className={`min-h-[44px] w-full rounded-md px-4 text-xs font-bold uppercase tracking-wide text-white transition-colors disabled:opacity-60 ${
              isDanger
                ? 'bg-[#dc2626] hover:bg-[#b91c1c]'
                : 'bg-[#1f68d8] hover:bg-[#1954b0]'
            }`}
          >
            {submitting ? 'PROCESSING...' : state.confirmLabel}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[42px] w-full rounded-md bg-[#94a3b8] px-4 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-[#64748b] disabled:opacity-50"
          >
            {state.cancelLabel ?? 'NO - CANCEL'}
          </button>
        </div>
      </div>
    </div>
  );
}
