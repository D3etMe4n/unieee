export type UserRole = 'STUDENT' | 'LECTURER' | 'ACADEMIC_ADMIN';

export interface AuthUser {
  subject: string;
  username: string;
  email: string | null;
  roles: UserRole[];
  studentId: string | null;
  lecturerId: string | null;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  expiresAtMs: number;
  user: AuthUser;
}
