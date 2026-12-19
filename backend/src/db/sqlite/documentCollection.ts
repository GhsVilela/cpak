import crypto from 'crypto';
import { aggregate as mingoAggregate, find as mingoFind, update as mingoUpdate } from 'mingo';
import type { SqliteDatabase } from './database.js';
import { getSqliteDatabase } from './connection.js';
import { DB_WRITE_BATCH_SIZE, yieldToEventLoop } from '../../utils/eventLoop.js';

export type PlainDocument = Record<string, unknown> & { _id: string };

interface CollectionOptions {
  table: string;
  /** Equality indexes used for O(1) bulk upserts and id lookups. */
  indexes?: string[][];
  /** Fields that should be revived as Date objects after JSON storage. */
  dateFields?: string[];
  timestamps?: boolean;
  wrap: (document: PlainDocument) => unknown;
}

interface StoredRow {
  data: string;
}

const UNIQUE_KEY_SEPARATOR = '\u0000';

function newId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function normalizeProjection(projection: unknown): Record<string, number> | undefined {
  if (!projection) return undefined;
  if (typeof projection === 'string') {
    const result: Record<string, number> = {};
    for (const field of projection.split(/\s+/).filter(Boolean)) {
      if (field === '_id' || field === '-_id') continue;
      result[field.replace(/^-/, '')] = field.startsWith('-') ? 0 : 1;
    }
    return result;
  }
  if (typeof projection === 'object') {
    return projection as Record<string, number>;
  }
  return undefined;
}

function mergeProjection(
  current: Record<string, number> | undefined,
  next: unknown,
): Record<string, number> | undefined {
  const parsed = normalizeProjection(next);
  if (!parsed) return current;
  return { ...(current ?? {}), ...parsed };
}

function normalizeModifier(modifier: Record<string, unknown>): Record<string, unknown> {
  const keys = Object.keys(modifier);
  if (keys.length === 0) return modifier;
  return keys.some((key) => key.startsWith('$')) ? modifier : { $set: modifier };
}

/**
 * Mongoose casts ObjectId values in query filters. The SQLite documents store
 * ids as hex strings, so normalize BSON ObjectIds before handing a filter to
 * mingo.
 */
function normalizeCriteria(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date || value instanceof RegExp) return value;
  if (Array.isArray(value)) return value.map(normalizeCriteria);
  if (typeof value !== 'object') return value;

  const candidate = value as { _bsontype?: string; constructor?: { name?: string }; toString?: () => string };
  if (candidate._bsontype === 'ObjectId' || candidate.constructor?.name === 'ObjectId') {
    return candidate.toString?.() ?? String(value);
  }

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    result[key] = normalizeCriteria(entry);
  }
  return result;
}

interface PopulateSpec {
  path: string;
  select?: string;
}

