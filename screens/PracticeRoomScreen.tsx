
import React, { useState, useRef, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import ScreenWrapper from '../components/ScreenWrapper';
import { SpeechButton } from '../components/SpeechButton';
import { MicButton } from '../components/MicButton';
import { useSpeech } from '../hooks/useSpeech';
import { useVoiceInput } from '../hooks/useVoiceInput';

type PracticeCategory = 'school' | 'friends' | 'digital' | 'custom';

const processSseLine = (
  rawLine: string,
  handlers: {
    onSession?: (sessionId: string) => void;
    onDelta: (text: string) => void;
  }
) => {
  const line = rawLine.trim();
  if (!line.startsWith('data:')) return;
  const jsonStr = line.slice(5).trim();
  if (!jsonStr) return;
  const event = JSON.parse(jsonStr);
  if (event.type === 'session' && typeof event.sessionId === 'string') {
    handlers.onSession?.(event.sessionId);
  } else if (event.type === 'delta' && typeof event.text === 'string') {
    handlers.onDelta(event.text);
  } else if (event.type === 'error') {
    throw new Error(typeof event.message === 'string' ? event.message : 'Streaming error.');
  }
};

const readSseStream = async (
  response: Response,
  handlers: {
    onSession?: (sessionId: string) => void;
    onDelta: (text: string) => void;
  }
) => {
  if (!response.body) {
    throw new Error('Streaming response body is empty.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      processSseLine(rawLine, handlers);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const rawLine of buffer.split('\n')) {
      processSseLine(rawLine, handlers);
    }
  }
};

interface PracticeSessionState {
  sessionId: string;
  title: string;
  context: {
    category: PracticeCategory;
    userDescription?: string;
    userName: string | null;
    age: number | null;
    isPro: boolean;
    language: string | null;
    categoryName: string;
  };
}

const PracticeRoomScreen: React.FC = () => {
  const { language, dailyPracticeTip, userName, age, ageGroup, t, speechMode, showToast, completeStreakTask } = useAppContext();
  const { isSupported, speakingId, loadingId, speak, stop } = useSpeech(language, (msg) => showToast(msg || t('speech.error')));
  
  const [activeSession, setActiveSession] = useState<PracticeSessionState | null>(null);
  const [messages, setMessages] = useState<{role: 'ai' | 'user', text: string}[]>([]);
  const [userInput, setUserInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [customDescription, setCustomDescription] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const speechModeRef = useRef(speechMode);
  const speakRef = useRef(speak);
  const showCustomInputRef = useRef(showCustomInput);
  const isPro = ageGroup === '12+';

  useEffect(() => {
    showCustomInputRef.current = showCustomInput;
  }, [showCustomInput]);

  const voice = useVoiceInput({
    language,
    onTranscript: (spokenText) => {
      if (showCustomInputRef.current) {
        setCustomDescription((prev) => (prev.trim() ? `${prev.trim()} ${spokenText}` : spokenText));
      } else {
        setUserInput((prev) => (prev.trim() ? `${prev.trim()} ${spokenText}` : spokenText));
      }
      completeStreakTask('practice');
    },
    onError: (code) => {
      if (code === 'permission') showToast(t('voice.permission_denied'));
      else if (code === 'empty') showToast(t('voice.empty'));
      else if (code === 'mic_error' || code === 'failed') showToast(t('voice.error'));
      else showToast(code || t('voice.error'));
    },
  });

  useEffect(() => {
    speechModeRef.current = speechMode;
  }, [speechMode]);

  useEffect(() => {
    speakRef.current = speak;
  }, [speak]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const startPractice = async (category: PracticeCategory, userDescription?: string) => {
    if (isLoading) return;
    if (category === 'custom' && userDescription?.trim()) {
      completeStreakTask('practice');
    }
    stop();
    setIsLoading(true);
    const categoryName = t(`practice.categories.${category}`);
    const contextPayload = {
      category,
      userDescription,
      userName,
      age,
      isPro,
      language,
      categoryName,
    };

    // Enter chat view immediately so the user sees loading feedback right away
    setActiveSession({ sessionId: '', title: categoryName, context: contextPayload });
    setMessages([{ role: 'ai', text: '' }]);
    setShowCustomInput(false);
    
    try {
        const response = await fetch('/api/gemini/practice/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(contextPayload),
        });

        if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            throw new Error(errBody.error || `Request failed with status ${response.status}`);
        }

        let fullText = "";
        await readSseStream(response, {
            onSession: (sessionId) => {
                setActiveSession({ sessionId, title: categoryName, context: contextPayload });
            },
            onDelta: (text) => {
                fullText += text;
                setMessages([{ role: 'ai', text: fullText }]);
            },
        });

        if (!fullText.trim()) {
            throw new Error('Empty response from Amigo.');
        }
        if (speechModeRef.current && isSupported) {
            speakRef.current('practice-msg-0', fullText);
        }
    } catch (e) { 
        console.error(e);
        const errorMsg = language === 'mk' 
            ? "Амиго се сопна малку... ајде да пробаме пак!" 
            : "Amigo tripped a bit... let's try again!";
        setMessages([{ role: 'ai', text: errorMsg }]);
    } finally { setIsLoading(false); }
  };

  const handleSendMessage = async () => {
    if (!userInput.trim() || !activeSession || isLoading) return;
    completeStreakTask('practice');
    
    const textToSend = userInput.trim();
    const priorHistory = messages.filter(m => m.text.trim().length > 0);
    const aiMsgIndex = messages.length + 1;
    stop();
    setUserInput('');
    setMessages(prev => [...prev, { role: 'user', text: textToSend }]);
    setIsLoading(true);
    
    try {
      // Add empty AI response placeholder
      setMessages(prev => [...prev, { role: 'ai', text: '' }]);

      const response = await fetch('/api/gemini/practice/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSession.sessionId,
          message: textToSend,
          history: priorHistory,
          context: activeSession.context,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed with status ${response.status}`);
      }

      let fullText = "";
      await readSseStream(response, {
        onDelta: (text) => {
          fullText += text;
          setMessages(prev => {
            const updated = [...prev];
            updated[updated.length - 1] = { role: 'ai', text: fullText };
            return updated;
          });
        },
      });

      if (!fullText.trim()) {
        throw new Error('Empty reply from Amigo.');
      }
      if (speechModeRef.current && isSupported) {
        speakRef.current(`practice-msg-${aiMsgIndex}`, fullText);
      }
    } catch (e) { 
      console.error(e);
      setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = { role: 'ai', text: language === 'mk' ? "Се изгуби врската, но тука сум!" : "Connection flicker, but I'm back!" };
          return updated;
      });
    } finally { setIsLoading(false); }
  };

  const categories: {id: PracticeCategory, icon: string, color: string}[] = [
    { id: 'school', icon: '🏫', color: 'bg-orange-500' },
    { id: 'friends', icon: '👫', color: 'bg-teal-500' },
    { id: 'digital', icon: '📱', color: 'bg-indigo-600' },
    { id: 'custom', icon: '✨', color: 'bg-slate-800' }
  ];

  return (
    <ScreenWrapper title={t('practice.title')}>
      <div className="flex-1 min-h-0 flex flex-col">
        {!activeSession && !showCustomInput ? (
          <div className="space-y-6 animate-fadeIn pb-8">
            <div className="bg-white p-8 rounded-[2.5rem] border-4 border-slate-50 relative overflow-hidden shadow-2xl shadow-slate-100 mb-2">
                <p className="text-slate-300 font-black uppercase text-[10px] tracking-[0.4em] mb-2">{t('practice.insight_label')}</p>
                <p className="text-slate-800 font-black text-lg leading-tight italic">
                    "{dailyPracticeTip || (language === 'mk' ? 'Твојата автентичност е твојата супермоќ.' : 'Your authenticity is your superpower.')}"
                </p>
            </div>

            <div className="px-2 pt-2 text-center">
                <h3 className="text-slate-400 font-black uppercase text-[10px] tracking-[0.3em]">
                    {t('practice.select_situation')}
                </h3>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
                {categories.map((cat, i) => (
                <button 
                    key={cat.id} 
                    onClick={() => cat.id === 'custom' ? setShowCustomInput(true) : startPractice(cat.id)} 
                    className="aspect-square w-full p-4 rounded-[2.5rem] flex flex-col items-center justify-center gap-3 transition-all active:scale-95 shadow-xl shadow-slate-200/50 bg-white border-4 border-slate-50 hover:border-teal-200 group animate-slideUp"
                    style={{ animationDelay: `${i * 100}ms` }}
                >
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shadow-inner ${cat.color} text-white group-hover:scale-110 transition-transform`}>
                        {cat.icon}
                    </div>
                    <p className="font-black text-slate-800 text-[12px] uppercase tracking-wider text-center leading-tight">
                        {t(`practice.categories.${cat.id}`)}
                    </p>
                </button>
                ))}
            </div>
          </div>
        ) : showCustomInput ? (
          <div className="flex flex-col space-y-6 animate-fadeIn justify-center flex-grow">
            <div className="space-y-4">
                <h3 className="text-2xl font-black text-slate-900 text-center">
                    {t('practice.categories.custom')}
                </h3>
                <div className="relative">
                  <textarea 
                      className="w-full bg-slate-50 border-4 border-slate-100 p-6 pr-16 pb-14 rounded-[2.5rem] text-lg font-bold text-slate-800 outline-none focus:border-teal-400 focus:bg-white transition-all h-40 resize-none shadow-inner"
                      placeholder={t('practice.custom_placeholder')}
                      value={customDescription}
                      onChange={(e) => setCustomDescription(e.target.value)}
                      autoFocus
                  />
                  <div className="absolute bottom-4 right-4">
                    <MicButton
                      isSupported={voice.isSupported}
                      isRecording={voice.isRecording}
                      isTranscribing={voice.isTranscribing}
                      disabled={isLoading}
                      onClick={voice.toggleRecording}
                    />
                  </div>
                </div>
            </div>
            <button 
                onClick={() => startPractice('custom', customDescription)}
                disabled={!customDescription.trim() || isLoading}
                className="w-full bg-orange-500 text-white font-black py-6 rounded-[2.5rem] shadow-[0_10px_0_0_#ea580c] active:translate-y-2 active:shadow-none transition-all text-xl uppercase tracking-widest disabled:opacity-50"
            >
                {isLoading ? '...' : t('practice.start')}
            </button>
            <button 
                onClick={() => {
                  voice.stopRecording();
                  setShowCustomInput(false);
                }}
                className="text-slate-300 font-black uppercase text-[10px] tracking-widest py-4"
            >
                {language === 'mk' ? '‹ Назад' : '‹ Back'}
            </button>
          </div>
        ) : (
          <div className="flex flex-col flex-1 min-h-0 animate-fadeIn">
            <div className="flex items-center justify-between mb-4 p-4 bg-slate-50 rounded-3xl border border-slate-100 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                  <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">
                    {activeSession?.title}
                  </p>
                </div>
                <button 
                  onClick={() => {
                    stop();
                    voice.stopRecording();
                    if (activeSession?.sessionId) {
                      fetch(`/api/gemini/practice/${encodeURIComponent(activeSession.sessionId)}`, { method: 'DELETE' }).catch(() => {});
                    }
                    setActiveSession(null);
                    setMessages([]);
                    setCustomDescription('');
                  }} 
                  className="text-[10px] font-black text-teal-600 uppercase tracking-widest hover:text-red-500 transition-colors"
                >
                    {t('practice.end_sim')}
                </button>
            </div>

            <div ref={scrollRef} className="flex-grow overflow-y-auto space-y-4 pb-6 px-1 no-scrollbar">
                {messages.map((m, i) => (
                    <div key={i} className={`flex flex-col ${m.role === 'ai' ? 'items-start' : 'items-end'} gap-1.5 animate-slideUp`}>
                        <div className={`max-w-[88%] p-5 rounded-[2rem] font-bold text-[15px] leading-relaxed whitespace-pre-wrap shadow-sm ${m.role === 'ai' ? 'bg-white text-slate-800 border-2 border-slate-50 rounded-bl-none' : 'bg-slate-900 text-white rounded-br-none'}`}>
                            {m.text || "..."}
                        </div>
                        {m.role === 'ai' && m.text.trim() && !(isLoading && i === messages.length - 1) && (
                          <div className="pl-2">
                            <SpeechButton
                              id={`practice-msg-${i}`}
                              text={m.text}
                              speakingId={speakingId}
                              loadingId={loadingId}
                              isSupported={isSupported}
                              onToggle={speak}
                              variant="subtle"
                            />
                          </div>
                        )}
                    </div>
                ))}
                {isLoading && (
                  <div className="flex justify-start">
                    <div className="bg-white border-2 border-slate-50 p-5 rounded-[2rem] rounded-bl-none flex gap-1">
                      <div className="w-1.5 h-1.5 bg-slate-200 rounded-full animate-bounce"></div>
                      <div className="w-1.5 h-1.5 bg-slate-200 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                      <div className="w-1.5 h-1.5 bg-slate-200 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                    </div>
                  </div>
                )}
            </div>

            <div className="mt-4 flex items-center gap-2 bg-white p-2 rounded-[3rem] shadow-2xl shadow-slate-200 border-4 border-slate-50">
              <input 
                className="flex-1 min-w-0 pl-4 pr-1 bg-transparent outline-none font-bold text-slate-800 placeholder-slate-200 text-lg" 
                placeholder={t('practice.say_something')} 
                value={userInput} 
                onChange={e => setUserInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
              />
              <MicButton
                isSupported={voice.isSupported}
                isRecording={voice.isRecording}
                isTranscribing={voice.isTranscribing}
                disabled={isLoading}
                onClick={voice.toggleRecording}
                size="sm"
              />
              <button 
                onClick={handleSendMessage}
                disabled={isLoading}
                className="bg-teal-500 text-white w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center font-black text-2xl shrink-0 active:scale-90 disabled:opacity-50 shadow-lg shadow-teal-200 transition-all"
              >
                ➔
              </button>
            </div>
          </div>
        )}
      </div>
      <style>{`
        .animate-slideUp { animation: slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; opacity: 0; }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </ScreenWrapper>
  );
};

export default PracticeRoomScreen;
