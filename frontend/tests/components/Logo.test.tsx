import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import Logo from '../../components/Logo';

const usePathnameMock = vi.fn(() => '/');

vi.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
}));

describe('Logo', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/');
  });

  it('renders the application name', () => {
    render(<Logo />);
    const wordmark = screen.getByText('CPAK');
    expect(wordmark).toBeInTheDocument();
    expect(wordmark.className).toContain('tracking-[0.02em]');
    expect(wordmark.className).toContain('text-[#e0e8f5]');
    expect(wordmark.className).not.toContain('tracking-[-');
    expect(screen.getByText(/Cross Platform/i)).toBeInTheDocument();
    expect(screen.getByText(/Achievement Keeper/i)).toBeInTheDocument();
  });

  it('renders the new emblem icon asset next to the wordmark', () => {
    const { container } = render(<Logo />);
    const icon = container.querySelector('img');
    expect(icon).toHaveAttribute('src', '/favicon.svg');
    const frame = icon?.closest('[aria-hidden="true"]');
    expect(frame).toBeTruthy();
    expect(frame?.className).not.toMatch(/\bborder\b|\bbg-/);
    expect(frame?.className).toContain('h-14');
    expect(frame?.className).toContain('w-14');
  });

  it('keeps the icon and wordmark at mobile size but hides the tagline in compact mode', () => {
    const { container } = render(<Logo compact />);
    expect(screen.getByText('CPAK')).toBeInTheDocument();
    expect(screen.queryByText(/Cross Platform/i)).not.toBeInTheDocument();
    const icon = container.querySelector('img');
    expect(icon).toHaveAttribute('src', '/favicon.svg');
    const frame = icon?.closest('[aria-hidden="true"]');
    expect(frame?.className).toContain('h-11');
    expect(frame?.className).toContain('w-11');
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
