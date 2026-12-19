import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_SESSIONS = 200;
const MAX_TEXT_LENGTH = 2000;
const MAX_TRANSCRIPT_ITEMS = 60;

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface PracticeSession {
  systemInstruction: string;
  transcript: Array<Record<string, unknown>>;
  updatedAt: number;
}

const practiceSessions = new Map<string, PracticeSession>();

const cleanupSessions = () => {
  const now = Date.now();
  for (const [id, session] of practiceSessions.entries()) {
    if (now - session.updatedAt > SESSION_TTL_MS) {
      practiceSessions.delete(id);
    }
  }
  while (practiceSessions.size >= MAX_SESSIONS) {
    const oldestKey = practiceSessions.keys().next().value;
    if (!oldestKey) break;
    practiceSessions.delete(oldestKey);
  }
};

const getGeminiClient = (): GoogleGenAI => {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.VITE_API_KEY)?.trim();
  if (!apiKey) {
    throw new ApiError(503, 'Gemini API key is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

const sanitizeString = (value: unknown, maxLen = MAX_TEXT_LENGTH): string => {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
};

const sanitizeLanguage = (value: unknown): 'en' | 'mk' => {
  return value === 'mk' ? 'mk' : 'en';
};

const sanitizeAgeGroup = (value: unknown): '10-12' | '12+' => {
  return value === '12+' ? '12+' : '10-12';
};

const sanitizeAge = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < 3 || rounded > 100) return null;
  return rounded;
};

const getErrorMessage = (err: unknown): { status: number; message: string } => {
  if (err instanceof ApiError) {
    return { status: err.status, message: err.message };
  }
  if (err && typeof err === 'object') {
    const maybeErr = err as { status?: unknown; message?: unknown };
    const status = typeof maybeErr.status === 'number' && maybeErr.status >= 400 && maybeErr.status < 600
      ? maybeErr.status
      : 500;
    const message = typeof maybeErr.message === 'string' && maybeErr.message.trim()
      ? maybeErr.message.trim()
      : 'Unexpected server error while contacting Gemini.';
    return { status, message };
  }
  return { status: 500, message: 'Unexpected server error while contacting Gemini.' };
};

const sendJsonError = (res: Response, err: unknown) => {
  const { status, message } = getErrorMessage(err);
  res.status(status).json({ error: message });
};

const sendSse = (res: Response, payload: Record<string, unknown>) => {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
};

const ALLOWED_CATEGORIES = new Set(['school', 'friends', 'digital', 'custom']);
const CALM_THEMES = ['forest', 'ocean', 'space', 'mountain', 'abstract colors', 'floating', 'desert night'];

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// 1. Daily social practice tip
app.post('/api/gemini/tip', async (req: Request, res: Response) => {
  try {
    const userName = sanitizeString(req.body?.userName, 80);
    const age = sanitizeAge(req.body?.age);
    const language = sanitizeLanguage(req.body?.language);

    if (!userName || age === null) {
      throw new ApiError(400, 'userName and a valid age are required.');
    }

    const ai = getGeminiClient();
    const prompt = `Generate 1 short social tip for ${userName} (${age}yo). Lang: ${language === 'mk' ? 'Macedonian' : 'English'}. JSON only.`;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            tip: { type: 'string' },
          },
          required: ['tip'],
        },
      },
    });

    const data = JSON.parse(interaction.output_text?.trim() || '{}');
    if (typeof data.tip !== 'string' || !data.tip.trim()) {
      throw new ApiError(502, 'Invalid tip response from Gemini.');
    }
    res.json({ tip: data.tip.trim() });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// 2. Social decoder analysis
