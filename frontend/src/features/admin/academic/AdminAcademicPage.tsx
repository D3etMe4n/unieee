import { Link } from 'react-router-dom';

export default function AdminAcademicPage() {
  return (
    <section className="ledger-panel">
      <div className="ledger-panel-header">
        <div>
          <h1>Danh mục đào tạo (Giai đoạn 3)</h1>
          <p className="page-subtitle">
            Phân hệ quản trị Học kỳ, Khoa, Ngành, Chương trình khung, Học phần và Lớp học phần.
          </p>
        </div>
        <span className="badge badge-accent">Chờ triển khai Giai đoạn 3</span>
      </div>
      <p className="text-muted">
        Route này đã được tách chunk độc lập (<span className="mono">admin</span>) và bảo vệ bằng{' '}
        <span className="mono">RoleGuard (ACADEMIC_ADMIN)</span>. Các biểu mẫu CRUD học vụ sẽ được
        bổ sung trong Giai đoạn 3 mà không ảnh hưởng tới Cổng Sinh viên và Giảng viên.
      </p>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/admin/operations" className="btn">
          Sang Vận hành đăng ký
        </Link>
        <Link to="/admin/enrollment" className="btn">
          Sang Sinh viên & Ghi danh
        </Link>
      </div>
    </section>
  );
}
