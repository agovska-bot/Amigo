
import React, { useState, useEffect, useCallback } from 'react';
import { useAppContext } from '../context/AppContext';
import ScreenWrapper from '../components/ScreenWrapper';
import { SpeechButton } from '../components/SpeechButton';
import { useSpeech } from '../hooks/useSpeech';

const CALIB_GLOW_STYLES = `
  .glow-calib {
    background-size: 200% 200%;
    animation: calibGlow 2.4s ease-in-out infinite, calibShift 3.6s ease infinite;
  }
  .glow-calib::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, transparent 25%, rgba(255, 255, 255, 0.5) 50%, transparent 75%);
    transform: translateX(-100%);
    animation: calibShine 2.8s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes calibGlow {
    0%, 100% {
      box-shadow: 0 0 12px rgba(249, 115, 22, 0.45), 0 0 24px rgba(250, 204, 21, 0.35);
    }
    50% {
      box-shadow: 0 0 22px rgba(249, 115, 22, 0.8), 0 0 38px rgba(250, 204, 21, 0.7);
    }
  }
  @keyframes calibShift {
    0%, 100% { background-position: 0% 50%; }
    50% { background-position: 100% 50%; }
  }
  @keyframes calibShine {
    0% { transform: translateX(-120%); }
    60%, 100% { transform: translateX(120%); }
  }
`;

