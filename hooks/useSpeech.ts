import { useState, useEffect, useCallback, useRef } from 'react';

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && (typeof Audio !== 'undefined' || 'speechSynthesis' in window);
}

/**
 * Removes markdown symbols, bullet characters, and emojis so speech output sounds natural.
 */
export function cleanTextForSpeech(raw: string): string {
  if (!raw) return '';
  let text = raw;

  // Remove fenced code blocks' backticks and inline code ticks
  text = text.replace(/```[\s\S]*?```/g, (match) => match.replace(/```[a-zA-Z]*\n?|```/g, ' '));
  text = text.replace(/`([^`]+)`/g, '$1');

  // Remove markdown links [label](url) -> label
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  // Remove markdown headings, bold/italic markers, strikethrough, blockquotes
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/^>\s+/gm, '');
  text = text.replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1');
  text = text.replace(/_{1,3}([^_]+)_{1,3}/g, '$1');
  text = text.replace(/~~([^~]+)~~/g, '$1');
  text = text.replace(/[*_~#`]+/g, '');

  // Remove leading bullet symbols on lines
  text = text.replace(/^\s*[-•●▪▫‣◦–—+*]+\s+/gm, '');
  text = text.replace(/[•●▪▫‣◦]/g, ' ');

  // Remove emojis and variation selectors safely
  try {
    text = text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');
  } catch {
    text = text.replace(/[\u2600-\u27BF\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDD00-\uDDFF]/g, '');
  }

  // Collapse extra newlines into brief sentence pauses and normalize spaces
  text = text.replace(/\r?\n+/g, '. ');
  text = text.replace(/\.\s*\./g, '.');
  text = text.replace(/\s{2,}/g, ' ');

  return text.trim();
}

/**
 * Detects whether the text is primarily Cyrillic (Macedonian) or Latin (English).
 */
export function detectSpeechLang(text: string, fallbackLang?: string | null): 'mk' | 'en' {
  const cyrillicMatches = text.match(/[\u0400-\u04FF]/g)?.length ?? 0;
  const latinMatches = text.match(/[A-Za-z]/g)?.length ?? 0;

  if (cyrillicMatches > 0 && cyrillicMatches >= latinMatches) {
    return 'mk';
  }
  if (latinMatches > 0 && latinMatches > cyrillicMatches) {
    return 'en';
  }
  return fallbackLang === 'mk' ? 'mk' : 'en';
}

// Module-scope controller so navigation or turning Speech Mode OFF always stops active playback.
let globalActiveAudio: HTMLAudioElement | null = null;
let globalActiveAbort: AbortController | null = null;
let globalStopListeners = new Set<() => void>();

// Cache generated WAV blob URLs in memory so replaying the same message is instant.
const MAX_CACHE_ENTRIES = 30;
const audioBlobCache = new Map<string, string>();

function setCachedBlobUrl(key: string, url: string) {
  if (audioBlobCache.has(key)) {
    const prev = audioBlobCache.get(key);
    if (prev && prev !== url) URL.revokeObjectURL(prev);
    audioBlobCache.delete(key);
  }
  audioBlobCache.set(key, url);
  while (audioBlobCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = audioBlobCache.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = audioBlobCache.get(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    audioBlobCache.delete(oldestKey);
  }
}

export function stopAllSpeech(): void {
  if (globalActiveAbort) {
    globalActiveAbort.abort();
    globalActiveAbort = null;
  }
  if (globalActiveAudio) {
    try {
      globalActiveAudio.pause();
      globalActiveAudio.currentTime = 0;
      globalActiveAudio.onended = null;
      globalActiveAudio.onerror = null;
    } catch {
      // Ignore pause errors gracefully
    }
    globalActiveAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser speech errors gracefully
    }
  }
  for (const listener of globalStopListeners) {
    listener();
  }
}

