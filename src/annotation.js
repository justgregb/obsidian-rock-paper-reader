// Named footnotes render as numbers in Obsidian. Only a reader label attached
// to one highlight with one definition belongs to this plugin.
export const prefix = '<!--rpr-note: ';
const legacy = /<!--rpr-note: [^<>\r\n]*?-->/g;
const labels = /\[\^(reader-[1-9]\d*)\]/gi;
export function hasNotes(body) {
  return body.includes('[^reader-') || body.includes(prefix);
}
export function withoutNotes(text) {
  if (text.includes(prefix)) text = text.replace(legacy, '');
  if (!text.includes('[^reader-')) return text;
  return text
    .replace(/^\[\^reader-[1-9]\d*\]:[^\n]*(?:\n(?: {2,}|\t)[^\n]*)*/gm, '')
    .replace(labels, '');
}

export function decodeNote(comment) {
  return comment
    .slice(prefix.length, -3)
    .trim()
    .replace(/&#(\d{1,3});/g, (_, n) => String.fromCharCode(Number(n)));
}

// Keep plain text containing literal HTML or entity references readable.
// Preserve Markdown and use indented continuation lines for multi-line notes.
function definition(id, text, eol) {
  const value = text
    .replace(/&(?=#\d+;|#x[0-9a-f]+;|[a-z][a-z0-9]+;)/gi, '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('\n', eol + '    ');
  return '[^' + id + ']: ' + value;
}

export function readDefinition(lines, line, start) {
  const match = /^\[\^(reader-[1-9]\d*)\]:[ \t]?(.*)$/.exec(
    lines[line].replace(/\r$/, ''),
  );
  if (!match) return;
  let end = start + lines[line].replace(/\r$/, '').length;
  const content = [match[2]];
  let last = line;
  while (last + 1 < lines.length) {
    const next = lines[last + 1];
    if (!/^(?: {2,}|\t)/.test(next)) break;
    end +=
      (lines[last].endsWith('\r') ? 2 : 1) + next.replace(/\r$/, '').length;
    content.push(next.replace(/^(?: {4}| {2}|\t)/, '').replace(/\r$/, ''));
    last++;
  }
  return {
    id: match[1],
    start,
    end,
    last,
    text: content.join('\n').replaceAll('&lt;', '<').replaceAll('&amp;', '&'),
  };
}

// Place references outside link destinations and closing emphasis. Inserting a
// footnote inside a link label would generate nested anchors.
function referenceOffset(tail) {
  return /^(?:[*_~]+)?(?:\]\((?:[^()\n]|\([^()\n]*\))*\))?(?:[*_~]+)?/.exec(
    tail,
  )[0].length;
}

export function attachNotes(body, marks, definitions) {
  if (!definitions.size) return;
  const counts = new Map();
  for (const [, label] of body.matchAll(labels)) {
    const id = label.toLowerCase();
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  for (const mark of marks) {
    if (mark.noteLength) continue;
    const end = mark.ranges.at(-1).end;
    const start = end + referenceOffset(body.slice(end));
    const ref = /^\[\^(reader-[1-9]\d*)\]/.exec(body.slice(start));
    if (!ref) continue;
    const def = definitions.get(ref[1]);
    if (!def?.text || counts.get(def.id) !== 2) continue;
    mark.annotation = def.text;
    mark.footnote = { id: def.id, start, end: start + ref[0].length, def };
  }
}

function removeDefinition(body, { start, end }) {
  const before = body.slice(0, start);
  const after = body.slice(end);
  if (!after) return before.replace(/(?:\r?\n){1,2}$/, '');
  // Keep the original file's final newline and any unrelated definitions.
  const left = /(?:\r?\n){2}$/.test(before)
    ? before.replace(/\r?\n$/, '')
    : before;
  return left + after.replace(/^\r?\n/, '');
}

export function writeNote(body, mark, text) {
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  if (mark.footnote) {
    const { id, start, end, def } = mark.footnote;
    if (text)
      return (
        body.slice(0, def.start) +
        definition(id, text, eol) +
        body.slice(def.end)
      );
    if (start < def.start) {
      const remaining = removeDefinition(body, def);
      return remaining.slice(0, start) + remaining.slice(end);
    }
    return removeDefinition(body.slice(0, start) + body.slice(end), def);
  }
  const end = mark.ranges.at(-1).end;
  if (mark.noteLength)
    body = body.slice(0, end) + body.slice(end + mark.noteLength);
  if (!text) return body;
  const start = end + referenceOffset(body.slice(end));
  const line = body.slice(body.lastIndexOf('\n', end) + 1, start);
  if (/\[[^\]\n]*$/.test(line) && /^[^\]\n]*\]\(/.test(body.slice(start)))
    throw Error('Select the full link text to add a footnote.');
  const used = new Set(
    Array.from(body.matchAll(labels), (m) => m[1].toLowerCase()),
  );
  let n = 1;
  while (used.has('reader-' + n)) n++;
  const id = 'reader-' + n;
  const withRef = body.slice(0, start) + '[^' + id + ']' + body.slice(start);
  const terminated = body.endsWith('\n');
  return (
    withRef +
    (terminated ? eol : eol + eol) +
    definition(id, text, eol) +
    (terminated ? eol : '')
  );
}
