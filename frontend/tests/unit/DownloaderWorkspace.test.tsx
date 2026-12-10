import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DownloaderWorkspace } from '@/components/downloader/DownloaderWorkspace';

describe('DownloaderWorkspace', () => {
  it('updates platform detection indicator, validates invalid URL, and clears input', () => {
    render(<DownloaderWorkspace />);

    const input = screen.getByLabelText('Media URL');
    fireEvent.change(input, { target: { value: 'invalid-url' } });
    expect(screen.getByText(/Invalid URL/i)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'https://www.youtube.com/watch?v=abc' } });
    expect(screen.getByText(/Platform: YouTube/i)).toBeInTheDocument();

    const clearBtn = screen.getByLabelText('Clear URL');
    fireEvent.click(clearBtn);

    expect(input).toHaveValue('');
  });
});
