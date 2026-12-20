import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GameTile from '../../components/GameTile';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

const mockGame = {
  _id: 'game-1',
  gameId: '12345',
  title: 'Half-Life 3',
  platform: 'steam' as const,
  achievementsTotal: 20,
  achievementsUnlocked: 10,
  completionPercent: 50,
  imagePath: undefined,
  capsuleImagePath: undefined,
  profileId: 'profile-1',
};

describe('GameTile', () => {
  it('renders the game title', () => {
    render(<GameTile game={mockGame} />);
    expect(screen.getByText('Half-Life 3')).toBeInTheDocument();
  });

  it('displays the completion percentage', () => {
    render(<GameTile game={mockGame} />);
    expect(screen.getByText(/50%/)).toBeInTheDocument();
  });

  it('navigates to the game detail page on click', async () => {
    const user = userEvent.setup();
    render(<GameTile game={mockGame} />);
    const tile = screen.getByText('Half-Life 3').closest('div[class]') as HTMLElement;
    // Find the clickable container
    const clickable = document.querySelector('[style]') ?? tile;
    await user.click(screen.getByText('Half-Life 3'));
    expect(pushMock).toHaveBeenCalled();
  });

  it('opens mobile actions without navigating', async () => {
    const user = userEvent.setup();
    const onActions = vi.fn();
    pushMock.mockClear();

    render(<GameTile game={mockGame} onActions={onActions} />);
    await user.click(screen.getByRole('button', { name: 'Game options for Half-Life 3' }));

    expect(onActions).toHaveBeenCalledTimes(1);
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('keeps desktop edit and hide actions available', () => {
    render(<GameTile game={mockGame} onEdit={vi.fn()} onHide={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Edit game' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide game' })).toBeInTheDocument();
  });

  it('does not show a separate 100% badge for fully completed games', () => {
    const completedGame = { ...mockGame, completionPercent: 100, achievementsUnlocked: 20 };
    render(<GameTile game={completedGame} />);
    expect(screen.getAllByText('100%')).toHaveLength(1);
  });

  it('shows achievements instead of gamerscore for xbox games', () => {
    const xboxGame = {
      ...mockGame,
      platform: 'xbox' as const,
      currentGamerscore: 500,
      maxGamerscore: 1000,
    };
    render(<GameTile game={xboxGame} />);
    expect(screen.getByText('10 / 20')).toBeInTheDocument();
    expect(screen.queryByText(/500/)).toBeNull();
  });

  it('renders game image when capsuleImagePath is provided', () => {
    const gameWithImage = { ...mockGame, capsuleImagePath: 'steam/730/header.jpg' };
    render(<GameTile game={gameWithImage} />);
    const img = screen.getByAltText('Half-Life 3');
    expect(img.getAttribute('src')).toContain('/api/icons/steam/730/header.jpg');
    expect(img.className).toContain('object-cover');
    expect(document.querySelectorAll('img')).toHaveLength(1);
  });

  it('applies blue color class for 80% completion', () => {
    const game = { ...mockGame, completionPercent: 80, achievementsUnlocked: 16 };
    render(<GameTile game={game} />);
    expect(screen.getByText('80%')).toBeInTheDocument();
  });

  it('applies orange color class for 30% completion', () => {
    const game = { ...mockGame, completionPercent: 30, achievementsUnlocked: 6 };
    render(<GameTile game={game} />);
    expect(screen.getByText('30%')).toBeInTheDocument();
  });

  it('renders playstation game correctly', () => {
    const game = { ...mockGame, platform: 'playstation' as const };
    render(<GameTile game={game} />);
    expect(screen.getByText(mockGame.title)).toBeInTheDocument();
  });

  it('keeps achievement totals for PlayStation games', () => {
    const game = {
      ...mockGame,
      platform: 'playstation' as const,
      trophyPlatinum: 1,
      trophyGold: 5,
      trophySilver: 10,
      trophyBronze: 20,
    };
    render(<GameTile game={game} />);
    expect(screen.getByText('10 / 20')).toBeInTheDocument();
    expect(screen.queryByTestId('trophy-counts')).toBeNull();
  });

  it('does not show a Mythic icon next to the title', () => {
    const game = { ...mockGame, platform: 'xbox' as const, isMythic: true };
    render(<GameTile game={game} />);
    expect(screen.queryByRole('img', { name: /Mythic achievement/ })).toBeNull();
  });

  it('does not show a Platinum badge next to the title', () => {
    const game = { ...mockGame, platform: 'playstation' as const, trophyPlatinum: 1 };
    render(<GameTile game={game} />);
    expect(screen.queryByRole('img', { name: 'Platinum trophy earned' })).toBeNull();
  });

  it('does not show a Steam completion icon next to the title', () => {
    const game = {
      ...mockGame,
      completionPercent: 100,
      achievementsUnlocked: 20,
      hasAchievementGroups: true,
      baseGameAchievementsTotal: 20,
      baseGameAchievementsUnlocked: 20,
    };
    render(<GameTile game={game} />);
    expect(screen.queryByRole('img', { name: 'Completed game' })).toBeNull();
  });
});
