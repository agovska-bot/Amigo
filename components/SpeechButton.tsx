import React from 'react';
import { useAppContext } from '../context/AppContext';

interface SpeechButtonProps {
  id: string;
  text: string;
  speakingId: string | null;
  loadingId?: string | null;
  isSupported: boolean;
  onToggle: (id: string, text: string) => void;
  variant?: 'light' | 'dark' | 'subtle' | 'icon';
  className?: string;
}

export const SpeechButton: React.FC<SpeechButtonProps> = ({
  id,
  text,
  speakingId,
  loadingId = null,
  isSupported,
  onToggle,
  variant = 'light',
  className = '',
}) => {
  const { t } = useAppContext();

  if (!isSupported || !text || !text.trim()) {
    return null;
  }

  const isLoading = loadingId === id;
  const isPlaying = speakingId === id;
  const label = isPlaying ? t('speech.stop') : isLoading ? t('speech.loading') : t('speech.listen');

  const variantClasses: Record<NonNullable<SpeechButtonProps['variant']>, string> = {
    light: isPlaying
      ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
      : 'bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100',
    dark: isPlaying
      ? 'bg-rose-500/90 text-white border border-rose-300/60 hover:bg-rose-500'
      : 'bg-white/20 text-white border border-white/30 hover:bg-white/30',
    subtle: isPlaying
      ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-teal-700',
    icon: isPlaying
      ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
      : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-teal-50 hover:text-teal-700 hover:border-teal-200',
  };

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={() => onToggle(id, text)}
        aria-label={label}
        aria-pressed={isPlaying || isLoading}
        title={label}
        className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-xs font-semibold transition-all duration-150 shrink-0 active:scale-95 ${variantClasses.icon} ${className}`}
      >
        {isLoading ? (
          <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" aria-hidden="true" />
        ) : (
          <span aria-hidden="true">{isPlaying ? '⏹' : '🔊'}</span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onToggle(id, text)}
      aria-label={label}
      aria-pressed={isPlaying || isLoading}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all duration-150 shrink-0 active:scale-95 ${variantClasses[variant]} ${className}`}
    >
      {isLoading ? (
        <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" aria-hidden="true" />
      ) : (
        <span aria-hidden="true" className="text-[11px] leading-none">
          {isPlaying ? '⏹' : '🔊'}
        </span>
      )}
      <span>{label}</span>
    </button>
  );
};