export function useSpeech(fallbackLang?: string | null, onError?: (message: string) => void) {
  const [isSupported] = useState<boolean>(() => isSpeechSynthesisSupported());
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const mountedRef = useRef<boolean>(true);
  const onErrorRef = useRef(onError);
  const requestSeqRef = useRef<number>(0);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    mountedRef.current = true;
    const handleGlobalStop = () => {
      if (mountedRef.current) {
        setSpeakingId(null);
        setLoadingId(null);
      }
    };
    globalStopListeners.add(handleGlobalStop);

    return () => {
      mountedRef.current = false;
      globalStopListeners.delete(handleGlobalStop);
      stopAllSpeech();
    };
  }, []);

  const stop = useCallback(() => {
    requestSeqRef.current += 1;
    stopAllSpeech();
    if (mountedRef.current) {
      setSpeakingId(null);
      setLoadingId(null);
    }
  }, []);

  const playAudioUrl = useCallback((id: string, url: string, seq: number) => {
    if (!mountedRef.current || requestSeqRef.current !== seq) return;

    const audio = new Audio(url);
    globalActiveAudio = audio;

    audio.onended = () => {
      if (globalActiveAudio === audio) {
        globalActiveAudio = null;
      }
      if (mountedRef.current && requestSeqRef.current === seq) {
        setSpeakingId(null);
        setLoadingId(null);
      }
    };

    audio.onerror = () => {
      if (globalActiveAudio === audio) {
        globalActiveAudio = null;
      }
      if (mountedRef.current && requestSeqRef.current === seq) {
        setSpeakingId(null);
        setLoadingId(null);
        onErrorRef.current?.('Unable to play audio.');
      }
    };

    setLoadingId(null);
    setSpeakingId(id);

    audio.play().catch((err) => {
      if (globalActiveAudio === audio) {
        globalActiveAudio = null;
      }
      if (mountedRef.current && requestSeqRef.current === seq) {
        setSpeakingId(null);
        setLoadingId(null);
        // Ignore browser autoplay policy cancellation silently when auto-reading without gesture
        if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
          onErrorRef.current?.('Unable to play audio.');
        }
      }
    });
  }, []);

  const speak = useCallback(
    async (id: string, rawText: string) => {
      if (!isSupported) return;

      // Toggle off if the same item is currently loading or playing
      if (speakingId === id || loadingId === id) {
        stop();
        return;
      }

      const cleaned = cleanTextForSpeech(rawText);
      if (!cleaned) {
        stop();
        return;
      }

      // Stop any ongoing speech/fetch so voices never overlap
      stopAllSpeech();
      const seq = ++requestSeqRef.current;

      const lang = detectSpeechLang(cleaned, fallbackLang);
      const cacheKey = `${lang}:${cleaned}`;
      const cachedUrl = audioBlobCache.get(cacheKey);
      if (cachedUrl) {
        playAudioUrl(id, cachedUrl, seq);
        return;
      }

      if (mountedRef.current) {
        setLoadingId(id);
        setSpeakingId(null);
      }

      const controller = new AbortController();
      globalActiveAbort = controller;

      try {
        const response = await fetch('/api/gemini/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: cleaned, language: lang }),
          signal: controller.signal,
        });

        if (globalActiveAbort === controller) {
          globalActiveAbort = null;
        }

        if (!response.ok) {
          const errBody = await response.json().catch(() => ({}));
          throw new Error(errBody.error || `Audio request failed (${response.status})`);
        }

        const blob = await response.blob();
        if (!mountedRef.current || requestSeqRef.current !== seq) return;

        const objectUrl = URL.createObjectURL(blob);
        setCachedBlobUrl(cacheKey, objectUrl);
        playAudioUrl(id, objectUrl, seq);
      } catch (err) {
        if (globalActiveAbort === controller) {
          globalActiveAbort = null;
        }
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
        console.error('Human TTS error:', err);
        if (mountedRef.current && requestSeqRef.current === seq) {
          setLoadingId(null);
          setSpeakingId(null);
          const msg = err instanceof Error && err.message ? err.message : 'Voice generation failed.';
          onErrorRef.current?.(msg);
        }
      }
    },
    [fallbackLang, isSupported, loadingId, playAudioUrl, speakingId, stop]
  );

  return {
    isSupported,
    speakingId,
    loadingId,
    speak,
    stop,
  };
}
