import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LibraryHeader } from '../../components/LibraryChrome';

describe('LibraryHeader', () => {
  it('shows the selected platform profile ID in the eyebrow', () => {
    render(
      <LibraryHeader
        platform="steam"
        title="Steam Library"
        eyebrow="76561198000000000"
      />,
    );

    expect(screen.getByText('76561198000000000')).toBeInTheDocument();
    expect(screen.queryByText('Steam collection')).not.toBeInTheDocument();
    expect(screen.queryByText('Steam')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Steam Library' })).toBeInTheDocument();
  });

  it('falls back to the platform name when no profile ID is available', () => {
    render(<LibraryHeader platform="xbox" title="Xbox Achievements" />);
    expect(screen.getByText('Xbox')).toBeInTheDocument();
    expect(screen.queryByText('Xbox achievements')).not.toBeInTheDocument();
  });

  it('falls back when the supplied profile ID is blank', () => {
    render(
      <LibraryHeader
        platform="playstation"
        title="PlayStation Trophies"
        eyebrow="   "
      />,
    );
    expect(screen.getByText('PlayStation')).toBeInTheDocument();
    expect(screen.queryByText('PlayStation trophies')).not.toBeInTheDocument();
  });
});
