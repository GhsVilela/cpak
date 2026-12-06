# Third-party notices

The CPAK desktop build bundles the following runtime components:

- **Node.js** — provided by Electron's embedded Node.js runtime; no separate Node.js binary is bundled.
- **MongoDB Community Server** — distributed under the Server Side Public License (SSPL). The license file shipped with the MongoDB archive is copied into `resources/mongodb/` during packaging.
- **Electron, Chromium and application dependencies** — see their respective licenses in the release archives.

MongoDB is bundled as a local sidecar database for the desktop application. Review the SSPL terms with your legal counsel before distributing public builds. If SSPL redistribution is not acceptable for your distribution model, use the external MongoDB mode instead of the bundled sidecar.
