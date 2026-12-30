import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parse,
  patch,
  progressPatch,
  archivePatch,
  summary,
  queue,
  mostRecent,
  updateQueue,
  guard,
  marked,
  validKey,
} from '../src/notes.js';
const cfg = {
  queueStatus: 'pending',
  property: 'stage',
  archive: 'finished',
  remember: true,
};
const raw =
  '\uFEFF---\r\ntype: clipping\r\nstage: pending # comment\r\nauthor: "[[Some Author]]"\r\ncreated: 2026-03-19\r\ntags:\r\n  - hello\r\n---\r\nOne paragraph.\r\n';
const row = (s = raw, name = 'Example') =>
  summary({ basename: name }, parse(s), cfg);
const progress = { at: Date.now(), percent: 38, position: '18:0.4200:abc' };
test('only clippings accepted and custom status supported', () => {
  assert.ok(!parse(raw.replace('type: clipping', 'type: test')));
  assert.ok(!parse('prefix\n' + raw));
  assert.equal(row().author, 'Some Author');
  assert.equal(row().status, 'pending');
  for (const k of ['title', 'reading-position', 'type', '__proto__'])
    assert.ok(!validKey(k));
});
test('position round-trip leaves other YAML and body byte-for-byte intact', () => {
  let next = patch(raw, progressPatch(progress));
  assert.deepEqual(row(next).progress, progress);
  assert.ok(next.startsWith(raw.slice(0, parse(raw).closing)));
  assert.deepEqual(
    Object.keys(parse(next).meta).slice(-3),
    Object.keys(progressPatch(progress)),
  );
  next = patch(next, progressPatch({ ...progress, percent: 45 }));
  assert.equal(row(next).progress.percent, 45);
  assert.equal(next.split('reading-progress:').length, 2);
  assert.ok(!/[^\r]\n/.test(next));
  const done = patch(next, archivePatch(row(next), cfg));
  assert.equal(row(done).status, 'finished');
  assert.ok(done.includes('# comment'));
  assert.ok(!done.includes('reading-position'));
  assert.equal(row(done).progress, undefined);
  assert.equal(done, raw.replace('stage: pending', 'stage: "finished"'));
  assert.equal(parse(done).body, parse(raw).body);
  assert.throws(() => archivePatch(row(done), cfg));
});
test('Continue Reading finds an unfinished clipping without moving it ahead of new saves', () => {
  const items = [
    row(raw.replace('2026-03-19', '2026-03-20'), 'Newest'),
    row(patch(raw, progressPatch(progress)), 'Continue'),
    row(
      patch(
        raw,
        progressPatch({ ...progress, percent: 100, at: progress.at + 90 }),
      ),
      'Complete',
    ),
    row(raw.replace('pending', 'archived')),
  ];
  const rows = queue(items, cfg);
  const recent = mostRecent(rows, cfg);
  assert.equal(rows.length, 3);
  assert.equal(recent.title, 'Continue');
  assert.equal(rows[0].title, 'Newest');
  assert.ok(rows.includes(recent));
  assert.equal(new Set(rows).size, 3);
});
test('external edits, complex properties and invalid YAML fail closed', () => {
  assert.throws(() => guard(raw + 'x', raw));
  assert.throws(() =>
    patch(raw.replace('pending', '[one,two]'), { stage: 'done' }),
  );
  assert.throws(() =>
    patch(raw.replace('pending', '&ref pending'), { stage: 'done' }),
  );
  assert.ok(!parse(raw.replace('pending', '[')));
});
test('mark and unmark preserve unrelated source bytes', () => {
  const next = marked(parse(raw), [{ start: 0, end: 3 }], false);
  assert.equal(next, raw.replace('One', '==One=='));
  assert.equal(marked(parse(next), [{ start: 0, end: 7 }], true), raw);
});

