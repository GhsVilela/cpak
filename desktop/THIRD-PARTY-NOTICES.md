# Third-party notices

The CPAK desktop build bundles the following runtime components:

- **Node.js** — provided by Electron's embedded Node.js runtime; no separate Node.js binary is bundled.
- **SQLite** — via Node's built-in `node:sqlite` where available, or the bundled `sql.js` WebAssembly build.
- **Electron, Chromium and application dependencies** — see their respective licenses in the release archives.

Portable desktop builds store data locally in `data/cpak.sqlite`. They no longer bundle or launch MongoDB Community Server. Docker deployments may still use MongoDB; review the SSPL terms with your legal counsel before distributing a MongoDB-based server image.
