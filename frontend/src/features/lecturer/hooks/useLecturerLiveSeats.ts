import { useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchTermSeatsOptional,
  type OptionalTermSeatsResult,
  type SectionSeatResponse,
} from '@/features/lecturer/api/lecturerApi';
import { createManagedSseStream } from '@/shared/api/sseClient';
import type {
  SseConnectionStatus,
  SseGateStateChangedPayload,
  SseSectionSeatChangedPayload,
} from '@/shared/api/sseTypes';
import type { ApiClient } from '@/shared/api/useApiClient';
import { useAuth } from '@/shared/auth/AuthContext';
import type { GateState } from '@/shared/lib/types';

export interface LiveSeatOverlay {
  availableSeats: number;
  maxCapacity: number;
  source: 'TENTATIVE' | 'CONFIRMED' | 'SNAPSHOT';
  updatedAt: string | null;
}

export interface UseLecturerLiveSeatsParams {
  termId: string;
  isRegistrationOpen: boolean;
  sectionIds: readonly number[];
  initialSeats: OptionalTermSeatsResult | null;
  api: ApiClient;
}

export interface UseLecturerLiveSeatsResult {
  liveSeatsBySectionId: ReadonlyMap<number, LiveSeatOverlay>;
  sseStatus: SseConnectionStatus;
  sseDegraded: boolean;
  gateState: GateState | null;
  hotPathOnline: boolean;
}

function toSeatMap(seats: readonly SectionSeatResponse[]): Map<number, LiveSeatOverlay> {
  const map = new Map<number, LiveSeatOverlay>();
  for (const seat of seats) {
    map.set(seat.sectionId, {
      availableSeats: seat.availableSeats,
      maxCapacity: seat.maxCapacity,
      source: 'SNAPSHOT',
      updatedAt: null,
    });
  }
  return map;
}

export function useLecturerLiveSeats({
  termId,
  isRegistrationOpen,
  sectionIds,
  initialSeats,
  api,
}: UseLecturerLiveSeatsParams): UseLecturerLiveSeatsResult {
  const { getValidAccessToken } = useAuth();
  const [liveSeatsBySectionId, setLiveSeatsBySectionId] = useState<Map<number, LiveSeatOverlay>>(
    () => new Map(),
  );
  const [sseStatus, setSseStatus] = useState<SseConnectionStatus>('idle');
  const [sseDegraded, setSseDegraded] = useState(false);
  const [gateState, setGateState] = useState<GateState | null>(null);
  const [hotPathOnline, setHotPathOnline] = useState(false);

  const apiRef = useRef(api);
  apiRef.current = api;
  const getTokenRef = useRef(getValidAccessToken);
  getTokenRef.current = getValidAccessToken;

  useEffect(() => {
    if (!isRegistrationOpen || !initialSeats || !initialSeats.available) {
      setLiveSeatsBySectionId(new Map());
      setHotPathOnline(false);
      return;
    }
    setLiveSeatsBySectionId(toSeatMap(initialSeats.seats));
    setHotPathOnline(true);
  }, [isRegistrationOpen, initialSeats]);

  const sectionIdsCsv = useMemo(() => {
    if (sectionIds.length === 0) {
      return '';
    }
    return sectionIds.slice(0, 500).join(',');
  }, [sectionIds]);

  useEffect(() => {
    if (!isRegistrationOpen || !termId || !sectionIdsCsv) {
      setSseStatus('idle');
      setSseDegraded(false);
      setGateState(null);
      return undefined;
    }

    let cancelled = false;
    setSseDegraded(false);

    const stream = createManagedSseStream({
      buildPath: () =>
        `/api/v1/sse/sections?termId=${encodeURIComponent(termId)}&sectionIds=${encodeURIComponent(sectionIdsCsv)}`,
      getToken: (forceRefresh) => getTokenRef.current(forceRefresh),
      onStatusChange: (nextStatus) => {
        if (cancelled) {
          return;
        }
        setSseStatus(nextStatus);
        if (nextStatus === 'connected') {
          setSseDegraded(false);
          setHotPathOnline(true);
        }
      },
      onFrame: (frame) => {
        if (cancelled) {
          return;
        }
        if (frame.event === 'section_seat_changed') {
          const payload = frame.payload as SseSectionSeatChangedPayload;
          if (payload.termId !== termId) {
            return;
          }
          setLiveSeatsBySectionId((prev) => {
            const next = new Map(prev);
            next.set(payload.sectionId, {
              availableSeats: payload.availableSeats,
              maxCapacity: payload.maxCapacity,
              source: payload.source,
              updatedAt: payload.ts,
            });
            return next;
          });
        } else if (frame.event === 'gate_state_changed') {
          const payload = frame.payload as SseGateStateChangedPayload;
          if (payload.termId === termId) {
            setGateState(payload.gateState);
          }
        }
      },
      onResyncNeeded: () => {
        if (cancelled) {
          return;
        }
        void fetchTermSeatsOptional(apiRef.current, termId)
          .then((res) => {
            if (cancelled || !res.available) {
              return;
            }
            setHotPathOnline(true);
            setLiveSeatsBySectionId(toSeatMap(res.seats));
          })
          .catch(() => {
            // Gracefully ignore transient Hot Path resync failure for lecturer view.
          });
      },
      onError: () => {
        if (!cancelled) {
          setSseDegraded(true);
        }
      },
      onAuthError: () => {
        if (!cancelled) {
          setSseDegraded(true);
        }
      },
    });

    stream.start();

    return () => {
      cancelled = true;
      stream.close();
    };
  }, [termId, isRegistrationOpen, sectionIdsCsv]);

  return {
    liveSeatsBySectionId,
    sseStatus,
    sseDegraded,
    gateState,
    hotPathOnline,
  };
}
