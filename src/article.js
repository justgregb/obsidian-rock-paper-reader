import { bodyIndex } from './notes.js';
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
    ? scan(index.lines, true)
    : []);
}
export function passages(body, offsets = false) {
  return body.includes('==') ? scan(body.split('\n'), offsets) : [];
}
function scan(lines, offsets) {
  const result = [];
  let fence = null,
    comment = null;
  let base = 0;
  for (const [line, source] of lines.entries()) {
    const raw = source.endsWith('\r') ? source.slice(0, -1) : source;
    const start = base;
    base += source.length + 1;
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
    // Ignore backslash escapes, inline code, comments and link addresses.
    const tokens =
      /\\.|(`+)[^\n]*?\1|<!--|-->|%%|\]\((?:[^()\n]|\([^()\n]*\))*\)|<[^<>\n]*>|https?:\/\/[^\s<>]+|={2,}/g;
    for (const token of raw.matchAll(tokens)) {
      const [part] = token,
        i = token.index;
      if (comment) {
        if (part === comment) comment = null;
        continue;
      }
      if (part === '<!--' || part === '%%') {
        comment = part === '%%' ? '%%' : '-->';
        continue;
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
        if (offsets)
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
  return result;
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
