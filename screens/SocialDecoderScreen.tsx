
import React, { useState, useEffect, useRef } from 'react';
import { useAppContext } from '../context/AppContext';
import ScreenWrapper from '../components/ScreenWrapper';
import { SpeechButton } from '../components/SpeechButton';
import { MicButton } from '../components/MicButton';
import { useSpeech } from '../hooks/useSpeech';
import { useVoiceInput } from '../hooks/useVoiceInput';

// Ова ни кажува што ќе ни одговори Амиго
interface Insight {
  label: string;
  text: string;
  icon: string;
}

interface DecoderResult {
  insights: Insight[];
  victory: string;
  suggestedReplies?: string[];
}

const buildFullExplanationText = (result: DecoderResult): string => {
  const parts = result.insights
    .map((item) => [item.label, item.text].filter(Boolean).join('. '))
    .filter(Boolean);
  if (result.victory) {
    parts.push(result.victory);
  }
  return parts.join(' ');
};

const SocialDecoderScreen: React.FC = () => {
  const { language, userName, showToast, t, speechMode, completeStreakTask } = useAppContext();
  const { isSupported, speakingId, loadingId, speak, stop } = useSpeech(language, (msg) => showToast(msg || t('speech.error')));
  const [description, setDescription] = useState('');
  const [result, setResult] = useState<DecoderResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVoiceError = (code: string) => {
    if (code === 'permission') showToast(t('voice.permission_denied'));
    else if (code === 'empty') showToast(t('voice.empty'));
    else if (code === 'mic_error' || code === 'failed') showToast(t('voice.error'));
    else showToast(code || t('voice.error'));
  };

  const voice = useVoiceInput({
    language,
    onTranscript: (spokenText) => {
      setDescription((prev) => (prev.trim() ? `${prev.trim()} ${spokenText}` : spokenText));
      completeStreakTask('why');
    },
    onError: handleVoiceError,
  });

  const speechModeRef = useRef(speechMode);
  const speakRef = useRef(speak);
  useEffect(() => {
    speechModeRef.current = speechMode;
  }, [speechMode]);
  useEffect(() => {
    speakRef.current = speak;
  }, [speak]);

  // Оваа функција ја анализира ситуацијата што те збунила
  const decodeSocial = async () => {
    if (!description.trim() || isLoading) return;
    completeStreakTask('why');
    stop();
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const response = await fetch('/api/gemini/decode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description, userName, language }),
      });
      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed with status ${response.status}`);
      }
      const data = await response.json();
      const insights = Array.isArray(data.insights) ? data.insights : [];
      const victory = typeof data.victory === 'string' ? data.victory : '';
      const rawReplies = Array.isArray(data.suggestedReplies)
        ? data.suggestedReplies
        : Array.isArray(data.replies)
          ? data.replies
          : [];
      const suggestedReplies = rawReplies.filter((r: unknown): r is string => typeof r === 'string' && r.trim().length > 0);
      if (insights.length === 0 && !victory) {
        throw new Error('Empty analysis response.');
      }
      const nextResult: DecoderResult = { insights, victory, suggestedReplies };
      setResult(nextResult);
      if (speechModeRef.current && isSupported) {
        const fullText = buildFullExplanationText(nextResult);
        if (fullText) {
          speakRef.current('decoder-full', fullText);
        }
      }
    } catch (e) {
      console.error('SocialDecoder error:', e);
      const fallback = t('decoder.retry');
      const detail = e instanceof Error && e.message ? e.message : fallback;
      setErrorMsg(detail === 'Empty analysis response.' ? fallback : detail);
      showToast(fallback);
    }
    finally { setIsLoading(false); }
  };

  const handleBack = () => {
    stop();
    setResult(null);
  };

  const fullExplanationText = result ? buildFullExplanationText(result) : '';

  return (
    <ScreenWrapper title={t('decoder.title')}>
      <div className="space-y-6">
        {!result ? (
          <div className="space-y-6 animate-fadeIn">
            {/* Овде го пишуваш текстот за тоа што се случило */}
            <div className="relative">
              <textarea
                  className="w-full bg-slate-50 border-2 border-slate-100 p-6 pr-16 pb-14 text-xl font-bold outline-none focus:border-teal-400 rounded-3xl h-44 resize-none"
                  placeholder={t('decoder.placeholder')}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
              />
              <div className="absolute bottom-3.5 right-3.5">
                <MicButton
                  isSupported={voice.isSupported}
                  isRecording={voice.isRecording}
                  isTranscribing={voice.isTranscribing}
                  disabled={isLoading}
                  onClick={voice.toggleRecording}
                />
              </div>
            </div>
            <button 
                onClick={decodeSocial} 
                disabled={isLoading || !description.trim()} 
                className="w-full bg-slate-900 text-white font-black py-6 rounded-3xl shadow-lg active:scale-95 disabled:opacity-50 text-xl"
            >
                {isLoading ? t('decoder.analyzing') : t('decoder.analyze')}
            </button>
            {errorMsg && (
              <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-sm font-bold text-center">
                {errorMsg}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4 animate-fadeIn">
            {isSupported && fullExplanationText && (
              <div className="flex justify-end">
                <SpeechButton
                  id="decoder-full"
                  text={fullExplanationText}
                  speakingId={speakingId}
                  loadingId={loadingId}
                  isSupported={isSupported}
                  onToggle={speak}
                  variant="light"
                />
              </div>
            )}
            {/* Амиго ни ги покажува неговите совети */}
            {result.insights.map((item, i) => {
                const insightSpeechText = [item.label, item.text].filter(Boolean).join('. ');
                return (
                  <div key={i} className="p-5 bg-white rounded-3xl border border-slate-100 shadow-sm">
                      <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-3 min-w-0">
                              <span className="shrink-0">{item.icon}</span>
                              <h4 className="font-black text-[10px] uppercase text-slate-400 truncate">{item.label}</h4>
                          </div>
                          <SpeechButton
                            id={`decoder-insight-${i}`}
                            text={insightSpeechText}
                            speakingId={speakingId}
                            loadingId={loadingId}
                            isSupported={isSupported}
                            onToggle={speak}
                            variant="subtle"
                          />
                      </div>
                      <p className="font-bold text-slate-800 leading-relaxed whitespace-pre-wrap">{item.text}</p>
                  </div>
                );
            })}
            {result.victory && (
              <div className="p-6 bg-teal-500 text-white rounded-3xl font-black italic space-y-3">
                  <p className="leading-relaxed whitespace-pre-wrap">"{result.victory}"</p>
                  <div className="flex justify-end not-italic">
                    <SpeechButton
                      id="decoder-victory"
                      text={result.victory}
                      speakingId={speakingId}
                      loadingId={loadingId}
                      isSupported={isSupported}
                      onToggle={speak}
                      variant="dark"
                    />
                  </div>
              </div>
            )}
            {result.suggestedReplies && result.suggestedReplies.length > 0 && (
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 space-y-2.5">
                <h4 className="font-black text-[10px] uppercase text-slate-400 tracking-wider px-1">
                  {language === 'mk' ? 'Што можеш да кажеш следно' : 'What to say next'}
                </h4>
                {result.suggestedReplies.map((reply, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-100 shadow-sm">
                    <p className="font-bold text-sm text-slate-800 leading-snug">{reply}</p>
                    <SpeechButton
                      id={`decoder-reply-${idx}`}
                      text={reply}
                      speakingId={speakingId}
                      loadingId={loadingId}
                      isSupported={isSupported}
                      onToggle={speak}
                      variant="icon"
                    />
                  </div>
                ))}
              </div>
            )}
            <button onClick={handleBack} className="w-full text-slate-400 font-bold py-4 underline">
                {t('decoder.back')}
            </button>
          </div>
        )}
      </div>
    </ScreenWrapper>
  );
};

export default SocialDecoderScreen;
