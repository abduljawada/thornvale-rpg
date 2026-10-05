import OpenAI from 'openai';

const apiKey = process.env.OPENAI_API_KEY?.trim();
export const client = apiKey ? new OpenAI({ apiKey }) : null;
export const MODEL = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
export const MODEL_STRONG = process.env.OPENAI_MODEL_STRONG || MODEL;
const EFFORT = process.env.OPENAI_REASONING_EFFORT || 'low';
let effortSupported = true;

type Msg = { role: 'system' | 'user'; content: string };

function params(model: string, messages: Msg[], maxTokens: number) {
  const p: Record<string, unknown> = { model, messages, max_completion_tokens: maxTokens };
  if (effortSupported && /^(gpt-5|o\d)/.test(model)) p.reasoning_effort = EFFORT;
  return p;
}

async function withEffortFallback<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    if (effortSupported && e?.status === 400 && /reasoning/i.test(String(e?.message))) {
      effortSupported = false;
      return fn();
    }
    throw e;
  }
}

export async function* streamChat(messages: Msg[], model = MODEL, maxTokens = 1200): AsyncGenerator<string> {
  if (!client) throw new Error('No OpenAI key configured');
  const stream = await withEffortFallback(() => client.chat.completions.create({ ...params(model, messages, maxTokens), stream: true } as any) as any);
  for await (const chunk of stream as any) {
    const d = chunk.choices?.[0]?.delta?.content;
    if (d) yield d as string;
  }
}

export async function chatJson(messages: Msg[], model = MODEL, maxTokens = 800): Promise<any> {
  if (!client) throw new Error('No OpenAI key configured');
  const res: any = await withEffortFallback(() => client.chat.completions.create({ ...params(model, messages, maxTokens), response_format: { type: 'json_object' } } as any));
  return JSON.parse(res.choices[0]?.message?.content ?? '{}');
}

export async function chatText(messages: Msg[], model = MODEL, maxTokens = 400): Promise<string> {
  if (!client) throw new Error('No OpenAI key configured');
  const res: any = await withEffortFallback(() => client.chat.completions.create(params(model, messages, maxTokens) as any));
  return (res.choices[0]?.message?.content ?? '').trim();
}