async function applyPopulate(
  value: unknown,
  spec: PopulateSpec | undefined,
): Promise<unknown> {
  if (!spec) return value;

  const documents = Array.isArray(value) ? value : value ? [value] : [];
  if (documents.length === 0) return value;

  const ids = [...new Set(documents
    .map((document) => (document as Record<string, unknown>)[spec.path])
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];

  if (ids.length === 0) return value;

  const { Profile } = await import('../../models/profile.js');
  const profiles = new Map<string, Record<string, unknown> | null>();

  for (const id of ids) {
    const found = await Profile.findById(id) as unknown;
    const profile = found && typeof (found as { toObject?: unknown }).toObject === 'function'
      ? (found as { toObject: () => Record<string, unknown> }).toObject()
      : found as Record<string, unknown> | null;
    profiles.set(id, profile);
  }

  const selectedFields = spec.select
    ? spec.select.split(/\s+/).filter(Boolean)
    : null;

  for (const item of documents) {
    const document = item as Record<string, unknown>;
    const id = document[spec.path];
    if (typeof id !== 'string') continue;

    const profile = profiles.get(id);
    if (!profile) {
      document[spec.path] = null;
      continue;
    }

    if (!selectedFields) {
      document[spec.path] = profile;
      continue;
    }

    const selected: Record<string, unknown> = {};
    for (const field of selectedFields) {
      if (field in profile) selected[field] = profile[field];
    }
    if (!('_id' in selected) && '_id' in profile) selected._id = profile._id;
    document[spec.path] = selected;
  }

  return value;
}

function indexKey(document: PlainDocument, fields: string[]): string | null {
  const values: string[] = [];
  for (const field of fields) {
    const value = document[field];
    if (value === undefined || value === null) return null;
    if (typeof value === 'object') return null;
    values.push(String(value));
  }
  return values.join(UNIQUE_KEY_SEPARATOR);
}

function filterIndexKey(filter: Record<string, unknown>, fields: string[]): string | null {
  const values: string[] = [];
  for (const field of fields) {
    const value = filter[field];
    if (value === undefined || value === null || typeof value === 'object') return null;
    values.push(String(value));
  }
  return values.join(UNIQUE_KEY_SEPARATOR);
}

export class SqliteDocumentCollection {
  private documents: PlainDocument[] | null = null;
  private readonly byId = new Map<string, PlainDocument>();
  private readonly indexes = new Map<string, Map<string, PlainDocument>>();

  constructor(private readonly options: CollectionOptions) {}

  /** Read-only access to the in-memory document cache for summary scans. */
  async allDocuments(): Promise<PlainDocument[]> {
    return this.load();
  }

  private get db(): Promise<SqliteDatabase> {
    return getSqliteDatabase();
  }

  private revive(document: PlainDocument): PlainDocument {
    for (const field of this.options.dateFields ?? []) {
      const value = document[field];
      if (typeof value === 'string') {
        document[field] = new Date(value);
      }
    }
    if (this.options.timestamps) {
      for (const field of ['createdAt', 'updatedAt']) {
        const value = document[field];
        if (typeof value === 'string') {
          document[field] = new Date(value);
        }
      }
    }
    return document;
  }

  private async load(): Promise<PlainDocument[]> {
    if (this.documents) return this.documents;

    const database = await this.db;
    const rows = database.all<StoredRow>(`SELECT data FROM ${this.options.table} ORDER BY id`);
    const documents = rows.map((row) => this.revive(JSON.parse(row.data) as PlainDocument));
    this.setCache(documents);
    return documents;
  }

  private setCache(documents: PlainDocument[]): void {
    this.documents = documents;
    this.byId.clear();
    this.indexes.clear();

    for (const fields of this.options.indexes ?? []) {
      this.indexes.set(fields.join(','), new Map());
    }

    for (const document of documents) {
      this.addToCache(document);
    }
  }

  private addToCache(document: PlainDocument): void {
    this.byId.set(document._id, document);
    for (const fields of this.options.indexes ?? []) {
      const key = indexKey(document, fields);
      if (key) this.indexMap(fields).set(key, document);
    }
  }

  private removeFromCache(document: PlainDocument): void {
    this.byId.delete(document._id);
    for (const fields of this.options.indexes ?? []) {
      const key = indexKey(document, fields);
      if (key) this.indexMap(fields).delete(key);
    }
  }

  private indexMap(fields: string[]): Map<string, PlainDocument> {
    const key = fields.join(',');
    let map = this.indexes.get(key);
    if (!map) {
      map = new Map();
      this.indexes.set(key, map);
    }
    return map;
  }

  private indexedLookup(filter: Record<string, unknown>): {
    covered: boolean;
    document: PlainDocument | null;
  } {
    const criteria = normalizeCriteria(filter) as Record<string, unknown>;
    const id = criteria._id;
    if (typeof id === 'string' && Object.keys(criteria).length === 1) {
      return { covered: true, document: this.byId.get(id) ?? null };
    }

    for (const fields of this.options.indexes ?? []) {
      const key = filterIndexKey(criteria, fields);
      if (!key) continue;
      // All indexed equality fields are present. If the index has no entry,
      // no document can satisfy the filter (even if more conditions exist),
      // so avoid scanning the entire collection for every upsert miss.
      return {
        covered: true,
        document: this.indexMap(fields).get(key) ?? null,
      };
    }

    return { covered: false, document: null };
  }

  private documentsMatching(filter: Record<string, unknown>): PlainDocument[] {
    const documents = this.documents ?? [];
    if (Object.keys(filter).length === 0) return documents;
    const criteria = normalizeCriteria(filter) as Record<string, unknown>;

    // Fast path for _id: { $in: [...] } used heavily by reconciliation and
    // bulk cleanup operations.
    const idFilter = criteria._id;
    if (
      Object.keys(criteria).length === 1 &&
      idFilter && typeof idFilter === 'object' && !Array.isArray(idFilter) &&
      Object.keys(idFilter as Record<string, unknown>).length === 1
    ) {
      const inIds = (idFilter as Record<string, unknown>).$in;
      if (Array.isArray(inIds)) {
        return inIds
          .map((id) => this.byId.get(String(id)))
          .filter((document): document is PlainDocument => Boolean(document));
      }
    }

    const lookup = this.indexedLookup(criteria);
    if (lookup.covered) {
      if (!lookup.document) return [];
      return mingoFind([lookup.document], criteria).all() as PlainDocument[];
    }
    return mingoFind(documents, criteria).all() as PlainDocument[];
  }

  private get upsertSql(): string {
    return `INSERT INTO ${this.options.table} (id, data) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data`;
  }

  private get deleteSql(): string {
    return `DELETE FROM ${this.options.table} WHERE id = ?`;
  }

  private invalidateCache(): void {
    this.documents = null;
    this.byId.clear();
    this.indexes.clear();
  }

  private writeDocuments(
    database: SqliteDatabase,
    documents: PlainDocument[],
    deletedIds: string[] = [],
  ): void {
    if (documents.length === 0 && deletedIds.length === 0) return;
    database.transaction(() => {
      for (const document of documents) {
        database.run(this.upsertSql, [document._id, JSON.stringify(document)]);
      }
      for (const id of deletedIds) {
        database.run(this.deleteSql, [id]);
      }
    });
    database.schedulePersist();
  }

  private async persistDocument(document: PlainDocument): Promise<void> {
    const database = await this.db;
    this.writeDocuments(database, [document]);
  }

  private async deleteDocument(id: string): Promise<void> {
    const database = await this.db;
    this.writeDocuments(database, [], [id]);
  }

  private applyUpdateModifier(document: PlainDocument, normalized: Record<string, unknown>): void {
    this.removeFromCache(document);
    const update = { ...normalized };
    delete update.$setOnInsert;
    const currentSet = update.$set;
    if (currentSet && typeof currentSet === 'object') {
      const nextSet = { ...(currentSet as Record<string, unknown>) };
      delete nextSet._id;
      update.$set = nextSet;
    }
    mingoUpdate(document, update as never);
    this.prepareForWrite(document);
    this.addToCache(document);
  }

  private upsertSource(normalized: Record<string, unknown>): Record<string, unknown> {
    const set = (normalized.$set && typeof normalized.$set === 'object')
      ? normalized.$set as Record<string, unknown>
      : {};
    const setOnInsert = (normalized.$setOnInsert && typeof normalized.$setOnInsert === 'object')
      ? normalized.$setOnInsert as Record<string, unknown>
      : {};
    return (Object.keys(set).length > 0 || Object.keys(setOnInsert).length > 0)
      ? { ...setOnInsert, ...set }
      : normalized;
  }

  private createUpsertDocument(
    filter: Record<string, unknown>,
    normalized: Record<string, unknown>,
  ): PlainDocument {
    const created: PlainDocument = { ...filter, ...this.upsertSource(normalized) } as PlainDocument;
    this.prepareForWrite(created);
    this.addToCache(created);
    this.documents?.push(created);
    return created;
  }

  private removeDocumentFromCache(document: PlainDocument): void {
    this.removeFromCache(document);
    if (this.documents) {
      this.documents = this.documents.filter((candidate) => candidate._id !== document._id);
    }
  }

  private prepareForWrite(document: PlainDocument): void {
    if (!document._id) document._id = newId();
    if (this.options.timestamps) {
      const now = new Date();
      if (!document.createdAt) document.createdAt = now;
      document.updatedAt = now;
    }
  }

  async query(
    filter: Record<string, unknown> | undefined,
    projection: unknown,
    options: {
      sort?: Record<string, 1 | -1>;
      skip?: number;
      limit?: number;
      collation?: Record<string, unknown>;
      one?: boolean;
      lean?: boolean;
    },
  ): Promise<unknown[] | unknown | null> {
    const documents = await this.load();
    const criteria = normalizeCriteria(filter ?? {}) as Record<string, unknown>;
    const normalizedProjection = normalizeProjection(projection) as never;
    const cursor = mingoFind(documents, criteria as never, normalizedProjection, {
      collation: options.collation as never,
    });

    if (options.sort) cursor.sort(options.sort);
    if (options.skip !== undefined) cursor.skip(options.skip);
    if (options.limit !== undefined) cursor.limit(options.limit);
    if (options.one) cursor.limit(1);

    const results = cursor.all() as PlainDocument[];
    const mapped = results.map((document) => {
      const output = options.lean ? clone(document) : clone(document);
      return options.lean ? output : this.options.wrap(output);
    });

    return options.one ? (mapped[0] ?? null) : mapped;
  }

  async aggregate(pipeline: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
    const documents = await this.load();
    return mingoAggregate(documents, normalizeCriteria(pipeline) as never) as Record<string, unknown>[];
  }

  async countDocuments(filter: Record<string, unknown> = {}): Promise<number> {
    const documents = await this.load();
    filter = normalizeCriteria(filter) as Record<string, unknown>;
    if (Object.keys(filter).length === 0) return documents.length;
    return mingoFind(documents, filter as never).all().length;
  }

  async distinct(field: string, filter: Record<string, unknown> = {}): Promise<unknown[]> {
    const documents = await this.load();
    filter = normalizeCriteria(filter) as Record<string, unknown>;
    const matched = Object.keys(filter).length === 0
      ? documents
      : mingoFind(documents, filter as never).all() as PlainDocument[];
    return [...new Set(matched.map((document) => document[field]).filter((value) => value !== undefined))];
  }

  async findById(id: string): Promise<unknown | null> {
    await this.load();
    const document = this.byId.get(String(id));
    return document ? this.options.wrap(clone(document)) : null;
  }

  async insert(document: Record<string, unknown>): Promise<unknown> {
    await this.load();
    const plain = clone(document) as PlainDocument;
    this.prepareForWrite(plain);
    this.addToCache(plain);
    this.documents?.push(plain);
    await this.persistDocument(plain);
    return this.options.wrap(clone(plain));
  }

  async insertMany(documents: Record<string, unknown>[]): Promise<unknown[]> {
    const database = await this.db;
    await this.load();
    const created: PlainDocument[] = [];
    for (const document of documents) {
      const plain = clone(document) as PlainDocument;
      this.prepareForWrite(plain);
      this.addToCache(plain);
      this.documents?.push(plain);
      created.push(plain);
    }

    try {
      for (let i = 0; i < created.length; i += DB_WRITE_BATCH_SIZE) {
        this.writeDocuments(database, created.slice(i, i + DB_WRITE_BATCH_SIZE));
        if (i + DB_WRITE_BATCH_SIZE < created.length) {
          await yieldToEventLoop();
        }
      }
    } catch (error) {
      this.invalidateCache();
      throw error;
    }

    return created.map((document) => this.options.wrap(clone(document)));
  }

  async save(document: Record<string, unknown>): Promise<void> {
    await this.load();
    const plain = clone(document) as PlainDocument;
    this.prepareForWrite(plain);

    const existing = this.byId.get(plain._id);
    if (existing) {
      this.removeFromCache(existing);
      Object.assign(existing, plain);
      this.addToCache(existing);
    } else {
      this.addToCache(plain);
      this.documents?.push(plain);
    }

    try {
      await this.persistDocument(existing ?? plain);
    } catch (error) {
      this.invalidateCache();
      throw error;
    }
  }

  async updateOne(
    filter: Record<string, unknown>,
    modifier: Record<string, unknown>,
    options: { upsert?: boolean } = {},
  ): Promise<{ matchedCount: number; modifiedCount: number; upsertedCount: number; document: unknown | null }> {
    await this.load();
    const normalized = normalizeModifier(normalizeCriteria(modifier) as Record<string, unknown>);
    filter = normalizeCriteria(filter) as Record<string, unknown>;
    const matched = this.documentsMatching(filter);
    if (matched.length > 0) {
      const document = matched[0];
      this.applyUpdateModifier(document, normalized);
      try {
        await this.persistDocument(document);
      } catch (error) {
        this.invalidateCache();
        throw error;
      }
      return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0, document: this.options.wrap(clone(document)) };
    }

    if (!options.upsert) {
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0, document: null };
    }

    const created = this.createUpsertDocument(filter, normalized);
    try {
      await this.persistDocument(created);
    } catch (error) {
      this.invalidateCache();
      throw error;
    }
    return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, document: this.options.wrap(clone(created)) };
  }

  async updateMany(
    filter: Record<string, unknown>,
    modifier: Record<string, unknown>,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    const database = await this.db;
    await this.load();
    filter = normalizeCriteria(filter) as Record<string, unknown>;
    const matched = this.documentsMatching(filter);
    const normalized = normalizeModifier(normalizeCriteria(modifier) as Record<string, unknown>);
    for (const document of matched) {
      this.applyUpdateModifier(document, normalized);
    }

    try {
      for (let i = 0; i < matched.length; i += DB_WRITE_BATCH_SIZE) {
        this.writeDocuments(database, matched.slice(i, i + DB_WRITE_BATCH_SIZE));
        if (i + DB_WRITE_BATCH_SIZE < matched.length) {
          await yieldToEventLoop();
        }
      }
    } catch (error) {
      this.invalidateCache();
      throw error;
    }
    return { matchedCount: matched.length, modifiedCount: matched.length };
  }

  async findOneAndUpdate(
    filter: Record<string, unknown>,
    modifier: Record<string, unknown>,
    options: { upsert?: boolean; new?: boolean } = {},
  ): Promise<unknown | null> {
    const result = await this.updateOne(filter, modifier, { upsert: options.upsert });
    return result.document ?? null;
  }

  async deleteOne(filter: Record<string, unknown>): Promise<{ deletedCount: number }> {
    await this.load();
    filter = normalizeCriteria(filter) as Record<string, unknown>;
    const matched = this.documentsMatching(filter);
    if (matched.length === 0) return { deletedCount: 0 };
    const document = matched[0];
    this.removeDocumentFromCache(document);
    try {
      await this.deleteDocument(document._id);
    } catch (error) {
      this.invalidateCache();
      throw error;
    }
    return { deletedCount: 1 };
  }

  async deleteMany(filter: Record<string, unknown> = {}): Promise<{ deletedCount: number }> {
    const database = await this.db;
    await this.load();
    filter = normalizeCriteria(filter) as Record<string, unknown>;
    const matched = this.documentsMatching(filter);
    if (matched.length === 0) return { deletedCount: 0 };

    const deleted = new Set(matched.map((document) => document._id));
    for (const document of matched) {
      this.removeFromCache(document);
    }
    this.documents = (this.documents ?? []).filter((document) => !deleted.has(document._id));

    try {
      for (let i = 0; i < matched.length; i += DB_WRITE_BATCH_SIZE) {
        const ids = matched.slice(i, i + DB_WRITE_BATCH_SIZE).map((document) => document._id);
        this.writeDocuments(database, [], ids);
        if (i + DB_WRITE_BATCH_SIZE < matched.length) {
          await yieldToEventLoop();
        }
      }
    } catch (error) {
      this.invalidateCache();
      throw error;
    }
    return { deletedCount: matched.length };
  }

  async bulkWrite(
    operations: Array<{
      updateOne?: {
        filter: Record<string, unknown>;
        update: Record<string, unknown>;
        upsert?: boolean;
      };
      deleteOne?: { filter: Record<string, unknown> };
    }>,
  ): Promise<{ matchedCount: number; modifiedCount: number; upsertedCount: number; deletedCount: number }> {
    const database = await this.db;
    await this.load();

    let matchedCount = 0;
    let modifiedCount = 0;
    let upsertedCount = 0;
    let deletedCount = 0;

    try {
      for (let i = 0; i < operations.length; i += DB_WRITE_BATCH_SIZE) {
        const chunk = operations.slice(i, i + DB_WRITE_BATCH_SIZE);
        const documentsToPersist = new Map<string, PlainDocument>();
        const idsToDelete: string[] = [];

        for (const operation of chunk) {
          if (operation.deleteOne) {
            const filter = normalizeCriteria(operation.deleteOne.filter) as Record<string, unknown>;
            const matched = this.documentsMatching(filter);
            if (matched.length > 0) {
              const document = matched[0];
              this.removeDocumentFromCache(document);
              idsToDelete.push(document._id);
              documentsToPersist.delete(document._id);
              deletedCount++;
            }
            continue;
          }
          if (!operation.updateOne) continue;

          const filter = normalizeCriteria(operation.updateOne.filter) as Record<string, unknown>;
          const normalized = normalizeModifier(
            normalizeCriteria(operation.updateOne.update) as Record<string, unknown>,
          );
          const matched = this.documentsMatching(filter);

          if (matched.length > 0) {
            const document = matched[0];
            this.applyUpdateModifier(document, normalized);
            documentsToPersist.set(document._id, document);
            matchedCount++;
            modifiedCount++;
          } else if (operation.updateOne.upsert) {
            const created = this.createUpsertDocument(filter, normalized);
            documentsToPersist.set(created._id, created);
            upsertedCount++;
          }
        }

        this.writeDocuments(database, Array.from(documentsToPersist.values()), idsToDelete);
        if (i + DB_WRITE_BATCH_SIZE < operations.length) {
          await yieldToEventLoop();
        }
      }
    } catch (error) {
      this.invalidateCache();
      throw error;
    }

    return { matchedCount, modifiedCount, upsertedCount, deletedCount };
  }
}

