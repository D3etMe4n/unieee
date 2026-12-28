import { afterEach, describe, expect, it, vi } from 'vitest';
import { createManagedSseStream, parseSseFrame, streamSse, type SseFrame } from '@/shared/api/sseClient';
import type { ParsedSseEvent, SseConnectionStatus, SseResyncReason } from '@/shared/api/sseTypes';

function createChunkedStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

function createHeldStream(chunks: string[]): {
  stream: ReadableStream<Uint8Array>;
  close: () => void;
} {
  const encoder = new TextEncoder();
  let streamController!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
    },
  });
  return {
    stream,
    close: () => {
      try {
        streamController.close();
      } catch {
        // already closed
      }
    },
  };
}

describe('sseClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses all 7 SSE event types across multi-chunk ReadableStream boundaries and sends Bearer header', async () => {
    const rawSse = [
      ': keepalive\n\n',
      'event: connected\n',
      'id: 1\n',
      'retry: 1500\n',
      'data: {"connectionId":"c-1","streamKind":"sections","retryMs":1500,"maxAgeSecs":300,"serverTime":"2026-09-01T08:00:00Z"}\n\n',
      'event: section_seat_changed\r\n',
      'data: {"termId":"term-1","sectionId":101,"availableSeats":12,"maxCapacity":50,"source":"TENTATIVE","ts":"2026-09-01T08:00:01Z"}\r\n\r\n',
      'event: enrollment_confirmed\n',
      'data: {"eventId":"ev-1","termId":"term-1","sectionId":101,"studentId":"stu-1","status":"CONFIRMED","availableSeats":12,"maxCapacity":50,"confirmedAt":"2026-09-01T08:00:02Z"}\n\n',
      'event: enrollment_reverted\n',
      'data: {"eventId":"ev-2","termId":"term-1","sectionId":102,"courseId":"c-2","studentId":"stu-1","action":"REGISTER","status":"REVERTED","reasonCode":"SECTION_FULL","reasonDetail":"Full","revertedAt":"2026-09-01T08:00:03Z"}\n\n',
      'event: gate_state_changed\n',
      'data: {"termId":"term-1","gateState":"OPEN","activeWindowId":"win-1","epoch":3,"issuedAt":"2026-09-01T08:00:04Z"}\n\n',
      'event: resync_required\n',
      'data: {"reason":"CONSUMER_LAGGED","skippedEvents":4,"termId":"term-1","ts":"2026-09-01T08:00:05Z"}\n\n',
      'event: reconnect_requested\n',
      'data: {"reason":"MAX_CONNECTION_AGE","retryMs":250,"ts":"2026-09-01T08:00:06Z"}\n\n',
    ].join('');

    // Split into arbitrary tiny chunks mid-line and mid-JSON
    const chunks: string[] = [];
    for (let i = 0; i < rawSse.length; i += 17) {
      chunks.push(rawSse.slice(i, i + 17));
    }

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(createChunkedStream(chunks), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const frames: SseFrame[] = [];
    const controller = new AbortController();
    await streamSse({
      path: '/api/v1/sse/sections?termId=term-1',
      token: 'jwt-secret-token',
      signal: controller.signal,
      onEvent: (frame) => frames.push(frame),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/sse/sections?termId=term-1');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer jwt-secret-token',
      Accept: 'text/event-stream',
    });

    const parsed = frames.map(parseSseFrame).filter((e): e is ParsedSseEvent => e !== null);
    expect(parsed.map((e) => e.event)).toEqual([
      'connected',
      'section_seat_changed',
      'enrollment_confirmed',
      'enrollment_reverted',
      'gate_state_changed',
      'resync_required',
      'reconnect_requested',
    ]);
    expect(parsed[0].retry).toBe(1500);
    expect(parsed[1].payload).toMatchObject({ sectionId: 101, availableSeats: 12, source: 'TENTATIVE' });
    expect(parsed[3].payload).toMatchObject({ reasonCode: 'SECTION_FULL', status: 'REVERTED' });
    expect(parsed[6].payload).toMatchObject({ reason: 'MAX_CONNECTION_AGE', retryMs: 250 });
  });

  it('honors reconnect_requested retryMs, triggers onResyncNeeded on resync_required & reconnect, and refreshes on 401', async () => {
    const firstStream = createHeldStream([
      'event: connected\ndata: {"connectionId":"c-1","streamKind":"personal","retryMs":5,"maxAgeSecs":60,"serverTime":"2026-09-01T08:00:00Z"}\n\n',
      'event: resync_required\ndata: {"reason":"CONSUMER_LAGGED","ts":"2026-09-01T08:00:01Z"}\n\n',
      'event: reconnect_requested\ndata: {"reason":"MAX_CONNECTION_AGE","retryMs":5,"ts":"2026-09-01T08:00:02Z"}\n\n',
    ]);
    const thirdStream = createHeldStream([
      'event: connected\ndata: {"connectionId":"c-2","streamKind":"personal","retryMs":5,"maxAgeSecs":60,"serverTime":"2026-09-01T08:00:03Z"}\n\n',
    ]);

    const fetchMock = vi
      .fn()
      // 1st attempt: connected + resync_required + reconnect_requested
      .mockResolvedValueOnce(new Response(firstStream.stream, { status: 200 }))
      // 2nd attempt: 401 -> triggers getToken(true)
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      // 3rd attempt: connected with refreshed token
      .mockResolvedValueOnce(new Response(thirdStream.stream, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const getToken = vi.fn(async (forceRefresh?: boolean) =>
      forceRefresh ? 'token-refreshed' : 'token-initial',
    );
    const statuses: SseConnectionStatus[] = [];
    const resyncs: SseResyncReason[] = [];
    const frames: ParsedSseEvent[] = [];

    let resolveReconnected!: () => void;
    const reconnectedPromise = new Promise<void>((resolve) => {
      resolveReconnected = resolve;
    });

    const managed = createManagedSseStream({
      buildPath: () => '/api/v1/sse/me?termId=term-1',
      getToken,
      baseBackoffMs: 5,
      maxBackoffMs: 10,
      randomFn: () => 0,
      onFrame: (frame) => frames.push(frame),
      onStatusChange: (s) => statuses.push(s),
      onResyncNeeded: (reason) => {
        resyncs.push(reason);
        if (reason === 'RECONNECTED') {
          resolveReconnected();
        }
      },
    });

    managed.start();
    await reconnectedPromise;
    managed.close();
    firstStream.close();
    thirdStream.close();

    expect(resyncs).toEqual(['CONSUMER_LAGGED', 'RECONNECTED']);
    expect(getToken).toHaveBeenCalledWith(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const thirdHeaders = (fetchMock.mock.calls[2][1] as RequestInit).headers as Record<string, string>;
    expect(thirdHeaders.Authorization).toBe('Bearer token-refreshed');
    expect(statuses).toContain('connected');
    expect(statuses[statuses.length - 1]).toBe('closed');
  });

  it('stops permanently on 403 and notifies onAuthError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('Forbidden', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);

    const statuses: SseConnectionStatus[] = [];
    let resolveAuthError!: (status: number) => void;
    const authErrorPromise = new Promise<number>((resolve) => {
      resolveAuthError = resolve;
    });

    const managed = createManagedSseStream({
      buildPath: () => '/api/v1/sse/me?termId=term-1',
      getToken: async () => 'token-1',
      onFrame: () => {},
      onStatusChange: (s) => statuses.push(s),
      onResyncNeeded: () => {},
      onAuthError: (code) => resolveAuthError(code),
    });

    managed.start();
    const authStatus = await authErrorPromise;

    expect(authStatus).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(managed.getStatus()).toBe('error');
    expect(statuses).toEqual(['connecting', 'error']);
    managed.close();
  });
});
