import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const MONGODB_VERSION = process.env.MONGODB_VERSION || '8.0.4';

function resolveTarget() {
  if (process.platform === 'win32' && process.arch === 'x64') {
    return {
      archive: `mongodb-windows-x86_64-${MONGODB_VERSION}.zip`,
      baseUrl: 'https://fastdl.mongodb.org/windows',
      extractedPrefix: `mongodb-win32-x86_64-windows-${MONGODB_VERSION}`,
      binary: ['bin', 'mongod.exe'],
      binaryName: 'mongod.exe',
    };
  }

  if (process.platform === 'linux' && process.arch === 'x64') {
    return {
      archive: `mongodb-linux-x86_64-ubuntu2204-${MONGODB_VERSION}.tgz`,
      baseUrl: 'https://fastdl.mongodb.org/linux',
      extractedPrefix: `mongodb-linux-x86_64-ubuntu2204-${MONGODB_VERSION}`,
      binary: ['bin', 'mongod'],
      binaryName: 'mongod',
    };
  }

  throw new Error(`Unsupported MongoDB target: ${process.platform}-${process.arch}. Currently supported: win32-x64, linux-x64.`);
}

async function download(url, destination) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status}`);
  }
  fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function downloadChecksum(url) {
  try {
    const response = await fetch(`${url}.sha256`, { redirect: 'follow' });
    if (!response.ok) return null;
    const text = (await response.text()).trim();
    return text.split(/\s+/)[0] || null;
  } catch {
    return null;
  }
}

export async function installMongo(destinationDir) {
  const target = resolveTarget();
  const url = `${target.baseUrl}/${target.archive}`;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-mongodb-'));
  const archivePath = path.join(tempDir, target.archive);

  fs.mkdirSync(destinationDir, { recursive: true });

  try {
    console.log(`Downloading MongoDB ${MONGODB_VERSION} (${target.archive})...`);
    await download(url, archivePath);

    const expected = await downloadChecksum(url);
    if (!expected) {
      if (process.env.MONGODB_ALLOW_UNVERIFIED !== '1') {
        throw new Error(
          `No SHA256 checksum available for ${url}. ` +
          'Set MONGODB_ALLOW_UNVERIFIED=1 to proceed without verification.',
        );
      }
      console.warn(`WARNING: MongoDB checksum unavailable for ${target.archive}; continuing unverified.`);
    } else {
      const actual = sha256(archivePath);
      if (actual !== expected) {
        throw new Error(`MongoDB checksum mismatch for ${target.archive}: expected ${expected}, got ${actual}`);
      }
    }

    execFileSync('tar', ['-xf', archivePath, '-C', tempDir], { stdio: 'inherit' });

    const extractedRoot = fs
      .readdirSync(tempDir, { withFileTypes: true })
      .find((entry) => entry.isDirectory() && entry.name === target.extractedPrefix)
      ?? fs
        .readdirSync(tempDir, { withFileTypes: true })
        .find((entry) => entry.isDirectory() && entry.name.startsWith('mongodb-'));

    if (!extractedRoot) {
      throw new Error('Could not locate extracted MongoDB directory');
    }

    const rootPath = path.join(tempDir, extractedRoot.name);
    const sourceBinary = path.join(rootPath, ...target.binary);
    const destinationBinary = path.join(destinationDir, target.binaryName);
    fs.copyFileSync(sourceBinary, destinationBinary);
    if (process.platform !== 'win32') {
      fs.chmodSync(destinationBinary, 0o755);
    }

    for (const entry of fs.readdirSync(rootPath)) {
      if (entry.toLowerCase().startsWith('license')) {
        fs.copyFileSync(path.join(rootPath, entry), path.join(destinationDir, entry));
      }
    }

    console.log(`MongoDB ${MONGODB_VERSION} ready at ${destinationBinary}`);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  const destination = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'runtime', 'mongodb'));
  installMongo(destination).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
