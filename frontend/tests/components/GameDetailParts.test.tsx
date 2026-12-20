import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GameDetailHero } from '../../components/GameDetailParts';

const baseProps = {
  platform: 'steam' as const,
  title: 'Hollow Knight',
  completionPercent: 50,
  stats: [{ label: 'Achievements', value: '10 / 20' }],
};

describe('GameDetailHero', () => {
  it('does not render a banner or initial letter when the game has no background image', () => {
    const { container } = render(<GameDetailHero {...baseProps} />);

    expect(container.querySelector('section img')).toBeNull();
    expect(screen.queryByText('H')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hollow Knight' })).toBeInTheDocument();
  });

  it('renders the banner image when a background image is available', () => {
    const { container } = render(
      <GameDetailHero {...baseProps} heroImagePath="steam/367520/hero.jpg" />,
    );

    const banner = container.querySelector('section img');
    expect(banner).toHaveAttribute('src', '/api/icons/steam/367520/hero.jpg');
    expect(banner).toHaveAttribute('alt', '');
  });
});
