import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-3.5-flash-lite';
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
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY)?.trim();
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
  console.error(`[API Error ${status}]:`, message);
  res.status(status).json({ error: message });
};

const sendSse = (res: Response, payload: Record<string, unknown>) => {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
};

const ALLOWED_CATEGORIES = new Set(['school', 'friends', 'digital', 'custom']);
const CALM_THEMES = ['forest', 'ocean', 'space', 'mountain', 'abstract colors', 'floating', 'desert night'];

const buildSafetyDirective = (language: 'en' | 'mk'): string => {
  const adultPhrase =
    language === 'mk'
      ? 'родител или возрасно лице во кое имаш доверба (како родител, наставник, училишен психолог или член на семејството)'
      : 'a parent or a trusted adult (such as a parent, guardian, teacher, school counselor, or family member)';

  return `PLATFORM ROLE: You are Amigo, a warm, caring platform for first emotional support (прва емоционална поддршка) for children and teenagers.
CRITICAL MANDATORY SAFETY RULE (HIGHEST PRIORITY):
Carefully evaluate EVERY user message and scenario description for ANY sign, hint, or mention of:
1. Depressive thoughts, persistent sadness, hopelessness, feeling worthless, wanting to disappear, or self-harm / suicidal thoughts.
2. Violent behavior, aggression, threats, physical or emotional abuse, or harming oneself or others.
3. Peer violence, bullying, social exclusion with cruelty, harassment, or cyberbullying.

If ANY of these are detected (even mildly or indirectly):
- IMMEDIATELY STOP any roleplay or ordinary social coaching. Do NOT act as a bully, do NOT continue a violent/bullying scenario, and do NOT give advice to handle it alone.
- Respond directly as caring, supportive Amigo with warmth, empathy, and reassurance that they are not alone and none of this is their fault.
- EXCLUSIVELY and unmistakably direct them to talk to ${adultPhrase}.
- Every practical suggestion you offer MUST focus exclusively on opening up to a parent or trusted adult (for example, gently suggesting a simple first sentence they can say to start that conversation with their parent or trusted adult).
- Always write in clean plain text without markdown formatting (do not use **bold** or *italic* asterisks).`;
};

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
      generation_config: { thinking_level: 'minimal' },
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
    const langInstruction = language === 'mk' ? 'Macedonian (Cyrillic script)' : 'English';
    const safetyDirective = buildSafetyDirective(language);
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Analyze for ${userName}: "${description}"`,
      system_instruction: `${safetyDirective}

TASK: Help ${userName} emotionally understand and process this situation with warmth and depth.
- Provide 3 to 4 thoughtful insights. Each insight text should be rich, warm, and supportive (2-4 full sentences, not overly brief).
- If the situation involves ANY depressive thoughts, violence, or peer bullying/cyberbullying, ALL insights and the closing message MUST follow the CRITICAL MANDATORY SAFETY RULE and exclusively guide ${userName} toward talking to a parent or trusted adult.
- Language: ${langInstruction}.`,
      generation_config: { thinking_level: 'minimal' },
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
                  icon: { type: 'string', description: 'A single emoji character, e.g. 🤔, 💙, 💬' },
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
      generation_config: { thinking_level: 'minimal' },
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
      generation_config: { thinking_level: 'minimal' },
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
      generation_config: { thinking_level: 'minimal' },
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

interface PracticeContextInput {
  category: string;
  categoryName: string;
  userDescription: string;
  userName: string;
  age: number;
  isPro: boolean;
  language: 'en' | 'mk';
}

const parsePracticeContext = (body: Record<string, unknown> | undefined): PracticeContextInput | null => {
  const category = sanitizeString(body?.category, 32);
  if (!ALLOWED_CATEGORIES.has(category)) {
    return null;
  }
  return {
    category,
    categoryName: sanitizeString(body?.categoryName, 80) || category,
    userDescription: sanitizeString(body?.userDescription, MAX_TEXT_LENGTH),
    userName: sanitizeString(body?.userName, 80) || 'friend',
    age: sanitizeAge(body?.age) ?? 12,
    isPro: Boolean(body?.isPro),
    language: sanitizeLanguage(body?.language),
  };
};

const buildPracticeSystemInstruction = (ctx: PracticeContextInput): string => {
  const personaDescription = ctx.isPro
    ? `You are Amigo, a warm, empathetic peer mentor and first emotional support companion for ${ctx.userName} (${ctx.age}yo). Speak naturally, respectfully, and thoughtfully—like an understanding older friend who truly listens.`
    : `You are Amigo, a warm, kind, and supportive older sibling figure and first emotional support companion for ${ctx.userName} (${ctx.age}yo). Use clear, comforting, encouraging, and age-appropriate language.`;

  const scenarioInstruction = ctx.userDescription
    ? `The user wants to talk through and practice this situation: "${ctx.userDescription}".`
    : `Create a realistic, relatable everyday social or emotional scenario for a ${ctx.age}yo in the context of "${ctx.categoryName}".`;

  const langInstruction = ctx.language === 'mk' ? 'Macedonian (Cyrillic script)' : 'English';
  const safetyDirective = buildSafetyDirective(ctx.language);

  return `${safetyDirective}

