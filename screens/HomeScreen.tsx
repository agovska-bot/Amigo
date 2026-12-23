
import React, { useState, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { Screen } from '../types';
import ScreenWrapper from '../components/ScreenWrapper';
import Logo from '../components/Logo';

const MenuButton: React.FC<{ title: string; color: string; onClick: () => void; rounded: string; className?: string; labelClassName?: string }> = ({ title, color, onClick, rounded, className = "", labelClassName = "text-[14px] xs:text-lg sm:text-2xl" }) => (
    <button 
        onClick={onClick}
        className={`flex flex-col items-center justify-center transition-all active:scale-90 shadow-xl shadow-black/5 ${color} ${rounded} border-4 border-white group overflow-hidden ${className}`}
    >
        <span className={`${labelClassName} font-black uppercase tracking-widest text-white text-center leading-tight group-hover:scale-110 transition-transform px-4`}>
            {title}
        </span>
    </button>
);

const HomeScreen: React.FC = () => {
  const { setCurrentScreen, t, ageGroup, resetApp, language, installPrompt, triggerInstall, streak } = useAppContext();
  const [shakeCount, setShakeCount] = useState(0);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const isPro = ageGroup === '12+';
  const isMk = language === 'mk';

  useEffect(() => {
    if (!showDeleteConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDeleteConfirm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDeleteConfirm]);
  const streakUnit = streak.count === 1 ? t('streak.day') : t('streak.days');
  const allTodayDone = streak.todayTasks.why && streak.todayTasks.practice && streak.todayTasks.calm;

  const themes = {
    '10-12': {
      bg: 'bg-[#F8FAFC]',
      decoder: 'bg-[#4FD1C5]', // Soft Teal
      practice: 'bg-[#9F7AEA]', // Soft Lavender
      chill: 'bg-yellow-400',  // Vibrant Yellow
    },
    '12+': {
      bg: 'bg-slate-900',
      decoder: 'bg-slate-800',
      practice: 'bg-teal-600',
      chill: 'bg-amber-500',   // Richer Yellow for Pro
    }
  }[isPro ? '12+' : '10-12'];

  const tagline = language === 'mk' ? 'Од збунетост до разбирање' : 'Turning Confusion into Understanding';

  return (
    <div className={`min-h-screen w-full ${themes.bg} transition-colors duration-700`}>
      <ScreenWrapper title="" showBackButton={false}>
        
        {/* Header Section */}
        <div className="flex flex-col items-center justify-center pt-2 mb-4 text-center animate-fadeIn">
            {/* New Amigo Robot Logo */}
            <button
              type="button"
              onClick={() => setShakeCount((c) => c + 1)}
              aria-label="Amigo"
              className="mb-2 cursor-pointer rounded-full focus:outline-none transition-transform active:scale-95"
            >
              <div key={shakeCount} className={shakeCount > 0 ? 'animate-amigoShake' : ''}>
                <Logo size={80} isWiggling={shakeCount > 0} />
              </div>
            </button>

            <h1 className="text-5xl font-black tracking-tighter text-slate-900">
                Amigo
            </h1>
            <div className="h-1 w-12 bg-teal-400 rounded-full mt-1 mb-2"></div>
            
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-400 px-4">
                {tagline}
            </p>
            <p className="text-[9px] font-bold text-slate-300 mt-2 px-8 italic leading-tight max-w-[280px]">
                {t('home.age_note')}
            </p>

            {/* Daily Streak Tracker */}
            <div className={`mt-4 w-full max-w-[300px] rounded-2xl border px-3.5 py-2.5 transition-all ${
              allTodayDone || streak.count > 0
                ? 'bg-gradient-to-r from-orange-50 via-amber-50 to-yellow-50 border-amber-200/80 shadow-sm shadow-amber-100'
                : 'bg-slate-50 border-slate-100'
            }`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-base leading-none" aria-hidden="true">
                    {streak.count > 0 ? '🔥' : '✨'}
                  </span>
                  <span className="text-xs font-black text-slate-800 tracking-tight">
                    {streak.count} {streakUnit}
                  </span>
                </div>
                <span className="text-[9px] font-bold text-slate-400">
                  {allTodayDone ? t('streak.done_today') : t('streak.reset_hint')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { key: 'why', done: streak.todayTasks.why, label: t('streak.why') },
                  { key: 'practice', done: streak.todayTasks.practice, label: t('streak.practice') },
                  { key: 'calm', done: streak.todayTasks.calm, label: t('streak.calm') },
                ].map((item) => (
                  <div
                    key={item.key}
                    aria-label={`${item.label}: ${item.done ? 'done' : 'pending'}`}
                    className={`flex items-center justify-center gap-1 rounded-full py-1 px-1.5 text-[10px] font-black select-none ${
                      item.done
                        ? 'bg-gradient-to-r from-orange-500 to-amber-400 text-white shadow-sm'
                        : 'bg-white text-slate-400 border border-slate-200/70'
                    }`}
                  >
                    <span aria-hidden="true">{item.done ? '✓' : '○'}</span>
                    <span className="truncate">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
        </div>

        {/* Smiley Face Layout Composition */}
        <div className="flex flex-col items-center gap-6 w-full max-w-[340px] mx-auto animate-slideUp">
            
            {/* The "Eyes" */}
            <div className="flex gap-4 w-full justify-center">
                <MenuButton 
                    title={t('home.decoder')}
                    color={themes.decoder}
                    rounded="rounded-full"
                    onClick={() => setCurrentScreen(Screen.SocialDecoder)}
                    className="w-28 h-28 sm:w-32 sm:h-32"
                    labelClassName="text-[18px]"
                />
                <MenuButton 
                    title={t('home.practice')}
                    color={themes.practice}
                    rounded="rounded-full"
                    onClick={() => setCurrentScreen(Screen.PracticeRoom)}
                    className="w-28 h-28 sm:w-32 sm:h-32"
                    labelClassName="text-[18px]"
                />
            </div>

            {/* The "Mouth" (Smile) */}
            <MenuButton 
                title={t('home.chill')}
                color={themes.chill}
                rounded="rounded-t-[2rem] rounded-b-[5rem]"
                onClick={() => setCurrentScreen(Screen.CalmZone)}
                className="w-full py-8 sm:py-10 shadow-yellow-200/20"
                labelClassName="text-[22px]"
            />
        </div>

        {/* Bottom Section - Pushed to end of container */}
        <div className="mt-auto pt-8 flex flex-col items-center w-full">
            
            {/* Footer with Author Names and Year */}
            <div className="flex flex-col items-center gap-1 pb-2 text-center border-t border-slate-50/10 w-full pt-4">
                <p className="text-[8px] sm:text-[9px] font-black uppercase tracking-[0.3em] text-slate-300">
                  BY DDH LAB
                </p>
                <p className="text-[9px] sm:text-[10px] font-black text-slate-200 uppercase tracking-[0.15em]">
                  Adrijan Zivkov
                </p>

                {/* Install Button Section - Now positioned below authors but above DELETE PROFILE */}
                {installPrompt && (
                  <div className="my-4 px-4 w-full flex justify-center animate-fadeIn">
                    <button 
                      onClick={triggerInstall}
                      className="bg-slate-900 text-white px-8 py-3 rounded-full font-black text-[10px] uppercase tracking-[0.2em] shadow-lg hover:bg-slate-800 active:scale-95 transition-all flex items-center gap-2 border border-white/10"
                    >
                      <span className="text-base">📥</span>
                      {t('home.install')}
                    </button>
                  </div>
                )}

                <button 
                    onClick={() => setShowDeleteConfirm(true)}
                    className="mt-2 text-[9px] font-bold uppercase tracking-widest text-slate-300 hover:text-red-400 transition-colors"
                >
                    {t('home.delete_profile')}
                </button>
            </div>
        </div>
      </ScreenWrapper>

      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-sm animate-fadeIn"
          onClick={() => setShowDeleteConfirm(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-profile-title"
        >
          <div
            className="w-full max-w-sm bg-white rounded-[2rem] shadow-2xl border border-white p-6 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 text-rose-500 flex items-center justify-center text-2xl" aria-hidden="true">
              ⚠️
            </div>
            <div className="space-y-1.5">
              <h2 id="delete-profile-title" className="text-lg font-black text-slate-900 leading-tight">
                {isMk ? 'Дали сигурно сакаш да го избришеш профилот?' : 'Are you sure you want to delete your profile?'}
              </h2>
              <p className="text-xs font-bold text-slate-500 leading-relaxed">
                {isMk
                  ? 'Ова ќе ги избрише твоето име, поставките и дневната серија. Оваа постапка не може да се врати.'
                  : 'This will erase your name, settings, and daily streak. This cannot be undone.'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs uppercase tracking-wider active:scale-95 transition-all"
              >
                {isMk ? 'Откажи' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={resetApp}
                className="py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-black text-xs uppercase tracking-wider shadow-md shadow-rose-200 active:scale-95 transition-all"
              >
                {isMk ? 'Да, избриши' : 'Yes, delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      <style>{`
        .animate-slideUp { animation: slideUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards; opacity: 0; }
        .animate-fadeIn { animation: fadeIn 0.5s ease-out forwards; }
        .animate-amigoShake { animation: amigoShake 0.45s ease-in-out; }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(40px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes amigoShake {
          0%, 100% { transform: translateX(0) rotate(0deg); }
          20% { transform: translateX(-4px) rotate(-6deg); }
          40% { transform: translateX(4px) rotate(6deg); }
          60% { transform: translateX(-3px) rotate(-4deg); }
          80% { transform: translateX(3px) rotate(4deg); }
        }
      `}</style>
    </div>
  );
};

export default HomeScreen;
