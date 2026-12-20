import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DesktopSettings from '../../components/DesktopSettings';

function setDesktopBridge(bridge: unknown) {
  Object.defineProperty(window, 'cpakDesktop', {
    value: bridge,
    configurable: true,
    writable: true,
  });
}

describe('DesktopSettings', () => {
  beforeEach(() => {
    setDesktopBridge(undefined);
  });

  afterEach(() => {
    cleanup();
    setDesktopBridge(undefined);
  });

  it('renders nothing outside the desktop app', () => {
    const { container } = render(<DesktopSettings />);
    expect(container.firstChild).toBeNull();
  });

  it('shows Windows startup and close-to-tray toggles in packaged Windows builds', async () => {
    const getInfo = vi.fn().mockResolvedValue({
      preferences: { startWithWindows: false, closeToTray: false },
      platform: 'win32',
      isPackaged: true,
    });
    const updatePreferences = vi.fn();
    setDesktopBridge({ getInfo, updatePreferences });

    render(<DesktopSettings />);

    const startSwitch = await screen.findByRole('switch', { name: 'Start with Windows' });
    const closeSwitch = screen.getByRole('switch', { name: 'Close to tray' });
    expect(startSwitch).toHaveAttribute('aria-checked', 'false');
    expect(closeSwitch).toHaveAttribute('aria-checked', 'false');
    expect(startSwitch).not.toBeDisabled();
  });

  it('updates and reflects the Start with Windows preference', async () => {
    const user = userEvent.setup();
    const getInfo = vi.fn().mockResolvedValue({
      preferences: { startWithWindows: false, closeToTray: false },
      platform: 'win32',
      isPackaged: true,
    });
    const updatePreferences = vi.fn().mockResolvedValue({
      startWithWindows: true,
      closeToTray: false,
    });
    const onNotify = vi.fn();
    setDesktopBridge({ getInfo, updatePreferences });

    render(<DesktopSettings onNotify={onNotify} />);

    const startSwitch = await screen.findByRole('switch', { name: 'Start with Windows' });
    await user.click(startSwitch);

    await waitFor(() => {
      expect(updatePreferences).toHaveBeenCalledWith({ startWithWindows: true });
      expect(startSwitch).toHaveAttribute('aria-checked', 'true');
    });
    expect(onNotify).toHaveBeenCalledWith(
      'CPAK will start with Windows in the system tray.',
      'success',
    );
  });

  it('updates and reflects the Close to tray preference', async () => {
    const user = userEvent.setup();
    const getInfo = vi.fn().mockResolvedValue({
      preferences: { startWithWindows: false, closeToTray: false },
      platform: 'linux',
      isPackaged: true,
    });
    const updatePreferences = vi.fn().mockResolvedValue({
      startWithWindows: false,
      closeToTray: true,
    });
    const onNotify = vi.fn();
    setDesktopBridge({ getInfo, updatePreferences });

    render(<DesktopSettings onNotify={onNotify} />);

    expect(screen.queryByRole('switch', { name: 'Start with Windows' })).not.toBeInTheDocument();
    const closeSwitch = await screen.findByRole('switch', { name: 'Close to tray' });
    await user.click(closeSwitch);

    await waitFor(() => {
      expect(updatePreferences).toHaveBeenCalledWith({ closeToTray: true });
      expect(closeSwitch).toHaveAttribute('aria-checked', 'true');
    });
    expect(onNotify).toHaveBeenCalledWith(
      'Close to tray enabled. CPAK will keep running in the system tray.',
      'success',
    );
  });

  it('disables Start with Windows in unpackaged desktop builds', async () => {
    const getInfo = vi.fn().mockResolvedValue({
      preferences: { startWithWindows: false, closeToTray: false },
      platform: 'win32',
      isPackaged: false,
    });
    setDesktopBridge({ getInfo, updatePreferences: vi.fn() });

    render(<DesktopSettings />);

    const startSwitch = await screen.findByRole('switch', { name: 'Start with Windows' });
    expect(startSwitch).toBeDisabled();
    expect(screen.getByText('Available in the installed desktop app.')).toBeInTheDocument();
  });

  it('shows an error notification when updating fails', async () => {
    const user = userEvent.setup();
    const getInfo = vi.fn().mockResolvedValue({
      preferences: { startWithWindows: false, closeToTray: false },
      platform: 'linux',
      isPackaged: true,
    });
    const updatePreferences = vi.fn().mockRejectedValue(new Error('Failed to write settings'));
    const onNotify = vi.fn();
    setDesktopBridge({ getInfo, updatePreferences });

    render(<DesktopSettings onNotify={onNotify} />);

    const closeSwitch = await screen.findByRole('switch', { name: 'Close to tray' });
    await user.click(closeSwitch);

    await waitFor(() => {
      expect(onNotify).toHaveBeenCalledWith('Failed to write settings', 'error');
    });
    expect(closeSwitch).toHaveAttribute('aria-checked', 'false');
  });
});
