import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifest = json('manifest.json');
const { id, version, minAppVersion } = manifest;
assert.equal(id, 'rock-paper-reader');
assert.doesNotMatch(
  manifest.description,
  /\bobsidian\b/i,
  'The directory rejects the app name in plugin descriptions.',
);
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(json('package.json').version, version);
const lock = json('package-lock.json');
assert.equal(lock.version, version);
assert.equal(json('package.json').license, 'MIT');
assert.equal(lock.packages[''].license, 'MIT');
assert.equal(lock.packages[''].version, version);
assert.equal(json('versions.json')[version], minAppVersion);
const bundle = readFileSync('main.js');
assert.ok(bundle.includes(readFileSync('LICENSE')));
assert.ok(bundle.includes(readFileSync('node_modules/yaml/LICENSE')));
assert.ok(bundle.includes(id));
const styles = readFileSync('styles.css', 'utf8');
assert.doesNotMatch(
  styles,
  /:has\(|!important|display:\s*contents|\b(?:column-gap|box-decoration-break)\s*:/,
);
assert.doesNotMatch(
  styles,
  /[{;]\s*color\s*:[^;{}]+;\s*color\s*:/,
  'Use a separate @supports rule for a fallback colour.',
);
execFileSync(process.execPath, ['--check', 'main.js']);
for (const file of ['main.js', 'manifest.json', 'styles.css']) {
  const data = readFileSync(file);
  assert.ok(data.length, file);
  console.log(createHash('sha256').update(data).digest('hex') + '  ' + file);
}
console.log(
  'Verified release',
  version,
  'for Obsidian',
  minAppVersion,
  'and later.',
);
