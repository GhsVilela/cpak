import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(scriptDir, '..');
const manifestPath = path.join(projectDir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const ifPresent = process.argv.includes('--if-present');

if (!fs.existsSync(manifestPath)) {
  if (ifPresent) {
    console.log('Android platform not generated yet; skipping manifest patch.');
    process.exit(0);
  }
  console.error(`AndroidManifest.xml not found at ${manifestPath}. Run "npm run add:android" first.`);
  process.exit(1);
}

let manifest = fs.readFileSync(manifestPath, 'utf8');
const changes = [];

if (!/android:usesCleartextTraffic\s*=/.test(manifest)) {
  manifest = manifest.replace(
    /<application\b/,
    '<application\n        android:usesCleartextTraffic="true"',
  );
  changes.push('enabled cleartext traffic for LAN servers');
}

if (!/android.permission.INTERNET/.test(manifest)) {
  manifest = manifest.replace(
    /<manifest\b[^>]*>/,
    (tag) => tag.replace(/>$/, '>\n    <uses-permission android:name="android.permission.INTERNET" />'),
  );
  changes.push('added INTERNET permission');
}

if (changes.length > 0) {
  fs.writeFileSync(manifestPath, manifest);
  console.log(`Android manifest updated: ${changes.join(', ')}.`);
} else {
  console.log('Android manifest already configured.');
}

const iconResDir = path.join(projectDir, 'resources', 'android');
const androidResDir = path.join(projectDir, 'android', 'app', 'src', 'main', 'res');
if (fs.existsSync(iconResDir)) {
  for (const entry of fs.readdirSync(iconResDir, { withFileTypes: true })) {
    fs.cpSync(
      path.join(iconResDir, entry.name),
      path.join(androidResDir, entry.name),
      { recursive: true, force: true },
    );
  }
  console.log('Android launcher icons applied.');
}

const mainActivityTemplate = path.join(projectDir, 'resources', 'android-app', 'MainActivity.java');
const capacitorConfigPath = path.join(projectDir, 'capacitor.config.ts');
if (fs.existsSync(mainActivityTemplate)) {
  const capacitorConfig = fs.readFileSync(capacitorConfigPath, 'utf8');
  const appIdMatch = /appId:\s*['"]([^'"]+)['"]/.exec(capacitorConfig);
  if (!appIdMatch) {
    console.error(`Could not determine appId from ${capacitorConfigPath}.`);
    process.exit(1);
  }
  const appId = appIdMatch[1];
  const javaPackageDir = path.join(
    projectDir,
    'android',
    'app',
    'src',
    'main',
    'java',
    ...appId.split('.'),
  );
  fs.mkdirSync(javaPackageDir, { recursive: true });
  const mainActivity = fs.readFileSync(mainActivityTemplate, 'utf8').replace(
    /^package .*;$/m,
    `package ${appId};`,
  );
  fs.writeFileSync(path.join(javaPackageDir, 'MainActivity.java'), mainActivity);
  console.log('Android MainActivity SSL policy applied.');
}

const rawVersion = (process.env.CPAK_ANDROID_VERSION || '').replace(/^v/, '');
const versionMatch = /^(\d+)\.(\d+)\.(\d+)/.exec(rawVersion);
if (versionMatch) {
  const [, major, minor, patch] = versionMatch;
  const versionCode = Number(major) * 10000 + Number(minor) * 100 + Number(patch);
  const buildGradlePath = path.join(projectDir, 'android', 'app', 'build.gradle');

  if (fs.existsSync(buildGradlePath)) {
    let gradle = fs.readFileSync(buildGradlePath, 'utf8');
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
    gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${rawVersion}"`);
    fs.writeFileSync(buildGradlePath, gradle);
    console.log(`Android version set to ${rawVersion} (versionCode ${versionCode}).`);
  }
}
