import React, { useState, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';

interface GuideSection {
  icon: string;
  title: string;
  text: string;
  accent: string;
}

const getGuideContent = (isMk: boolean): {
  buttonLabel: string;
  title: string;
  subtitle: string;
  closeLabel: string;
  safetyTitle: string;
  safetyText: string;
  sections: GuideSection[];
} => {
  if (isMk) {
    return {
      buttonLabel: 'Водич',
      title: 'Водич за Amigo',
      subtitle: 'Сè што можеш да правиш во апликацијата, на едно место.',
      closeLabel: 'Разбрав!',
      safetyTitle: 'Твојата безбедност е на прво место',
      safetyText:
        'Ако некогаш чувствуваш длабока тага, страв, насилство или врсничко насилство, не си сам/а. Секогаш разговарај со родител или друго возрасно лице во кое имаш доверба (наставник, училишен психолог или член на семејството).',
      sections: [
        {
          icon: '🤔',
          title: 'Зошто? (Декодер)',
          text: 'Напиши или кажи на микрофон ситуација што те збунила. Амиго нежно ќе објасни што можеби се случило, како се чувствувале другите и ќе ти даде охрабрувачка мисла.',
          accent: 'bg-teal-50 border-teal-100 text-teal-800',
        },
        {
          icon: '💬',
          title: 'Вежбање',
          text: 'Вежбај разговори без притисок во теми за Училиште, Другарство, Дигитален свет или Моја ситуација. Амиго разговара со тебе чекор по чекор за да се чувствуваш посигурно.',
          accent: 'bg-violet-50 border-violet-100 text-violet-800',
        },
        {
          icon: '🧘',
          title: 'Опуштање и Ментална калибрација',
          text: 'Прочитај кратка смирувачка мисла, користи ја Длабоката калибрација или поминувај низ техниката 5-4-3-2-1 за да се вратиш во мирот. Светлечкото копче „Нова Калибрација“ ти дава свежа идеја.',
          accent: 'bg-amber-50 border-amber-100 text-amber-800',
        },
        {
          icon: '🎙️',
          title: 'Микрофон и природен глас',
          text: 'Притисни го микрофонот покрај полињата за текст за да зборуваш наместо да пишуваш. Притисни „Слушај“ под пораките за да ги чуеш со топол човечки глас, или вклучи „Говор: УКЛ“ горе десно за автоматско читање.',
          accent: 'bg-sky-50 border-sky-100 text-sky-800',
        },
        {
          icon: '🔥',
          title: 'Дневна серија',
          text: 'Секој ден направи ги трите чекори: напиши или кажи нешто во „Зошто?“, во „Вежбање“ и отвори Длабока калибрација или техника 5-4-3-2-1. Во 00:00 листата се обновува, а ако пропуштиш цел ден, серијата се враќа на 0.',
          accent: 'bg-orange-50 border-orange-100 text-orange-800',
        },
        {
          icon: '🤖',
          title: 'Мал совет',
          text: 'На почетниот екран кликни на главата на Амиго за да видиш како весело се тресе и ги мрда ушите!',
          accent: 'bg-emerald-50 border-emerald-100 text-emerald-800',
        },
      ],
    };
  }

  return {
    buttonLabel: 'Guide',
    title: 'Amigo Guidebook',
    subtitle: 'Everything you can do in the app, all in one place.',
    closeLabel: 'Got it!',
    safetyTitle: 'Your Safety Comes First',
    safetyText:
      'If you ever deal with deep sadness, violence, threats, or bullying, you are never alone. Always reach out to a parent or a trusted adult (like a teacher, school counselor, or family member).',
    sections: [
      {
        icon: '🤔',
        title: 'Why? (Social Decoder)',
        text: 'Write or speak a confusing social moment. Amigo gently breaks down what might have happened, shares clear insights, and leaves you with an encouraging takeaway.',
        accent: 'bg-teal-50 border-teal-100 text-teal-800',
      },
      {
        icon: '💬',
        title: 'Practice',
        text: 'Try out real-life conversations in a safe space across School, Friendship, Digital World, or My Situation. Amigo guides you with warm, supportive dialogue.',
        accent: 'bg-violet-50 border-violet-100 text-violet-800',
      },
      {
        icon: '🧘',
        title: 'Chill Zone & Mental Calibration',
        text: 'Read a grounding thought, try Deep Calibration imagery, or step through the 5-4-3-2-1 technique to feel calm again. Tap the glowing New Calibration button anytime for a fresh idea.',
        accent: 'bg-amber-50 border-amber-100 text-amber-800',
      },
      {
        icon: '🎙️',
        title: 'Mic & Human Voice',
        text: 'Tap the little microphone beside any text box to talk instead of type. Use the Listen button on replies to hear a warm human voice, or turn on Speech Mode in the top right to auto-read new responses.',
        accent: 'bg-sky-50 border-sky-100 text-sky-800',
      },
      {
        icon: '🔥',
        title: 'Daily Streak',
        text: 'Complete all three steps each day: write or speak in Why?, write or speak in Practice, and use Deep Calibration or the 5-4-3-2-1 technique. Tasks refresh at 00:00 local time, and missing a day resets the streak to 0.',
        accent: 'bg-orange-50 border-orange-100 text-orange-800',
      },
      {
        icon: '🤖',
        title: 'Fun Little Tip',
        text: "Tap Amigo's head on the home screen to watch him shake and wiggle his ears!",
        accent: 'bg-emerald-50 border-emerald-100 text-emerald-800',
      },
    ],
  };
};

interface GuidebookProps {
  compact?: boolean;
}

const Guidebook: React.FC<GuidebookProps> = ({ compact = false }) => {
  const { language } = useAppContext();
  const [isOpen, setIsOpen] = useState(false);
  const content = getGuideContent(language === 'mk');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={content.title}
        title={content.title}
        className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/80 text-teal-700 hover:bg-teal-100 hover:text-teal-900 font-bold transition-all active:scale-90 shrink-0 ${
          compact ? 'w-10 h-10' : 'px-3 py-1.5 text-[11px]'
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={compact ? 'w-4 h-4' : 'w-3.5 h-3.5'}
        >
          <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11a2 2 0 0 1 2 2v15.5a1.5 1.5 0 0 0-1.5-1.5H4.5A2.5 2.5 0 0 1 2 16.5Z" />
          <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H13a2 2 0 0 0-2 2v15.5a1.5 1.5 0 0 1 1.5-1.5h7A2.5 2.5 0 0 0 22 16.5Z" />
        </svg>
        {!compact && <span className="whitespace-nowrap">{content.buttonLabel}</span>}
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-sm animate-fadeIn"
          onClick={() => setIsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="guidebook-title"
        >
          <div
            className="w-full max-w-md max-h-[85dvh] bg-white rounded-[2rem] shadow-2xl border border-white flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 pt-6 pb-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0 bg-gradient-to-r from-teal-50/70 via-white to-amber-50/60">
              <div>
                <h2 id="guidebook-title" className="text-xl font-black text-teal-900 leading-tight">
                  {content.title}
                </h2>
                <p className="text-xs font-bold text-slate-500 mt-1 leading-snug">
                  {content.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center text-xl font-bold shrink-0 active:scale-90 transition-all"
              >
                ×
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-3">
              {content.sections.map((section, idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-2xl border ${section.accent} space-y-1.5`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg leading-none" aria-hidden="true">
                      {section.icon}
                    </span>
                    <h3 className="font-black text-sm leading-tight">
                      {section.title}
                    </h3>
                  </div>
                  <p className="text-xs font-bold text-slate-700 leading-relaxed">
                    {section.text}
                  </p>
                </div>
              ))}

              <div className="p-4 rounded-2xl border border-rose-200 bg-rose-50 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-lg leading-none" aria-hidden="true">
                    💛
                  </span>
                  <h3 className="font-black text-sm text-rose-800 leading-tight">
                    {content.safetyTitle}
                  </h3>
                </div>
                <p className="text-xs font-bold text-rose-900/80 leading-relaxed">
                  {content.safetyText}
                </p>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/60 shrink-0">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-full bg-teal-600 hover:bg-teal-700 text-white font-black py-3.5 rounded-2xl text-sm uppercase tracking-wider shadow-md active:scale-95 transition-all"
              >
                {content.closeLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Guidebook;
