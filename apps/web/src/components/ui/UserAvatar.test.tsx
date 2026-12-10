import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import UserAvatar from './UserAvatar';

describe('UserAvatar (QA BUG-05)', () => {
  it('shows the uploaded account photo', () => {
    render(<UserAvatar photoURL="https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg" name="Ada" />);
    expect(screen.getByTestId('user-avatar-photo').getAttribute('src')).toContain('a.jpg');
    expect(screen.queryByTestId('user-avatar-initial')).toBeNull();
  });

  it('shows the first letter when there is no photo', () => {
    render(<UserAvatar photoURL={null} name="ada" />);
    expect(screen.getByTestId('user-avatar-initial').textContent).toBe('A');
  });

  it('falls back to the letter when the photo fails, and retries a new photo', () => {
    const { rerender } = render(<UserAvatar photoURL="https://example.test/broken.jpg" name="Ada" />);
    fireEvent.error(screen.getByTestId('user-avatar-photo'));
    expect(screen.getByTestId('user-avatar-initial').textContent).toBe('A');
    rerender(<UserAvatar photoURL="https://example.test/new.jpg" name="Ada" />);
    expect(screen.getByTestId('user-avatar-photo').getAttribute('src')).toContain('new.jpg');
  });
});
