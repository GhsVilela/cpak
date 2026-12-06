import mongoose, { Schema, Document } from 'mongoose';
import { encrypt, decrypt, isEncrypted } from '../utils/crypto.js';
import { config } from '../utils/config.js';
import { createSqliteProfileModel } from '../db/sqlite/profileModel.js';

export interface IProfile extends Document {
  platform: 'steam' | 'xbox' | 'playstation';
  profileId: string;
  displayName: string;
  credentials: {
    steamApiKey?: string;
    tokenType?: string;
    accessToken?: string;
    refreshToken?: string;
    /** Access-token expiry. */
    expiresAt?: Date;
    /** Refresh-token expiry — used to decide when re-authentication is required. */
    refreshTokenExpiresAt?: Date;
    scopes?: string[];
  };
  /** Whether this is the default profile for its platform. */
  isDefault?: boolean;
  /** Whether the user has manually edited the display name. */
  displayNameEdited?: boolean;
  /**
   * Xbox-specific aggregate achievement stats returned by the TitleHub API.
   * `mythicsUnlocked` is Xbox's own Mythic count for the profile.
   */
  xboxAchievementSummary?: {
    mythicsUnlocked?: number;
    totalAchievementsUnlocked?: number;
    totalRareAchievementsUnlocked?: number;
  };
  createdAt: Date;
  updatedAt: Date;
  getDecryptedCredentials(): any;
}

const ProfileSchema = new Schema<IProfile>(
  {
    platform: {
      type: String,
      required: true,
      enum: ['steam', 'xbox', 'playstation'],
    },
    profileId: { type: String, required: true },
    displayName: { type: String, required: true },
    credentials: { type: Schema.Types.Mixed, default: {} },
    isDefault: { type: Boolean, default: false },
    displayNameEdited: { type: Boolean, default: false },
    xboxAchievementSummary: {
      mythicsUnlocked: { type: Number },
      totalAchievementsUnlocked: { type: Number },
      totalRareAchievementsUnlocked: { type: Number },
    },
  },
  { timestamps: true }
);

ProfileSchema.index({ platform: 1, profileId: 1 }, { unique: true });

// Encrypt sensitive fields before saving
ProfileSchema.pre('save', function (next) {
  // Check if credentials exist and are being created or modified
  if (this.credentials && (this.isNew || this.isModified('credentials'))) {
    const creds = this.credentials as any;
    
    // Encrypt sensitive tokens (encrypt() now adds prefix automatically)
    if (creds.steamApiKey && !isEncrypted(creds.steamApiKey)) {
      creds.steamApiKey = encrypt(creds.steamApiKey);
    }
    if (creds.accessToken && !isEncrypted(creds.accessToken)) {
      creds.accessToken = encrypt(creds.accessToken);
    }
    if (creds.refreshToken && !isEncrypted(creds.refreshToken)) {
      creds.refreshToken = encrypt(creds.refreshToken);
    }
  }
  next();
});

// Method to get decrypted credentials
ProfileSchema.methods.getDecryptedCredentials = function() {
  const creds = { ...this.credentials } as any;
  
  try {
    // decrypt() now handles prefix automatically
    if (creds.steamApiKey && isEncrypted(creds.steamApiKey)) {
      creds.steamApiKey = decrypt(creds.steamApiKey);
    }
    if (creds.accessToken && isEncrypted(creds.accessToken)) {
      creds.accessToken = decrypt(creds.accessToken);
    }
    if (creds.refreshToken && isEncrypted(creds.refreshToken)) {
      creds.refreshToken = decrypt(creds.refreshToken);
    }
  } catch (error) {
    console.error('[Profile] Failed to decrypt credentials:', error);
  }
  
  return creds;
};

// Always exclude encrypted credentials from JSON responses
ProfileSchema.methods.toJSON = function() {
  const obj = this.toObject();
  // Remove sensitive data from API responses
  if (obj.credentials) {
    const hasApiKey = !!(obj.credentials.steamApiKey);
    obj.credentials = { 
      configured: true,
      steamApiKeyConfigured: hasApiKey,
      refreshTokenConfigured: !!(obj.credentials.refreshToken),
      // Only expose non-sensitive metadata
      tokenType: obj.credentials.tokenType,
      expiresAt: obj.credentials.expiresAt,
      refreshTokenExpiresAt: obj.credentials.refreshTokenExpiresAt,
      scopes: obj.credentials.scopes
    };
  }
  return obj;
};

const MongoProfile = mongoose.model<IProfile>('Profile', ProfileSchema);

/**
 * The public model keeps the Mongoose surface used throughout the app while
 * allowing the same calls to run against SQLite for portable builds.
 */
export const Profile = config.CPAK_PROFILE_STORAGE === 'sqlite' || config.CPAK_STORAGE === 'sqlite'
  ? (createSqliteProfileModel() as unknown as typeof MongoProfile)
  : MongoProfile;
