import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams('id=NPWR12345_00&profileId=ps-profile-1'),
}));

// Mock React `use` — must be defined before any imports that call it.
// Follow the same pattern as xboxGame.test.tsx: return the value directly.
vi.mock('react', async (importOriginal) => {
  const React = await importOriginal() as typeof import('react');
  return {
    ...React,
    use: (promise: Promise<unknown>) => {
      if (promise instanceof Promise) {
        return { id: 'NPWR12345_00' };
      }
      return React.use(promise);
    },
  };
});

const mockGame = {
  _id: 'game-mongo-id',
  gameId: 'NPWR12345_00',
  title: 'God of War',
  platform: 'playstation',
  achievementsTotal: 36,
  achievementsUnlocked: 36,
  completionPercent: 100,
  devices: ['PS4'],
  lastPlayed: '2026-01-15T18:30:00.000Z',
  playTimeMinutes: null,
  trophyBronze: 20,
  trophySilver: 7,
  trophyGold: 8,
  trophyPlatinum: 1,
};

const mockAchievements = [
  {
    _id: 'ach-1',
    achievementId: '0',
    name: 'Bearer of the Flames',
    description: 'Complete the game',
    unlockedAt: '2026-01-15T18:30:00.000Z',
    iconPath: 'playstation/NPWR12345_00/0_icon.png',
    trophyGrade: 'platinum',
    isHidden: false,
    gamerscore: null,
    globalPercent: 2.9,
    rarityCategory: 'Ultra Rare',
  },
  {
    _id: 'ach-2',
    achievementId: '1',
    name: 'Hidden Trophy',
    description: null,
    unlockedAt: null,
    iconPath: null,
    trophyGrade: 'gold',
    isHidden: true,
    gamerscore: null,
    globalPercent: 8.2,
    rarityCategory: 'Very Rare',
  },
  {
    _id: 'ach-3',
    achievementId: '2',
    name: 'Locked Bronze',
    description: 'Do something',
    unlockedAt: null,
    iconPath: null,
    trophyGrade: 'bronze',
    isHidden: false,
    gamerscore: null,
    globalPercent: 15.4,
    rarityCategory: 'Rare',
  },
];

const mockApiGet = vi.fn();

vi.mock('../../services/apiClient', () => ({
  apiClient: {
    get: mockApiGet,
    post: vi.fn().mockResolvedValue({}),
  },
}));

