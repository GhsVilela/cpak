import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Logo from '../../components/Logo';

const usePathnameMock = vi.fn(() => '/');

vi.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
}));

describe('Logo', () => {
  it('renders the application name', () => {
    render(<Logo />);
    expect(screen.getByText('cpak')).toBeInTheDocument();
    expect(screen.getByText(/Cross Platform/i)).toBeInTheDocument();
    expect(screen.getByText(/Achievement Keeper/i)).toBeInTheDocument();
  });

  it('renders the new icon asset next to the wordmark', () => {
    const { container } = render(<Logo />);
    const icon = container.querySelector('img');
    expect(icon).toHaveAttribute('src', '/favicon.svg');
    expect(icon?.closest('[aria-hidden="true"]')).toBeTruthy();
  });

  it('renders a link back to the home page', () => {
    render(<Logo />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/');
  });

  it('renders the redesigned emblem instead of bracket characters', () => {
    const { container } = render(<Logo />);
    expect(container.textContent).not.toMatch(/[\[\]]/);
    expect(container.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });

  it('does not treat the Xbox setup guide as an Xbox library page', () => {
    usePathnameMock.mockReturnValue('/xbox-guide');
    render(<Logo />);
    expect(screen.getByRole('link').className).not.toContain('group-xbox');
  });

  it('applies steam class on steam pages', () => {
    usePathnameMock.mockReturnValue('/steam');
    render(<Logo />);
    const link = screen.getByRole('link');
    expect(link.className).toContain('group-steam');
  });

  it('applies xbox class on xbox pages', () => {
    usePathnameMock.mockReturnValue('/xbox');
    render(<Logo />);
    const link = screen.getByRole('link');
    expect(link.className).toContain('group-xbox');
  });

  it('applies playstation class on playstation pages', () => {
    usePathnameMock.mockReturnValue('/playstation');
    render(<Logo />);
    const link = screen.getByRole('link');
    expect(link.className).toContain('group-playstation');
  });
});
