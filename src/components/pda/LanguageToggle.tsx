import { Languages } from 'lucide-react';
import { useI18n } from '../../i18n';

interface LanguageToggleProps {
  variant?: 'header' | 'card';
}

export function LanguageToggle({ variant = 'header' }: LanguageToggleProps) {
  const { lang, setLang, toggleLang, t } = useI18n();

  if (variant === 'header') {
    return (
      <button
        type="button"
        onClick={toggleLang}
        aria-label={t('languageLabel')}
        className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-1 text-[11px] font-bold text-white transition-colors hover:bg-white/25"
      >
        <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
      </button>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="inline-flex items-center gap-2 text-xs font-bold text-[#183457]">
        <Languages className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
        <span>{t('languageLabel')}</span>
      </div>
      <div className="inline-flex overflow-hidden rounded-md border border-[#cbd5e1] bg-white">
        <button
          type="button"
          onClick={() => setLang('ar')}
          className={`min-h-[34px] px-3 text-xs font-bold transition-colors ${
            lang === 'ar'
              ? 'bg-[#183457] text-white'
              : 'text-[#475569] hover:bg-[#f8fafc]'
          }`}
        >
          العربية
        </button>
        <button
          type="button"
          onClick={() => setLang('en')}
          className={`min-h-[34px] px-3 text-xs font-bold transition-colors ${
            lang === 'en'
              ? 'bg-[#183457] text-white'
              : 'text-[#475569] hover:bg-[#f8fafc]'
          }`}
        >
          English
        </button>
      </div>
    </div>
  );
}