app.post('/api/gemini/decode', async (req: Request, res: Response) => {
  try {
    const description = sanitizeString(req.body?.description, MAX_TEXT_LENGTH);
    const userName = sanitizeString(req.body?.userName, 80) || 'friend';
    const language = sanitizeLanguage(req.body?.language);

    if (!description) {
      throw new ApiError(400, 'description is required.');
    }

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Analyze for ${userName}: "${description}"`,
      system_instruction: `You are Amigo. Help decode a social situation for a child. Lang: ${language}.`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            insights: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  text: { type: 'string' },
                  icon: { type: 'string' },
                },
                required: ['label', 'text', 'icon'],
              },
            },
            victory: { type: 'string' },
          },
          required: ['insights', 'victory'],
        },
      },
    });

    const data = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json({
      insights: Array.isArray(data.insights) ? data.insights : [],
      victory: typeof data.victory === 'string' ? data.victory : '',
    });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// 3. Calm Zone short grounding thought
app.post('/api/gemini/calm/task', async (req: Request, res: Response) => {
  try {
    const ageGroup = sanitizeAgeGroup(req.body?.ageGroup);
    const language = sanitizeLanguage(req.body?.language);

    const ai = getGeminiClient();
    const prompt = `You are Amigo, a calming social translator. Generate one short, unique, and minimalist calming thought for a ${ageGroup} year old. Focus on being grounded, safe, and positive. Language: ${language === 'mk' ? 'Macedonian' : 'English'}. Respond strictly in JSON format.`;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            thought: { type: 'string', description: 'The calming thought text' },
          },
          required: ['thought'],
        },
      },
    });

    const data = JSON.parse(interaction.output_text?.trim() || '{}');
    if (typeof data.thought !== 'string' || !data.thought.trim()) {
      throw new ApiError(502, 'Invalid calming thought response from Gemini.');
    }
    res.json({ thought: data.thought.trim() });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// 4. Calm Zone deep calibration mental imagery exercise
app.post('/api/gemini/calm/deep', async (req: Request, res: Response) => {
  try {
    const ageGroup = sanitizeAgeGroup(req.body?.ageGroup);
    const language = sanitizeLanguage(req.body?.language);
    const randomTheme = CALM_THEMES[Math.floor(Math.random() * CALM_THEMES.length)];

    const ai = getGeminiClient();
    const prompt = `Generate a very short (max 2 sentences) mental imagery exercise for relaxation. Theme: "${randomTheme}". Target age: ${ageGroup}. Language: ${language === 'mk' ? 'Macedonian' : 'English'}. Respond strictly in JSON format.`;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            exercise: { type: 'string', description: 'The mental imagery text' },
          },
          required: ['exercise'],
        },
      },
    });

    const data = JSON.parse(interaction.output_text?.trim() || '{}');
    if (typeof data.exercise !== 'string' || !data.exercise.trim()) {
      throw new ApiError(502, 'Invalid exercise response from Gemini.');
    }
    res.json({ exercise: data.exercise.trim() });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// 5. Hero Mission generation (MoveScreen)
app.post('/api/gemini/mission', async (req: Request, res: Response) => {
  try {
    const userName = sanitizeString(req.body?.userName, 80) || 'friend';
    const age = sanitizeAge(req.body?.age) ?? 12;
    const language = sanitizeLanguage(req.body?.language);

    const ai = getGeminiClient();
    const prompt = `You are Amigo. ONE safe social mission for ${userName} (${age}yo). Max 1 short sentence. Language: ${language === 'mk' ? 'Macedonian' : 'English'}.`;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      store: false,
    });

    const mission = interaction.output_text?.trim();
    if (!mission) {
      throw new ApiError(502, 'Empty mission response from Gemini.');
    }
    res.json({ mission });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// 6. Practice Room - start streaming roleplay session
app.post('/api/gemini/practice/start', async (req: Request, res: Response) => {
  const category = sanitizeString(req.body?.category, 32);
  if (!ALLOWED_CATEGORIES.has(category)) {
    res.status(400).json({ error: 'Invalid practice category.' });
    return;
  }

  const userDescription = sanitizeString(req.body?.userDescription, MAX_TEXT_LENGTH);
  const userName = sanitizeString(req.body?.userName, 80) || 'friend';
  const age = sanitizeAge(req.body?.age) ?? 12;
  const isPro = Boolean(req.body?.isPro);
  const language = sanitizeLanguage(req.body?.language);
  const categoryName = sanitizeString(req.body?.categoryName, 80) || category;

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    sendJsonError(res, err);
    return;
  }

  const personaDescription = isPro
    ? `You are Amigo, a cool and relatable peer mentor for ${userName}. Speak like a 16-year-old friend - empathetic, slightly informal but mature.`
    : `You are Amigo, a friendly and warm older sibling figure for ${userName}. Use simple, clear, and very encouraging language.`;

  const scenarioInstruction = userDescription
    ? `The user wants to practice: "${userDescription}".`
    : `Generate a random, realistic social scenario for a ${age}yo in the context of "${categoryName}".`;

  const systemInstruction = `${personaDescription}
Current context: ${categoryName}.
${scenarioInstruction}
YOUR MISSION: Roleplay as the other person in the situation.
START BY: Setting the scene in 1 sentence and then saying the first thing to ${userName}.
Keep responses to 1-2 short sentences. Use emojis naturally.
Language: ${language === 'mk' ? 'Macedonian' : 'English'}.`;

  const initialPrompt = `Hi Amigo, I'm ready to practice ${categoryName}.`;

  cleanupSessions();
  const sessionId = crypto.randomUUID();
  const session: PracticeSession = {
    systemInstruction,
    transcript: [],
    updatedAt: Date.now(),
  };
  practiceSessions.set(sessionId, session);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  sendSse(res, { type: 'session', sessionId });

  try {
    const stream = await ai.interactions.create({
      model: MODEL_NAME,
      input: initialPrompt,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    });

    let fullText = '';
    let completedSteps: Array<Record<string, unknown>> | null = null;

    for await (const event of stream) {
      if (clientClosed) break;
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        fullText += event.delta.text;
        sendSse(res, { type: 'delta', text: event.delta.text });
      } else if (
        event.event_type === 'interaction.completed' &&
        Array.isArray(event.interaction?.steps)
      ) {
        completedSteps = event.interaction.steps as Array<Record<string, unknown>>;
      }
    }

    session.transcript.push({
      type: 'user_input',
      content: [{ type: 'text', text: initialPrompt }],
    });
    if (completedSteps && completedSteps.length > 0) {
      session.transcript.push(...completedSteps);
    } else if (fullText) {
      session.transcript.push({
        type: 'model_output',
        content: [{ type: 'text', text: fullText }],
      });
    }
    session.updatedAt = Date.now();

    sendSse(res, { type: 'done' });
  } catch (err) {
    practiceSessions.delete(sessionId);
    const { message } = getErrorMessage(err);
    sendSse(res, { type: 'error', message });
  } finally {
    res.end();
  }
});

