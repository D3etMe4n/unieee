import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Fallback UI displays structured Vietnamese recovery instructions.
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="auth-page">
          <div className="auth-container">
            <section className="auth-card" role="alert">
              <h1>Ứng dụng gặp sự cố hiển thị</h1>
              <p className="text-muted">
                {this.state.message || 'Đã xảy ra lỗi không mong muốn trong giao diện.'}
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.location.reload()}
                >
                  Tải lại trang
                </button>
              </div>
            </section>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
