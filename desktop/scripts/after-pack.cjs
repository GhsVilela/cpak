const fs = require('fs');
const path = require('path');

// electron-builder intentionally filters root node_modules from extraResources.
// The Node sidecars need them, so copy them explicitly after the app is packed.
module.exports = async function afterPack(context) {
  const resourcesDir = context.electronPlatformName === 'darwin'
    ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources');

  const runtimeDir = path.join(__dirname, '..', 'runtime');

  for (const name of ['backend', 'frontend']) {
    const source = path.join(runtimeDir, name, 'node_modules');
    const destination = path.join(resourcesDir, name, 'node_modules');

    if (!fs.existsSync(source)) {
      throw new Error(`Missing staged node_modules for ${name}: ${source}`);
    }

    fs.rmSync(destination, { recursive: true, force: true });
    fs.cpSync(source, destination, {
      recursive: true,
      dereference: false,
      filter: (file) => {
        const base = path.basename(file);
        return base !== '.bin' && base !== '.cache';
      },
    });

    console.log(`[after-pack] copied ${name}/node_modules to ${destination}`);
  }

  for (const file of ['backend/dist/api/server.js', 'frontend/server.js']) {
    const fullPath = path.join(resourcesDir, file);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Packaged runtime is missing ${fullPath}`);
    }
  }
};
