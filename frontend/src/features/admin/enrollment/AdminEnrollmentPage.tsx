import { Link } from 'react-router-dom';

export default function AdminEnrollmentPage() {
  return (
    <section className="ledger-panel">
      <div className="ledger-panel-header">
        <div>
          <h1>Sinh viên & Ghi danh (Giai đoạn 3)</h1>
          <p className="page-subtitle">
            Phân hệ cấp phát tài khoản Sinh viên/Giảng viên, nhập điểm và can thiệp ghi danh ngoài giờ mở cổng.
          </p>
        </div>
        <span className="badge badge-accent">Chờ triển khai Giai đoạn 3</span>
      </div>
      <p className="text-muted">
        Mọi thao tác can thiệp ghi danh (<span className="mono">ADMIN_ADD</span>,{' '}
        <span className="mono">ADMIN_DROP</span>, <span className="mono">ADMIN_TRANSFER</span>)
        trong Giai đoạn 3 sẽ hiển thị cảnh báo Single-Writer Gate khi học kỳ đang{' '}
        <span className="mono">REGISTRATION_OPEN</span>.
      </p>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/admin/academic" className="btn">
          Về Danh mục đào tạo
        </Link>
        <Link to="/admin/operations" className="btn">
          Sang Vận hành đăng ký
        </Link>
      </div>
    </section>
  );
}
