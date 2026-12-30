import test from 'node:test';
import assert from 'node:assert/strict';
import { Library } from '../src/library.js';
import { defaults, patchNote, progressPatch, summary } from '../src/notes.js';

const cfg = { ...defaults, queueStatus: 'waiting' };
const raw =
  '---\ntype: clipping\nstatus: waiting\nauthor: Ada\n---\nSample body';
function fixture(n = 1) {
  const files = Array.from({ length: n }, (_, i) => ({
    path: cfg.folder + '/' + i + '.md',
    basename: String(i),
    extension: 'md',
    stat: { mtime: 1, size: raw.length },
  }));
  const stats = { walks: 0, reads: 0, parallel: 0, max: 0 };
  const vault = {
    getAbstractFileByPath() {
      stats.walks++;
      return { children: files };
    },
    getFileByPath(path) {
      return files.find((f) => f.path === path);
    },
    async cachedRead(f) {
      stats.reads++;
      stats.max = Math.max(stats.max, ++stats.parallel);
      await Promise.resolve();
      stats.parallel--;
      return f.raw ?? raw;
    },
  };
  return { files, stats, vault, lib: new Library(vault) };
}

test('simultaneous folder, sidebar and session requests share work and bound reads', async () => {
  const { lib, files, stats } = fixture(61);
  const [, , a, b] = await Promise.all([
    lib.refresh(cfg, true),
    lib.refresh(cfg, true),
    lib.read(files[0], cfg),
    lib.read(files[0], cfg),
  ]);
  assert.equal(a, b);
  assert.equal(lib.active, a);
  assert.equal(stats.reads, 61);
  assert.equal(stats.walks, 1);
  assert.ok(stats.max <= 12);
  for (const entry of lib.rows.values()) assert.ok(!('note' in entry));
  await lib.refresh(cfg, true);
  assert.equal(stats.reads, 61);
});

test('same-size same-time edits during a pending read cannot republish stale data', async () => {
  const {
    lib,
    files: [file],
    vault,
  } = fixture();
  const saved = vault.cachedRead;
  let release;
  vault.cachedRead = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const old = lib.read(file, cfg);
  vault.cachedRead = saved;
  file.raw = raw.replace('Ada', 'Eve');
  lib.invalidate(file, false);
  const latest = await lib.read(file, cfg);
  release(raw);
  assert.equal(await old, latest);
  assert.equal(lib.items(cfg, {})[0].author, 'Eve');
});

test('a late read cannot resurrect a deleted note', async () => {
  const { lib, files, vault } = fixture();
  let release;
  vault.cachedRead = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const reading = lib.read(files[0], cfg);
  lib.invalidate(files.pop(), true);
  await lib.refresh(cfg, false);
  release(raw);
  assert.ok(!(await reading).note);
  assert.deepEqual(lib.items(cfg, {}), []);
});

test('one edited clipping is read once and local progress never mutates synced rows', async () => {
  const { lib, files, stats } = fixture(30);
  const file = files[2];
  await lib.refresh(cfg, true);
  file.raw = raw.replace('Ada', 'Max');
  for (let i = 0; i < 5; i++) lib.invalidate(file, false);
  await lib.refresh(cfg, false);
  assert.equal(stats.reads, 31);
  assert.equal(stats.walks, 1);
  const { note } = await lib.read(file, cfg);
  const pos = { percent: 25, position: '', at: 10 };
  const updated = patchNote(note, progressPatch(pos));
  lib.invalidate(file, false);
  lib.saved(file, updated, summary(file, updated, cfg));
  await lib.refresh(cfg, false);
  const find = (sync) =>
    lib
      .items({ ...cfg, sync }, { positions: { [file.path]: { percent: 44 } } })
      .find((r) => r.file === file);
  const local = { positions: { [file.path]: { percent: 44 } } };
  const display = () => lib.item(file, { ...cfg, sync: false }, local);
  const localRow = display();
  assert.equal(display(), localRow);
  local.positions[file.path] = { percent: 53 };
  assert.notEqual(display(), localRow);
  assert.equal(display().progress.percent, 53);
  delete local.positions[file.path];
  assert.equal(display().progress, undefined);
  assert.equal(find(false).progress.percent, 44);
  assert.equal(find(true).progress.percent, 25);
  assert.equal(find(true).author, 'Max');
  assert.equal(stats.reads, 32);
  assert.equal(stats.walks, 1);
  file.path = 'Elsewhere/' + file.basename + '.md';
  lib.invalidate(file, true);
  await lib.refresh(cfg, false);
  assert.equal(lib.items(cfg, {}).length, 29);
  assert.equal(stats.reads, 32);
});

