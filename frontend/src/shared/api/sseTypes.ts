import type { EnrollmentAction, GateState } from '@/shared/lib/types';

export interface SseConnectedPayload {
  connectionId: string;
  streamKind: 'sections' | 'personal';
  retryMs: number;
  maxAgeSecs: number;
  serverTime: string;
}

export interface SseSectionSeatChangedPayload {
  termId: string;
  sectionId: number;
  availableSeats: number;
  maxCapacity: number;
  source: 'TENTATIVE' | 'CONFIRMED';
  ts: string;
}

export interface SseEnrollmentConfirmedPayload {
  eventId: string;
  termId: string;
  sectionId: number;
  studentId: string;
  status: string;
  availableSeats: number;
  maxCapacity: number;
  confirmedAt: string;
}

export interface SseEnrollmentRevertedPayload {
  eventId: string;
  termId: string;
  sectionId: number;
  courseId: string;
  studentId: string;
  action: EnrollmentAction;
  status: 'REVERTED';
  reasonCode: string;
  reasonDetail: string;
  revertedAt: string;
}

export interface SseGateStateChangedPayload {
  termId: string;
  gateState: GateState;
  activeWindowId: string | null;
  epoch: number;
  issuedAt: string;
}

export interface SseResyncRequiredPayload {
  reason: 'CONSUMER_LAGGED' | 'UPSTREAM_RECONNECTED';
  skippedEvents?: number;
  termId?: string;
  ts: string;
}

export interface SseReconnectRequestedPayload {
  reason: 'MAX_CONNECTION_AGE' | 'SERVER_SHUTDOWN';
  retryMs: number;
  ts: string;
}

export type SseConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'closed';

export type SseResyncReason = 'CONSUMER_LAGGED' | 'UPSTREAM_RECONNECTED' | 'RECONNECTED';

export type ParsedSseEvent =
  | { event: 'connected'; id?: string; retry?: number; payload: SseConnectedPayload }
  | {
      event: 'section_seat_changed';
      id?: string;
      retry?: number;
      payload: SseSectionSeatChangedPayload;
    }
  | {
      event: 'enrollment_confirmed';
      id?: string;
      retry?: number;
      payload: SseEnrollmentConfirmedPayload;
    }
  | {
      event: 'enrollment_reverted';
      id?: string;
      retry?: number;
      payload: SseEnrollmentRevertedPayload;
    }
  | {
      event: 'gate_state_changed';
      id?: string;
      retry?: number;
      payload: SseGateStateChangedPayload;
    }
  | {
      event: 'resync_required';
      id?: string;
      retry?: number;
      payload: SseResyncRequiredPayload;
    }
  | {
      event: 'reconnect_requested';
      id?: string;
      retry?: number;
      payload: SseReconnectRequestedPayload;
    }
  | {
      event: string;
      id?: string;
      retry?: number;
      payload: unknown;
    };