import { locate } from '../src/highlights.js';
import { lineMap, capture, restore, furthest } from '../src/position.js';
test('domain placeholders and duplicate publications retain a linked source', () => {
  const author = (name, more = '') =>
    row(
      raw.replace(
        'author: "[[Some Author]]"',
        'source: https://burkeholland.github.io/post\nauthor: ' +
          name +
          '\n' +
          more,
      ),
    ).author;
  assert.equal(author('github.io'), '');
  assert.equal(author('https://www.BurkeHolland.github.io/'), '');
  assert.equal(
    author(
      '["[[Example Press]]", "Burke Holland", "github.io"]',
      'publisher: Example Press',
    ),
    'Burke Holland',
  );
  assert.equal(author('Example Press', 'publication: example press'), '');
  assert.equal(author('hub.io'), 'hub.io');
  assert.equal(author('Burke Holland'), 'Burke Holland');
  assert.equal(row().author, 'Some Author');
});
test('furthest point survives backward scrolling, reflow and completion', () => {
  const point = (percent, position = '') => ({ percent, position });
  const saved = point(52, '29:0.1:abc');
  assert.equal(furthest(saved, point(0)), saved);
  assert.equal(furthest(saved, point(12)), saved);
  assert.equal(furthest(saved, point(60, '9:0.9:def')), saved);
  assert.equal(furthest(saved, point(72, saved.position)), saved);
  assert.deepEqual(
    furthest(saved, point(50, '29:0.2:abc')),
    point(52, '29:0.2:abc'),
  );
  assert.equal(
    furthest(saved, point(59, '30:0.5:xyz'), {
      restored: saved.position,
      target: 31.1,
    }),
    saved,
  );
  const end = point(100);
  assert.equal(furthest(saved, end), end);
  assert.equal(furthest(end, saved), end);
});
test('exact repeated spans, hidden URLs, ambiguous spans', () => {
  assert.deepEqual(
    locate('first [path](path) and path', ['first', 'path', 'and path']),
    [0, 7, 19],
  );
  assert.throws(() => locate('one and one', ['one']));
  assert.throws(() => locate('[other](path)', ['path']));
});
test('native scroll survives inserted YAML and a changed paragraph number', () => {
  const text = raw + 'Another line.\r\nLast line.';
  const old = lineMap(parse(text));
  const page = { scrollTop: 300, scrollHeight: 1000, clientHeight: 400 };
  const pos = capture(page, { getScroll: () => old.header + 1.35 }, old);
  const updated = lineMap(
    parse(
      patch(text, progressPatch(pos)).replace(
        'One paragraph.',
        'Extra line.\r\nOne paragraph.',
      ),
    ),
  );
  let actual;
  restore(page, { applyScroll: (x) => (actual = x) }, updated, pos);
  assert.equal(actual, updated.header + 2.35);
  restore(page, {}, old, { ...pos, position: '1:0.35:missing' });
  assert.equal(page.scrollTop, 300);
});
test('queue time honours progress and the remember setting', async () => {
  const { queueTime } = await import('../src/notes.js');
  const article = { minutes: 13, progress: { percent: 40 } };
  assert.equal(queueTime(article, true), '8 min left');
  assert.equal(queueTime(article, false), '13 min');
  article.progress.percent = 99;
  assert.equal(queueTime(article, true), '1 min left');
  article.progress.percent = 100;
  assert.equal(queueTime(article, true), '');
  assert.equal(queueTime(article, false), '13 min');
  article.progress.percent = 0;
  assert.equal(queueTime(article, true), '13 min');
});

import {
  readSettings,
  writeSettings,
  inQueue,
  canArchive,
} from '../src/notes.js';

