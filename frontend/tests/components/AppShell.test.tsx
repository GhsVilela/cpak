import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

const usePathnameMock = vi.fn(() => '/steam');

vi.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import AppShell from '../../components/AppShell';

describe('AppShell', () => {
  beforeEach(() => {
    usePathnameMock.mockReturnValue('/steam');
  });

  it('renders desktop and mobile navigation plus the active page', () => {
    render(
      <AppShell>
        <p>Library content</p>
      </AppShell>,
    );

    expect(screen.getByText('Library content')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Steam' })).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'Xbox' })).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'PlayStation' })).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'Settings' })).toHaveLength(2);
  });

  it('marks the current platform active on both navigation surfaces', () => {
    render(<AppShell>content</AppShell>);
    const steamLinks = screen.getAllByRole('link', { name: 'Steam' });
    for (const link of steamLinks) {
      expect(link).toHaveAttribute('aria-current', 'page');
    }
    expect(screen.getAllByRole('link', { name: 'Xbox' })[0]).not.toHaveAttribute('aria-current');
  });

  it('shows the active page name in the mobile top bar', () => {
    const cases: [string, string][] = [
      ['/settings', 'Settings'],
      ['/settings/edit/p1', 'Edit profile'],
      ['/setup', 'Add account'],
      ['/xbox-guide', 'Xbox setup'],
      ['/steam', 'steam library'],
    ];
    for (const [path, label] of cases) {
      usePathnameMock.mockReturnValue(path);
      const { container, unmount } = render(<AppShell>content</AppShell>);
      expect(container.querySelector('header')).toHaveTextContent(label);
      unmount();
    }
  });

  it('keeps Settings active for setup and guide routes', () => {
    usePathnameMock.mockReturnValue('/setup');
    render(<AppShell>content</AppShell>);
    const settingsLinks = screen.getAllByRole('link', { name: 'Settings' });
    for (const link of settingsLinks) {
      expect(link).toHaveAttribute('aria-current', 'page');
    }
  });

  it('scopes platform accents from the current route, including game details', () => {
    usePathnameMock.mockReturnValue('/playstation/game/NPWR123');
    const { container } = render(<AppShell>content</AppShell>);
    expect(container.firstChild).toHaveAttribute('data-platform', 'playstation');
  });

  it('uses a neutral accent for settings and the Xbox guide', () => {
    usePathnameMock.mockReturnValue('/xbox-guide');
    const { container } = render(<AppShell>content</AppShell>);
    expect(container.firstChild).toHaveAttribute('data-platform', 'neutral');
    expect(screen.getAllByRole('link', { name: 'Settings' })[0]).toHaveAttribute('aria-current', 'page');
  });
});
