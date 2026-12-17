export const SCHEDULE_WEEKS = 20;
export const SCHEDULE_DAYS_PER_WEEK = 7;
export const SCHEDULE_PERIODS_PER_DAY = 16;
export const SCHEDULE_HEX_LENGTH = SCHEDULE_WEEKS * 32;

const HEX_PATTERN = /^[0-9a-fA-F]{640}$/;

export interface ScheduleSlotLike {
  dayOfWeek: number;
  startPeriod: number;
  periodCount: number;
  weeksMask: string;
  roomCode?: string | null;
}

const DAY_LABELS_VI: Record<number, string> = {
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
  7: 'Chủ nhật',
};

export function getDayLabelVi(dayOfWeek: number): string {
  return DAY_LABELS_VI[dayOfWeek] ?? `Thứ ${dayOfWeek + 1}`;
}

/**
 * Decodes a 640-character big-endian hex string (compatible with ScheduleBitmask.java
 * and Rust [u128; 20]) into an array of 20 112-bit week bitmasks (`bigint`).
 */
export function decodeScheduleBitmaskHex(hex: string): bigint[] {
  if (!HEX_PATTERN.test(hex)) {
    throw new Error(`Chuỗi bitmask lịch học phải gồm đúng ${SCHEDULE_HEX_LENGTH} ký tự hex.`);
  }
  const weeks: bigint[] = new Array<bigint>(SCHEDULE_WEEKS);
  for (let w = 0; w < SCHEDULE_WEEKS; w += 1) {
    const offset = w * 32;
    const hiHex = hex.slice(offset, offset + 16);
    const loHex = hex.slice(offset + 16, offset + 32);
    const hi = BigInt(`0x${hiHex}`);
    const lo = BigInt(`0x${loHex}`);
    weeks[w] = (hi << 64n) | lo;
  }
  return weeks;
}

export function encodeScheduleSlotsToHex(slots: readonly ScheduleSlotLike[]): string {
  const weekMasks = new Array<bigint>(SCHEDULE_WEEKS).fill(0n);
  for (const slot of slots) {
    if (
      slot.dayOfWeek < 1 ||
      slot.dayOfWeek > SCHEDULE_DAYS_PER_WEEK ||
      slot.startPeriod < 1 ||
      slot.startPeriod > SCHEDULE_PERIODS_PER_DAY ||
      slot.periodCount < 1 ||
      slot.startPeriod + slot.periodCount - 1 > SCHEDULE_PERIODS_PER_DAY
    ) {
      continue;
    }
    const baseBit = (slot.dayOfWeek - 1) * SCHEDULE_PERIODS_PER_DAY + (slot.startPeriod - 1);
    let weekBits = 0n;
    for (let offset = 0; offset < slot.periodCount; offset += 1) {
      weekBits |= 1n << BigInt(baseBit + offset);
    }
    for (let w = 0; w < SCHEDULE_WEEKS; w += 1) {
      if (slot.weeksMask.charAt(w) === '1') {
        weekMasks[w] |= weekBits;
      }
    }
  }

  let out = '';
  const lowMask = (1n << 64n) - 1n;
  for (let w = 0; w < SCHEDULE_WEEKS; w += 1) {
    const hi = (weekMasks[w] >> 64n) & lowMask;
    const lo = weekMasks[w] & lowMask;
    out += hi.toString(16).padStart(16, '0') + lo.toString(16).padStart(16, '0');
  }
  return out;
}

export function hasBitmaskConflict(
  hexA: string | null | undefined,
  hexB: string | null | undefined,
): boolean {
  if (!hexA || !hexB) {
    return false;
  }
  const weeksA = decodeScheduleBitmaskHex(hexA);
  const weeksB = decodeScheduleBitmaskHex(hexB);
  for (let w = 0; w < SCHEDULE_WEEKS; w += 1) {
    if ((weeksA[w] & weeksB[w]) !== 0n) {
      return true;
    }
  }
  return false;
}

export function isSlotActiveInWeek(weeksMask: string, weekIndex1Based: number): boolean {
  if (weekIndex1Based < 1 || weekIndex1Based > SCHEDULE_WEEKS) {
    return false;
  }
  return weeksMask.charAt(weekIndex1Based - 1) === '1';
}

function periodsOverlap(a: ScheduleSlotLike, b: ScheduleSlotLike): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) {
    return false;
  }
  const endA = a.startPeriod + a.periodCount - 1;
  const endB = b.startPeriod + b.periodCount - 1;
  return a.startPeriod <= endB && b.startPeriod <= endA;
}

export function slotsConflict(
  slotsA: readonly ScheduleSlotLike[],
  slotsB: readonly ScheduleSlotLike[],
  weekFilter?: number | null,
): boolean {
  for (const slotA of slotsA) {
    for (const slotB of slotsB) {
      if (!periodsOverlap(slotA, slotB)) {
        continue;
      }
      if (weekFilter !== undefined && weekFilter !== null) {
        if (
          isSlotActiveInWeek(slotA.weeksMask, weekFilter) &&
          isSlotActiveInWeek(slotB.weeksMask, weekFilter)
        ) {
          return true;
        }
        continue;
      }
      for (let w = 1; w <= SCHEDULE_WEEKS; w += 1) {
        if (
          isSlotActiveInWeek(slotA.weeksMask, w) &&
          isSlotActiveInWeek(slotB.weeksMask, w)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export function formatSlotVi(slot: ScheduleSlotLike): string {
  const day = getDayLabelVi(slot.dayOfWeek);
  const endPeriod = slot.startPeriod + slot.periodCount - 1;
  const periods =
    slot.periodCount <= 1 ? `Tiết ${slot.startPeriod}` : `Tiết ${slot.startPeriod}–${endPeriod}`;
  const roomPart = slot.roomCode ? `, phòng ${slot.roomCode}` : '';
  return `${day} (${periods}${roomPart})`;
}

export function formatScheduleSlotsVi(slots: readonly ScheduleSlotLike[] | null | undefined): string {
  if (!slots || slots.length === 0) {
    return 'Chưa xếp lịch';
  }
  return slots.map(formatSlotVi).join('; ');
}