test('one Queue status controls display, progress and Archive eligibility', () => {
  const settings = readSettings({
    inbox: ['pending'],
    archive: 'finished',
    property: 'stage',
  });
  const queued = row();
  const other = [
    { status: 'evergreen' },
    { status: 'finished' },
    { status: '' },
    { status: 'Pending' },
  ];
  assert.deepEqual(queue([queued, ...other], settings), [queued]);
  assert.ok(inQueue(queued, settings));
  assert.equal(archivePatch(queued, settings).stage, 'finished');
  for (const item of other) {
    assert.ok(!inQueue(item, settings));
    assert.ok(!canArchive(item, settings));
    assert.throws(() => archivePatch(item, settings));
  }
  assert.ok(!inQueue({ status: '' }, readSettings(null)));
  assert.ok(!canArchive(queued, { ...settings, archive: '' }));
  assert.ok(!canArchive(queued, { ...settings, archive: 'pending' }));
});

test('older synced settings keep a single status and preserve other preferences', () => {
  const saved = {
    inbox: ['to-read', 'secondary'],
    archive: 'saved',
    sync: false,
    remember: false,
    folder: 'Articles',
  };
  const current = readSettings(saved);
  assert.equal(current.queueStatus, 'to-read');
  assert.equal(current.archive, 'saved');
  assert.deepEqual(writeSettings(current).inbox, ['to-read']);
  assert.deepEqual(readSettings(writeSettings(current)), current);
  assert.equal(readSettings({ ...saved, archive: 'to-read' }).archive, '');
  assert.equal(readSettings({ inbox: [] }).queueStatus, '');
});

test('existing reading properties move below new metadata without changing other YAML or Markdown', () => {
  const existing = [
    '---',
    'reading-progress: 0 # percent',
    'type: clipping',
    'stage: pending',
    'last-read: "2025-01-01"',
    'nested:',
    '  reading-position: 123',
    '"reading-position":   # empty',
    'author: Lee',
    'tags: [one, two]',
    '---',
    '==Text==',
    'last-read: literal in body',
    '---',
    '',
  ].join('\n');
  const moved = patch(existing, progressPatch(progress));
  const parsed = parse(moved);
  assert.deepEqual(
    Object.keys(parsed.meta).slice(-3),
    Object.keys(progressPatch(progress)),
  );
  assert.equal(parsed.meta.nested['reading-position'], 123);
  assert.equal(parsed.body, parse(existing).body);
  assert.ok(moved.includes('reading-progress: 38 # percent'));
  assert.ok(moved.includes('"reading-position":   "18:0.4200:abc" # empty'));
  assert.equal(patch(moved, progressPatch(progress)), moved);
  const archived = patch(moved, archivePatch(row(moved), cfg));
  assert.equal(parse(archived).body, parsed.body);
  assert.equal(parse(archived).meta.nested['reading-position'], 123);
  assert.ok(archived.includes('# percent\n# empty\n'));
  for (const key of Object.keys(progressPatch(progress)))
    assert.ok(!parse(archived).doc.has(key));
});
test('archive clears partial tracking, leaves untracked notes alone and rejects unsafe structures', () => {
  for (const key of Object.keys(progressPatch(progress))) {
    const partial = raw.replace(
      'type: clipping',
      key + ': 0\r\ntype: clipping',
    );
    assert.equal(
      patch(partial, archivePatch(row(partial), cfg)),
      raw.replace('stage: pending', 'stage: "finished"'),
    );
    const malformed = raw.replace(
      'type: clipping',
      key + ': [manual, data]\r\ntype: clipping',
    );
    assert.throws(() => patch(malformed, archivePatch(row(malformed), cfg)));
  }
  assert.equal(
    patch(raw, archivePatch(row(), cfg)),
    raw.replace('stage: pending', 'stage: "finished"'),
  );
});
test('frontmatter ending at EOF and new properties after older progress fields', () => {
  const end =
    '---\ntype: clipping\nstage: pending\nreading-position: ""\nsummary: |\n  line 1\n  line 2\n---';
  const next = patch(end, progressPatch(progress));
  assert.equal(parse(next).meta.summary, parse(end).meta.summary);
  assert.ok(next.endsWith('\n---'));
  assert.deepEqual(
    Object.keys(parse(next).meta).slice(-3),
    Object.keys(progressPatch(progress)),
  );
});

