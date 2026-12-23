import React from 'react';
import { useAppContext } from '../context/AppContext';
import { isSpeechSynthesisSupported, stopAllSpeech } from '../hooks/useSpeech';

const SpeechModeToggle: React.FC = () => {
  const { speechMode, setSpeechMode, t } = useAppContext();

  if (!isSpeechSynthesisSupported()) {
    return null;
  }

  const handleToggle = () => {
    const next = !speechMode;
    setSpeechMode(next);
    if (!next) {
      stopAllSpeech();
    }
  };

  const statusText = speechMode ? t('speech.on') : t('speech.off');

  return (
    <button
      type="button"
      role="switch"
      aria-checked={speechMode}
      onClick={handleToggle}
      aria-label={`${t('speech.mode')}: ${statusText}`}
      className={`inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-full border text-[11px] font-bold transition-all duration-200 shrink-0 active:scale-95 ${
        speechMode
          ? 'bg-teal-50 border-teal-200 text-teal-800 shadow-sm shadow-teal-100/60'
          : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-700'
      }`}
    >
      <span aria-hidden="true" className="text-[11px] leading-none">
        {speechMode ? '🔊' : '🔇'}
      </span>
      <span className="tracking-tight whitespace-nowrap">
        {t('speech.mode')}: <span className={speechMode ? 'text-teal-700 font-black' : 'text-slate-400 font-black'}>{statusText}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors duration-200 ${
          speechMode ? 'bg-teal-500' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
            speechMode ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
};

export default SpeechModeToggle;
