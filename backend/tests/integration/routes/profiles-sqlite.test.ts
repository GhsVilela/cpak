import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-sqlite-profile-routes-'));
process.env.CPAK_PROFILE_STORAGE = 'sqlite';
process.env.SQLITE_PATH = path.join(tempDir, 'cpak.sqlite');
process.env.ENCRYPTION_KEY = 'test-profile-route-key';

const { buildServer } = await import('../../../src/api/server.js');
const { closeSqliteDatabase } = await import('../../../src/db/sqlite/connection.js');

describe('Profile routes with SQLite storage', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    await closeSqliteDatabase();
    app = await buildServer({
      skipDB: true,
      skipMigrations: true,
      skipScheduler: true,
      skipInit: true,
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closeSqliteDatabase();
    delete process.env.CPAK_PROFILE_STORAGE;
    delete process.env.SQLITE_PATH;
    delete process.env.ENCRYPTION_KEY;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates, lists, updates and deletes a profile', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/profiles',
      payload: {
        platform: 'steam',
        profileId: '76561198000000042',
        displayName: 'SQLite User',
        credentials: { steamApiKey: 'steam-key' },
      },
    });

    expect(created.statusCode).toBe(201);
    const createdBody = created.json();
    expect(createdBody.credentials.steamApiKeyConfigured).toBe(true);
    expect(createdBody.credentials.steamApiKey).toBeUndefined();

    const listed = await app.inject({ method: 'GET', url: '/api/profiles' });
    expect(listed.statusCode).toBe(200);
    expect(listed.json()).toHaveLength(1);
    expect(listed.json()[0].credentials).toBeUndefined();

    const id = createdBody._id;
    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/profiles/${id}`,
      payload: { displayName: 'Renamed SQLite User' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().displayName).toBe('Renamed SQLite User');

    const fetched = await app.inject({ method: 'GET', url: `/api/profiles/${id}` });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().displayName).toBe('Renamed SQLite User');

    const deleted = await app.inject({ method: 'DELETE', url: `/api/profiles/${id}` });
    expect(deleted.statusCode).toBe(204);

    const missing = await app.inject({ method: 'GET', url: `/api/profiles/${id}` });
    expect(missing.statusCode).toBe(404);
  });
});
