// scripts/build-zip.js
// run in powershell with: node scripts/build-zip.js
const fs = require('node:fs');
const path = require('node:path');
const archiver = require('archiver');
const stripJsonComments = require('strip-json-comments');

const repoRoot = path.join(__dirname, '..');
const extensionDir = path.join(repoRoot, 'extension');

// 1. Read version from extension/manifest.json (handle BOM + comments)
const manifestPath = path.join(extensionDir, 'manifest.json');

let raw = fs.readFileSync(manifestPath, 'utf8');

// Strip UTF-8 BOM if present
if (raw.charCodeAt(0) === 0xfeff) {
  raw = raw.slice(1);
}

// Remove // and /* */ comments (JSONC -> JSON)
const cleaned = stripJsonComments(raw, { whitespace: false });

let manifest;
try {
  manifest = JSON.parse(cleaned);
} catch (err) {
  console.error('Failed to parse extension/manifest.json. Make sure it is valid JSON.');
  console.error(`   ${err.message}`);
  process.exit(1);
}

const version = manifest?.version;
if (!version || typeof version !== 'string') {
  console.error('No valid "version" field found in extension/manifest.json');
  process.exit(1);
}

// 2. Require every configured input before creating the output archive
const includeItems = [
  'manifest.json',
  '_locales',
  'lib',
  'vendor',
  'shared/shortcut-bindings.js',
  'shared/model-picker-selectors.js',
  'shared/model-picker-labels.js',
  'shortcuts/search.js',
  'shortcuts/composer.js',
  'background.js',
  'content.js',
  'content-gated-ui-features.js',
  'mini-sidebar-usage.js',
  'composer-layout.css',
  'composer-layout-bootstrap.js',
  'popup.js',
  'popup.html',
  'popup.css',
  'options-storage.js',
  'settings-schema.js',
  'storage.js',
  'auth.js',
  'icon128.png',
  'icon48.png',
  'icon32.png',
  'icon16.png',
];

const defaultLocaleMessages =
  typeof manifest.default_locale === 'string' && manifest.default_locale.length > 0
    ? `_locales/${manifest.default_locale}/messages.json`
    : null;
const requiredItems = defaultLocaleMessages
  ? [...includeItems, defaultLocaleMessages]
  : includeItems;
const missingItems = requiredItems.filter((item) => !fs.existsSync(path.join(extensionDir, item)));
if (missingItems.length > 0) {
  console.error(`Missing required input(s): ${missingItems.join(', ')}`);
  process.exit(1);
}

// 3. Ensure dist/ exists
const distDir = path.join(repoRoot, 'dist');
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir);
}

// 4. Create output zip stream (auto-number if existing)
let finalZipPath = path.join(distDir, `${version}.zip`);
let counter = 1;
while (fs.existsSync(finalZipPath)) {
  finalZipPath = path.join(distDir, `${version}-${counter}.zip`);
  counter++;
}

const output = fs.createWriteStream(finalZipPath);
const archive = archiver('zip', { zlib: { level: 9 } });
const excludedArchivePaths = new Set([
  'lib/DevScrapeWide.js',
  'lib/DevScrapeNarrow.js',
  'shared/shortcut-action-metadata.js',
]);
const excludedArchivePrefixes = ['vendor/aptabase-browser/'];

function addDirectoryRecursive(sourceDir, archivePrefix) {
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  entries.forEach((entry) => {
    const entryPath = path.join(sourceDir, entry.name);
    const archiveName = path.posix.join(archivePrefix, entry.name);
    if (excludedArchivePaths.has(archiveName)) return;
    if (excludedArchivePrefixes.some((prefix) => archiveName.startsWith(prefix))) return;
    if (entry.isDirectory()) {
      addDirectoryRecursive(entryPath, archiveName);
      return;
    }
    archive.file(entryPath, { name: archiveName });
  });
}

output.on('close', () => {
  console.log(`Created ${path.basename(finalZipPath)} in dist/ (${archive.pointer()} total bytes)`);
});
archive.on('error', (err) => {
  throw err;
});

archive.pipe(output);

// 5. Add all configured folders/files
includeItems.forEach((item) => {
  const itemPath = path.join(extensionDir, item);
  const stats = fs.statSync(itemPath);
  if (stats.isDirectory()) {
    addDirectoryRecursive(itemPath, item);
  } else {
    archive.file(itemPath, { name: item });
  }
});

// 6. Finalize zip
archive.finalize();
