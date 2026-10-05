import OpenAI from 'openai';

// Works with OpenAI directly or any Responses-API gateway (e.g. OpenCode Zen: https://opencode.ai/zen/v1).
const apiKey = process.env.OPENAI_API_KEY?.trim();
const baseURL = process.env.OPENAI_BASE_URL?.trim() || undefined;
export const client = apiKey ? new OpenAI({ apiKey, baseURL }) : null;
export const MODEL = process.env.OPENAI_MODEL || 'gpt-6-luna';
export const MODEL_STRONG = process.env.OPENAI_MODEL_STRONG || MODEL;
const EFFORT = process.env.OPENAI_REASONING_EFFORT || 'low';
let effortSupported = true;

type Msg = { role: 'system' | 'user'; content: string };

function params(model: string, messages: Msg[], maxTokens: number) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const input = messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: m.content }));
  const p: Record<string, unknown> = { model, instructions: system || undefined, input, max_output_tokens: maxTokens, store: false };
  if (effortSupported && /^(gpt-[5-9]|o\d)/.test(model)) p.reasoning = { effort: EFFORT };
  return p;
}

async function withEffortFallback<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    if (effortSupported && e?.status === 400 && /reasoning|effort/i.test(String(e?.message))) {
      effortSupported = false;
      return fn();
    }
    throw e;
  }
}

export async function* streamChat(messages: Msg[], model = MODEL, maxTokens = 1200): AsyncGenerator<string> {
  if (!client) throw new Error('No OpenAI key configured');
  const stream: any = await withEffortFallback(() => client.responses.create({ ...params(model, messages, maxTokens), stream: true } as any));
  for await (const ev of stream) {
    if (ev.type === 'response.output_text.delta' && ev.delta) yield ev.delta as string;
    else if (ev.type === 'error' || ev.type === 'response.failed') throw new Error(ev.message ?? ev.response?.error?.message ?? 'LLM stream failed');
  }
}

async function text(messages: Msg[], model: string, maxTokens: number, json: boolean): Promise<string> {
  if (!client) throw new Error('No OpenAI key configured');
  // The Responses API requires the word "json" in the input (not just instructions) for json_object mode.
  const msgs = json ? [...messages, { role: 'user' as const, content: 'Respond with the JSON object only.' }] : messages;
  const p = { ...params(model, msgs, maxTokens), ...(json ? { text: { format: { type: 'json_object' } } } : {}) };
  const res: any = await withEffortFallback(() => client.responses.create(p as any));
  return (res.output_text ?? '').trim();
}

export async function chatJson(messages: Msg[], model = MODEL, maxTokens = 800): Promise<any> {
  const t = await text(messages, model, maxTokens, true);
  const m = t.match(/\{[\s\S]*\}/);
  return JSON.parse(m ? m[0] : '{}');
}

export const chatText = (messages: Msg[], model = MODEL, maxTokens = 400) => text(messages, model, maxTokens, false);