const CalmZoneScreen: React.FC = () => {
  const { ageGroup, language, t, showToast, completeStreakTask } = useAppContext();
  const { isSupported, speakingId, loadingId, speak, stop } = useSpeech(language, (msg) => showToast(msg || t('speech.error')));
  const [task, setTask] = useState<string>('');
  const [deepCalibThought, setDeepCalibThought] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [mode, setMode] = useState<'menu' | 'breathe' | 'grounding'>('menu');

  const getNewTask = useCallback(async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
        const response = await fetch('/api/gemini/calm/task', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ageGroup, language }),
        });

        if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            throw new Error(errBody.error || `Request failed with status ${response.status}`);
        }

        const data = await response.json();
        if (data.thought) {
            setTask(data.thought);
        } else {
            throw new Error("Invalid response format");
        }
    } catch (e) { 
        console.error("AI Error (CalmTask):", e);
        // Diversified fallbacks so it doesn't look like a static error
        const fallbacks = language === 'mk' 
            ? [
                "Земи длабок здив и почувствувај го мирот.",
                "Твојот здив е твоето сидро.",
                "Тука си, безбеден си и сè ќе биде во ред.",
                "Замисли си сино небо без ниту еден облак."
              ]
            : [
                "Take a deep breath and feel the peace.",
                "Your breath is your anchor.",
                "You are here, you are safe, and you are doing great.",
                "Imagine a clear blue sky without a single cloud."
              ];
        setTask(fallbacks[Math.floor(Math.random() * fallbacks.length)]);
    } finally { 
        setIsLoading(false); 
    }
  }, [ageGroup, language, isLoading]);

  const getNewDeepCalib = useCallback(async () => {
    setDeepCalibThought('');
    try {
        const response = await fetch('/api/gemini/calm/deep', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ageGroup, language }),
        });

        if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            throw new Error(errBody.error || `Request failed with status ${response.status}`);
        }

        const data = await response.json();
        setDeepCalibThought(data.exercise || (language === 'mk' 
          ? "Замисли како секоја мисла е само лист што плови по тивка река..." 
          : "Imagine every thought is just a leaf floating down a quiet river..."));
    } catch (e) {
        console.error("AI Error (DeepCalib):", e);
        const fallbacks = language === 'mk'
          ? ["Замисли како седиш на топол песок покрај морето.", "Фокусирај се на бавното движење на твојот здив."]
          : ["Imagine sitting on warm sand by the sea.", "Focus on the slow rhythm of your breath."];
        setDeepCalibThought(fallbacks[Math.floor(Math.random() * fallbacks.length)]);
    }
  }, [ageGroup, language]);

  useEffect(() => {
    // Only fetch if we don't have a task yet or when explicitly returning to menu
    if (mode === 'menu' && !task) getNewTask();
    if (mode === 'breathe') {
      completeStreakTask('calm');
      if (!deepCalibThought) getNewDeepCalib();
    }
    if (mode === 'grounding') {
      completeStreakTask('calm');
    }
  }, [mode, getNewTask, getNewDeepCalib, task, deepCalibThought, completeStreakTask]);

  if (mode === 'breathe') {
      return (
          <ScreenWrapper title={t('chill.calibration_label')}>
              <div className="flex flex-col items-center w-full text-center space-y-8 py-4 pb-6">
                  <div className="space-y-6 w-full animate-fadeIn">
                      <div className="text-5xl">🧘</div>
                      <h2 className="text-2xl font-black text-slate-800 px-4">
                        {language === 'mk' ? "Фокусирај се на ритамот на твоите мисли" : "Focus on the rhythm of your thoughts"}
                      </h2>
                      <div className="p-6 sm:p-8 bg-teal-50 rounded-[2rem] border-2 border-teal-100 italic font-bold text-teal-900 leading-relaxed min-h-[160px] flex flex-col items-center justify-center gap-4">
                        {deepCalibThought ? (
                          <>
                            <div className="w-full max-h-[260px] overflow-y-auto overscroll-contain px-2">
                              <p className="whitespace-pre-wrap">{deepCalibThought}</p>
                            </div>
                            <div className="not-italic shrink-0">
                              <SpeechButton
                                id="calm-deep"
                                text={deepCalibThought}
                                speakingId={speakingId}
                                loadingId={loadingId}
                                isSupported={isSupported}
                                onToggle={speak}
                                variant="light"
                              />
                            </div>
                          </>
                        ) : (
                           <div className="flex gap-1">
                             <div className="w-2 h-2 bg-teal-400 rounded-full animate-bounce"></div>
                             <div className="w-2 h-2 bg-teal-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                             <div className="w-2 h-2 bg-teal-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                           </div>
                        )}
                      </div>
                  </div>
                  <div className="flex flex-col gap-4 w-full px-4 shrink-0">
                    <button 
                      onClick={() => { stop(); getNewDeepCalib(); }} 
                      className="w-full bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-400 text-white py-4 rounded-3xl font-black uppercase tracking-widest text-xs border border-yellow-200/80 active:scale-95 transition-transform glow-calib relative overflow-hidden"
                    >
                        <span className="relative z-10 drop-shadow-sm">{t('chill.request_new')}</span>
                    </button>
                    <button 
                      onClick={() => { stop(); setMode('menu'); }} 
                      className="w-full bg-slate-900 text-white py-4 rounded-3xl font-black uppercase tracking-widest text-xs shadow-xl active:scale-95 transition-transform"
                    >
                        {t('chill.done')}
                    </button>
                  </div>
              </div>
              <style>{CALIB_GLOW_STYLES}</style>
          </ScreenWrapper>
      );
  }

  if (mode === 'grounding') {
    return (
        <ScreenWrapper title={t('chill.calibration_label')}>
            <div className="flex flex-col items-start w-full space-y-6 py-4 pb-6">
                <div className="bg-orange-50 p-4 rounded-2xl border border-orange-100 w-full mb-2">
                  <p className="text-xs font-black text-orange-600 uppercase tracking-widest mb-1">{t('chill.grounding_technique')}</p>
                  <p className="text-[10px] font-bold text-orange-800 opacity-80">{t('chill.grounding_desc')}</p>
                </div>
                
                <div className="space-y-3 w-full">
                    {[
                        { n: 5, mk: "Работи што ги гледаш околу тебе", en: "Things you see around you", icon: "👀" },
                        { n: 4, mk: "Работи што можеш да ги допреш", en: "Things you can touch right now", icon: "🖐️" },
                        { n: 3, mk: "Звуци што ги слушаш во далечина", en: "Sounds you hear in the distance", icon: "👂" },
                        { n: 2, mk: "Мириси што ги чувствуваш", en: "Smells you notice nearby", icon: "👃" },
                        { n: 1, mk: "Вкус што го чувствуваш во устата", en: "Thing you can taste", icon: "👅" }
                    ].map((step, i) => (
                        <div key={i} className="flex items-center gap-4 bg-white p-4 rounded-2xl border border-slate-100 shadow-sm w-full animate-slideUp" style={{ animationDelay: `${i * 100}ms` }}>
                            <div className="w-10 h-10 min-w-[40px] bg-slate-900 text-white rounded-full flex items-center justify-center font-black text-sm">{step.n}</div>
                            <div>
                                <p className="text-[9px] font-black uppercase text-slate-400 tracking-tighter">{step.icon} {t('chill.step_label')}</p>
                                <p className="font-bold text-slate-800 text-sm leading-tight">{language === 'mk' ? step.mk : step.en}</p>
                            </div>
                        </div>
                    ))}
                </div>
                <button onClick={() => setMode('menu')} className="w-full bg-slate-900 text-white py-5 rounded-3xl font-black uppercase tracking-widest text-sm shadow-xl active:scale-95 mt-4 transition-transform">
                    {t('chill.better')}
                </button>
            </div>
        </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper title={t('chill.title')}>
      <div className="flex flex-col items-center w-full space-y-8 pt-2 pb-6">
        <div className="w-full bg-emerald-50 p-8 sm:p-10 rounded-[2.5rem] border-2 border-emerald-100 shadow-sm relative overflow-hidden shrink-0">
            <div className="absolute top-0 right-0 p-4 opacity-10 text-4xl pointer-events-none">🍃</div>
            <p className="text-emerald-600 font-black uppercase tracking-[0.4em] text-[10px] mb-5">{t('chill.calibration_label')}</p>
            {isLoading ? (
                <div className="h-20 flex items-center justify-center">
                    <div className="flex gap-1">
                      <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce"></div>
                      <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                      <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                    </div>
                </div>
            ) : (
                <div className="space-y-4">
                  <div className="max-h-[240px] overflow-y-auto overscroll-contain pr-2">
                    <p className="text-2xl font-black text-emerald-900 leading-tight italic whitespace-pre-wrap">"{task || (language === 'mk' ? 'Земи длабок здив...' : 'Take a deep breath...')}"</p>
                  </div>
                  {task && (
                    <div className="flex justify-end shrink-0">
                      <SpeechButton
                        id="calm-task"
                        text={task}
                        speakingId={speakingId}
                        loadingId={loadingId}
                        isSupported={isSupported}
                        onToggle={speak}
                        variant="subtle"
                      />
                    </div>
                  )}
                </div>
            )}
        </div>
        
        <div className="grid grid-cols-1 gap-6 w-full pb-6">
            <button onClick={() => setMode('breathe')} className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100 text-left hover:border-teal-400 transition-all active:scale-95 flex justify-between items-center group">
                <div>
                  <p className="text-xl font-black text-slate-800">{t('chill.deep_calib')}</p>
                  <p className="text-xs text-slate-400 font-bold">{t('chill.calib_desc')}</p>
                </div>
                <span className="text-2xl group-hover:rotate-12 transition-transform">🧘</span>
            </button>

            <button onClick={() => setMode('grounding')} className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100 text-left hover:border-teal-400 transition-all active:scale-95 flex justify-between items-center group">
                <div>
                  <p className="text-xl font-black text-slate-800">{t('chill.grounding_technique')}</p>
                  <p className="text-xs text-slate-400 font-bold">{language === 'mk' ? 'Приземји се во сегашноста' : 'Anchor to the now'}</p>
                </div>
                <span className="text-2xl group-hover:scale-110 transition-transform">⚓</span>
            </button>

            <button 
                onClick={getNewTask} 
                disabled={isLoading}
                className="w-full py-6 rounded-2xl font-black text-[11px] uppercase tracking-[0.3em] bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-400 text-white border border-yellow-200/80 active:scale-95 transition-transform disabled:opacity-50 glow-calib relative overflow-hidden"
            >
                <span className="relative z-10 drop-shadow-sm">{t('chill.request_new')}</span>
            </button>
        </div>
      </div>
      <style>{CALIB_GLOW_STYLES}</style>
    </ScreenWrapper>
  );
};

export default CalmZoneScreen;
