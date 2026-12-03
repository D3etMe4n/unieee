import { describe, expect, it } from 'vitest';
import {
  decodeScheduleBitmaskHex,
  encodeScheduleSlotsToHex,
  formatScheduleSlotsVi,
  hasBitmaskConflict,
  isSlotActiveInWeek,
  SCHEDULE_HEX_LENGTH,
  SCHEDULE_WEEKS,
  slotsConflict,
  type ScheduleSlotLike,
} from '@/shared/lib/scheduleBitmask';

describe('scheduleBitmask', () => {
  it('decodes 640-char big-endian hex matching ScheduleBitmask.java (hi/lo 112-bit layout)', () => {
    // Week 1: Day 1 (Thứ 2), Period 1 -> bit = 0 -> lo = 1n, hi = 0n
    // Week 2: Day 5 (Thứ 6), Period 1 -> bit = (5-1)*16 + 0 = 64 -> hi = 1n, lo = 0n
    const week1Hex = '0000000000000000' + '0000000000000001';
    const week2Hex = '0000000000000001' + '0000000000000000';
    const zeroWeekHex = '0'.repeat(32);
    const fullHex = week1Hex + week2Hex + zeroWeekHex.repeat(SCHEDULE_WEEKS - 2);

    expect(fullHex).toHaveLength(SCHEDULE_HEX_LENGTH);

    const decoded = decodeScheduleBitmaskHex(fullHex);
    expect(decoded).toHaveLength(SCHEDULE_WEEKS);
    expect(decoded[0]).toBe(1n);
    expect(decoded[1]).toBe(1n << 64n);
    expect(decoded[2]).toBe(0n);

    const reEncoded = encodeScheduleSlotsToHex([
      { dayOfWeek: 1, startPeriod: 1, periodCount: 1, weeksMask: '1' + '0'.repeat(19) },
      { dayOfWeek: 5, startPeriod: 1, periodCount: 1, weeksMask: '01' + '0'.repeat(18) },
    ]);
    expect(reEncoded).toBe(fullHex);
  });

  it('throws on invalid bitmask hex length or non-hex characters', () => {
    expect(() => decodeScheduleBitmaskHex('0'.repeat(639))).toThrow();
    expect(() => decodeScheduleBitmaskHex('z'.repeat(640))).toThrow();
  });

  it('detects conflicts across weeks, days, and periods via hasBitmaskConflict and slotsConflict', () => {
    const slotMon1to3EvenWeeks: ScheduleSlotLike = {
      dayOfWeek: 1,
      startPeriod: 1,
      periodCount: 3,
      weeksMask: '0101'.repeat(5),
      roomCode: 'A101',
    };
    const slotMon3to4Week2Only: ScheduleSlotLike = {
      dayOfWeek: 1,
      startPeriod: 3,
      periodCount: 2,
      weeksMask: '01' + '0'.repeat(18),
      roomCode: 'B202',
    };
    const slotMon1to3OddWeeks: ScheduleSlotLike = {
      dayOfWeek: 1,
      startPeriod: 1,
      periodCount: 3,
      weeksMask: '1010'.repeat(5),
    };
    const slotMon4to5EvenWeeks: ScheduleSlotLike = {
      dayOfWeek: 1,
      startPeriod: 4,
      periodCount: 2,
      weeksMask: '0101'.repeat(5),
    };

    const hexEven = encodeScheduleSlotsToHex([slotMon1to3EvenWeeks]);
    const hexOverlap = encodeScheduleSlotsToHex([slotMon3to4Week2Only]);
    const hexOdd = encodeScheduleSlotsToHex([slotMon1to3OddWeeks]);
    const hexAdjacent = encodeScheduleSlotsToHex([slotMon4to5EvenWeeks]);

    expect(hasBitmaskConflict(hexEven, hexOverlap)).toBe(true);
    expect(hasBitmaskConflict(hexEven, hexOdd)).toBe(false);
    expect(hasBitmaskConflict(hexEven, hexAdjacent)).toBe(false);
    expect(hasBitmaskConflict(null, hexEven)).toBe(false);

    expect(slotsConflict([slotMon1to3EvenWeeks], [slotMon3to4Week2Only])).toBe(true);
    expect(slotsConflict([slotMon1to3EvenWeeks], [slotMon3to4Week2Only], 2)).toBe(true);
    expect(slotsConflict([slotMon1to3EvenWeeks], [slotMon3to4Week2Only], 4)).toBe(false);
    expect(slotsConflict([slotMon1to3EvenWeeks], [slotMon1to3OddWeeks])).toBe(false);
  });

  it('checks isSlotActiveInWeek boundaries and formats Vietnamese schedule descriptions', () => {
    const mask = '10000000000000000001';
    expect(isSlotActiveInWeek(mask, 1)).toBe(true);
    expect(isSlotActiveInWeek(mask, 2)).toBe(false);
    expect(isSlotActiveInWeek(mask, 20)).toBe(true);
    expect(isSlotActiveInWeek(mask, 0)).toBe(false);
    expect(isSlotActiveInWeek(mask, 21)).toBe(false);

    expect(formatScheduleSlotsVi([])).toBe('Chưa xếp lịch');
    expect(
      formatScheduleSlotsVi([
        { dayOfWeek: 1, startPeriod: 1, periodCount: 3, weeksMask: mask, roomCode: 'H1-201' },
        { dayOfWeek: 7, startPeriod: 5, periodCount: 1, weeksMask: mask },
      ]),
    ).toBe('Thứ 2 (Tiết 1–3, phòng H1-201); Chủ nhật (Tiết 5)');
  });
});
