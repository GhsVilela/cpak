import crypto from 'crypto';
import type { IProfile } from '../../models/profile.js';
import { decrypt, encrypt, isEncrypted } from '../../utils/crypto.js';
import { SqliteDatabase } from './database.js';
import { getSqliteDatabase } from './connection.js';

interface ProfileRow {
  id: string;
  platform: string;
  profile_id: string;
  display_name: string;
  credentials: string;
  is_default: number;
  display_name_edited: number;
  xbox_achievement_summary: string | null;
  created_at: string;
  updated_at: string;
}

type Credentials = NonNullable<IProfile['credentials']>;
type ProfileFilter = Record<string, unknown>;
type ProfileUpdate = Record<string, unknown>;
type ProfileInput = Omit<Partial<IProfile>, '_id'> & { _id?: unknown };

const SECRET_CREDENTIAL_FIELDS = ['steamApiKey', 'accessToken', 'refreshToken'] as const;

function newId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function encryptCredentials(credentials: Credentials): Credentials {
  const result: Credentials = { ...credentials };
  for (const field of SECRET_CREDENTIAL_FIELDS) {
    const value = result[field];
    if (typeof value === 'string' && value.length > 0 && !isEncrypted(value)) {
      result[field] = encrypt(value);
    }
  }
  return result;
}

function decryptCredentials(credentials: Credentials): Credentials {
  const result: Credentials = { ...credentials };
  for (const field of SECRET_CREDENTIAL_FIELDS) {
    const value = result[field];
    if (typeof value === 'string' && isEncrypted(value)) {
      result[field] = decrypt(value);
    }
  }
  return result;
}

function parseCredentials(raw: string): Credentials {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function serializeCredentials(credentials: Credentials | undefined): string {
  return JSON.stringify(credentials ?? {});
}

function matches(doc: SqliteProfileModel, filter: ProfileFilter | undefined): boolean {
  if (!filter) return true;

  for (const [key, expected] of Object.entries(filter)) {
    const actual = key === '_id' ? doc._id : (doc as unknown as Record<string, unknown>)[key];

    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      const operators = expected as Record<string, unknown>;
      if ('$ne' in operators && String(actual) === String(operators.$ne)) return false;
      if ('$in' in operators && Array.isArray(operators.$in)) {
        const values = operators.$in.map((value) => String(value));
        if (!values.includes(String(actual))) return false;
      }
      continue;
    }

    if (String(actual) !== String(expected)) return false;
  }

  return true;
}

function applyUpdate(doc: SqliteProfileModel, update: ProfileUpdate): void {
  const source = (update.$set && typeof update.$set === 'object')
    ? update.$set as ProfileUpdate
    : update;

  for (const [key, value] of Object.entries(source)) {
    if (key === '_id' || key === 'id' || key === '__v' || key === 'createdAt' || key === 'updatedAt') {
      continue;
    }
    (doc as unknown as Record<string, unknown>)[key] = value;
  }
}

class SqliteProfileQuery implements PromiseLike<SqliteProfileModel[]> {
  private hideCredentials = false;

  constructor(private readonly execute: () => Promise<SqliteProfileModel[]>) {}

  select(projection: string): this {
    if (projection.split(/\s+/).includes('-credentials')) {
      this.hideCredentials = true;
    }
    return this;
  }

  lean(): Promise<Record<string, unknown>[]> {
    return this.execute().then((documents) => documents.map((document) => {
      const plain = document.toObject();
      if (this.hideCredentials) {
        delete plain.credentials;
      }
      return plain;
    }));
  }

