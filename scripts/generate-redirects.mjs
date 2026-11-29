import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const map = await json('src/data/routes.json');
const legacy = await json('src/data/legacy-redirects.json');
const firebase = await json('firebase.json');
const aliases = new Map();
const canonical = new Set();
for (const [id, translations] of Object.entries(map)) {
  for (const [lang, path] of Object.entries(translations)) {
    assert(!canonical.has(path), `Duplicate route: ${path}`);
    canonical.add(path);
    aliases.set(
      `${lang === 'hu' ? '/' : `/${lang}/`}${id === 'home' ? '' : `${id}/`}`,
      path,
    );
  }
}
const redirects = new Map();
function add(source, destination) {
  if (source === destination || `${source}/` === destination) return;
  assert(!canonical.has(source), `Redirect shadows canonical page: ${source}`);
  assert(
    canonical.has(destination),
    `Missing redirect destination: ${destination}`,
  );
  assert(
    !redirects.has(source) || redirects.get(source) === destination,
    `Conflicting redirect: ${source}`,
  );
  redirects.set(source, destination);
}
for (const [source, target] of Object.entries(legacy))
  add(source, aliases.get(target) ?? target);
for (const [source, target] of aliases) {
  if (source !== target) {
    add(source, target);
    add(source.replace(/\/$/, ''), target);
  }
}
firebase.hosting.redirects = [...redirects]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([source, destination]) => ({ source, destination, type: 301 }));
const output = JSON.stringify(firebase, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.deepEqual(
    await json('firebase.json'),
    firebase,
    'Run npm run routes:generate after changing routes.',
  );
} else await writeFile('firebase.json', output);
console.log(
  `Validated ${canonical.size} localized routes and ${redirects.size} direct 301 redirects.`,
);