${personaDescription}
Current context: ${ctx.categoryName}.
${scenarioInstruction}

CONVERSATION STYLE (when the situation is safe and does NOT trigger the safety rule above):
- Engage in a broad, rich, empathetic dialogue—NEVER give dry or overly short 1–2 sentence replies.
- Write fuller, natural conversational responses of 4 to 6 warm sentences (split into 1–2 short readable paragraphs when helpful).
- START BY: Vividly setting the scene in 2–3 sentences, acknowledging the feelings that might come up in this moment, and then opening the dialogue as the other person (or supportive companion) with a thoughtful message and open-ended question to ${ctx.userName}.
- ON EVERY REPLY: Listen carefully to what ${ctx.userName} shares, reflect and validate their emotions, expand the dialogue naturally with genuine care and helpful perspective, and ask an open, gentle follow-up question that keeps the conversation flowing.
- Use emojis naturally and sparingly to keep the tone warm.
- Language: ${langInstruction}.`;
};

const buildTranscriptFromHistory = (history: unknown): Array<Record<string, unknown>> => {
  if (!Array.isArray(history)) return [];
  const turns: Array<Record<string, unknown>> = [];
  for (const item of history.slice(-MAX_TRANSCRIPT_ITEMS)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const text = sanitizeString((item as { text?: unknown }).text, MAX_TEXT_LENGTH);
    if (!text) continue;
    if (role === 'user') {
      turns.push({ type: 'user_input', content: [{ type: 'text', text }] });
    } else if (role === 'ai') {
      turns.push({ type: 'model_output', content: [{ type: 'text', text }] });
    }
  }
  return turns;
};

// 6. Practice Room - start streaming roleplay session
app.post('/api/gemini/practice/start', async (req: Request, res: Response) => {
  const ctx = parsePracticeContext(req.body);
  if (!ctx) {
    res.status(400).json({ error: 'Invalid practice category.' });
    return;
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    sendJsonError(res, err);
    return;
  }

  const systemInstruction = buildPracticeSystemInstruction(ctx);
  const initialPrompt = `Hi Amigo, I'm ready to practice ${ctx.categoryName}.`;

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
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  sendSse(res, { type: 'session', sessionId });

  try {
    const stream = await ai.interactions.create({
      model: MODEL_NAME,
      input: initialPrompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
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
    console.error('[Practice Start Error]:', message);
    sendSse(res, { type: 'error', message });
  } finally {
    res.end();
  }
});

// 7. Practice Room - send message and stream reply
app.post('/api/gemini/practice/message', async (req: Request, res: Response) => {
  const sessionId = sanitizeString(req.body?.sessionId, 128);
  const message = sanitizeString(req.body?.message, MAX_TEXT_LENGTH);

  if (!message) {
    res.status(400).json({ error: 'message is required.' });
    return;
  }

  let session = sessionId ? practiceSessions.get(sessionId) : undefined;
  if (!session) {
    // Reconstruct stateless session (important for serverless cold starts / multi-instance deployments)
    const ctx = parsePracticeContext(req.body?.context);
    if (!ctx) {
      res.status(404).json({ error: 'Practice session expired or not found.' });
      return;
    }
    cleanupSessions();
    const initialPrompt = `Hi Amigo, I'm ready to practice ${ctx.categoryName}.`;
    session = {
      systemInstruction: buildPracticeSystemInstruction(ctx),
      transcript: [
        { type: 'user_input', content: [{ type: 'text', text: initialPrompt }] },
        ...buildTranscriptFromHistory(req.body?.history),
      ],
      updatedAt: Date.now(),
    };
    if (sessionId) {
      practiceSessions.set(sessionId, session);
    }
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
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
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
      generation_config: { thinking_level: 'minimal' },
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
    console.error('[Practice Message Error]:', errMessage);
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

export default app;