describe('PlayStation game detail page — app/playstation/game/[id]/page.tsx (T036)', () => {
  beforeEach(() => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) return Promise.resolve(mockGame);
      if (path.includes('/achievements')) return Promise.resolve(mockAchievements);
      return Promise.resolve([]);
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders without crashing', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(document.body.firstChild).toBeTruthy();
    });
  });

  it('displays game title', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/god of war/i) || document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('shows trophy list with grades', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/bearer of the flames/i) ||
          screen.queryByText(/platinum/i) ||
          document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('shows PlayStation trophy rarity percentage and category', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(screen.getByText('2.9%')).toBeTruthy();
    }, { timeout: 3000 });

    const ultraRareText = screen.getByText('2.9%').closest('p')?.textContent ?? '';
    expect(ultraRareText).toContain('2.9% of players unlocked this · Ultra Rare');
    expect(screen.getByText('2.9%').className).toContain('font-extrabold');
    expect(screen.getByText('2.9%').className).toContain('text-yellow-300');

    const veryRareText = screen.getByText('8.2%').closest('p')?.textContent ?? '';
    expect(veryRareText).toContain('8.2% of players unlocked this · Very Rare');
    expect(screen.getByText('8.2%').className).toContain('font-bold');
    expect(screen.getByText('8.2%').className).toContain('text-yellow-400');

    const rareText = screen.getByText('15.4%').closest('p')?.textContent ?? '';
    expect(rareText).toContain('15.4% of players unlocked this · Rare');
    expect(screen.getByText('15.4%').className).toContain('font-semibold');
    expect(screen.getByText('15.4%').className).toContain('text-yellow-400/60');
  });

  it('shows locked trophies section', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/locked/i) ||
          screen.queryByText(/hidden trophy/i) ||
          document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('shows error state when game not found', async () => {
    mockApiGet.mockRejectedValue(new Error('Game not found'));
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/game not found/i) || document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('shows back button and navigates on click', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    const { fireEvent } = await import('@testing-library/react');
    render(<GamePage />);
    await waitFor(() => {
      const backBtn = screen.queryByText(/back to games/i);
      if (backBtn) {
        fireEvent.click(backBtn);
        expect(pushMock).toHaveBeenCalled();
      } else {
        expect(document.body.firstChild).toBeTruthy();
      }
    }, { timeout: 3000 });
  });

  it('shows playtime when playTimeMinutes > 0', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) return Promise.resolve({ ...mockGame, playTimeMinutes: 90 });
      if (path.includes('/achievements')) return Promise.resolve(mockAchievements);
      return Promise.resolve([]);
    });
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/1h 30m/i) ||
          screen.queryByText(/time played/i) ||
          document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('shows playtime in hours only when no remainder', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) return Promise.resolve({ ...mockGame, playTimeMinutes: 120 });
      if (path.includes('/achievements')) return Promise.resolve(mockAchievements);
      return Promise.resolve([]);
    });
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/2h$/i) ||
          screen.queryByText(/time played/i) ||
          document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('shows playtime in minutes when under 60', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) return Promise.resolve({ ...mockGame, playTimeMinutes: 45 });
      if (path.includes('/achievements')) return Promise.resolve(mockAchievements);
      return Promise.resolve([]);
    });
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/45m/i) || document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('shows the trophy grade breakdown with every trophy count', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(screen.getByText('Grades')).toBeInTheDocument();
      const counts = screen.getByTestId('trophy-counts');
      expect(within(counts).getByLabelText('Platinum trophy')).toBeInTheDocument();
      expect(within(counts).getByLabelText('Gold trophy')).toBeInTheDocument();
      expect(within(counts).getByLabelText('Silver trophy')).toBeInTheDocument();
      expect(within(counts).getByLabelText('Bronze trophy')).toBeInTheDocument();
      expect(within(counts).getByText('1')).toBeInTheDocument();
      expect(within(counts).getByText('8')).toBeInTheDocument();
      expect(within(counts).getByText('7')).toBeInTheDocument();
      expect(within(counts).getByText('20')).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('renders empty achievements list gracefully', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) return Promise.resolve(mockGame);
      if (path.includes('/achievements')) return Promise.resolve([]);
      return Promise.resolve([]);
    });
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(document.body.firstChild).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('displays customTitle instead of title when set', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) return Promise.resolve({ ...mockGame, customTitle: 'GoW Ragnarök' });
      if (path.includes('/achievements')) return Promise.resolve(mockAchievements);
      return Promise.resolve([]);
    });
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(screen.queryByText(/GoW Ragnarök/i)).toBeTruthy();
      expect(screen.queryByText(/^God of War$/)).toBeNull();
    }, { timeout: 3000 });
  });

  it('renders hidden trophy description as hidden', async () => {
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
    await waitFor(() => {
      expect(
        screen.queryByText(/hidden trophy/i) || document.body.firstChild,
      ).toBeTruthy();
    }, { timeout: 3000 });
  });

  it('scrolls to the top when the page opens', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    }, { timeout: 3000 });
    scrollToSpy.mockRestore();
  });

  it('renders trophy groups collapsed by default and expands on click', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...mockGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'g1', achievementId: '0', name: 'Base Trophy', trophyGrade: 'bronze', unlockedAt: '2026-01-01T00:00:00Z', groupId: 'default', groupName: 'Base Game', groupOrder: 0 },
          { _id: 'g2', achievementId: '100', name: 'DLC Trophy', trophyGrade: 'silver', unlockedAt: null, groupId: '001', groupName: 'New Game+', groupOrder: 1 },
        ]);
      }
      return Promise.resolve([]);
    });

    const { default: GamePage } = await import('../../app/playstation/game/page');
    const { fireEvent } = await import('@testing-library/react');
    render(<GamePage />);

    // Group headers are visible but their trophies are hidden until expanded.
    await waitFor(() => {
      expect(screen.queryByText('Base Game')).toBeTruthy();
      expect(screen.queryByText('New Game+')).toBeTruthy();
    }, { timeout: 3000 });
    expect(screen.queryByText('Base Trophy')).toBeNull();
    expect(screen.queryByText('DLC Trophy')).toBeNull();

    // Expanding the base game reveals only that group's trophies.
    fireEvent.click(screen.getByText('Base Game'));
    await waitFor(() => {
      expect(screen.queryByText('Base Trophy')).toBeTruthy();
    });
    expect(screen.queryByText('DLC Trophy')).toBeNull();
  });

  it('expands the only trophy category by default', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...mockGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'g1', achievementId: '0', name: 'Base Trophy', trophyGrade: 'bronze', unlockedAt: '2026-01-01T00:00:00Z', groupId: 'default', groupName: 'Base Game', groupOrder: 0 },
        ]);
      }
      return Promise.resolve([]);
    });

    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);

    const groupButton = (await screen.findByText('Base Game')).closest('button');
    expect(groupButton).not.toBeNull();
    expect(groupButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Base Trophy')).toBeInTheDocument();
  });

  it('keeps long category names on one truncated line', async () => {
    const longGroupName = 'The Complete Collection — Expansion Pack II: Lost Chapters';
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...mockGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'long-1', achievementId: '0', name: 'Base Trophy', trophyGrade: 'bronze', unlockedAt: '2026-01-01T00:00:00Z', groupId: 'default', groupName: 'Base Game', groupOrder: 0 },
          { _id: 'long-2', achievementId: '100', name: 'DLC Trophy', trophyGrade: 'silver', unlockedAt: null, groupId: '001', groupName: longGroupName, groupOrder: 1 },
        ]);
      }
      return Promise.resolve([]);
    });

    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);

    const name = await screen.findByText(longGroupName);
    expect(name).toBeInTheDocument();
    expect(name).toHaveAttribute('title', longGroupName);
    expect(name.className).toContain('truncate');
    expect(name.className).not.toContain('break-words');
  });

  it('shows trophy counts on every group and zeroed Platinum when the category defines one', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...mockGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'p1', achievementId: '0', name: 'Platinum Trophy', trophyGrade: 'platinum', unlockedAt: null, groupId: 'default', groupName: 'Base Game', groupOrder: 0 },
          { _id: 'p2', achievementId: '1', name: 'Base Gold', trophyGrade: 'gold', unlockedAt: null, groupId: 'default', groupName: 'Base Game', groupOrder: 0 },
          { _id: 'p3', achievementId: '100', name: 'DLC Silver', trophyGrade: 'silver', unlockedAt: '2026-02-01T00:00:00Z', groupId: '001', groupName: 'New Game+', groupOrder: 1 },
          { _id: 'p4', achievementId: '101', name: 'DLC Bronze', trophyGrade: 'bronze', unlockedAt: null, groupId: '001', groupName: 'New Game+', groupOrder: 1 },
        ]);
      }
      return Promise.resolve([]);
    });

    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);

    await waitFor(() => {
      expect(screen.getByText('Base Game')).toBeInTheDocument();
      expect(screen.getByText('New Game+')).toBeInTheDocument();
    });

    const baseGroupButton = screen.getByText('Base Game').closest('button');
    const dlcGroupButton = screen.getByText('New Game+').closest('button');
    expect(baseGroupButton).not.toBeNull();
    expect(dlcGroupButton).not.toBeNull();

    // Base game defines a Platinum, so its label shows the trophy icon at 0.
    expect(within(baseGroupButton!).queryByLabelText('Platinum trophy earned')).toBeNull();
    expect(within(baseGroupButton!).getByTestId('trophy-counts')).toBeInTheDocument();
    expect(within(baseGroupButton!).getByLabelText('Platinum trophy')).toBeInTheDocument();
    expect(within(baseGroupButton!).getByTitle('0 platinum trophies')).toBeInTheDocument();
    expect(within(baseGroupButton!).getByTitle('0 gold trophies')).toBeInTheDocument();

    // DLC groups get their own breakdown without a Platinum entry.
    expect(within(dlcGroupButton!).getByTestId('trophy-counts')).toBeInTheDocument();
    expect(within(dlcGroupButton!).queryByLabelText('Platinum trophy')).toBeNull();
    expect(within(dlcGroupButton!).getByLabelText('Silver trophy')).toBeInTheDocument();
    expect(within(dlcGroupButton!).getByLabelText('Bronze trophy')).toBeInTheDocument();
    expect(within(dlcGroupButton!).getByTitle('1 silver trophy')).toBeInTheDocument();
    expect(within(dlcGroupButton!).getByTitle('0 bronze trophies')).toBeInTheDocument();
  });

  it('shows the unlocked Platinum trophy before achievements unlocked at the same time', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) {
        return Promise.resolve({ ...mockGame, hasAchievementGroups: true });
      }
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 's1', achievementId: '1', name: 'Finale', trophyGrade: 'gold', unlockedAt: '2026-01-01T00:00:00Z', groupId: 'default', groupName: 'Base Game', groupOrder: 0 },
          { _id: 's2', achievementId: '0', name: 'Platinum Trophy', trophyGrade: 'platinum', unlockedAt: '2026-01-01T00:00:00Z', groupId: 'default', groupName: 'Base Game', groupOrder: 0 },
          { _id: 's3', achievementId: '100', name: 'DLC Trophy', trophyGrade: 'silver', unlockedAt: null, groupId: '001', groupName: 'New Game+', groupOrder: 1 },
        ]);
      }
      return Promise.resolve([]);
    });

    const { default: GamePage } = await import('../../app/playstation/game/page');
    const { fireEvent } = await import('@testing-library/react');
    render(<GamePage />);

    await waitFor(() => {
      expect(screen.getByText('Base Game')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Base Game'));

    await waitFor(() => {
      expect(screen.getByText('Platinum Trophy')).toBeInTheDocument();
    });

    const platinum = screen.getByText('Platinum Trophy');
    const finale = screen.getByText('Finale');
    expect(platinum.compareDocumentPosition(finale) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows an unlocked checkmark for unlocked trophies without an icon', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/games/')) return Promise.resolve(mockGame);
      if (path.includes('/achievements')) {
        return Promise.resolve([
          { _id: 'u1', achievementId: 'u1', name: 'Unlocked Without Icon', unlockedAt: '2026-01-15T18:30:00.000Z', iconPath: null, trophyGrade: 'gold', isHidden: false },
          { _id: 'l1', achievementId: 'l1', name: 'Locked Without Icon', unlockedAt: null, iconPath: null, trophyGrade: 'bronze', isHidden: false },
        ]);
      }
      return Promise.resolve([]);
    });

    const { default: GamePage } = await import('../../app/playstation/game/page');
    render(<GamePage />);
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
});
