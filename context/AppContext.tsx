
import React, { createContext, useContext, useState, ReactNode, useCallback, useMemo, Dispatch, SetStateAction, useEffect, useRef } from 'react';
import useLocalStorage from '../hooks/useLocalStorage';
import { stopAllSpeech } from '../hooks/useSpeech';
import { Screen, AgeGroup, Language, ActiveTasks, StreakState, StreakTaskKey } from '../types';

const EMPTY_STREAK_TASKS = { why: false, practice: false, calm: false };

const getLocalDateKey = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getYesterdayDateKey = (now: Date = new Date()): string => {
  const prev = new Date(now);
  prev.setHours(0, 0, 0, 0);
  prev.setDate(prev.getDate() - 1);
  return getLocalDateKey(prev);
};

const getMsUntilNextMidnight = (now: Date = new Date()): number => {
  const next = new Date(now);
  next.setHours(24, 0, 0, 250);
  return Math.max(1000, next.getTime() - now.getTime());
};

const createInitialStreakState = (): StreakState => ({
  count: 0,
  lastCompletedDate: null,
  taskDate: getLocalDateKey(),
  todayTasks: { ...EMPTY_STREAK_TASKS },
});

const normalizeStreak = (raw: StreakState | null | undefined, now: Date = new Date()): StreakState => {
  const today = getLocalDateKey(now);
  const yesterday = getYesterdayDateKey(now);
  const safeCount =
    raw && typeof raw.count === 'number' && Number.isFinite(raw.count) && raw.count >= 0
      ? Math.floor(raw.count)
      : 0;
  const lastCompletedDate = raw?.lastCompletedDate ?? null;
  const count = lastCompletedDate === today || lastCompletedDate === yesterday ? safeCount : 0;
  const todayTasks =
    raw?.taskDate === today && raw?.todayTasks
      ? {
          why: Boolean(raw.todayTasks.why),
          practice: Boolean(raw.todayTasks.practice),
          calm: Boolean(raw.todayTasks.calm),
        }
      : { ...EMPTY_STREAK_TASKS };

  return {
    count,
    lastCompletedDate: count === 0 ? null : lastCompletedDate,
    taskDate: today,
    todayTasks,
  };
};

interface PracticeScenario {
  title: string;
  prompt: string;
  icon: string;
  category?: string;
}

