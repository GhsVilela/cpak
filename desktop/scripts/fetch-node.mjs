import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const NODE_VERSION = process.env.NODE_VERSION || '22.23.4';

function resolveTarget() {
  if (process.platform === 'win32' && process.arch === 'x64') {
    return {
      archive: `node-v${NODE_VERSION}-win-x64.zip`,
      binary: ['node.exe'],
      binaryName: 'node.exe',
    };
  }

  if (process.platform === 'linux' && process.arch === 'x64') {
    return {
      archive: `node-v${NODE_VERSION}-linux-x64.tar.xz`,
      binary: ['bin', 'node'],
      binaryName: 'node',
    };
  }

  throw new Error(`Unsupported Node.js runtime target: ${process.platform}-${process.arch}. Currently supported: win32-x64, linux-x64.`);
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

export async function installNode(destinationDir) {
  const target = resolveTarget();
  const baseUrl = `https://nodejs.org/dist/v${NODE_VERSION}`;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-node-'));
  const archivePath = path.join(tempDir, target.archive);

  fs.mkdirSync(destinationDir, { recursive: true });

  try {
    console.log(`Downloading Node.js ${NODE_VERSION} (${target.archive})...`);
    await download(`${baseUrl}/${target.archive}`, archivePath);
    await download(`${baseUrl}/SHASUMS256.txt`, path.join(tempDir, 'SHASUMS256.txt'));

    const sums = fs.readFileSync(path.join(tempDir, 'SHASUMS256.txt'), 'utf8');
    const expected = sums
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.endsWith(`  ${target.archive}`) || line.endsWith(` *${target.archive}`))
      .map((line) => line.split(/\s+/)[0])[0];

    if (!expected) {
      throw new Error(`Could not find ${target.archive} in Node.js SHASUMS256.txt`);
    }

    const actual = sha256(archivePath);
    if (actual !== expected) {
      throw new Error(`Node.js checksum mismatch for ${target.archive}: expected ${expected}, got ${actual}`);
    }

    execFileSync('tar', ['-xf', archivePath, '-C', tempDir], { stdio: 'inherit' });
    const extractedRoot = fs
      .readdirSync(tempDir, { withFileTypes: true })
      .find((entry) => entry.isDirectory() && entry.name.startsWith('node-v'));

    if (!extractedRoot) {
      throw new Error('Could not locate extracted Node.js directory');
    }

    const sourceBinary = path.join(tempDir, extractedRoot.name, ...target.binary);
    const destinationBinary = path.join(destinationDir, target.binaryName);
    fs.copyFileSync(sourceBinary, destinationBinary);
    if (process.platform !== 'win32') {
      fs.chmodSync(destinationBinary, 0o755);
    }

    for (const license of ['LICENSE', 'LICENSE.txt']) {
      const sourceLicense = path.join(tempDir, extractedRoot.name, license);
      if (fs.existsSync(sourceLicense)) {
        fs.copyFileSync(sourceLicense, path.join(destinationDir, license));
      }
    }

    console.log(`Node.js ${NODE_VERSION} ready at ${destinationBinary}`);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  const destination = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'runtime', 'node'));
  installNode(destination).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