  then<TResult1 = SqliteProfileModel[], TResult2 = never>(
    onfulfilled?: ((value: SqliteProfileModel[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export class SqliteProfileModel {
  _id: string;
  platform: IProfile['platform'];
  profileId: string;
  displayName: string;
  credentials: Credentials;
  isDefault?: boolean;
  displayNameEdited?: boolean;
  xboxAchievementSummary?: IProfile['xboxAchievementSummary'];
  createdAt: Date;
  updatedAt: Date;
  __v: number;

  constructor(data: ProfileInput = {}) {
    this._id = data._id ? String(data._id) : newId();
    this.platform = (data.platform || 'steam') as IProfile['platform'];
    this.profileId = String(data.profileId ?? '');
    this.displayName = String(data.displayName ?? '');
    this.credentials = { ...(data.credentials ?? {}) } as Credentials;
    this.isDefault = Boolean(data.isDefault);
    this.displayNameEdited = Boolean(data.displayNameEdited);
    this.xboxAchievementSummary = data.xboxAchievementSummary;
    this.createdAt = data.createdAt ? new Date(data.createdAt) : new Date();
    this.updatedAt = data.updatedAt ? new Date(data.updatedAt) : this.createdAt;
    this.__v = 0;
  }

  static find(filter?: ProfileFilter): SqliteProfileQuery {
    const execute = async (): Promise<SqliteProfileModel[]> => {
      const database = await getSqliteDatabase();
      const rows = database.all<ProfileRow>('SELECT * FROM profiles ORDER BY created_at');
      return rows.map((row) => rowToDocument(row)).filter((document) => matches(document, filter));
    };
    return new SqliteProfileQuery(execute);
  }

  static async findById(id: string): Promise<SqliteProfileModel | null> {
    const database = await getSqliteDatabase();
    const row = database.get<ProfileRow>('SELECT * FROM profiles WHERE id = ?', [String(id)]);
    return row ? rowToDocument(row) : null;
  }

  static async findOne(filter: ProfileFilter): Promise<SqliteProfileModel | null> {
    const database = await getSqliteDatabase();
    const rows = database.all<ProfileRow>('SELECT * FROM profiles ORDER BY created_at');
    const found = rows.map((row) => rowToDocument(row)).find((document) => matches(document, filter));
    return found ?? null;
  }

  static async findByIdAndUpdate(
    id: string,
    update: ProfileUpdate,
  ): Promise<SqliteProfileModel | null> {
    const document = await SqliteProfileModel.findById(id);
    if (!document) return null;
    applyUpdate(document, update);
    await document.save();
    return document;
  }

  static async findOneAndUpdate(
    filter: ProfileFilter,
    update: ProfileUpdate,
    options: { upsert?: boolean; new?: boolean } = {},
  ): Promise<SqliteProfileModel | null> {
    const source = (update.$set && typeof update.$set === 'object')
      ? update.$set as ProfileUpdate
      : update;

    let document = await SqliteProfileModel.findOne(filter);
    if (!document) {
      if (!options.upsert) return null;
      document = new SqliteProfileModel(source as ProfileInput);
    } else {
      applyUpdate(document, update);
    }
    await document.save();
    return document;
  }

  static async findByIdAndDelete(id: string): Promise<SqliteProfileModel | null> {
    const document = await SqliteProfileModel.findById(id);
    if (!document) return null;
    const database = await getSqliteDatabase();
    database.run('DELETE FROM profiles WHERE id = ?', [document._id]);
    database.persist();
    return document;
  }

  static async updateMany(
    filter: ProfileFilter,
    update: ProfileUpdate,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    const documents = await SqliteProfileModel.find(filter);
    let modifiedCount = 0;

    for (const document of documents) {
      applyUpdate(document, update);
      await document.save();
      modifiedCount++;
    }

    return { matchedCount: documents.length, modifiedCount };
  }

  static async bulkWrite(
    operations: Array<{ updateOne?: { filter: ProfileFilter; update: ProfileUpdate; upsert?: boolean } }>,
  ): Promise<{ modifiedCount: number; upsertedCount: number }> {
    let modifiedCount = 0;
    let upsertedCount = 0;

    for (const operation of operations) {
      const updateOne = operation.updateOne;
      if (!updateOne) continue;
      const existing = await SqliteProfileModel.findOne(updateOne.filter);
      if (existing) {
        applyUpdate(existing, updateOne.update);
        await existing.save();
        modifiedCount++;
      } else if (updateOne.upsert) {
        const source = (updateOne.update.$set && typeof updateOne.update.$set === 'object')
          ? updateOne.update.$set as ProfileUpdate
          : updateOne.update;
        const document = new SqliteProfileModel(source as ProfileInput);
        await document.save();
        upsertedCount++;
      }
    }

    return { modifiedCount, upsertedCount };
  }

  static async deleteMany(filter: ProfileFilter = {}): Promise<{ deletedCount: number }> {
    const database = await getSqliteDatabase();
    const rows = database.all<ProfileRow>('SELECT * FROM profiles');
    let deletedCount = 0;
    for (const row of rows) {
      const document = rowToDocument(row);
      if (!matches(document, filter)) continue;
      database.run('DELETE FROM profiles WHERE id = ?', [document._id]);
      deletedCount++;
    }
    if (deletedCount > 0) database.persist();
    return { deletedCount };
  }

  markModified(): void {
    // Mongoose Mixed-type change tracking is a no-op for the SQLite document.
  }

  getDecryptedCredentials(): Credentials {
    try {
      return decryptCredentials(this.credentials);
    } catch (error) {
      console.error('[Profile] Failed to decrypt credentials:', error);
      return { ...this.credentials };
    }
  }

  toObject(): Record<string, unknown> {
    return {
      _id: this._id,
      platform: this.platform,
      profileId: this.profileId,
      displayName: this.displayName,
      credentials: this.credentials,
      isDefault: Boolean(this.isDefault),
      displayNameEdited: Boolean(this.displayNameEdited),
      xboxAchievementSummary: this.xboxAchievementSummary,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      __v: this.__v,
    };
  }

  toJSON(): Record<string, unknown> {
    const object = this.toObject();
    const credentials = this.credentials ?? {};
    object.credentials = {
      configured: true,
      steamApiKeyConfigured: Boolean(credentials.steamApiKey),
      refreshTokenConfigured: Boolean(credentials.refreshToken),
      tokenType: credentials.tokenType,
      expiresAt: credentials.expiresAt,
      refreshTokenExpiresAt: credentials.refreshTokenExpiresAt,
      scopes: credentials.scopes,
    };
    return object;
  }

  async save(): Promise<this> {
    const database = await getSqliteDatabase();

    // Adopt the row id when the platform/profile pair already exists. This
    // mirrors the unique index and keeps imports idempotent.
    const existing = database.get<{ id: string }>(
      'SELECT id FROM profiles WHERE platform = ? AND profile_id = ?',
      [this.platform, this.profileId],
    );
    if (existing && existing.id !== this._id) {
      this._id = existing.id;
    }

    this.credentials = encryptCredentials(this.credentials ?? {});
    const now = new Date();
    this.updatedAt = now;

    database.run(
      `INSERT INTO profiles (
         id, platform, profile_id, display_name, credentials, is_default,
         display_name_edited, xbox_achievement_summary, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         platform = excluded.platform,
         profile_id = excluded.profile_id,
         display_name = excluded.display_name,
         credentials = excluded.credentials,
         is_default = excluded.is_default,
         display_name_edited = excluded.display_name_edited,
         xbox_achievement_summary = excluded.xbox_achievement_summary,
         updated_at = excluded.updated_at`,
      [
        this._id,
        this.platform,
        this.profileId,
        this.displayName,
        serializeCredentials(this.credentials),
        this.isDefault ? 1 : 0,
        this.displayNameEdited ? 1 : 0,
        this.xboxAchievementSummary ? JSON.stringify(this.xboxAchievementSummary) : null,
        this.createdAt.toISOString(),
        this.updatedAt.toISOString(),
      ],
    );
    database.persist();
    return this;
  }
}

function rowToDocument(row: ProfileRow): SqliteProfileModel {
  return new SqliteProfileModel({
    _id: row.id,
    platform: row.platform as IProfile['platform'],
    profileId: row.profile_id,
    displayName: row.display_name,
    credentials: parseCredentials(row.credentials),
    isDefault: Boolean(row.is_default),
    displayNameEdited: Boolean(row.display_name_edited),
    xboxAchievementSummary: row.xbox_achievement_summary
      ? JSON.parse(row.xbox_achievement_summary)
      : undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  });
}

/**
 * Returns a Mongoose-shaped model backed by SQLite. The exported surface is
 * intentionally limited to the methods the application uses.
 */
export function createSqliteProfileModel(): typeof SqliteProfileModel {
  return SqliteProfileModel;
}

export function getSqliteProfileDatabase(): Promise<SqliteDatabase> {
  return getSqliteDatabase();
}
