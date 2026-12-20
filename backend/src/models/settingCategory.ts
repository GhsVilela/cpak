// Setting categories for organization. Kept separate from the Mongoose model
// so SQLite/desktop startup does not need to load Mongoose just to read config.
export enum SettingCategory {
  IMAGE_PROVIDER = 'image_provider',
  SCHEDULER = 'scheduler',
  SYNC = 'sync',
  AUTH = 'auth',
}
