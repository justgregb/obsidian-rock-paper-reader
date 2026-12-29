import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifest = json('manifest.json');
const { id, version, minAppVersion } = manifest;
assert.equal(id, 'rock-paper-reader');
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(json('package.json').version, version);
const lock = json('package-lock.json');
assert.equal(lock.version, version);
assert.equal(json('package.json').license, 'MIT');
assert.equal(lock.packages[''].license, 'MIT');
assert.equal(lock.packages[''].version, version);
assert.equal(json('versions.json')[version], minAppVersion);
const folder = 'dist/' + id;
const archive = folder + '.zip';
const files = [
  'main.js',
  'manifest.json',
  'styles.css',
  'LICENSE',
  'NOTICE.txt',
];
const names = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' })
  .trim()
  .split('\n');
assert.deepEqual(names.sort(), files.map((file) => id + '/' + file).sort());
const checksums = [];
function checksum(file, bytes) {
  checksums.push(
    createHash('sha256').update(bytes).digest('hex') + '  ' + file,
  );
}
for (const file of files) {
  const data = readFileSync(folder + '/' + file);
  assert.ok(data.length, file);
  assert.deepEqual(
    execFileSync('unzip', ['-p', archive, id + '/' + file]),
    data,
  );
  if (['styles.css', 'manifest.json', 'LICENSE'].includes(file))
    assert.deepEqual(data, readFileSync(file));
  if (file === 'main.js') {
    assert.ok(data.includes(readFileSync('LICENSE')));
    assert.ok(data.includes(readFileSync(folder + '/NOTICE.txt')));
    assert.ok(data.includes('rock-paper-reader'));
    execFileSync(process.execPath, ['--check', folder + '/main.js']);
  }
  checksum(file, data);
}
checksum(id + '.zip', readFileSync(archive));
writeFileSync('dist/SHA256SUMS.txt', checksums.join('\n') + '\n');
console.log(
  'Verified release',
  version,
  'for Obsidian',
  minAppVersion,
  'and later.',
);
