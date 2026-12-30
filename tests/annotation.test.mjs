import test from 'node:test';
import assert from 'node:assert/strict';
import {
  annotate,
  notePassages,
  passageAt,
  removeAnnotatedHighlight,
  withHighlight,
} from '../src/article.js';
import { parse, patchNote, summary } from '../src/notes.js';
import { encodePosition, lineMap } from '../src/position.js';

const header = '---\r\ntype: clipping\r\nstatus: unread\r\n---\r\n';

test('notes round trip as Markdown footnotes outside grouped links, preserving CRLF and special characters', () => {
  const base = parse(
    header +
      '==one== **==two==** [==three==](https://a.org/path) and ==one==\r\n',
  );
  const text =
    'Read [[More]] \n--> %% ==more== `code` | & &#10; <img src=x> café 🐝';
  const original = notePassages(base);
  const updated = annotate(base, original[0], text);
  assert.ok(
    updated.body.includes('](https://a.org/path)[^reader-1] and ==one=='),
  );
  assert.ok(
    updated.body.includes('\r\n\r\n[^reader-1]: Read [[More]] \r\n    -->'),
  );
  assert.ok(!updated.body.replaceAll('\r\n', '').includes('\n'));
  assert.ok(!updated.body.includes('<img'));
  const parsed = parse(updated.raw);
  const marks = notePassages(parsed);
  assert.deepEqual(
    marks.map((m) => m.text),
    ['one two three', 'one'],
  );
  assert.equal(marks[0].annotation, text);
  assert.equal(marks[1].annotation, undefined);
  assert.equal(annotate(parsed, marks[0], '').raw, base.raw);
  assert.throws(() => annotate(parsed, original[0], 'wrong'));
});
test('removing both preserves formatted text, repeated passages and unrelated footnotes', () => {
  const quote = '==one== **==two==** [==three==](https://a.org/path)';
  const other = quote + '[^reader-1].\r\n\r\n[^reader-1]: Keep this\r\n';
  const base = parse(
    header +
      '[^reader-2]: Remove this\r\n    Second line\r\n' +
      quote +
      '[^reader-2] and ' +
      other,
  );
  const [first, second] = notePassages(base);
  const updated = removeAnnotatedHighlight(base, first);
  assert.equal(
    updated.raw,
    header + 'one **two** [three](https://a.org/path) and ' + other,
  );
  assert.equal(notePassages(updated)[0].annotation, 'Keep this');
  assert.throws(() => removeAnnotatedHighlight(updated, second), /changed/);
});

test('a note belongs to its exact occurrence and survives archive and progress edits', () => {
  const base = parse(header + '==word== and ==word==.\r\n');
  const note = annotate(base, notePassages(base)[1], 'A thought');
  assert.equal(
    note.body,
    '==word== and ==word==[^reader-1].\r\n\r\n[^reader-1]: A thought\r\n',
  );
  const changed = patchNote(note, { 'reading-progress': 44 });
  const archive = patchNote(changed, {
    'reading-progress': undefined,
    status: 'read',
  });
  assert.equal(archive.body, note.body);
  const marks = notePassages(archive);
  assert.equal(marks[0].annotation, undefined);
  assert.equal(marks[1].annotation, 'A thought');
  const edited = annotate(archive, marks[1], 'Something else');
  assert.equal(edited.body, note.body.replace('A thought', 'Something else'));
});
test('note length has no effect on reading time or a saved location', () => {
  const base = parse(header + 'Start here.\r\n');
  const { draft, passage } = withHighlight(base, [{ start: 0, end: 5 }]);
  const note = annotate(draft, passage, 'extra words '.repeat(400).trim());
  const location = (n) =>
    encodePosition({ line: 0.75, percent: 10 }, lineMap(n)).position;
  assert.equal(location(note), location(base));
  assert.equal(summary({}, note, {}).minutes, summary({}, base, {}).minutes);
  assert.throws(
    () =>
      withHighlight(base, [
        { start: 6, end: 10 },
        { start: 0, end: 5 },
      ]),
    /single passage/,
  );
});

