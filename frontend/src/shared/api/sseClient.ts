import type {
  ParsedSseEvent,
  SseConnectionStatus,
  SseResyncReason,
} from '@/shared/api/sseTypes';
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

export class SseHttpError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? `SSE connection failed with HTTP ${status}`);
    this.name = 'SseHttpError';
    this.status = status;
  }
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

    if (!response.ok) {
      throw new SseHttpError(response.status);
    }
    if (!response.body) {
      throw new Error('SSE response did not include a readable body.');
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
            if (Number.isFinite(parsed) && parsed >= 0) {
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
    if (!signal.aborted) {
      if (onError) {
        onError(error);
      } else {
        throw error;
      }
    }
  }
}

export function parseSseFrame(frame: SseFrame): ParsedSseEvent | null {
  try {
    const payload = JSON.parse(frame.data) as Record<string, unknown>;
    return {
      event: frame.event,
      id: frame.id,
      retry: frame.retry,
      payload,
    } as ParsedSseEvent;
  } catch {
    return null;
  }
}

export interface ManagedSseOptions {
  buildPath: () => string;
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
  onFrame: (frame: ParsedSseEvent) => void;
  onStatusChange: (status: SseConnectionStatus) => void;
  onResyncNeeded: (reason: SseResyncReason) => void;
  onAuthError?: (status: number) => void;
  onError?: (error: unknown) => void;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  randomFn?: () => number;
}

export interface ManagedSseStream {
  start: () => void;
  close: () => void;
  getStatus: () => SseConnectionStatus;
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function createManagedSseStream(options: ManagedSseOptions): ManagedSseStream {
  const {
    buildPath,
    getToken,
    onFrame,
    onStatusChange,
    onResyncNeeded,
    onAuthError,
    onError,
    baseBackoffMs = 1_000,
    maxBackoffMs = 30_000,
    randomFn = Math.random,
  } = options;

  let status: SseConnectionStatus = 'idle';
  let lifecycleController: AbortController | null = null;
  let activeRequestController: AbortController | null = null;

  const setStatus = (next: SseConnectionStatus) => {
    if (status !== next) {
      status = next;
      onStatusChange(next);
    }
  };

  const runLoop = async (outerSignal: AbortSignal) => {
    let attempt = 0;
    let serverRetryMs: number | null = null;
    let forceTokenRefresh = false;
    let pendingReconnectResync = false;

    while (!outerSignal.aborted) {
      setStatus(attempt === 0 && !pendingReconnectResync ? 'connecting' : 'reconnecting');

      const token = await getToken(forceTokenRefresh);
      forceTokenRefresh = false;

      if (outerSignal.aborted) {
        break;
      }

      if (!token) {
        setStatus('error');
        onAuthError?.(401);
        break;
      }

      const reqController = new AbortController();
      activeRequestController = reqController;
      const onOuterAbort = () => reqController.abort();
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });

      let streamError: unknown = null;
      let reconnectDelayOverride: number | null = null;
      let reconnectRequested = false;

      await streamSse({
        path: buildPath(),
        token,
        signal: reqController.signal,
        onEvent: (rawFrame) => {
          if (rawFrame.retry !== undefined) {
            serverRetryMs = rawFrame.retry;
          }

          const parsed = parseSseFrame(rawFrame);
          if (!parsed) {
            return;
          }

          if (parsed.event === 'connected') {
            const payload = parsed.payload as { retryMs?: number };
            if (typeof payload.retryMs === 'number' && Number.isFinite(payload.retryMs)) {
              serverRetryMs = payload.retryMs;
            }
            attempt = 0;
            setStatus('connected');
            if (pendingReconnectResync) {
              pendingReconnectResync = false;
              onResyncNeeded('RECONNECTED');
            }
          } else if (parsed.event === 'resync_required') {
            const payload = parsed.payload as {
              reason?: 'CONSUMER_LAGGED' | 'UPSTREAM_RECONNECTED';
            };
            onResyncNeeded(payload.reason ?? 'CONSUMER_LAGGED');
          } else if (parsed.event === 'reconnect_requested') {
            const payload = parsed.payload as { retryMs?: number };
            reconnectRequested = true;
            pendingReconnectResync = true;
            if (typeof payload.retryMs === 'number' && Number.isFinite(payload.retryMs)) {
              reconnectDelayOverride = payload.retryMs;
            }
            onFrame(parsed);
            reqController.abort();
            return;
          }

          onFrame(parsed);
        },
        onError: (err) => {
          streamError = err;
        },
      });

      outerSignal.removeEventListener('abort', onOuterAbort);
      if (activeRequestController === reqController) {
        activeRequestController = null;
      }

      if (outerSignal.aborted) {
        break;
      }

      if (streamError instanceof SseHttpError) {
        if (streamError.status === 403) {
          setStatus('error');
          onAuthError?.(403);
          break;
        }
        if (streamError.status === 401) {
          forceTokenRefresh = true;
        }
      }

      if (streamError && !reconnectRequested) {
        onError?.(streamError);
      }

      let waitMs: number;
      if (reconnectRequested) {
        waitMs = reconnectDelayOverride ?? serverRetryMs ?? baseBackoffMs;
      } else {
        attempt += 1;
        const expDelay = Math.min(maxBackoffMs, baseBackoffMs * 2 ** (attempt - 1));
        const jitterFactor = 0.75 + Math.min(1, Math.max(0, randomFn())) * 0.5;
        const jittered = Math.min(maxBackoffMs, Math.floor(expDelay * jitterFactor));
        waitMs = serverRetryMs !== null ? Math.min(maxBackoffMs, Math.max(serverRetryMs, jittered)) : jittered;
      }

      setStatus('reconnecting');
      await sleepWithAbort(waitMs, outerSignal);
    }

    if (outerSignal.aborted) {
      setStatus('closed');
    }
  };

  return {
    start() {
      if (lifecycleController && !lifecycleController.signal.aborted) {
        return;
      }
      lifecycleController = new AbortController();
      void runLoop(lifecycleController.signal);
    },
    close() {
      if (lifecycleController && !lifecycleController.signal.aborted) {
        lifecycleController.abort();
      }
      if (activeRequestController && !activeRequestController.signal.aborted) {
        activeRequestController.abort();
      }
      setStatus('closed');
    },
    getStatus() {
      return status;
    },
  };
}
