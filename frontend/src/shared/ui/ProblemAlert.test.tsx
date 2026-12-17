import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError } from '@/shared/api/problemDetail';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

describe('ProblemAlert', () => {
  it('renders nothing when error is null or undefined', () => {
    const { container } = render(<ProblemAlert error={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders Vietnamese title, message, errorCode badge, Retry-After hint, field errors, and dismiss button', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    const err = new ApiProblemError(
      {
        type: 'urn:unieee:error:VALIDATION_FAILED',
        title: 'Bad Request',
        status: 400,
        detail: 'Validation failed',
        instance: '/api/v1/surveys/1/my-wishes',
        errorCode: 'VALIDATION_FAILED',
        errors: {
          priority: 'Độ ưu tiên phải từ 1 đến 5',
          note: 'Ghi chú tối đa 500 ký tự',
        },
      },
      10,
    );

    render(<ProblemAlert error={err} onDismiss={onDismiss} />);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Dữ liệu không hợp lệ')).toBeInTheDocument();
    expect(screen.getByText('VALIDATION_FAILED')).toBeInTheDocument();
    expect(
      screen.getByText('Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại các trường thông tin.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Thời gian chờ đề xuất: 10 giây.')).toBeInTheDocument();
    expect(screen.getByText('priority')).toBeInTheDocument();
    expect(screen.getByText(/Độ ưu tiên phải từ 1 đến 5/)).toBeInTheDocument();
    expect(screen.getByText('note')).toBeInTheDocument();
    expect(screen.getByText(/Ghi chú tối đa 500 ký tự/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Đóng thông báo lỗi' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
