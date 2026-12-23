
import React from 'react';
import { useAppContext } from '../context/AppContext';
import { Screen } from '../types';
import SpeechModeToggle from './SpeechModeToggle';
import Guidebook from './Guidebook';

interface ScreenWrapperProps {
  children: React.ReactNode;
  title: string;
  showBackButton?: boolean;
  footerContent?: React.ReactNode;
}

const ScreenWrapper: React.FC<ScreenWrapperProps> = ({ children, title, showBackButton = true, footerContent }) => {
  const { setCurrentScreen } = useAppContext();

  return (
    <div className="flex flex-col items-center justify-center min-h-[100dvh] w-full p-4 sm:p-6 relative overflow-x-hidden">
      <div className="w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl shadow-teal-900/10 flex flex-col h-[calc(100dvh-2rem)] sm:h-[calc(100dvh-3rem)] max-h-[860px] relative z-10 overflow-hidden border border-white">
        <main className="flex-1 flex flex-col min-h-0">
          {title ? (
            <header className="px-6 sm:px-8 pt-5 pb-2 shrink-0 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 min-h-[2.5rem]">
                <div className="flex items-center gap-2 shrink-0">
                  {showBackButton && (
                    <button
                      onClick={() => setCurrentScreen(Screen.Home)}
                      className="w-10 h-10 flex items-center justify-center bg-teal-50 rounded-full text-teal-700 hover:text-teal-900 text-2xl transition-all active:scale-90 shrink-0"
                      aria-label="Back to Home"
                    >
                      ‹
                    </button>
                  )}
                  <Guidebook compact={showBackButton} />
                </div>
                <SpeechModeToggle />
              </div>
              <h1 className="text-2xl font-black text-center text-teal-900 leading-tight">
                {title}
              </h1>
            </header>
          ) : (
            <header className="px-6 sm:px-8 pt-5 pb-0 shrink-0 flex items-center justify-between gap-2">
              <Guidebook />
              <SpeechModeToggle />
            </header>
          )}
          <div className="flex-1 min-h-0 flex flex-col relative overflow-y-auto overscroll-contain px-6 sm:px-8 pb-8 pt-4">
            {children}
          </div>
        </main>
        {footerContent && (
          <footer className="p-6 text-center text-gray-400 border-t border-gray-50 bg-gray-50/30 shrink-0">
            {footerContent}
          </footer>
        )}
      </div>
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
};

export default ScreenWrapper;
