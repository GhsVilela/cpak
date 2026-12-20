import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// electron-builder's assisted NSIS installer hides all details text and uses
// Nsis7z::Extract (no progress text), then copies the extracted tree a second
// time. On a large CPAK build that makes Setup look stuck for a long time.
// Patch the pinned app-builder-lib templates in node_modules at build time
// (after npm ci, before electron-builder) to:
//   1. show installation details/status text;
//   2. use Nsis7z::ExtractWithDetails with a live percentage;
//   3. extract straight into the target folder when no app executable exists,
//      avoiding the extra $PLUGINSDIR\7z-out copy on fresh installs/upgrades.
// The patch is version-guarded and idempotent.

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, '..');
const packageDir = path.join(desktopDir, 'node_modules', 'app-builder-lib');
const packageJsonPath = path.join(packageDir, 'package.json');
const commonPath = path.join(packageDir, 'templates', 'nsis', 'common.nsh');
const installSectionPath = path.join(packageDir, 'templates', 'nsis', 'installSection.nsh');
const extractPackagePath = path.join(packageDir, 'templates', 'nsis', 'include', 'extractAppPackage.nsh');

const EXPECTED_VERSION = '26.18.0';

function fail(message) {
  console.error(`[patch-nsis] ${message}`);
  process.exit(1);
}

if (!fs.existsSync(packageJsonPath)) {
  fail(`app-builder-lib is not installed at ${packageDir}. Run "npm ci" first.`);
}

const installedVersion = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).version;
if (installedVersion !== EXPECTED_VERSION) {
  fail(
    `Unsupported app-builder-lib version ${installedVersion} (expected ${EXPECTED_VERSION}). ` +
    'Review and update desktop/scripts/patch-nsis-templates.mjs for the new NSIS templates before releasing.',
  );
}

let common = fs.readFileSync(commonPath, 'utf8');
let installSection = fs.readFileSync(installSectionPath, 'utf8');
let extractPackage = fs.readFileSync(extractPackagePath, 'utf8');

const SHOW_DETAILS_MARKER = 'CPAK_NSIS_PATCH_SHOW_DETAILS';
if (!common.includes(SHOW_DETAILS_MARKER)) {
  if (!common.includes('ShowInstDetails nevershow')) {
    fail('Could not find ShowInstDetails nevershow in common.nsh.');
  }
  common = common.replace(
    'ShowInstDetails nevershow',
    `# ${SHOW_DETAILS_MARKER}: show extraction details/progress for the assisted installer\n!ifdef ONE_CLICK\n  ShowInstDetails nevershow\n!else\n  ShowInstDetails show\n!endif`,
  );
  fs.writeFileSync(commonPath, common);
  console.log('[patch-nsis] enabled visible details pane for the assisted installer in common.nsh');
}

const DETAILS_MARKER = 'CPAK_NSIS_PATCH_DETAILS';
if (!installSection.includes(DETAILS_MARKER)) {
  const detailsBlock = "${IfNot} ${Silent}\n  SetDetailsPrint none\n${endif}";
  if (!installSection.includes(detailsBlock)) {
    fail('Could not find the expected SetDetailsPrint block in installSection.nsh.');
  }
  installSection = installSection.replace(
    detailsBlock,
    "${IfNot} ${Silent}\n  SetDetailsPrint both\n  DetailPrint \"$(installing)\" # " + DETAILS_MARKER + "\n${endif}",
  );
  fs.writeFileSync(installSectionPath, installSection);
  console.log('[patch-nsis] enabled visible installation details in installSection.nsh');
}

const DIRECT_MARKER = 'CPAK_NSIS_PATCH_DIRECT_EXTRACT';
if (!extractPackage.includes(DIRECT_MARKER)) {
  const extractStart = '!macro extractUsing7za FILE\n  Push $OUTDIR';
  if (!extractPackage.includes(extractStart)) {
    fail('Could not find the expected extractUsing7za macro in extractAppPackage.nsh.');
  }
  if (!extractPackage.includes('Nsis7z::Extract "${FILE}"')) {
    fail('Could not find Nsis7z::Extract calls in extractAppPackage.nsh.');
  }

  extractPackage = extractPackage.replace(
    extractStart,
    `!macro extractUsing7za FILE
  Push $OUTDIR
  # ${DIRECT_MARKER}: extract directly when there is no existing app executable to preserve.
  \${ifNot} \${FileExists} "$OUTDIR\\\${APP_EXECUTABLE_FILENAME}"
    Nsis7z::ExtractWithDetails "\${FILE}" "Extracting CPAK files... %s"
    Pop $R0
    SetOutPath $R0
    Goto DoneExtract7za
  \${endif}`,
  );
  extractPackage = extractPackage.replaceAll(
    'Nsis7z::Extract "${FILE}"',
    'Nsis7z::ExtractWithDetails "${FILE}" "Extracting CPAK files... %s"',
  );
  fs.writeFileSync(extractPackagePath, extractPackage);
  console.log('[patch-nsis] enabled extraction details/progress and direct extraction in extractAppPackage.nsh');
}

console.log('[patch-nsis] NSIS installer templates ready.');
