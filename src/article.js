import { bodyIndex, marked } from './notes.js';
import {
  attachNotes,
  decodeNote,
  prefix,
  readDefinition,
  writeNote,
} from './annotation.js';
// Reading view virtualizes long documents. Index marks in the Markdown body,
// keeping body-relative lines so frontmatter edits cannot break navigation.
const plain = (value) =>
  value
    .replace(
      /!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
      (_, title, alias) => alias || title,
    )
    .replace(/!?\[([^\]]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1')
    .replace(/(\*\*|__|~~|\*|_)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/\\([\\*_\[\]~=])/g, '$1')
    .trim();

// Shared by the Article panel and inline actions. Offsets refer to the
// unmodified Markdown body, including CRLFs and link destinations.
export function notePassages(note) {
  const index = bodyIndex(note);
  return (index.marks ??= note.body.includes('==')
    ? scan(index.lines, true, note.body)
    : []);
}
// The scan already orders passages by source offset. Look up a complete
// passage by its start, or verify an exact fragment inside a grouped quote.
export function passageAt(note, start, end) {
  const marks = notePassages(note);
  let lo = 0,
    hi = marks.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (marks[mid].ranges[0].start <= start) lo = mid + 1;
    else hi = mid;
  }
  const mark = marks[lo - 1];
  if (!mark) return;
  if (end === undefined)
    return mark.ranges[0].start === start ? mark : undefined;
  if (mark.ranges.some((r) => r.start === start && r.end === end)) return mark;
}
export function passages(body, offsets = false) {
  return body.includes('==') ? scan(body.split('\n'), offsets, body) : [];
}
// Ignore backslash escapes, inline code, comments and link addresses.
const highlightTokens =
  /\\.|(`+)[^\n]*?\1|<!--rpr-note: [^<>\r\n]*?-->|<!--|-->|%%|\]\((?:[^()\n]|\([^()\n]*\))*\)|<[^<>\n]*>|https?:\/\/[^\s<>]+|={2,}/g;
const footnoteTokens = new RegExp(
  highlightTokens.source + '|' + /\[\^[^\]\n]+\]|\^\[[^\]\n]*\]/.source,
  'g',
);
function scan(lines, offsets, body) {
  const native = body.includes('[^reader-');
  const tokens = native ? footnoteTokens : highlightTokens;
  const definitions = new Map();
  // The Article pane can open before Reading view mounts any references.
  // Collect citation order during the existing scan, including author notes.
  const references = native ? new Set() : null;
  const citations = native ? new Set() : null;
  let skipUntil = -1;
  const result = [];
  let fence = null,
    comment = null;
  let base = 0;
  for (const [line, source] of lines.entries()) {
    const raw = source.endsWith('\r') ? source.slice(0, -1) : source;
    const start = base;
    base += source.length + 1;
    if (line <= skipUntil) continue;
    if (native && !fence && !comment && raw.startsWith('[^reader-')) {
      const def = readDefinition(lines, line, start);
      if (def) {
        definitions.set(def.id, def);
        skipUntil = def.last;
        continue;
      }
    }
    const block = raw.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (
        block &&
        block[1][0] === fence[0] &&
        block[1].length >= fence.length &&
        !block[2].trim()
      )
        fence = null;
      continue;
    }
    if (!comment && block) {
      fence = block[1];
      continue;
    }
    if (!comment && /^(?: {4}|\t)/.test(raw)) continue;
    let open = -1,
      previousEnd = -1,
      ordinal = 0;
    for (const token of raw.matchAll(tokens)) {
      const [part] = token,
        i = token.index;
      if (comment) {
        if (part === comment) comment = null;
        continue;
      }
      if (part.startsWith(prefix)) {
        if (previousEnd === i) {
          const mark = result.at(-1);
          mark.annotation = decodeNote(part);
          mark.noteLength = part.length;
        }
        continue;
      }
      if (part === '<!--' || part === '%%') {
        comment = part === '%%' ? '%%' : '-->';
        continue;
      }
      if (native && part.startsWith('[^')) {
        const id = part.slice(2, -1);
        if (i <= 3 && !raw.slice(0, i).trim() && raw[i + part.length] === ':')
          citations.add(id);
        else references.add(id);
      } else if (native && part.startsWith('^[')) {
        references.add(start + i);
      }
      if (part !== '==') continue;
      if (open < 0) {
        if (/\S/.test(raw[i + 2] || '')) open = i + 2;
        continue;
      }
      if (i <= open || /\s/.test(raw[i - 1])) continue;
      const text = plain(raw.slice(open, i));
      if (text) {
        // A single selection crossing Markdown formatting can produce
        // several marks. Keep the fragments together for reading and copy.
        const between = raw.slice(previousEnd, open - 2);
        if (
          previousEnd >= 0 &&
          /\S/.test(between) &&
          !between
            .replace(/\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '')
            .replace(/[\s\[\]*_~]/g, '')
        ) {
          const merged = result.at(-1);
          merged.fragments = (merged.fragments ?? 1) + 1;
          merged.text += (/\s/.test(between) ? ' ' : '') + text;
        } else result.push({ text, line, ordinal });
        if (offsets || native)
          (result.at(-1).ranges ??= []).push({
            start: start + open - 2,
            end: start + i + 2,
          });
        ordinal++;
        previousEnd = i + 2;
      }
      open = -1;
    }
  }
  let number = 0;
  if (native) {
    for (const id of references) {
      const def = definitions.get(id);
      if (def) def.number = ++number;
      else if (typeof id === 'number' || citations.has(id)) number++;
    }
    attachNotes(body, result, definitions);
    if (!offsets) for (const mark of result) delete mark.ranges;
  }
  if (native || body.includes(prefix)) {
    for (const mark of result) {
      if (mark.annotation) mark.number = mark.footnote?.def.number ?? ++number;
    }
  }
  return result;
}

// Prepare a selection without committing a highlight until Save. Refuse a
// selection spanning independent marks rather than attach it to the wrong one.
export function withHighlight(note, ranges) {
  const raw = marked(note, ranges, false);
  const draft = { ...note, raw, body: raw.slice(note.end) };
  const passage = passageAt(draft, ranges.at(-1).start);
  if (
    !passage ||
    passage.ranges.length !== ranges.length ||
    passage.ranges.at(-1).end !== ranges[0].end + 4 * ranges.length
  )
    throw Error('Choose a single passage for your footnote.');
  return { draft, passage };
}

export function annotate(note, passage, text) {
  const marks = notePassages(note);
  if (!marks.includes(passage))
    throw Error('This highlight changed. Choose it again.');
  const body = writeNote(note.body, passage, text);
  const result = { ...note, body, raw: note.raw.slice(0, note.end) + body };
  const updated = notePassages(result);
  if (
    updated.length !== marks.length ||
    marks.some(
      (old, i) =>
        old.text !== updated[i].text ||
        (updated[i].annotation ?? '') !==
          (old === passage ? text : (old.annotation ?? '')),
    )
  )
    throw Error(
      'Could not safely attach this footnote. Choose another passage.',
    );
  return result;
}

export function removeAnnotatedHighlight(note, passage) {
  if (!passage?.annotation)
    throw Error('This highlight changed. Choose it again.');
  const index = notePassages(note).indexOf(passage);
  const updated = annotate(note, passage, '');
  // A definition above the quote shifts its offsets. Use the validated
  // passage order from annotate instead of matching the quote by text.
  const ranges = notePassages(updated)[index].ranges;
  const raw = marked(updated, [...ranges].reverse(), true);
  return { ...updated, raw, body: raw.slice(updated.end) };
}

export function quotation(row, text, vault) {
  const source = row.site
    ? row.url
    : 'obsidian://open?vault=' +
      encodeURIComponent(vault) +
      '&file=' +
      encodeURIComponent(row.file.path);
  const cite =
    '[' +
    row.title.replace(/[\[\]]/g, '') +
    '](<' +
    source.replace(/>/g, '%3E') +
    '>)';
  const quotes = (Array.isArray(text) ? text : [text]).map(
    (part) => '> ' + part.replace(/\n/g, '\n> '),
  );
  return (
    quotes.join('\n\n') + '\n\n' + [row.author, cite].filter(Boolean).join(', ')
  );
}
const dateFormats = new Map();
export function displayDate(value, long = false) {
  if (!value) return '';
  const day = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return value;
  const date = new Date(day + 'T12:00:00');
  if (isNaN(date)) return value;
  if (!dateFormats.has(long))
    dateFormats.set(
      long,
      new Intl.DateTimeFormat(long ? 'en-GB' : undefined, {
        day: 'numeric',
        month: long ? 'long' : 'short',
        year: 'numeric',
      }),
    );
  return dateFormats.get(long).format(date);
}
