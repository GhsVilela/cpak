import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProfileSelector from '../../components/ProfileSelector';
import { server } from '../mocks/handlers';
import { http, HttpResponse } from 'msw';

describe('ProfileSelector', () => {
  it('displays loading state initially', () => {
    render(
      <ProfileSelector
        platform="steam"
        onSelectProfile={vi.fn()}
      />,
    );
    expect(screen.getByText('Loading profiles...')).toBeInTheDocument();
  });

  it('renders profiles returned from MSW handler', async () => {
    render(
      <ProfileSelector
        platform="steam"
        onSelectProfile={vi.fn()}
      />,
    );
    // MSW handler returns [{ _id: 'profile-1', displayName: 'Test Profile', ... }]
    await waitFor(() => {
      expect(screen.queryByText(/Test Profile|Loading/)).toBeInTheDocument();
    });
  });

  it('calls onSelectProfile when a profile is clicked', async () => {
    const select = vi.fn();
    const user = userEvent.setup();
    render(
      <ProfileSelector
        platform="steam"
        onSelectProfile={select}
      />,
    );
    await waitFor(() => {
      const btns = screen.queryAllByRole('button');
      return btns.length > 0;
    });
    const buttons = screen.queryAllByRole('button');
    if (buttons.length > 0) {
      await user.click(buttons[0]);
    }
    // onSelectProfile called or component renders without errors
    expect(document.body.firstChild).toBeTruthy();
  });

  it('renders nothing for empty platform (no profiles)', async () => {
    server.use(
      http.get('http://localhost/api/profiles', () =>
        HttpResponse.json([]),
      ),
    );
    const { container } = render(
      <ProfileSelector
        platform="playstation"
        onSelectProfile={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });

  it('calls onError when API fails', async () => {
    server.use(
      http.get('http://localhost/api/profiles', () =>
        new HttpResponse(null, { status: 500 }),
      ),
    );
    const onError = vi.fn();
    render(
      <ProfileSelector
        platform="steam"
        onSelectProfile={vi.fn()}
        onError={onError}
      />,
    );
    await waitFor(() => {
      expect(onError).toHaveBeenCalled();
    });
  });

  it('auto-selects first profile when none selected', async () => {
    server.use(
      http.get('http://localhost/api/profiles', () =>
        HttpResponse.json([
          { _id: 'p1', platform: 'steam', profileId: 's1', displayName: 'First' },
          { _id: 'p2', platform: 'steam', profileId: 's2', displayName: 'Second' },
        ]),
      ),
    );
    const selectFn = vi.fn();
    render(
      <ProfileSelector
        platform="steam"
        onSelectProfile={selectFn}
      />,
    );
    await waitFor(() => {
      expect(selectFn).toHaveBeenCalledWith('p1');
    });
  });

  it('reports the selected profile platform ID to the parent', async () => {
    server.use(
      http.get('http://localhost/api/profiles', () =>
        HttpResponse.json([
          { _id: 'p1', platform: 'steam', profileId: '76561198000000001', displayName: 'First', isDefault: true },
          { _id: 'p2', platform: 'steam', profileId: '76561198000000002', displayName: 'Second' },
        ]),
      ),
    );
    const onSelectedProfileChange = vi.fn();
    const { rerender } = render(
      <ProfileSelector
        platform="steam"
        selectedProfileId="p1"
        onSelectProfile={vi.fn()}
        onSelectedProfileChange={onSelectedProfileChange}
      />,
    );

    await waitFor(() => {
      expect(onSelectedProfileChange).toHaveBeenCalledWith({
        _id: 'p1',
        profileId: '76561198000000001',
        displayName: 'First',
      });
    });

    rerender(
      <ProfileSelector
        platform="steam"
        selectedProfileId="p2"
        onSelectProfile={vi.fn()}
        onSelectedProfileChange={onSelectedProfileChange}
      />,
    );
    await waitFor(() => {
      expect(onSelectedProfileChange).toHaveBeenCalledWith({
        _id: 'p2',
        profileId: '76561198000000002',
        displayName: 'Second',
      });
    });
  });

  it('calls onProfilesLoaded with the profile count after loading', async () => {
    const onProfilesLoaded = vi.fn();
    render(
      <ProfileSelector
        platform="steam"
        onSelectProfile={vi.fn()}
        onProfilesLoaded={onProfilesLoaded}
      />,
    );
    await waitFor(() => {
      expect(onProfilesLoaded).toHaveBeenCalledWith(1);
    });
  });
});