// 7. Practice Room - send message and stream reply
app.post('/api/gemini/practice/message', async (req: Request, res: Response) => {
  const sessionId = sanitizeString(req.body?.sessionId, 128);
  const message = sanitizeString(req.body?.message, MAX_TEXT_LENGTH);

  if (!sessionId || !message) {
    res.status(400).json({ error: 'sessionId and message are required.' });
    return;
  }

  const session = practiceSessions.get(sessionId);
  if (!session) {
    res.status(404).json({ error: 'Practice session expired or not found.' });
    return;
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    sendJsonError(res, err);
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  const userTurn: Record<string, unknown> = {
    type: 'user_input',
    content: [{ type: 'text', text: message }],
  };

  try {
    const stream = await ai.interactions.create({
      model: MODEL_NAME,
      input: [...session.transcript, userTurn] as never,
      system_instruction: session.systemInstruction,
      stream: true,
      store: false,
    });

    let fullText = '';
    let completedSteps: Array<Record<string, unknown>> | null = null;

    for await (const event of stream) {
      if (clientClosed) break;
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        fullText += event.delta.text;
        sendSse(res, { type: 'delta', text: event.delta.text });
      } else if (
        event.event_type === 'interaction.completed' &&
        Array.isArray(event.interaction?.steps)
      ) {
        completedSteps = event.interaction.steps as Array<Record<string, unknown>>;
      }
    }

    if (!clientClosed) {
      session.transcript.push(userTurn);
      if (completedSteps && completedSteps.length > 0) {
        session.transcript.push(...completedSteps);
      } else if (fullText) {
        session.transcript.push({
          type: 'model_output',
          content: [{ type: 'text', text: fullText }],
        });
      }
      if (session.transcript.length > MAX_TRANSCRIPT_ITEMS) {
        session.transcript = session.transcript.slice(-MAX_TRANSCRIPT_ITEMS);
      }
      session.updatedAt = Date.now();
    }

    sendSse(res, { type: 'done' });
  } catch (err) {
    const { message: errMessage } = getErrorMessage(err);
    sendSse(res, { type: 'error', message: errMessage });
  } finally {
    res.end();
  }
});

// 8. Practice Room - end session cleanup
app.delete('/api/gemini/practice/:sessionId', (req: Request, res: Response) => {
  const sessionId = sanitizeString(req.params.sessionId, 128);
  if (sessionId) {
    practiceSessions.delete(sessionId);
  }
  res.status(204).end();
});

const startServer = async () => {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amigo server running on http://localhost:${PORT}`);
  });
};

if (process.env.NODE_ENV !== 'production' || process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
