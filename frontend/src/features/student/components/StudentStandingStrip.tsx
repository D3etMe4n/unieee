import { formatCurrencyVnd, translateStudentStatus } from '@/shared/lib/formatters';
import { StatusBadge, type BadgeTone } from '@/shared/ui/StatusBadge';
import { AlertTriangleIcon } from '@/shared/ui/icons';
import type { StudentProfileResponse } from '@/features/student/types';

interface StudentStandingStripProps {
  profile: StudentProfileResponse;
}

function getAcademicStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'confirmed';
    case 'ON_LEAVE':
      return 'reserved';
    default:
      return 'danger';
  }
}

export function StudentStandingStrip({ profile }: StudentStandingStripProps) {
  const showWarningBanner = !profile.eligibleForRegistration || profile.enrollmentBlocked;
  const hasDebt = profile.tuitionDebt > 0 && !profile.tuitionExempt;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <section className="standing-strip" aria-label="Hồ sơ học vụ sinh viên">
        <div className="standing-cell">
          <span className="standing-label">Mã sinh viên</span>
          <span className="standing-value mono">{profile.studentCode}</span>
        </div>

        <div className="standing-cell">
          <span className="standing-label">Họ và tên</span>
          <span className="standing-value">{profile.fullName}</span>
        </div>

        <div className="standing-cell">
          <span className="standing-label">Khóa / Ngành</span>
          <span className="standing-value">
            <span className="mono">{profile.cohortCode}</span> —{' '}
            <span className="mono">{profile.majorCode}</span> ({profile.facultyCode})
          </span>
        </div>

        <div className="standing-cell">
          <span className="standing-label">Trạng thái học vụ</span>
          <div>
            <StatusBadge
              label={translateStudentStatus(profile.academicStatus)}
              tone={getAcademicStatusTone(profile.academicStatus)}
            />
          </div>
        </div>

        <div className="standing-cell">
          <span className="standing-label">GPA tích lũy</span>
          <span className="standing-value tabular-nums">{profile.cumulativeGpa.toFixed(2)}</span>
        </div>

        <div className="standing-cell">
          <span className="standing-label">Tín chỉ tích lũy</span>
          <span className="standing-value tabular-nums">{profile.earnedCredits} TC</span>
        </div>

        <div className="standing-cell">
          <span className="standing-label">Công nợ học phí</span>
          <span
            className={`standing-value tabular-nums ${hasDebt ? 'seat-available-zero' : ''}`}
          >
            {formatCurrencyVnd(profile.tuitionDebt)}
            {profile.tuitionExempt ? ' (Miễn giảm)' : ''}
          </span>
        </div>
      </section>

      {showWarningBanner ? (
        <div className="notice-banner notice-banner-warn" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 650 }}>
            <AlertTriangleIcon />
            <span>
              {profile.enrollmentBlocked
                ? 'Tài khoản đang bị khóa quyền đăng ký học phần'
                : 'Hồ sơ hiện chưa đủ điều kiện đăng ký tín chỉ'}
            </span>
          </div>
          <p style={{ margin: '0.35rem 0 0' }}>
            {hasDebt
              ? `Công nợ học phí hiện tại là ${formatCurrencyVnd(profile.tuitionDebt)}. Vui lòng hoàn tất nghĩa vụ học phí hoặc liên hệ Phòng Tài chính / Đào tạo để mở lại quyền đăng ký.`
              : 'Vui lòng kiểm tra trạng thái học vụ hoặc liên hệ Phòng Đào tạo để được hỗ trợ.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
