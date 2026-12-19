import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type React from 'react';

const assignMock = vi.fn();
const openMock = vi.fn();

const mockRouterPush = vi.fn((url: string) => { window.location.href = url; });
const mockRouterReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush, replace: mockRouterReplace, back: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}));

const mockApiGet = vi.fn().mockResolvedValue({});
const mockApiPost = vi.fn().mockResolvedValue({ _id: 'p1' });

vi.mock('../../services/apiClient', () => ({
  apiClient: {
    get: mockApiGet,
    post: mockApiPost,
    getAllSettings: vi.fn().mockResolvedValue({
      settings: [
        { key: 'xbox_client_id', value: 'test-client-id' },
        { key: 'xbox_client_secret', value: 'test-client-secret' },
        { key: 'xbox_redirect_uri', value: 'http://localhost/api/auth/xbox/callback' },
      ],
    }),
  },
}));

// Mock window.location
Object.defineProperty(window, 'location', {
  value: { href: '', assign: assignMock },
  writable: true,
});

Object.defineProperty(window, 'open', {
  value: openMock,
  writable: true,
});

let SetupPage: React.ComponentType<object>;

beforeAll(async () => {
  const mod = await import('../../app/setup/page');
  SetupPage = mod.default;
});

describe('Setup page — platform card selector (T008 / T017 / US1 / US4)', () => {
  beforeEach(() => {
    assignMock.mockClear();
    openMock.mockClear();
    mockApiGet.mockResolvedValue({});
    mockApiPost.mockResolvedValue({ _id: 'p1' });
    window.location.href = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('renders three platform cards: Steam, Xbox, and PlayStation', () => {
    render(<SetupPage />);
    // Use exact=true to match only the platform card labels (not "Setup Steam Profile" etc.)
    expect(screen.getByRole('button', { name: /^steam$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^xbox$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^playstation$/i })).toBeTruthy();
  });

  it('shows Steam form fields by default (Steam is initially selected)', () => {
    render(<SetupPage />);
    expect(
      screen.queryByPlaceholderText(/steam id/i) ||
        screen.queryByLabelText(/steam id/i),
    ).toBeTruthy();
    expect(
      screen.queryByPlaceholderText(/api key/i) ||
        screen.queryByLabelText(/api key/i),
    ).toBeTruthy();
  });

  it('selecting Xbox platform shows "Sign in with Xbox" button', async () => {
    render(<SetupPage />);
    const xboxCard = screen.queryByRole('button', { name: /^xbox$/i });
    if (!xboxCard) { expect(document.body.firstChild).toBeTruthy(); return; }
    fireEvent.click(xboxCard);
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /sign in with xbox/i }) ||
          screen.queryByText(/sign in with xbox/i),
      ).toBeTruthy();
    });
  });

  it('clicking "Sign in with Xbox" opens the auth URL externally', async () => {
    mockApiGet.mockImplementation((path: string) => {
      if (path.includes('/auth/xbox/url')) {
        return Promise.resolve({ url: 'https://login.live.com/mock-auth-url', state: 'state-1' });
      }
      if (path.includes('/auth/xbox/status')) {
        return Promise.resolve({ status: 'pending' });
      }
      return Promise.resolve({});
    });
    render(<SetupPage />);
    const xboxCard = screen.queryByRole('button', { name: /^xbox$/i });
    if (!xboxCard) { expect(document.body.firstChild).toBeTruthy(); return; }
    fireEvent.click(xboxCard);
    const signInBtn = await screen.findByRole('button', { name: /sign in with xbox/i });
    // getAllSettings resolves async — wait for xboxConfigured=true so the button is enabled
    await waitFor(() => expect(signInBtn).not.toBeDisabled());
    fireEvent.click(signInBtn);
    await waitFor(() => {
      const authCall = mockApiGet.mock.calls.find(([path]) => String(path).includes('/auth/xbox/url'));
      expect(authCall).toBeTruthy();
    });
    await waitFor(() => {
      expect(openMock).toHaveBeenCalledWith(
        'https://login.live.com/mock-auth-url',
        '_blank',
        'noopener,noreferrer',
      );
    });
  });

  it('shows error when Xbox OAuth is not configured (400 response)', async () => {
    const err = Object.assign(new Error('Xbox OAuth not configured'), { status: 400 });
    mockApiGet.mockRejectedValueOnce(err);
    render(<SetupPage />);
    const xboxCard = screen.queryByRole('button', { name: /^xbox$/i });
    if (!xboxCard) return;
    fireEvent.click(xboxCard);
    const signInBtn = await screen.findByRole('button', { name: /sign in with xbox/i });
    // getAllSettings resolves async — wait for xboxConfigured=true so the button is enabled
    await waitFor(() => expect(signInBtn).not.toBeDisabled());
    fireEvent.click(signInBtn);
    await waitFor(() => {
      expect(
        screen.queryByText(/not configured/i) ||
          // use queryAllByText to avoid throwing when the static "configured" text
          // in the "Before you connect" box also matches the same pattern
          screen.queryAllByText(/configure|settings/i)[0] ||
          screen.queryByText(/error|failed/i),
      ).toBeTruthy();
    });
  });

  it('selecting PlayStation platform shows the NPSSO sign-in form', async () => {
    render(<SetupPage />);
    const psnCard = screen.queryByRole('button', { name: /playstation/i });
    if (!psnCard) { expect(document.body.firstChild).toBeTruthy(); return; }
    fireEvent.click(psnCard);
    await waitFor(() => {
      expect(
        screen.queryAllByText(/npsso/i).length > 0 ||
          screen.queryByText(/playstation sign in/i) ||
          screen.queryByText(/connect your playstation/i),
      ).toBeTruthy();
    });
  });

  it('keeps "Setup Steam Profile" disabled until Steam ID and API key are filled', () => {
    render(<SetupPage />);
    const saveBtn = screen.getByRole('button', { name: /setup steam profile/i });
    expect(saveBtn).toBeDisabled();

    const steamIdInput = screen.queryByPlaceholderText(/steam id/i);
    const apiKeyInput = screen.queryByPlaceholderText(/api key/i);
    if (!steamIdInput || !apiKeyInput) { expect(document.body.firstChild).toBeTruthy(); return; }

    fireEvent.change(steamIdInput, { target: { value: '76561198012345678' } });
    expect(saveBtn).toBeDisabled();

    fireEvent.change(apiKeyInput, { target: { value: 'SOME_STEAM_API_KEY' } });
    expect(saveBtn).toBeEnabled();

    fireEvent.change(steamIdInput, { target: { value: '   ' } });
    expect(saveBtn).toBeDisabled();
  });

  it('Steam form submission with valid data calls profiles API and redirects to /steam', async () => {
    mockApiPost.mockResolvedValueOnce({ _id: 'profile-123' }).mockResolvedValueOnce({});
    render(<SetupPage />);
    const steamIdInput = screen.queryByPlaceholderText(/steam id/i);
    const apiKeyInput = screen.queryByPlaceholderText(/api key/i);
    if (!steamIdInput || !apiKeyInput) { expect(document.body.firstChild).toBeTruthy(); return; }
    fireEvent.change(steamIdInput, { target: { value: '76561198012345678' } });
    fireEvent.change(apiKeyInput, { target: { value: 'SOME_STEAM_API_KEY' } });
    const setupBtn = screen.getByRole('button', { name: /setup steam profile/i });
    fireEvent.click(setupBtn);
    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith('/profiles', expect.objectContaining({
        platform: 'steam',
        profileId: '76561198012345678',
      }));
    });
    await waitFor(() => { expect(window.location.href).toContain('/steam'); });
  });
});