test('original citations keep their labels, contents and line endings through add/edit/delete', () => {
  for (const ending of ['', '\n', '\n\n']) {
    const source =
      '==One==[^1] and ==Two==. Other[^reader-1].\n\n[^1]: Original\n[^reader-1]: Other' +
      ending;
    const base = parse(header + source);
    const first = annotate(base, notePassages(base)[0], 'My thought');
    assert.ok(first.body.startsWith('==One==[^reader-2][^1]'));
    const second = annotate(first, notePassages(first)[1], 'Two\n\nLines');
    assert.equal(notePassages(second)[1].annotation, 'Two\n\nLines');
    const edited = annotate(second, notePassages(second)[0], 'Edited');
    const removed = annotate(edited, notePassages(edited)[0], '');
    assert.equal(notePassages(removed)[1].annotation, 'Two\n\nLines');
    assert.equal(annotate(removed, notePassages(removed)[1], '').raw, base.raw);
  }
});
test('existing shared, dangling, code and duplicate references stay unmanaged', () => {
  for (const rest of [
    ' and another[^reader-1]\n\n[^reader-1]: shared',
    '',
    '\n\n```\n[^reader-1]: code\n```',
    '\n\n[^reader-1]: one\n[^reader-1]: two',
  ]) {
    const note = parse(header + '==one==[^reader-1]' + rest);
    assert.equal(notePassages(note)[0].annotation, undefined);
    const added = annotate(note, notePassages(note)[0], 'Separate');
    assert.ok(added.body.startsWith('==one==[^reader-2][^reader-1]'));
    assert.equal(annotate(added, notePassages(added)[0], '').raw, note.raw);
  }
});
test('a legacy comment converts once, decoding the old escapes without changing the quote', () => {
  const base = parse(
    header +
      '==One==<!--rpr-note: Test &#38; &#61;&#61;two&#61;&#61;&#10;Next -->.\n\nOther[^1].\n\n[^1]: Source',
  );
  const [mark] = notePassages(base);
  const converted = annotate(base, mark, mark.annotation);
  assert.ok(
    converted.body.startsWith(
      '==One==[^reader-1].\n\nOther[^1].\n\n[^1]: Source',
    ),
  );
  assert.equal(notePassages(converted)[0].annotation, 'Test & ==two==\nNext');
  assert.equal(notePassages(converted).length, 1);
  assert.equal(
    annotate(converted, notePassages(converted)[0], mark.annotation).raw,
    converted.raw,
  );
});

test('footnote markers follow references even when definitions and IDs are out of order', () => {
  const note = parse(
    header +
      [
        'Author[^source] again[^source] and missing[^none].',
        'Inline^[original] and `[^code]`.',
        '==First==[^reader-9] and ==Second==[^reader-1]',
        '',
        '[^reader-1]: Added first',
        '[^reader-9]: Added later',
        '[^source]: Source',
        '[^code]: Not cited',
      ].join('\n'),
  );
  const [first, second] = notePassages(note);
  assert.deepEqual([first.number, second.number], [3, 4]);
  const removed = annotate(note, first, '');
  assert.equal(notePassages(removed)[1].number, 3);
});

test('source lookup distinguishes repeated quotes and exact fragment boundaries', () => {
  const note = parse(
    header + '==one== **==two==** and ==one==\r\n'.repeat(500),
  );
  const marks = notePassages(note);
  assert.equal(marks.length, 1000);
  for (const mark of marks) {
    assert.equal(passageAt(note, mark.ranges[0].start), mark);
    for (const { start, end } of mark.ranges) {
      assert.equal(passageAt(note, start, end), mark);
      assert.equal(passageAt(note, start, end + 1), undefined);
      assert.equal(passageAt(note, start + 1), undefined);
    }
  }
  assert.equal(passageAt(note, -1), undefined);
  assert.equal(passageAt(note, note.body.length), undefined);
});
