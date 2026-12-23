import React from 'react';
import { useAppContext } from '../context/AppContext';

interface MicButtonProps {
  isSupported: boolean;
  isRecording: boolean;
  isTranscribing: boolean;
  disabled?: boolean;
  onClick: () => void;
  size?: 'sm' | 'md';
  className?: string;
}

export const MicButton: React.FC<MicButtonProps> = ({
  isSupported,
  isRecording,
  isTranscribing,
  disabled = false,
  onClick,
  size = 'md',
  className = '',
}) => {
  const { t } = useAppContext();

  if (!isSupported) return null;

  const sizeClasses = size === 'sm' ? 'w-10 h-10' : 'w-11 h-11';
  const iconSize = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';

  const label = isTranscribing
    ? t('voice.transcribing')
    : isRecording
      ? t('voice.stop')
      : t('voice.speak');

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || isTranscribing}
      aria-label={label}
      aria-pressed={isRecording}
      title={label}
      className={`relative inline-flex items-center justify-center ${sizeClasses} rounded-full shrink-0 transition-all duration-200 active:scale-90 disabled:opacity-50 ${
        isRecording
          ? 'bg-rose-500 text-white shadow-lg shadow-rose-200 hover:bg-rose-600'
          : isTranscribing
            ? 'bg-teal-50 text-teal-600 border border-teal-200'
            : 'bg-slate-100 text-slate-500 hover:bg-teal-50 hover:text-teal-600 border border-slate-200/80'
      } ${className}`}
    >
      {isRecording && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-rose-400 opacity-50 animate-ping"
        />
      )}
      {isTranscribing ? (
        <span
          aria-hidden="true"
          className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"
        />
      ) : isRecording ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
          className={`${iconSize} relative z-10`}
        >
          <rect x="7" y="7" width="10" height="10" rx="2" />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={iconSize}
        >
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0" />
          <path d="M12 18v3" />
          <path d="M9 21h6" />
        </svg>
      )}
    </button>
  );
};
