import test from 'node:test';
import assert from 'node:assert/strict';
import { passages, quotation } from '../src/article.js';
test('Passages include full-length quotes, repeated text and exact lines', () => {
  const long = 'The same idea. '.repeat(130).trim();
  assert.deepEqual(
    passages('Intro\r\n\r\n==' + long + '==\r\n\r\n==same== and ==same=='),
    [
      { line: 2, ordinal: 0, text: long },
      { line: 4, ordinal: 0, text: 'same' },
      { line: 4, ordinal: 1, text: 'same' },
    ],
  );
});
test('Ignore comments, code, escaped marks and URL padding', () => {
  const raw = [
    '`==code==`',
    '~~~md',
    '==code==',
    '~~~',
    '    ==code==',
    '%%',
    '==comment==',
    '%%',
    '<!-- ==comment== -->',
    '\\==escaped\\==',
    '![](https://url.org/abc==) and [url](https://a.org/xyz==)',
    '==actual==',
  ].join('\n');
  assert.deepEqual(passages(raw), [{ line: 11, ordinal: 0, text: 'actual' }]);
});
test('Format-spanning highlights are grouped and copied as readable text', () => {
  const all = passages(
    '==The== **==same==** [==path==](https://example.org/path) ==and the same path.==\n==A [link](https://site.test) and **emphasis**==',
  );
  assert.deepEqual(
    all.map((a) => a.text),
    ['The same path and the same path.', 'A link and emphasis'],
  );
  assert.equal(
    quotation(
      {
        site: 'example.org',
        url: 'https://example.org/path',
        title: 'Title',
        author: 'Name',
      },
      all[0].text,
      'Demo',
    ),
    '> The same path and the same path.\n\nName, [Title](<https://example.org/path>)',
  );
  assert.match(
    quotation(
      { title: 'No source', file: { path: 'Read Me.md' } },
      'Hi',
      'Test Vault',
    ),
    /obsidian:\/\/open\?vault=Test%20Vault&file=Read%20Me.md/,
  );
});
test('copy all quotes preserves order and cites the clipping once', () => {
  const cite = quotation(
    {
      title: 'Paper',
      author: 'Lin',
      site: 'example.org',
      url: 'https://example.org/a',
    },
    ['One', 'Two\nThree'],
    'Sample',
  );
  assert.equal(
    cite,
    '> One\n\n> Two\n> Three\n\nLin, [Paper](<https://example.org/a>)',
  );
});
test('a repeated highlight and its formatted fragments map to the right source passages', async () => {
  const { mountedMarks } = await import('../src/current.js');
  const marks = passages('==One== **==word==** and ==word==\n==word==');
  const entries = marks.map((mark) => ({ mark }));
  const block = {};
  const nodes = ['One', 'word', 'word', 'word'].map((textContent) => ({
    textContent,
    parentElement: block,
    closest: () => false,
  }));
  const contexts = new Map([
    [
      block,
      {
        sourcePath: 'clip.md',
        getSectionInfo: () => ({ lineStart: 3, lineEnd: 4 }),
      },
    ],
  ]);
  const reader = {
    page: { querySelectorAll: () => nodes },
    p: { contexts },
    session: { row: { file: { path: 'clip.md' } }, map: { header: 3 } },
  };
  assert.deepEqual(
    [...mountedMarks(reader, entries).values()],
    [entries[0], entries[0], entries[1], entries[2]],
  );
  contexts.clear();
  assert.equal(mountedMarks(reader, entries).size, 1);
});

test('removing a mixed-format passage preserves link destinations, emphasis, CRLF and adjacent highlights', async () => {
  const { notePassages } = await import('../src/article.js');
  const { marked, parse } = await import('../src/notes.js');
  const header = '---\r\ntype: clipping\r\n---\r\nIntro\r\n';
  const note = parse(
    header +
      '==one== **==two==** [==three==](https://a.org/path) and ==other== ==separate==',
  );
  const marks = notePassages(note);
  assert.equal(marks, notePassages(note));
  assert.deepEqual(
    marks.map((m) => m.text),
    ['one two three', 'other', 'separate'],
  );
  assert.equal(
    marked(note, [...marks[0].ranges].reverse(), true),
    header +
      'one **two** [three](https://a.org/path) and ==other== ==separate==',
  );
});

test('progress saves reuse lines and passage offsets, edits replace both', async () => {
  const { notePassages } = await import('../src/article.js');
  const { lineMap } = await import('../src/position.js');
  const { parse, patchNote, progressPatch } = await import('../src/notes.js');
  const note = parse('---\r\ntype: clipping\r\n---\r\nIntro\r\n==quote==\r\n');
  const before = lineMap(note);
  const marks = notePassages(note);
  const saved = patchNote(
    note,
    progressPatch({ percent: 42, at: 12345, position: '' }),
  );
  assert.equal(lineMap(saved).header, before.header + 3);
  assert.equal(lineMap(saved).lines, before.lines);
  assert.equal(notePassages(saved), marks);
  const { start, end } = marks[0].ranges[0];
  assert.equal(saved.body.slice(start, end), '==quote==');
  const edited = { ...saved, body: 'Intro\r\n==other==\r\n' };
  assert.notEqual(lineMap(edited).lines, before.lines);
  assert.equal(notePassages(edited)[0].text, 'other');
});

test('previews without section data index exact matches once and reject ambiguous fragments', async () => {
  const { mountedMarks } = await import('../src/current.js');
  let visits = 0;
  const entries = Array.from({ length: 100 }, (_, i) => ({
    mark: {
      get text() {
        visits++;
        return 'Passage ' + i;
      },
    },
  }));
  const nodes = entries.map(({ mark }) => ({
    textContent: mark.text,
    closest: () => false,
  }));
  const reader = {
    page: { querySelectorAll: () => nodes },
    session: { map: { header: 0 } },
    p: { contexts: new Map() },
  };
  visits = 0;
  assert.deepEqual([...mountedMarks(reader, entries).values()], entries);
  assert.equal(visits, entries.length);
  nodes.splice(
    0,
    nodes.length,
    ...['Passage', '99', 'Passage 1'].map((textContent) => ({
      textContent,
      closest: () => false,
    })),
  );
  assert.deepEqual(
    [...mountedMarks(reader, entries).values()],
    [entries[99], entries[1]],
  );
  entries.push({ mark: { text: 'Passage 1' } });
  assert.deepEqual([...mountedMarks(reader, entries).values()], [entries[99]]);
});
