import type { SectionRosterEntryResponse } from '@/features/lecturer/api/lecturerApi';
import { translateActionType, translateEnrollmentState } from '@/shared/lib/formatters';

const UTF8_BOM = '\uFEFF';
const CSV_HEADERS = [
  'STT',
  'Mã sinh viên',
  'Họ và tên',
  'Email',
  'Khóa',
  'Hình thức đăng ký',
  'Trạng thái',
] as const;

function escapeCsvCell(raw: string | number | null | undefined): string {
  const value = raw === null || raw === undefined ? '' : String(raw);
  const formulaSafe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildRosterCsvContent(entries: readonly SectionRosterEntryResponse[]): string {
  const rows: string[] = [CSV_HEADERS.map(escapeCsvCell).join(',')];

  entries.forEach((entry, index) => {
    const row = [
      index + 1,
      entry.studentCode,
      entry.fullName,
      entry.email,
      entry.cohortCode,
      translateActionType(entry.actionType),
      translateEnrollmentState(entry.status),
    ];
    rows.push(row.map(escapeCsvCell).join(','));
  });

  return `${UTF8_BOM}${rows.join('\r\n')}\r\n`;
}

export function buildRosterCsvFilename(sectionCode: string): string {
  const sanitized = sectionCode
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `danh-sach-lop-${sanitized || 'lop-hoc-phan'}.csv`;
}

export function downloadRosterCsv(
  sectionCode: string,
  entries: readonly SectionRosterEntryResponse[],
): void {
  const content = buildRosterCsvContent(entries);
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = buildRosterCsvFilename(sectionCode);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