export class FindQuery implements PromiseLike<unknown[]> {
  private projection: Record<string, number> | undefined;
  private sortSpec: Record<string, 1 | -1> | undefined;
  private skipCount: number | undefined;
  private limitCount: number | undefined;
  private collationSpec: Record<string, unknown> | undefined;
  private populateSpec: PopulateSpec | undefined;

  constructor(
    private readonly collection: SqliteDocumentCollection,
    private readonly filter: Record<string, unknown> | undefined,
    projection?: unknown,
  ) {
    this.projection = normalizeProjection(projection);
  }

  select(projection: unknown): this {
    this.projection = mergeProjection(this.projection, projection);
    return this;
  }

  sort(spec: Record<string, 1 | -1>): this {
    this.sortSpec = spec;
    return this;
  }

  skip(count: number): this {
    this.skipCount = count;
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  collation(spec: Record<string, unknown>): this {
    this.collationSpec = spec;
    return this;
  }

  populate(path: string, select?: string): this {
    this.populateSpec = { path, select };
    return this;
  }

  private async execute(lean: boolean): Promise<unknown[]> {
    const result = await this.collection.query(this.filter, this.projection, {
      sort: this.sortSpec,
      skip: this.skipCount,
      limit: this.limitCount,
      collation: this.collationSpec,
      lean,
    }) as unknown[];
    return await applyPopulate(result, this.populateSpec) as unknown[];
  }

  lean(): Promise<unknown[]> {
    return this.execute(true);
  }

  then<TResult1 = unknown[], TResult2 = never>(
    onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute(false).then(onfulfilled, onrejected);
  }
}

export class FindOneQuery implements PromiseLike<unknown | null> {
  private projection: Record<string, number> | undefined;
  private sortSpec: Record<string, 1 | -1> | undefined;
  private populateSpec: PopulateSpec | undefined;

