import { env } from '@/shared/lib/env';

export interface SseFrame {
  event: string;
  id?: string;
  retry?: number;
  data: string;
}

export interface SseStreamOptions {
  path: string;
  token: string;
  signal: AbortSignal;
  onEvent: (frame: SseFrame) => void;
  onError?: (error: unknown) => void;
}

/**
 * Fetch-based SSE reader so authenticated streams can attach `Authorization: Bearer`
 * headers (native `EventSource` does not support custom headers).
 */
export async function streamSse({
  path,
  token,
  signal,
  onEvent,
  onError,
}: SseStreamOptions): Promise<void> {
  try {
    const response = await fetch(`${env.apiBaseUrl}${path}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      signal,
    });

    if (!response.ok || !response.body) {
      throw new Error(`SSE connection failed with HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let eventName = 'message';
    let eventId: string | undefined;
    let retryMs: number | undefined;
    let dataLines: string[] = [];

    const flushFrame = () => {
      if (dataLines.length === 0) {
        return;
      }
      onEvent({
        event: eventName,
        id: eventId,
        retry: retryMs,
        data: dataLines.join('\n'),
      });
      eventName = 'message';
      eventId = undefined;
      retryMs = undefined;
      dataLines = [];
    };

    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) {
        flushFrame();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).replace(/\r$/, '');
        buffer = buffer.slice(newlineIdx + 1);
        if (line === '') {
          flushFrame();
        } else if (!line.startsWith(':')) {
          const sepIdx = line.indexOf(':');
          const field = sepIdx === -1 ? line : line.slice(0, sepIdx);
          const rawVal = sepIdx === -1 ? '' : line.slice(sepIdx + 1);
          const val = rawVal.startsWith(' ') ? rawVal.slice(1) : rawVal;
          if (field === 'event') {
            eventName = val;
          } else if (field === 'id') {
            eventId = val;
          } else if (field === 'retry') {
            const parsed = Number.parseInt(val, 10);
            if (Number.isFinite(parsed)) {
              retryMs = parsed;
            }
          } else if (field === 'data') {
            dataLines.push(val);
          }
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }
  } catch (error) {
    if (!signal.aborted && onError) {
      onError(error);
    }
  }
}
