import { Link } from 'react-router-dom';

export default function AdminOperationsPage() {
  return (
    <section className="ledger-panel">
      <div className="ledger-panel-header">
        <div>
          <h1>Vận hành đăng ký (Giai đoạn 3)</h1>
          <p className="page-subtitle">
            Phân hệ quản lý Đợt đăng ký, Quy chế tín chỉ, Khảo sát nguyện vọng và Đối soát số liệu.
          </p>
        </div>
        <span className="badge badge-accent">Chờ triển khai Giai đoạn 3</span>
      </div>
      <p className="text-muted">
        Không gian này sẽ tích hợp cấu hình quy chế đa điều kiện, xuất snapshot sang Hot Path, mở/đóng
        đợt đăng ký và báo cáo đối soát cuối kỳ.
      </p>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/admin/academic" className="btn">
          Về Danh mục đào tạo
        </Link>
        <Link to="/admin/enrollment" className="btn">
          Sang Sinh viên & Ghi danh
        </Link>
      </div>
    </section>
  );
}
