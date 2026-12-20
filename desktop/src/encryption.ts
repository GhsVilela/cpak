import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { safeStorage } from 'electron';

interface StoredKey {
  version: 1;
  mode: 'safe' | 'plain';
  data: string;
}

/**
 * Returns a stable encryption key for the portable database.
 *
 * The key is generated once per data directory and protected with the OS
 * credential store through Electron safeStorage for installed builds. Portable
 * builds, and systems without a usable keyring, store it with 0600 permissions
 * so the data directory stays movable.
 */
export function getOrCreateEncryptionKey(dataDir: string, options: { portable?: boolean } = {}): string {
  const keyPath = path.join(dataDir, 'encryption.key');

  if (fs.existsSync(keyPath)) {
    const raw = fs.readFileSync(keyPath, 'utf8');

    try {
      const stored = JSON.parse(raw) as StoredKey;
      if (stored.version === 1) {
        if (stored.mode === 'safe') {
          if (!safeStorage.isEncryptionAvailable()) {
            throw new Error(
              'The CPAK encryption key is protected by the OS credential store, but it is not available now. ' +
              'Sign in to the desktop session/keyring and try again.',
            );
          }
          return safeStorage.decryptString(Buffer.from(stored.data, 'base64'));
        }
        return Buffer.from(stored.data, 'base64').toString('utf8');
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('credential store')) {
        throw error;
      }
      // Legacy plain-key file (pre-format) falls through.
    }

    return raw;
  }

  const key = crypto.randomBytes(32).toString('base64');
  // A portable data folder is expected to be movable between machines/users,
  // where OS-keyring-protected keys cannot be decrypted. Installed builds use
  // safeStorage when available.
  const canUseSafeStorage = !options.portable && safeStorage.isEncryptionAvailable();
  const stored: StoredKey = canUseSafeStorage
    ? {
        version: 1,
        mode: 'safe',
        data: safeStorage.encryptString(key).toString('base64'),
      }
    : {
        version: 1,
        mode: 'plain',
        data: Buffer.from(key, 'utf8').toString('base64'),
      };

  fs.writeFileSync(keyPath, JSON.stringify(stored), { mode: 0o600 });
  return key;
}
