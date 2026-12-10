/** Request bodies for Ollama and an OpenAI-compatible local server. */

export interface LocalTurn {
  role: 'system' | 'user';
  content: string;
  /** Raw base64, no data: prefix. Ollama only. */
  images?: string[];
}

export function ollamaChatBody(model: string, messages: LocalTurn[], maxTokens: number): string {
  return JSON.stringify({
    model,
    messages: messages.map((message) => ({
      role: message.role,
      content: message.content,
      ...(message.images && message.images.length > 0 ? { images: message.images } : {})
    })),
    stream: false,
    think: false,
    options: { num_predict: maxTokens }
  });
}

function dataUrl(image: string): string {
  return image.startsWith('data:') ? image : `data:image/png;base64,${image}`;
}

/** OpenAI-style body used by llama.cpp and by mlx-vlm 0.8.4. */
export function openAiChatBody(model: string, messages: LocalTurn[], maxTokens: number): string {
  return JSON.stringify({
    model,
    messages: messages.map((message) => ({
      role: message.role,
      content: message.images && message.images.length > 0
        ? [
          { type: 'text', text: message.content },
          ...message.images.map((image) => ({ type: 'image_url', image_url: { url: dataUrl(image) } }))
        ]
        : message.content
    })),
    stream: false,
    max_tokens: maxTokens,
    temperature: 0
  });
}

/** mlx-vlm 0.8.4 and llama-server both serve this path. The server binds 127.0.0.1. */
export function chatPath(): string {
  return '/v1/chat/completions';
}

/** True while the server has not bound a port yet, or is still loading weights. */
export function startupStillLoading(status: number | null): boolean {
  return status === null || status === 503;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Completion tokens from an OpenAI-style body, or null when the server omitted them. */
export function readChatUsage(raw: unknown): number | null {
  if (raw === null || typeof raw !== 'object') return null;
  const usage = (raw as { usage?: { completion_tokens?: unknown } }).usage;
  const tokens = usage?.completion_tokens;
  if (typeof tokens !== 'number' || !Number.isFinite(tokens) || !(tokens > 0)) return null;
  return tokens;
}

/** Assistant text, or '' when the payload is not a finished answer. */
export function readChatText(raw: unknown, kind: 'ollama' | 'openai'): string {
  if (raw === null || typeof raw !== 'object') return '';
  const rec = raw as { done?: unknown; message?: { content?: unknown }; choices?: Array<{ message?: { content?: unknown } }> };
  if (kind === 'ollama') {
    if (rec.done !== true) return '';
    return textOf(rec.message?.content);
  }
  return textOf(rec.choices?.[0]?.message?.content);
}
