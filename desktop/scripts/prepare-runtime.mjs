import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { installNode, NODE_VERSION } from './fetch-node.mjs';
import { installMongo, MONGODB_VERSION } from './fetch-mongodb.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..');
const runtimeDir = path.join(repoRoot, 'desktop', 'runtime');

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, args, cwd) {
  console.log(`\n> ${command} ${args.join(' ')}  (${cwd})`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: process.env,
    // Node 22 on Windows can no longer spawn .cmd files without a shell.
    shell: process.platform === 'win32',
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(' ')}`);
  }
}

function copyIfExists(source, destination) {
  if (!fs.existsSync(source)) {
    throw new Error(`Required build output not found: ${source}`);
  }
  fs.cpSync(source, destination, { recursive: true });
}

function ensureBackendBuilt() {
  const backendDir = path.join(repoRoot, 'backend');
  if (!fs.existsSync(path.join(backendDir, 'node_modules'))) {
    run(npmCommand, ['ci', '--no-audit', '--no-fund'], backendDir);
  }
  run(npmCommand, ['run', 'build'], backendDir);
}

function ensureFrontendBuilt() {
  const frontendDir = path.join(repoRoot, 'frontend');
  if (!fs.existsSync(path.join(frontendDir, 'node_modules'))) {
    run(npmCommand, ['ci', '--no-audit', '--no-fund'], frontendDir);
  }
  run(npmCommand, ['run', 'build'], frontendDir);
}

function stageBackend() {
  const backendDir = path.join(repoRoot, 'backend');
  const destination = path.join(runtimeDir, 'backend');

  fs.mkdirSync(destination, { recursive: true });
  fs.cpSync(path.join(backendDir, 'dist'), path.join(destination, 'dist'), { recursive: true });
  fs.copyFileSync(path.join(backendDir, 'package.json'), path.join(destination, 'package.json'));
  fs.copyFileSync(path.join(backendDir, 'package-lock.json'), path.join(destination, 'package-lock.json'));

  console.log('\nInstalling production backend dependencies...');
  run(npmCommand, ['ci', '--omit=dev', '--no-audit', '--no-fund'], destination);
}

function stageFrontend() {
  const frontendDir = path.join(repoRoot, 'frontend');
  const standalone = path.join(frontendDir, '.next', 'standalone');
  const destination = path.join(runtimeDir, 'frontend');

  if (!fs.existsSync(standalone)) {
    throw new Error(`Next.js standalone output not found: ${standalone}`);
  }

  fs.mkdirSync(destination, { recursive: true });
  fs.cpSync(standalone, destination, { recursive: true });
  copyIfExists(
    path.join(frontendDir, '.next', 'static'),
    path.join(destination, '.next', 'static'),
  );
  copyIfExists(
    path.join(frontendDir, 'public'),
    path.join(destination, 'public'),
  );
}

function verifyRuntime(skipDownload) {
  const required = [
    path.join(runtimeDir, 'backend', 'dist', 'api', 'server.js'),
    path.join(runtimeDir, 'frontend', 'server.js'),
  ];

  if (!skipDownload) {
    required.unshift(
      process.platform === 'win32'
        ? path.join(runtimeDir, 'node', 'node.exe')
        : path.join(runtimeDir, 'node', 'node'),
      process.platform === 'win32'
        ? path.join(runtimeDir, 'mongodb', 'mongod.exe')
        : path.join(runtimeDir, 'mongodb', 'mongod'),
    );
  }

  const missing = required.filter((file) => !fs.existsSync(file));
  if (missing.length > 0) {
    throw new Error(`Desktop runtime is incomplete. Missing:\n${missing.map((file) => `  - ${file}`).join('\n')}`);
  }
}

function assertHostPlatform() {
  const lifecycle = process.env.npm_lifecycle_event;
  const expected = lifecycle === 'dist:win'
    ? 'win32'
    : lifecycle === 'dist:linux'
      ? 'linux'
      : null;

  if (expected && expected !== process.platform) {
    throw new Error(
      `"npm run ${lifecycle}" must run on a ${expected} host. ` +
      `This machine is ${process.platform}. ` +
      'Build the Windows .exe on Windows and the Linux packages on Linux so the bundled Node.js and MongoDB binaries match the target.',
    );
  }
}

async function main() {
  const skipDownload = process.argv.includes('--skip-download');
  assertHostPlatform();

  fs.rmSync(runtimeDir, { recursive: true, force: true });

  console.log('Preparing backend...');
  ensureBackendBuilt();
  stageBackend();

  console.log('Preparing frontend...');
  ensureFrontendBuilt();
  stageFrontend();

  if (!skipDownload) {
    console.log('\nPreparing bundled Node.js runtime...');
    await installNode(path.join(runtimeDir, 'node'));

    console.log('\nPreparing bundled MongoDB...');
    await installMongo(path.join(runtimeDir, 'mongodb'));
  } else {
    console.warn('\nSkipping Node.js/MongoDB download (--skip-download).');
  }

  verifyRuntime(skipDownload);

  console.log('\nDesktop runtime ready:');
  console.log(`  Node.js: ${NODE_VERSION}`);
  console.log(`  MongoDB: ${MONGODB_VERSION}`);
  console.log(`  Runtime: ${runtimeDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