interface AppContextType {
  currentScreen: Screen;
  setCurrentScreen: (screen: Screen) => void;
  userName: string | null;
  setUserName: Dispatch<SetStateAction<string | null>>;
  toastMessage: string | null;
  showToast: (message: string) => void;
  birthDate: string | null; 
  setBirthDate: Dispatch<SetStateAction<string | null>>;
  age: number | null;
  ageGroup: AgeGroup | null;
  language: Language | null;
  setLanguage: (language: Language) => void;
  activeTasks: ActiveTasks;
  setActiveTask: (task: keyof ActiveTasks, value: any) => void;
  practiceScenarios: PracticeScenario[];
  dailyPracticeTip: string;
  isPracticeSyncing: boolean;
  refreshPracticeData: () => Promise<void>;
  t: (key: string, fallback?: string) => any;
  resetApp: () => void;
  installPrompt: any;
  triggerInstall: () => Promise<void>;
  speechMode: boolean;
  setSpeechMode: Dispatch<SetStateAction<boolean>>;
  streak: StreakState;
  completeStreakTask: (task: StreakTaskKey) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const translations: Record<string, any> = {
  en: {
    home: { 
      tagline: "Turning Confusion into Understanding", 
      age_note: "Intended for ages 10-16, but Amigo is everyone's friend.",
      decoder: "Why?", 
      practice: "Practice", 
      chill: "Chill", 
      delete_profile: "Delete Profile",
      install: "Install Amigo"
    },
    decoder: { title: "Why it happened?", placeholder: "What happened? Describe the situation...", analyze: "Analyze", analyzing: "Thinking...", back: "Back", retry: "Try again." },
    practice: { 
      title: "Practice", 
      ai_thinking: "Amigo is thinking...",
      active_status: "Simulation is active",
      end_sim: "End Simulation",
      say_something: "Say something...",
      select_situation: "What do you want to practice?",
      insight_label: "Amigo Insight",
      custom_placeholder: "Tell me what you want to do...",
      start: "Start",
      categories: {
        school: "School",
        friends: "Friendship",
        digital: "Digital World",
        custom: "My Situation"
      }
    },
    chill: { 
      title: "Chill Zone",
      calibration_label: "Mental Calibration",
      grounding_technique: "5-4-3-2-1 Technique",
      grounding_desc: "Slowly go through these steps to return to the present moment.",
      request_new: "New Calibration",
      deep_calib: "Deep Calibration",
      calib_desc: "Focus on rhythm and thoughts",
      better: "I feel better",
      done: "Done",
      step_label: "Step"
    },
    speech: {
      mode: "Speech Mode",
      on: "ON",
      off: "OFF",
      listen: "Listen",
      stop: "Stop",
      loading: "Loading...",
      error: "Couldn't generate voice right now.",
      listen_all: "Listen all"
    },
    voice: {
      speak: "Speak",
      stop: "Stop recording",
      transcribing: "Listening...",
      permission_denied: "Microphone access was blocked.",
      empty: "I didn't catch that. Try speaking again.",
      error: "Couldn't transcribe audio right now."
    },
    streak: {
      day: "day",
      days: "days",
      label: "Daily Streak",
      done_today: "Today's streak complete!",
      reset_hint: "Resets at 00:00",
      why: "Why?",
      practice: "Practice",
      calm: "Chill",
      toast_up: "Streak up!",
    }
  },
  mk: {
    home: { 
      tagline: "Од збунетост до разбирање", 
      age_note: "Наменета за возраст 10-16 години, но Амиго е сечиј пријател.",
      decoder: "Зошто?", 
      practice: "Вежбање", 
      chill: "Опуштање", 
      delete_profile: "Избриши профил",
      install: "Инсталирај Amigo"
    },
    decoder: { title: "Зошто се случи?", placeholder: "Што се случи? Опиши ја ситуацијата...", analyze: "Анализирај", analyzing: "Размислувам...", back: "Назад", retry: "Пробај пак." },
    practice: { 
      title: "Вежбање", 
      ai_thinking: "Амиго размислува...",
      active_status: "Симулацијата е активна",
      end_sim: "Заврши",
      say_something: "Кажи нешто...",
      select_situation: "Што сакаш да вежбаме?",
      insight_label: "Амиго Совет",
      custom_placeholder: "Напиши ми што сакаш да направиш...",
      start: "Започни",
      categories: {
        school: "Училиште",
        friends: "Другарство",
        digital: "Дигитален свет",
        custom: "Моја ситуација"
      }
    },
    chill: { 
      title: "Опуштање",
      calibration_label: "Ментална Калибрација",
      grounding_technique: "Техника 5-4-3-2-1",
      grounding_desc: "Полека помини низ овие чекори за да се вратиш во сегашноста.",
      request_new: "Нова Калибрација",
      deep_calib: "Длабока Калибрација",
      calib_desc: "Фокус на ритам и мисли",
      better: "Се чувствувам подобро",
      done: "Заврши",
      step_label: "Чекор"
    },
    speech: {
      mode: "Говор",
      on: "УКЛ",
      off: "ИСКЛ",
      listen: "Слушај",
      stop: "Стоп",
      loading: "Се вчитува...",
      error: "Не можев да генерирам глас во моментов.",
      listen_all: "Слушај сè"
    },
    voice: {
      speak: "Зборувај",
      stop: "Стоп",
      transcribing: "Слушам...",
      permission_denied: "Пристапот до микрофонот е блокиран.",
      empty: "Не те слушнав убаво. Пробај пак.",
      error: "Не можев да го претворам гласот во текст."
    },
    streak: {
      day: "ден",
      days: "дена",
      label: "Дневна серија",
      done_today: "Денешната серија е завршена!",
      reset_hint: "Се обновува во 00:00",
      why: "Зошто?",
      practice: "Вежбање",
      calm: "Опуштање",
      toast_up: "Серијата порасна!",
    }
  }
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [language, setLanguage] = useLocalStorage<Language | null>('language', null);
  const [userName, setUserName] = useLocalStorage<string | null>('userName', null);
  const [birthDate, setBirthDate] = useLocalStorage<string | null>('birthDate', null);
  const [activeTasks, setActiveTasks] = useLocalStorage<ActiveTasks>('activeTasks', {});
  const [currentScreen, setCurrentScreen] = useState<Screen>(Screen.Home);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  const [dailyPracticeTip, setDailyPracticeTip] = useLocalStorage<string>('dailyPracticeTip', '');
  const [speechMode, setSpeechMode] = useLocalStorage<boolean>('speechMode', false);
  const [rawStreak, setRawStreak] = useLocalStorage<StreakState>('amigoStreak', createInitialStreakState());
  const [isPracticeSyncing, setIsPracticeSyncing] = useState(false);

  const streak = useMemo(() => normalizeStreak(rawStreak), [rawStreak]);

  // Sync streak state automatically at 00:00 local time and when returning to the app.
  useEffect(() => {
    const syncStreak = () => {
      setRawStreak((prev) => {
        const normalized = normalizeStreak(prev);
        if (
          prev.count === normalized.count &&
          prev.lastCompletedDate === normalized.lastCompletedDate &&
          prev.taskDate === normalized.taskDate &&
          prev.todayTasks?.why === normalized.todayTasks.why &&
          prev.todayTasks?.practice === normalized.todayTasks.practice &&
          prev.todayTasks?.calm === normalized.todayTasks.calm
        ) {
          return prev;
        }
        return normalized;
      });
    };

    syncStreak();

    let midnightTimer: number | null = null;
    const scheduleMidnight = () => {
      midnightTimer = window.setTimeout(() => {
        syncStreak();
        scheduleMidnight();
      }, getMsUntilNextMidnight());
    };
    scheduleMidnight();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncStreak();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [setRawStreak]);

  useEffect(() => {
    stopAllSpeech();
  }, [currentScreen]);

  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const triggerInstall = useCallback(async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  const age = useMemo(() => {
    if (!birthDate) return null;
    const ageNum = parseInt(birthDate, 10);
    return isNaN(ageNum) ? null : ageNum;
  }, [birthDate]);

  const ageGroup = useMemo((): AgeGroup | null => {
    if (age === null) return null;
    return age < 13 ? '10-12' : '12+';
  }, [age]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  }, []);

  const t = useCallback((key: string, fallback?: string) => {
    const keys = key.split('.');
    let value = translations[language || 'en'];
    for (const k of keys) {
      if (value && value[k]) {
        value = value[k];
      } else {
        return fallback || key;
      }
    }
    return value;
  }, [language]);

  const prevStreakCountRef = useRef<number>(streak.count);

  useEffect(() => {
    if (streak.count > prevStreakCountRef.current) {
      const unit = streak.count === 1 ? t('streak.day') : t('streak.days');
      showToast(`🔥 ${t('streak.toast_up')} ${streak.count} ${unit}`);
    }
    prevStreakCountRef.current = streak.count;
  }, [streak.count, showToast, t]);

  const completeStreakTask = useCallback((task: StreakTaskKey) => {
    setRawStreak((prev) => {
      const normalized = normalizeStreak(prev);
      if (normalized.todayTasks[task]) {
        return normalized;
      }
      const nextTasks = { ...normalized.todayTasks, [task]: true };
      const allDone = nextTasks.why && nextTasks.practice && nextTasks.calm;
      const today = getLocalDateKey();
      const yesterday = getYesterdayDateKey();

      let nextCount = normalized.count;
      let nextLastCompleted = normalized.lastCompletedDate;

      if (allDone && normalized.lastCompletedDate !== today) {
        nextCount = normalized.lastCompletedDate === yesterday ? normalized.count + 1 : 1;
        nextLastCompleted = today;
      }

      return {
        count: nextCount,
        lastCompletedDate: nextLastCompleted,
        taskDate: today,
        todayTasks: nextTasks,
      };
    });
  }, [setRawStreak]);

  const resetApp = useCallback(() => {
    window.localStorage.clear();
    window.location.reload();
  }, []);

  const setActiveTask = useCallback((task: keyof ActiveTasks, value: any) => {
    setActiveTasks(prev => ({ ...prev, [task]: value }));
  }, [setActiveTasks]);

  const refreshPracticeData = useCallback(async () => {
    if (!userName || !age || !language) return;
    setIsPracticeSyncing(true);
    try {
      const response = await fetch('/api/gemini/tip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userName, age, language }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed with status ${response.status}`);
      }

      const data = await response.json();
      if (data.tip) setDailyPracticeTip(data.tip);
    } catch (error) {
      console.error("Failed to refresh tip:", error);
    } finally {
      setIsPracticeSyncing(false);
    }
  }, [userName, age, language, setDailyPracticeTip]);

  const value = useMemo(() => ({
    currentScreen,
    setCurrentScreen,
    userName,
    setUserName,
    toastMessage,
    showToast,
    birthDate,
    setBirthDate,
    age,
    ageGroup,
    language,
    setLanguage,
    activeTasks,
    setActiveTask,
    practiceScenarios: [],
    dailyPracticeTip,
    isPracticeSyncing,
    refreshPracticeData,
    t,
    resetApp,
    installPrompt,
    triggerInstall,
    speechMode,
    setSpeechMode,
    streak,
    completeStreakTask
  }), [
    currentScreen, userName, setUserName, toastMessage, showToast, birthDate, setBirthDate, 
    age, ageGroup, language, setLanguage, activeTasks, setActiveTask, 
    dailyPracticeTip, isPracticeSyncing, refreshPracticeData, t, resetApp, installPrompt, triggerInstall,
    speechMode, setSpeechMode, streak, completeStreakTask
  ]);

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};