  constructor(
    private readonly collection: SqliteDocumentCollection,
    private readonly filter: Record<string, unknown>,
    projection?: unknown,
  ) {
    this.projection = normalizeProjection(projection);
  }

  select(projection: unknown): this {
    this.projection = mergeProjection(this.projection, projection);
    return this;
  }

  sort(spec: Record<string, 1 | -1>): this {
    this.sortSpec = spec;
    return this;
  }

  populate(path: string, select?: string): this {
    this.populateSpec = { path, select };
    return this;
  }

  private async execute(lean: boolean): Promise<unknown | null> {
    const result = await this.collection.query(this.filter, this.projection, {
      one: true,
      sort: this.sortSpec,
      lean,
    });
    return applyPopulate(result, this.populateSpec);
  }

  lean(): Promise<unknown | null> {
    return this.execute(true);
  }

  then<TResult1 = unknown | null, TResult2 = never>(
    onfulfilled?: ((value: unknown | null) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute(false).then(onfulfilled, onrejected);
  }
}

export function createFindQuery(
  collection: SqliteDocumentCollection,
  filter?: Record<string, unknown>,
  projection?: unknown,
): FindQuery {
  return new FindQuery(collection, filter, projection);
}

export function createFindOneQuery(
  collection: SqliteDocumentCollection,
  filter: Record<string, unknown>,
  projection?: unknown,
): FindOneQuery {
  return new FindOneQuery(collection, filter, projection);
}
