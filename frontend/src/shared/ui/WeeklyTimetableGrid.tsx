import { useMemo, useState } from 'react';
import {
  getDayLabelVi,
  isSlotActiveInWeek,
  SCHEDULE_DAYS_PER_WEEK,
  SCHEDULE_PERIODS_PER_DAY,
  SCHEDULE_WEEKS,
  type ScheduleSlotLike,
} from '@/shared/lib/scheduleBitmask';

export interface TimetableEntry {
  id: string;
  courseCode: string;
  courseName: string;
  sectionCode: string;
  status?: string;
  slots: readonly ScheduleSlotLike[];
}

export interface WeeklyTimetableGridProps {
  entries: readonly TimetableEntry[];
  selectedWeek?: number | 'ALL';
  onWeekChange?: (week: number | 'ALL') => void;
  title?: string;
  emptyMessage?: string;
}

interface PlacedSlot {
  entry: TimetableEntry;
  slot: ScheduleSlotLike;
  conflict: boolean;
  canSpan: boolean;
}

const DAYS = Array.from({ length: SCHEDULE_DAYS_PER_WEEK }, (_, idx) => idx + 1);
const PERIODS = Array.from({ length: SCHEDULE_PERIODS_PER_DAY }, (_, idx) => idx + 1);
const WEEKS = Array.from({ length: SCHEDULE_WEEKS }, (_, idx) => idx + 1);

function slotActiveForFilter(weeksMask: string, weekFilter: number | 'ALL'): boolean {
  if (weekFilter === 'ALL') {
    return weeksMask.includes('1');
  }
  return isSlotActiveInWeek(weeksMask, weekFilter);
}

function slotsOverlapForFilter(
  a: ScheduleSlotLike,
  b: ScheduleSlotLike,
  weekFilter: number | 'ALL',
): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) {
    return false;
  }
  const endA = a.startPeriod + a.periodCount - 1;
  const endB = b.startPeriod + b.periodCount - 1;
  if (a.startPeriod > endB || b.startPeriod > endA) {
    return false;
  }
  if (weekFilter !== 'ALL') {
    return isSlotActiveInWeek(a.weeksMask, weekFilter) && isSlotActiveInWeek(b.weeksMask, weekFilter);
  }
  for (let w = 1; w <= SCHEDULE_WEEKS; w += 1) {
    if (isSlotActiveInWeek(a.weeksMask, w) && isSlotActiveInWeek(b.weeksMask, w)) {
      return true;
    }
  }
  return false;
}

