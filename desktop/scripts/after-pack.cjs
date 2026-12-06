const fs = require('fs');
const path = require('path');

// electron-builder intentionally filters root node_modules from extraResources.
// The Node sidecars need them, so copy them explicitly after the app is packed.
module.exports = async function afterPack(context) {
  const resourcesDir = context.electronPlatformName === 'darwin'
    ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources');

  const runtimeDir = path.join(__dirname, '..', 'runtime');

  const backendModules = path.join(runtimeDir, 'backend', 'node_modules');
  if (!fs.existsSync(backendModules)) {
    throw new Error(`Missing staged backend node_modules: ${backendModules}`);
  }
  const backendDestination = path.join(resourcesDir, 'backend', 'node_modules');
  fs.rmSync(backendDestination, { recursive: true, force: true });
  fs.cpSync(backendModules, backendDestination, {
    recursive: true,
    dereference: false,
    filter: (file) => {
      const base = path.basename(file);
      return base !== '.bin' && base !== '.cache';
    },
  });
  console.log(`[after-pack] copied backend/node_modules to ${backendDestination}`);

  const frontendModules = path.join(runtimeDir, 'frontend', 'node_modules');
  if (fs.existsSync(frontendModules)) {
    const frontendDestination = path.join(resourcesDir, 'frontend', 'node_modules');
    fs.rmSync(frontendDestination, { recursive: true, force: true });
    fs.cpSync(frontendModules, frontendDestination, {
      recursive: true,
      dereference: false,
      filter: (file) => {
        const base = path.basename(file);
        return base !== '.bin' && base !== '.cache';
      },
    });
    console.log(`[after-pack] copied frontend/node_modules to ${frontendDestination}`);
  } else {
    console.log('[after-pack] static frontend detected; no frontend node_modules to copy');
  }

  const required = [
    'backend/dist/api/server.js',
    fs.existsSync(path.join(resourcesDir, 'frontend', 'index.html'))
      ? 'frontend/index.html'
      : 'frontend/server.js',
  ];
  for (const file of required) {
    const fullPath = path.join(resourcesDir, file);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Packaged runtime is missing ${fullPath}`);
    }
  }
};
