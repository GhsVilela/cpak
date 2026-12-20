import mongoose, { Schema, Document, Types } from 'mongoose';
import { config } from '../utils/config.js';
import { createSqliteAchievementModel } from '../db/sqlite/achievementModel.js';

export interface IAchievement extends Document {
  platform: 'steam' | 'xbox' | 'playstation';
  profileId: Types.ObjectId;
  gameId: Types.ObjectId;
  achievementId: string;
  name: string;
  description?: string;
  unlockedAt?: Date;
  iconPath?: string;
  iconGrayPath?: string;
  /** Xbox-specific: gamerscore value for this achievement */
  gamerscore?: number;
  /**
   * Global unlock percentage for this achievement (0–100).
   * Steam: global achievement percentage.
   * Xbox One/Series: rarity.currentPercentage.
   * PlayStation: trophyEarnedRate.
   * Values below 10 are considered rare.
   */
  globalPercent?: number;
  /**
   * Platform-provided rarity label when available.
   * Xbox: "Rare" or "Common".
   * PlayStation: "Ultra Rare", "Very Rare", "Rare", "Common".
   */
  rarityCategory?: string;
  /** PlayStation-specific: trophy grade (bronze, silver, gold, platinum). null for non-PlayStation platforms. */
  trophyGrade?: 'bronze' | 'silver' | 'gold' | 'platinum' | null;
  /** PlayStation-specific: whether this is a hidden/secret trophy */
  isHidden?: boolean;
  /**
   * Achievement set / trophy group identifier this achievement belongs to.
   * PlayStation: "default" for the base game, "001"/"002"… for DLC/updates.
   * Steam: the numeric achievement set (group) id as a string ("0" = base game).
   */
  groupId?: string;
  /** Human-readable name of the achievement set / trophy group. */
  groupName?: string;
  /** Display order of the group (base game first). */
  groupOrder?: number;
  /**
   * Steam-specific: whether the achievement is still obtainable.
   * - active: currently available on Steam
   * - archived: Steam archived it, but the user earned it
   * - removed: the developer deleted it, but the user earned it
   *
   * Missing values are treated as active for backwards compatibility.
   */
  availability?: 'active' | 'archived' | 'removed';
}

const AchievementSchema = new Schema<IAchievement>(
  {
    platform: {
      type: String,
      required: true,
      enum: ['steam', 'xbox', 'playstation'],
    },
    profileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true },
    achievementId: { type: String, required: true },
    name: { type: String, required: true },
    description: String,
    unlockedAt: Date,
    iconPath: String,
    iconGrayPath: String,
    gamerscore: { type: Number },
    globalPercent: { type: Number },
    rarityCategory: { type: String },
    trophyGrade: {
      type: String,
      enum: ['bronze', 'silver', 'gold', 'platinum', null],
      default: null,
    },
    isHidden: { type: Boolean, default: false },
    groupId: { type: String },
    groupName: { type: String },
    groupOrder: { type: Number, default: null },
    availability: {
      type: String,
      enum: ['active', 'archived', 'removed'],
      default: 'active',
    },
  },
  { timestamps: true }
);

AchievementSchema.index(
  { platform: 1, profileId: 1, gameId: 1, achievementId: 1 },
  { unique: true }
);
AchievementSchema.index({ unlockedAt: 1 });
// Rare-achievement aggregation (Steam global unlock percentage below 10%).
AchievementSchema.index({ profileId: 1, platform: 1, globalPercent: 1 }, { name: 'idx_achievements_profile_platform_rarity' });

// Performance optimization indexes (added for 003-performance-optimization)
// Compound index for fast lookups by profile and game
AchievementSchema.index({ profileId: 1, gameId: 1, achievementId: 1 }, { name: 'idx_achievements_profile_game_achievement' });
// Index for game-level queries
AchievementSchema.index({ profileId: 1, gameId: 1 }, { name: 'idx_achievements_profile_game' });

const MongoAchievement = mongoose.model<IAchievement>('Achievement', AchievementSchema);

export const Achievement = config.CPAK_STORAGE === 'sqlite'
  ? (createSqliteAchievementModel() as unknown as typeof MongoAchievement)
  : MongoAchievement;