export function WeeklyTimetableGrid({
  entries,
  selectedWeek,
  onWeekChange,
  title = 'Ma trận thời khóa biểu theo tuần',
  emptyMessage = 'Chưa có lịch học nào phù hợp với tuần đang chọn.',
}: WeeklyTimetableGridProps) {
  const [internalWeek, setInternalWeek] = useState<number | 'ALL'>('ALL');
  const activeWeek = selectedWeek !== undefined ? selectedWeek : internalWeek;

  const handleWeekSelect = (raw: string) => {
    const next: number | 'ALL' = raw === 'ALL' ? 'ALL' : Number.parseInt(raw, 10);
    if (onWeekChange) {
      onWeekChange(next);
    } else {
      setInternalWeek(next);
    }
  };

  const { cellMap, skipCells, hasAnySlot, conflictCount } = useMemo(() => {
    const activeItems: Array<{ entry: TimetableEntry; slot: ScheduleSlotLike }> = [];
    for (const entry of entries) {
      for (const slot of entry.slots) {
        if (slotActiveForFilter(slot.weeksMask, activeWeek)) {
          activeItems.push({ entry, slot });
        }
      }
    }

    const conflictFlags = activeItems.map((item, idx) =>
      activeItems.some(
        (other, otherIdx) =>
          idx !== otherIdx &&
          item.entry.id !== other.entry.id &&
          slotsOverlapForFilter(item.slot, other.slot, activeWeek),
      ),
    );

    const cells = new Map<string, PlacedSlot[]>();
    const skips = new Set<string>();
    const periodOccupancy = new Map<string, number>();

    for (const { slot } of activeItems) {
      for (let offset = 0; offset < slot.periodCount; offset += 1) {
        const key = `${slot.dayOfWeek}-${slot.startPeriod + offset}`;
        periodOccupancy.set(key, (periodOccupancy.get(key) ?? 0) + 1);
      }
    }

    activeItems.forEach((item, idx) => {
      const { entry, slot } = item;
      const conflict = conflictFlags[idx];
      let canSpan = true;
      for (let offset = 0; offset < slot.periodCount; offset += 1) {
        const key = `${slot.dayOfWeek}-${slot.startPeriod + offset}`;
        if ((periodOccupancy.get(key) ?? 0) !== 1) {
          canSpan = false;
          break;
        }
      }

      if (canSpan) {
        const startKey = `${slot.dayOfWeek}-${slot.startPeriod}`;
        const list = cells.get(startKey) ?? [];
        list.push({ entry, slot, conflict, canSpan: true });
        cells.set(startKey, list);
        for (let offset = 1; offset < slot.periodCount; offset += 1) {
          skips.add(`${slot.dayOfWeek}-${slot.startPeriod + offset}`);
        }
      } else {
        for (let offset = 0; offset < slot.periodCount; offset += 1) {
          const pKey = `${slot.dayOfWeek}-${slot.startPeriod + offset}`;
          const list = cells.get(pKey) ?? [];
          list.push({ entry, slot, conflict, canSpan: false });
          cells.set(pKey, list);
        }
      }
    });

    const conflicts = conflictFlags.filter(Boolean).length;
    return {
      cellMap: cells,
      skipCells: skips,
      hasAnySlot: activeItems.length > 0,
      conflictCount: conflicts,
    };
  }, [entries, activeWeek]);

  return (
    <div className="timetable-wrapper">
      <div className="timetable-controls">
        <div>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <p className="page-subtitle">
            Khung lưới 7 ngày × 16 tiết học (đồng bộ bitmask 20 tuần).
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {conflictCount > 0 ? (
            <span className="badge badge-danger">Phát hiện {conflictCount} khung giờ trùng tiết</span>
          ) : null}
          <label className="field-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '0.5rem' }}>
            <span className="field-label">Lọc theo tuần:</span>
            <select
              className="select tabular-nums"
              value={String(activeWeek)}
              onChange={(e) => handleWeekSelect(e.target.value)}
              aria-label="Lọc thời khóa biểu theo tuần học"
            >
              <option value="ALL">Tất cả 20 tuần</option>
              {WEEKS.map((w) => (
                <option key={w} value={String(w)}>
                  Tuần {w}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {!hasAnySlot ? (
        <div className="notice-banner text-muted">{emptyMessage}</div>
      ) : (
        <div className="timetable-scroll">
          <table className="timetable-grid">
            <thead>
              <tr>
                <th>Tiết</th>
                {DAYS.map((day) => (
                  <th key={day}>{getDayLabelVi(day)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERIODS.map((period) => (
                <tr key={period}>
                  <td className="timetable-period-cell tabular-nums">Tiết {period}</td>
                  {DAYS.map((day) => {
                    const key = `${day}-${period}`;
                    if (skipCells.has(key)) {
                      return null;
                    }
                    const items = cellMap.get(key);
                    if (!items || items.length === 0) {
                      return <td key={key} />;
                    }
                    const singleSpanning = items.length === 1 && items[0].canSpan;
                    const rowSpan = singleSpanning ? items[0].slot.periodCount : 1;

                    return (
                      <td key={key} rowSpan={rowSpan}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', height: '100%' }}>
                          {items.map(({ entry, slot, conflict }, itemIdx) => {
                            const statusClass = conflict
                              ? 'slot-conflict'
                              : entry.status === 'RESERVED'
                                ? 'slot-reserved'
                                : '';
                            const endPeriod = slot.startPeriod + slot.periodCount - 1;
                            return (
                              <div
                                key={`${entry.id}-${slot.dayOfWeek}-${slot.startPeriod}-${slot.roomCode ?? ''}-${itemIdx}`}
                                className={`timetable-slot ${statusClass}`}
                              >
                                <span className="timetable-slot-code mono">
                                  {entry.sectionCode}
                                </span>
                                <span>{entry.courseName}</span>
                                <span className="timetable-slot-meta tabular-nums">
                                  Tiết {slot.startPeriod}–{endPeriod}
                                  {slot.roomCode ? `, phòng ${slot.roomCode}` : ''}
                                </span>
                                {conflict ? (
                                  <span className="badge badge-danger">Trùng lịch</span>
                                ) : entry.status === 'RESERVED' ? (
                                  <span className="badge badge-reserved">Đang giữ chỗ</span>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
