import type { IGame } from '../../models/game.js';
import {
  createFindOneQuery,
  createFindQuery,
  SqliteDocumentCollection,
} from './documentCollection.js';

let collection: SqliteDocumentCollection;

export class SqliteGameModel {
  [key: string]: unknown;
  _id: string;
  platform: IGame['platform'];
  profileId: unknown;
  gameId: string;
  title: string;
  achievementsTotal: number;
  achievementsUnlocked: number;
  completionPercent: number;
  createdAt?: Date;
  updatedAt?: Date;

  constructor(data: Record<string, unknown> = {}) {
    this._id = String(data._id ?? '');
    this.platform = (data.platform as IGame['platform']) ?? 'steam';
    this.profileId = data.profileId;
    this.gameId = String(data.gameId ?? '');
    this.title = String(data.title ?? '');
    this.achievementsTotal = Number(data.achievementsTotal ?? 0);
    this.achievementsUnlocked = Number(data.achievementsUnlocked ?? 0);
    this.completionPercent = Number(data.completionPercent ?? 0);
    Object.assign(this, data);
    if (data.createdAt) this.createdAt = new Date(data.createdAt as string | Date);
    if (data.updatedAt) this.updatedAt = new Date(data.updatedAt as string | Date);
  }

  async save(): Promise<this> {
    await collection.save(this.toObject());
    return this;
  }

  toObject(): Record<string, unknown> {
    return { ...this };
  }

  toJSON(): Record<string, unknown> {
    return this.toObject();
  }

  static find(filter: Record<string, unknown> = {}, projection?: unknown) {
    return createFindQuery(collection, filter, projection);
  }

  static findById(id: string) {
    return createFindOneQuery(collection, { _id: String(id) });
  }

  static findOne(filter: Record<string, unknown>, projection?: unknown) {
    return createFindOneQuery(collection, filter, projection);
  }

  static async findByIdAndUpdate(
    id: string,
    update: Record<string, unknown>,
    options: { upsert?: boolean; new?: boolean } = {},
  ): Promise<unknown | null> {
    return collection.findOneAndUpdate({ _id: String(id) }, update, options);
  }

  static async findOneAndUpdate(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    options: { upsert?: boolean; new?: boolean } = {},
  ): Promise<unknown | null> {
    return collection.findOneAndUpdate(filter, update, options);
  }

  static async create(data: Record<string, unknown>): Promise<unknown> {
    return collection.insert(data);
  }

  static async insertMany(data: Record<string, unknown>[]): Promise<unknown[]> {
    return collection.insertMany(data);
  }

  static async countDocuments(filter: Record<string, unknown> = {}): Promise<number> {
    return collection.countDocuments(filter);
  }

  static async allDocuments(): Promise<Record<string, unknown>[]> {
    return collection.allDocuments() as Promise<Record<string, unknown>[]>;
  }

  static async distinct(field: string, filter: Record<string, unknown> = {}): Promise<unknown[]> {
    return collection.distinct(field, filter);
  }

  static async aggregate(pipeline: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
    return collection.aggregate(pipeline);
  }

  static async updateOne(filter: Record<string, unknown>, update: Record<string, unknown>) {
    return collection.updateOne(filter, update);
  }

  static async updateMany(filter: Record<string, unknown>, update: Record<string, unknown>) {
    return collection.updateMany(filter, update);
  }

  static async bulkWrite(operations: Parameters<SqliteDocumentCollection['bulkWrite']>[0]) {
    return collection.bulkWrite(operations);
  }

  static async deleteOne(filter: Record<string, unknown>) {
    return collection.deleteOne(filter);
  }

  static async deleteMany(filter: Record<string, unknown> = {}) {
    return collection.deleteMany(filter);
  }

  static async findByIdAndDelete(id: string): Promise<unknown | null> {
    const document = await collection.findById(String(id));
    if (!document) return null;
    await collection.deleteOne({ _id: String(id) });
    return document;
  }

  static collection = {
    createIndex: async (): Promise<void> => {
      // Indexes are declared in the portable schema.
    },
  };
}

collection = new SqliteDocumentCollection({
  table: 'games',
  indexes: [['platform', 'profileId', 'gameId']],
  dateFields: ['lastPlayed', 'lastSyncedAt'],
  timestamps: true,
  wrap: (document) => new SqliteGameModel(document),
});

export function createSqliteGameModel(): typeof SqliteGameModel {
  return SqliteGameModel;
}