test('Queue sorts same-day clips by creation time and ignores edits and publication date', () => {
  const make = (basename, date, ctime, mtime = ctime) => {
    const text = raw.replace(
      'created: 2026-03-19',
      date ? 'created: ' + date : 'published: 2030-01-01',
    );
    return summary({ basename, stat: { ctime, mtime } }, parse(text), cfg);
  };
  const time = (day, hour) => new Date(2026, 2, day, hour).getTime();
  const items = [
    make('Alpha', '2026-03-19', time(19, 9), time(21, 8)),
    make('Zebra', '2026-03-19', time(19, 16)),
    make('Time stamp', '2026-03-19T13:00:00', time(20, 18)),
    make('Undated', '', time(19, 10)),
    make('Synced old note', '2026-03-18', time(20, 22)),
    make('Next day', '2026-03-20', time(20, 8)),
  ];
  assert.deepEqual(
    queue(items, cfg).map((r) => r.title),
    ['Next day', 'Zebra', 'Time stamp', 'Undated', 'Alpha', 'Synced old note'],
  );
});

test('incremental queue matches a full sort through additions, edits, moves and removals', () => {
  const rows = [],
    clips = new Map();
  const files = Array.from({ length: 50 }, (_, i) => ({
    path: 'Folder/' + i + '.md',
    stat: { ctime: i % 5 },
  }));
  function apply(file, row) {
    if (row) clips.set(file, row);
    else clips.delete(file);
    const index = updateQueue(rows, file, row, cfg);
    assert.deepEqual(rows, queue([...clips.values()], cfg));
    assert.equal(
      index,
      rows.findIndex((a) => a.file === file),
    );
    if (index >= 0) assert.equal(rows[index], row);
  }
  for (let i = 0; i < 200; i++) {
    const file = files[(i * 17) % files.length];
    apply(file, {
      file,
      status: i % 7 ? 'pending' : 'archived',
      savedAt: i % 9,
      title: 'Title ' + (i % 3),
    });
  }
  for (const file of files) apply(file, undefined);
});

test('restore reuses the matched body line and handles duplicate paragraphs safely', () => {
  const page = { scrollTop: 40, scrollHeight: 200, clientHeight: 100 };
  const old = lineMap({ header: 4, body: 'Unique' });
  const pos = capture(page, { getScroll: () => 4.5 }, old);
  const updated = lineMap({ header: 5, body: 'Intro\nUnique\nMore' });
  let lookups = 0;
  updated.lines = new Proxy(updated.lines, {
    get(target, key) {
      if (key === '2') lookups++;
      return target[key];
    },
  });
  const actual = [];
  for (let k = 0; k < 3; k++) {
    restore(page, { applyScroll: (x) => actual.push(x) }, updated, pos);
    updated.header++;
  }
  assert.equal(lookups, 1);
  assert.deepEqual(actual, [6.5, 7.5, 8.5]);
  page.scrollTop = 0;
  const repeated = lineMap({ header: 0, body: 'Intro\nUnique\nUnique' });
  restore(page, {}, repeated, pos);
  assert.equal(page.scrollTop, 40);
});

test('progress can merge unrelated YAML while status, body and remote progress conflicts fail closed', async () => {
  const { progressBase, patchNote } = await import('../src/notes.js');
  const expected = parse(raw);
  const updated = raw.replace('author:', 'category: example # keep\r\nauthor:');
  const merged = patchNote(
    progressBase(updated, expected, cfg),
    progressPatch(progress),
  );
  assert.ok(merged.raw.includes('category: example # keep\r\n'));
  assert.equal(merged.body, expected.body);
  for (const conflict of [
    raw + 'changed',
    raw.replace('pending', 'done'),
    patch(raw, progressPatch(progress)),
    raw.replace('type: clipping', 'type: note'),
  ]) {
    assert.throws(
      () => progressBase(conflict, expected, cfg),
      /clipping changed/,
    );
  }
});
