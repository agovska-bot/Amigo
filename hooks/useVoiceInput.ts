import { useState, useRef, useCallback, useEffect } from 'react';
import { stopAllSpeech } from './useSpeech';

const MAX_RECORDING_MS = 60_000;
const MIN_RECORDING_MS = 450;
const MIN_AUDIO_BYTES = 1024;
const TARGET_SAMPLE_RATE = 16_000;

export function isVoiceInputSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined'
  );
}

function getPreferredMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function downsampleToMono(audioBuffer: AudioBuffer, targetRate: number): Float32Array {
  const channelCount = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const mono = new Float32Array(length);

  for (let ch = 0; ch < channelCount; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / channelCount;
    }
  }

  if (audioBuffer.sampleRate === targetRate) {
    return mono;
  }

  const ratio = audioBuffer.sampleRate / targetRate;
  const newLength = Math.max(1, Math.round(length / ratio));
  const result = new Float32Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += mono[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : mono[Math.min(length - 1, start)];
  }

  return result;
}

/**
 * Converts recorded browser audio into a clean 16kHz mono WAV blob so Gemini
 * transcription never fails on quirky/incomplete WebM headers.
 */
async function normalizeBlobForTranscription(blob: Blob, rawMimeType: string): Promise<{ blob: Blob; mimeType: string }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return {
      blob,
      mimeType: (rawMimeType || blob.type || 'audio/webm').split(';')[0].trim(),
    };
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    if (!decoded || decoded.duration < 0.2 || decoded.length === 0) {
      return { blob: new Blob([], { type: 'audio/wav' }), mimeType: 'audio/wav' };
    }
    const mono = downsampleToMono(decoded, TARGET_SAMPLE_RATE);
    const wavBlob = encodeMonoWav(mono, TARGET_SAMPLE_RATE);
    return { blob: wavBlob, mimeType: 'audio/wav' };
  } catch {
    // Fall back to the original recorded container if browser decoding fails.
    return {
      blob,
      mimeType: (rawMimeType || blob.type || 'audio/webm').split(';')[0].trim(),
    };
  } finally {
    try {
      await ctx.close();
    } catch {
      // Ignore close errors
    }
  }
}

interface UseVoiceInputOptions {
  language?: string | null;
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
}

export function useVoiceInput({ language, onTranscript, onError }: UseVoiceInputOptions) {
  const [isSupported] = useState<boolean>(() => isVoiceInputSupported());
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const cancelledRef = useRef(false);

  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);
  const languageRef = useRef(language);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const stopRecording = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        if (typeof recorder.requestData === 'function') {
          recorder.requestData();
        }
        recorder.stop();
      } catch {
        cleanupMedia();
        if (mountedRef.current) setIsRecording(false);
      }
    }
  }, [cleanupMedia]);

  const transcribeBlob = useCallback(async (rawBlob: Blob, rawMimeType: string, durationMs: number) => {
    if (durationMs < MIN_RECORDING_MS || rawBlob.size < MIN_AUDIO_BYTES) {
      onErrorRef.current?.('empty');
      return;
    }

    if (mountedRef.current) setIsTranscribing(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const normalized = await normalizeBlobForTranscription(rawBlob, rawMimeType);
      if (normalized.blob.size < MIN_AUDIO_BYTES) {
        if (mountedRef.current) onErrorRef.current?.('empty');
        return;
      }

      const base64Audio = await blobToBase64(normalized.blob);
      if (!base64Audio) {
        if (mountedRef.current) onErrorRef.current?.('empty');
        return;
      }

      const response = await fetch('/api/gemini/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio: base64Audio,
          mimeType: normalized.mimeType,
          language: languageRef.current === 'mk' ? 'mk' : 'en',
        }),
        signal: controller.signal,
      });

      if (abortRef.current === controller) abortRef.current = null;

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Transcription failed (${response.status})`);
      }

      const data = await response.json();
      const text = typeof data.text === 'string' ? data.text.trim() : '';
      if (!text) {
        onErrorRef.current?.('empty');
        return;
      }
      if (mountedRef.current) {
        onTranscriptRef.current(text);
      }
    } catch (err) {
      if (abortRef.current === controller) abortRef.current = null;
      if ((err as { name?: string })?.name === 'AbortError') return;
      console.error('Voice transcription error:', err);
      if (mountedRef.current) {
        const msg = err instanceof Error && err.message ? err.message : 'failed';
        onErrorRef.current?.(msg);
      }
    } finally {
      if (mountedRef.current) setIsTranscribing(false);
    }
  }, []);

  const toggleRecording = useCallback(async () => {
    if (!isSupported || isTranscribing) return;

    if (isRecording) {
      stopRecording();
      return;
    }

    // Stop any active TTS playback so the mic does not record Amigo's voice.
    stopAllSpeech();
    cancelledRef.current = false;
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const mimeType = getPreferredMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const durationMs = Date.now() - startedAtRef.current;
        const recordedType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedType });
        chunksRef.current = [];
        cleanupMedia();
        if (mountedRef.current) setIsRecording(false);
        if (!cancelledRef.current && mountedRef.current) {
          void transcribeBlob(blob, recordedType, durationMs);
        }
      };

      startedAtRef.current = Date.now();
      recorder.start(250);
      if (mountedRef.current) setIsRecording(true);

      timerRef.current = window.setTimeout(() => {
        stopRecording();
      }, MAX_RECORDING_MS);
    } catch (err) {
      cleanupMedia();
      if (mountedRef.current) setIsRecording(false);
      const name = (err as { name?: string })?.name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onErrorRef.current?.('permission');
      } else {
        onErrorRef.current?.('mic_error');
      }
    }
  }, [cleanupMedia, isRecording, isSupported, isTranscribing, stopRecording, transcribeBlob]);

  return {
    isSupported,
    isRecording,
    isTranscribing,
    toggleRecording,
    stopRecording,
  };
}
