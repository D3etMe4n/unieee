import type { UserRole } from '@/shared/auth/types';

export interface DemoAccount {
  username: string;
  password: string;
  role: UserRole;
  roleLabelVi: string;
  displayName: string;
  scenarioVi: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    username: 'admin01',
    password: 'Admin@123',
    role: 'ACADEMIC_ADMIN',
    roleLabelVi: 'Phòng Đào tạo',
    displayName: 'Quản trị viên Học vụ',
    scenarioVi: 'Quản trị danh mục đào tạo, quy chế tín chỉ, đợt đăng ký và đối soát.',
  },
  {
    username: 'gv.demo01',
    password: 'Lecturer@123',
    role: 'LECTURER',
    roleLabelVi: 'Giảng viên',
    displayName: 'TS. Nguyễn Minh Tuấn',
    scenarioVi: 'Giảng viên Khoa CNTT (FIT) — phụ trách nhiều lớp học phần có sinh viên.',
  },
  {
    username: 'gv.demo02',
    password: 'Lecturer@123',
    role: 'LECTURER',
    roleLabelVi: 'Giảng viên',
    displayName: 'PGS.TS. Trần Thu Hà',
    scenarioVi: 'Giảng viên SE / AI / Toán — lịch giảng dạy đa dạng học phần.',
  },
  {
    username: 'sv.demo01',
    password: 'Student@123',
    role: 'STUDENT',
    roleLabelVi: 'Sinh viên',
    displayName: 'Nguyễn Văn An',
    scenarioVi: 'Hồ sơ sạch, công nợ 0đ, môn CS201 đạt điểm C (hỗ trợ đăng ký học cải thiện).',
  },
  {
    username: 'sv.demo02',
    password: 'Student@123',
    role: 'STUDENT',
    roleLabelVi: 'Sinh viên',
    displayName: 'Trần Thị Bình',
    scenarioVi: 'CS201 đạt điểm F (đăng ký học lại), chưa đủ điều kiện tiên quyết CS203/CS301.',
  },
  {
    username: 'sv.demo03',
    password: 'Student@123',
    role: 'STUDENT',
    roleLabelVi: 'Sinh viên',
    displayName: 'Lê Quốc Cường',
    scenarioVi: 'Đang nợ học phí 4.500.000đ — kiểm thử chặn đăng ký theo quy chế công nợ.',
  },
];

export const ROLE_LABELS_VI: Record<UserRole, string> = {
  STUDENT: 'Sinh viên',
  LECTURER: 'Giảng viên',
  ACADEMIC_ADMIN: 'Phòng Đào tạo',
};