test('a folder change during initial indexing restarts only uncached reads', async () => {
  const { lib, files, stats } = fixture(25);
  const loading = lib.refresh(cfg, true);
  lib.invalidate(files.pop(), true);
  await loading;
  assert.equal(lib.items(cfg, {}).length, 24);
  assert.equal(stats.reads, 24);
});

test('slow background navigation cannot evict the latest active article', async () => {
  const { lib, files, vault, stats } = fixture(2);
  const cached = vault.cachedRead;
  let finish;
  vault.cachedRead = async (f) =>
    f === files[0]
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : cached(f);
  const late = lib.read(files[0], cfg);
  const active = await lib.read(files[1], cfg);
  finish(raw);
  await late;
  assert.equal(await lib.read(files[1], cfg), active);
  assert.equal(stats.reads, 1);
});

test('a new file followed by deletion needs no extra folder scan or stale read', async () => {
  const { lib, files, stats } = fixture(3);
  const last = files.pop();
  await lib.refresh(cfg, true);
  files.push(last);
  lib.invalidate(last, false);
  await lib.refresh(cfg, false);
  assert.equal(lib.items(cfg, {}).length, 3);
  lib.invalidate(last, false);
  lib.invalidate(files.pop(), false, true);
  await lib.refresh(cfg, false);
  assert.equal(lib.items(cfg, {}).length, 2);
  assert.equal(stats.walks, 1);
  assert.equal(stats.reads, 3);
});

test('cold cache skips only known inactive notes and promotes them before queue display', async () => {
  const { vault, files, stats } = fixture(4);
  files[0].raw = raw.replace('waiting', 'kept');
  files[1].raw = files[0].raw;
  const metadata = {
    getFileCache: (f) =>
      f === files[0]
        ? { frontmatter: { type: 'clipping', status: 'kept' } }
        : null,
  };
  const lib = new Library(vault, metadata);
  await lib.refresh(cfg, true);
  assert.equal(stats.reads, 3);
  assert.equal(lib.rows.get(files[0]).partial, true);
  assert.equal(lib.items(cfg, {}).length, 4);
  lib.promote('kept');
  await lib.refresh({ ...cfg, queueStatus: 'kept' }, false);
  assert.equal(stats.reads, 4);
  assert.equal(lib.rows.get(files[0]).row.minutes, 1);
  files[0].raw = raw;
  lib.invalidate(files[0], false);
  await lib.refresh(cfg, false);
  assert.equal(lib.rows.get(files[0]).row.status, 'waiting');
});

test('empty Queue distinguishes folder, type and status problems without rereading notes', async () => {
  const { lib, files, stats } = fixture();
  const custom = { ...cfg, property: 'reading-state' };
  assert.match(lib.setupHint(custom), /Web Clipper/);
  files[0].raw = 'A plain note';
  await lib.refresh(custom, true);
  assert.match(lib.setupHint(custom), /type: clipping/);
  files[0].raw = raw;
  files[0].stat.mtime++;
  await lib.refresh(custom, true);
  assert.match(lib.setupHint(custom), /reading-state/);
  files[0].raw = raw.replace('status: waiting', 'reading-state: read');
  files[0].stat.mtime++;
  await lib.refresh(custom, true);
  assert.equal(lib.setupHint(custom), '');
  assert.equal(stats.reads, 3);
});
