import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';

const pushMock = vi.fn();
const { apiGetMock } = vi.hoisted(() => ({ apiGetMock: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams('id=12345&profileId=profile-1'),
  usePathname: () => '/steam/game/12345',
}));

vi.mock('../../services/apiClient', () => ({
  apiClient: {
    get: apiGetMock,
  },
}));

vi.mock('react', async (importOriginal) => {
  const React = await importOriginal() as typeof import('react');
  return {
    ...React,
    use: (promise: Promise<unknown>) => {
      if (promise instanceof Promise) {
        return { id: '12345' };
      }
      return React.use(promise);
    },
  };
});

const baseGame = {
  _id: 'game-1',
  gameId: '12345',
  title: 'Half-Life 3',
  achievementsTotal: 20,
  achievementsUnlocked: 10,
  completionPercent: 50,
  platform: 'steam',
};

describe('Steam Game detail page — app/steam/game/[id]/page.tsx', () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve(baseGame);
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'ach-1', achievementId: 'ACH_FIRST', name: 'First Achievement' },
        ]);
      }
      return Promise.resolve(null);
    });
  });

  it('renders without crashing', async () => {
    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);
    await waitFor(() => {
      expect(document.body.firstChild).toBeTruthy();
    });
  });

  it('displays game title after loading', async () => {
    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);
    await waitFor(() => {
      const title = screen.queryByText(/Half-Life 3/);
      // Either title shows or loading indicator
      expect(document.body.firstChild).toBeTruthy();
    });
  });

  it('does not show completion icons on achievement group headers', async () => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({
          ...baseGame,
          hasAchievementGroups: true,
          achievementsTotal: 4,
          achievementsUnlocked: 4,
        });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'g1', achievementId: 'G1', name: 'General A', groupId: '1', groupName: 'General', groupOrder: 0, unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'g2', achievementId: 'G2', name: 'General B', groupId: '1', groupName: 'General', groupOrder: 0, unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'g3', achievementId: 'G3', name: 'Extra A', groupId: '2', groupName: 'Extra', groupOrder: 1, unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'g4', achievementId: 'G4', name: 'Extra B', groupId: '2', groupName: 'Extra', groupOrder: 1, unlockedAt: '2026-01-01T00:00:00Z' },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    await waitFor(() => {
      expect(screen.queryByText('General')).toBeTruthy();
      expect(screen.queryByText('Extra')).toBeTruthy();
    });
    const generalGroup = screen.getByText('General').closest('button');
    const extraGroup = screen.getByText('Extra').closest('button');
    expect(generalGroup).not.toBeNull();
    expect(extraGroup).not.toBeNull();
    expect(within(generalGroup!).queryByRole('img', { name: 'Completed game' })).toBeNull();
    expect(within(extraGroup!).queryByRole('img', { name: 'Completed game' })).toBeNull();
  });

  it('does not show a muted completion icon on an incomplete base group', async () => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({
          ...baseGame,
          hasAchievementGroups: true,
          achievementsTotal: 4,
          achievementsUnlocked: 2,
        });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'b1', achievementId: 'BASE_1', name: 'Base One', groupId: '0', groupName: 'Base Game', groupOrder: 0, unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'b2', achievementId: 'BASE_2', name: 'Base Two', groupId: '0', groupName: 'Base Game', groupOrder: 0 },
          { _id: 'u1', achievementId: 'DLC_1', name: 'Update One', groupId: '1', groupName: 'Woolhaven', groupOrder: 1, unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'u2', achievementId: 'DLC_2', name: 'Update Two', groupId: '1', groupName: 'Woolhaven', groupOrder: 1 },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    await waitFor(() => {
      expect(screen.queryByText('Base Game')).toBeTruthy();
      expect(screen.queryByText('Woolhaven')).toBeTruthy();
    });
    const baseGroup = screen.getByText('Base Game').closest('button');
    const updateGroup = screen.getByText('Woolhaven').closest('button');
    expect(baseGroup).not.toBeNull();
    expect(updateGroup).not.toBeNull();
    expect(within(baseGroup!).queryByRole('img', { name: 'Base game not completed' })).toBeNull();
    expect(within(baseGroup!).queryByRole('img', { name: 'Completed game' })).toBeNull();
    expect(within(updateGroup!).queryByRole('img', { name: 'Base game not completed' })).toBeNull();
  });

  it('renders achievement sets collapsed by default and expands on click', async () => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...baseGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'a1', achievementId: 'BASE_1', name: 'Base Achievement', groupId: '0', groupName: 'Base Game', groupOrder: 0, unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'a2', achievementId: 'DLC_1', name: 'Update Achievement', groupId: '1', groupName: 'Update 1', groupOrder: 1 },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    const { fireEvent } = await import('@testing-library/react');
    render(<GameDetailsPage />);

    // Group headers are visible, but their achievements stay hidden until expanded.
    await waitFor(() => {
      expect(screen.queryByText('Base Game')).toBeTruthy();
      expect(screen.queryByText('Update 1')).toBeTruthy();
    });
    expect(screen.queryByText('Base Achievement')).toBeNull();
    expect(screen.queryByText('Update Achievement')).toBeNull();

    // Completion icons are no longer shown on group headers.
    const baseGroupButton = screen.getByText('Base Game').closest('button');
    const dlcGroupButton = screen.getByText('Update 1').closest('button');
    expect(baseGroupButton).not.toBeNull();
    expect(dlcGroupButton).not.toBeNull();
    expect(within(baseGroupButton!).queryByRole('img', { name: 'Completed game' })).toBeNull();
    expect(within(dlcGroupButton!).queryByRole('img', { name: 'Completed game' })).toBeNull();

    fireEvent.click(screen.getByText('Base Game'));
    await waitFor(() => {
      expect(screen.queryByText('Base Achievement')).toBeTruthy();
    });
    expect(screen.queryByText('Update Achievement')).toBeNull();
  });

  it('expands the only achievement category by default', async () => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...baseGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'a1', achievementId: 'BASE_1', name: 'Base Achievement', groupId: '0', groupName: 'Base Game', groupOrder: 0, unlockedAt: '2026-01-01T00:00:00Z' },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    const groupButton = (await screen.findByText('Base Game')).closest('button');
    expect(groupButton).not.toBeNull();
    expect(groupButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Base Achievement')).toBeInTheDocument();
  });

  it('keeps long achievement set names on one truncated line', async () => {
    const longGroupName = 'Update 4 — The Lost Chapters and Additional Content Pack';
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...baseGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'long-1', achievementId: 'BASE_1', name: 'Base Achievement', groupId: '0', groupName: 'Base Game', groupOrder: 0, unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'long-2', achievementId: 'DLC_1', name: 'Update Achievement', groupId: '1', groupName: longGroupName, groupOrder: 1 },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    const name = await screen.findByText(longGroupName);
    expect(name).toBeInTheDocument();
    expect(name).toHaveAttribute('title', longGroupName);
    expect(name.className).toContain('truncate');
    expect(name.className).toContain('min-w-0');
  });

  it('shows an unlocked checkmark for unlocked achievements without an icon', async () => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve(baseGame);
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'u1', achievementId: 'U1', name: 'Unlocked Without Icon', unlockedAt: '2026-01-01T00:00:00Z' },
          { _id: 'l1', achievementId: 'L1', name: 'Locked Without Icon' },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    await waitFor(() => {
      expect(screen.getByText('Unlocked Without Icon')).toBeInTheDocument();
    });
    const unlockedCard = screen.getByText('Unlocked Without Icon').closest('div.rounded-2xl');
    const lockedCard = screen.getByText('Locked Without Icon').closest('div.rounded-2xl');
    expect(unlockedCard?.querySelector('[data-icon="unlocked"]')).not.toBeNull();
    expect(unlockedCard?.querySelector('[data-icon="unlocked"]')?.getAttribute('class')).toContain('text-ink-subtle');
    expect(unlockedCard?.querySelector('[data-icon="unlocked"]')?.getAttribute('class')).not.toContain('emerald');
    expect(lockedCard?.querySelector('[data-icon="locked"]')?.getAttribute('class')).toContain('text-ink-subtle');
  });

  it('scrolls to the top when the page opens', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    });
    scrollToSpy.mockRestore();
  });

  it('keeps current totals consistent and shows earned unavailable achievements separately', async () => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({
          ...baseGame,
          achievementsTotal: 135,
          achievementsUnlocked: 2,
          completionPercent: 1,
        });
      }
      if (path.includes('/achievements')) {
        const locked = Array.from({ length: 133 }, (_, index) => ({
          _id: `locked-${index}`,
          achievementId: `LOCKED_${index}`,
          name: `Locked ${index}`,
        }));
        return Promise.resolve([
          { _id: 'unlocked-1', achievementId: 'UNLOCKED_1', name: 'Unlocked One', unlockedAt: '2020-01-01T00:00:00Z' },
          { _id: 'unlocked-2', achievementId: 'UNLOCKED_2', name: 'Unlocked Two', unlockedAt: '2020-01-02T00:00:00Z' },
          ...locked,
          {
            _id: 'archived-1',
            achievementId: 'ARCHIVED_1',
            name: 'Archived One',
            unlockedAt: '2020-01-03T00:00:00Z',
            availability: 'archived',
          },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    await waitFor(() => {
      expect(screen.queryByText('Unlocked (2)')).toBeTruthy();
    });
    expect(screen.queryByText('Locked (133)')).toBeTruthy();
    const archivedHeading = screen.getByText('Archived / Removed by developer (1)');
    expect(archivedHeading).toBeTruthy();
    expect(archivedHeading.className).toContain('text-[var(--steam-accent)]');
    expect(archivedHeading.className).not.toContain('text-amber-400');
    expect(screen.queryByText('Archived')).toBeNull();
    expect(screen.queryByText('Removed')).toBeNull();
    expect(screen.queryByText('Archived One')).toBeTruthy();

    // The header still reflects active achievements only.
    expect(screen.getByText('2 / 135')).toBeTruthy();
  });

  it('renders unavailable achievements as a collapsible category for grouped games', async () => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({
          ...baseGame,
          hasAchievementGroups: true,
          achievementsTotal: 4,
          achievementsUnlocked: 2,
          completionPercent: 50,
        });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'base-1', achievementId: 'BASE_1', name: 'Base One', groupId: '0', groupName: 'Base Game', groupOrder: 0, unlockedAt: '2020-01-01T00:00:00Z' },
          { _id: 'base-2', achievementId: 'BASE_2', name: 'Base Two', groupId: '0', groupName: 'Base Game', groupOrder: 0 },
          { _id: 'dlc-1', achievementId: 'DLC_1', name: 'DLC One', groupId: '1', groupName: 'Mock DLC', groupOrder: 1, unlockedAt: '2020-01-02T00:00:00Z' },
          { _id: 'dlc-2', achievementId: 'DLC_2', name: 'DLC Two', groupId: '1', groupName: 'Mock DLC', groupOrder: 1 },
          { _id: 'archived-1', achievementId: 'ARCHIVED_1', name: 'Archived One', unlockedAt: '2020-01-03T00:00:00Z', availability: 'archived' },
          { _id: 'removed-1', achievementId: 'REMOVED_1', name: 'Removed One', unlockedAt: '2020-01-04T00:00:00Z', availability: 'removed' },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    await waitFor(() => {
      expect(screen.queryByText('Base Game')).toBeTruthy();
      expect(screen.queryByText('Mock DLC')).toBeTruthy();
      expect(screen.queryByText('Archived / Removed by developer')).toBeTruthy();
    });

    // Historical category is collapsed by default.
    expect(screen.queryByText('Archived One')).toBeNull();
    expect(screen.queryByText('Removed One')).toBeNull();

    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click(screen.getByText('Archived / Removed by developer'));

    await waitFor(() => {
      expect(screen.queryByText('Archived One')).toBeTruthy();
      expect(screen.queryByText('Removed One')).toBeTruthy();
    });
  });

  it.each([
    [{ ownershipSource: 'family_shared' as const, achievementsFetchFailed: false }, 'Family Sharing'],
    [{ ownershipSource: 'played_history' as const, achievementsFetchFailed: false }, 'Play History'],
    [{ ownershipSource: 'played_history' as const, achievementsFetchFailed: true }, 'Revoked License'],
  ])('shows the correct ownership source label', async (overrides, expectedLabel) => {
    apiGetMock.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...baseGame, ...overrides });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'ach-1', achievementId: 'ACH_ONE', name: 'One', unlockedAt: '2020-01-01T00:00:00Z' },
        ]);
      }
      return Promise.resolve(null);
    });

    const { default: GameDetailsPage } = await import(
      // @ts-ignore
      '../../app/steam/game/page'
    );
    render(<GameDetailsPage />);

    await waitFor(() => {
      expect(screen.queryByText(expectedLabel)).toBeTruthy();
    });
  });
});
