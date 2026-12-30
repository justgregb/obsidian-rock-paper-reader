import { bodyIndex } from './notes.js';
import { passageAt } from './article.js';
// Native Reading view virtualizes the document. Resolve only the mounted
// sections touched by the selection, using the current postprocessor context.
const skip =
  '.metadata-container,.mod-header,.mod-footer,.internal-embed,.markdown-embed,.footnotes,.footnote-ref,.footnote-backref,.collapse-indicator,.list-bullet,.math,button,svg,.rpr';
const fail = () => {
  throw Error(
    'Could not match this passage safely. Try selecting plain text in one paragraph.',
  );
};
function runs(root) {
  const nodes = [];
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (!n.data.trim() || n.parentElement.closest(skip)) continue;
    for (const match of n.data.matchAll(/[^\r\n]+/g)) {
      const text = match[0].trim();
      if (text)
        nodes.push({ n, text, index: match.index + match[0].indexOf(text) });
    }
  }
  return nodes;
}
// Match all visible text in both directions. If the two offsets disagree
// the source is ambiguous. A link destination is never a text candidate.
export function locate(source, texts) {
  const raw = source.replace(
    /\]\((?:[^()\n]|\([^()\n]*\))*\)|\[\[[^\]\n|]+\||\[\^[^\]\n]+\]|<[^<>\n]*>|%%[\s\S]*?%%/g,
    (m) => '\0'.repeat(m.length),
  );
  let left = 0,
    right = raw.length;
  const starts = texts.map((text) => {
    const i = raw.indexOf(text, left);
    if (i < 0) fail();
    left = i + text.length;
    return i;
  });
  for (let j = texts.length - 1; j >= 0; j--) {
    const i = raw.lastIndexOf(texts[j], right - texts[j].length);
    if (i !== starts[j]) fail();
    right = i;
  }
  return starts;
}
function sectionFor(node, root, contexts, path, seen, resolved) {
  let fallback;
  for (let at = node.parentElement; at && at !== root; at = at.parentElement) {
    if (seen.has(at)) return;
    const entries = resolved?.get(at);
    if (entries) return { at, entries };
    const ctx = contexts.get(at);
    if (ctx) {
      if (ctx.sourcePath !== path) fail();
      const info = ctx.getSectionInfo(at);
      if (info) return { at, info };
    }
    if (!fallback && at.matches('p,h1,h2,h3,h4,h5,h6,li')) fallback = at;
  }
  if (!fallback) fail();
  return { at: fallback };
}
function resolve(section, note) {
  const { at, info } = section;
  const entries = runs(at);
  if (!entries.length) fail();
  const index = bodyIndex(note);
  const { lines } = index;
  // Only selection needs byte offsets. Store them relative to the body so
  // frontmatter changes do not force a second pass over the document.
  if (!index.starts) {
    let offset = 0;
    index.starts = lines.map((line) => {
      const start = offset;
      offset += line.length + 1;
      return start;
    });
  }
  let first, last;
  if (info) {
    first = info.lineStart - note.header;
    last = info.lineEnd - note.header;
    if (
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < 0 ||
      last < first ||
      first >= lines.length
    )
      fail();
  } else {
    // Pre-existing previews must match a single complete source line.
    const text = at.textContent.trim();
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() !== text) continue;
      if (first !== undefined) fail();
      first = last = i;
    }
    if (first === undefined) fail();
  }
  const start = index.starts[first];
  const raw = note.body.slice(start, index.starts[last + 1]);
  const positions = locate(
    raw,
    entries.map((e) => e.text),
  );
  return entries.map((e, i) => ({
    ...e,
    offset: start + positions[i],
  }));
}
export function planHighlight(
  root,
  range,
  note,
  contexts,
  path,
  remove = false,
  resolved,
) {
  const changes = [],
    seen = new Set();
  const whole = range.commonAncestorContainer;
  const ancestor = whole.nodeType === 3 ? whole.parentElement : whole;
  if (!root.contains(ancestor)) fail();
  const walker = root.ownerDocument.createTreeWalker(ancestor, 4);
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (
      !range.intersectsNode(n) ||
      !n.data.trim() ||
      n.parentElement.closest(skip)
    )
      continue;
    const section = sectionFor(n, root, contexts, path, seen, resolved);
    if (!section) continue;
    seen.add(section.at);
    let entries = section.entries;
    if (!entries) {
      entries = resolve(section, note);
      resolved?.set(section.at, entries);
    }
    for (const e of entries) {
      const t = e.n;
      if (!range.intersectsNode(t)) continue;
      const from = Math.max(
        0,
        t === range.startContainer ? range.startOffset - e.index : 0,
      );
      const to = Math.min(
        e.text.length,
        t === range.endContainer ? range.endOffset - e.index : e.text.length,
      );
      const text = e.text.slice(from, to).trim();
      if (!text || to <= from) continue;
      if (
        t.parentElement.closest(
          'pre,code,.internal-link,.tag,.cm-inline-code',
        ) ||
        (!remove && t.parentElement.closest('mark'))
      )
        fail();
      const start = e.offset + e.text.indexOf(text, from),
        end = start + text.length;
      const raw = note.body;
      if (raw.slice(start, end) !== text || /==/.test(text)) fail();
      if (
        !remove &&
        (/[=\\]/.test(raw[start - 1] || '') ||
          raw[end] === '=' ||
          /^(https?:\/\/|www\.)/.test(e.text))
      )
        fail();
      changes.push({ start, end });
    }
  }
  if (!changes.length) fail();
  changes.sort((a, b) => b.start - a.start);
  if (changes.some((c, i) => i && c.end >= changes[i - 1].start)) fail();
  if (remove) {
    const start = changes.at(-1).start - 2,
      end = changes[0].end + 2;
    if (
      start < 0 ||
      !/^==(?:(?!==)[^\r\n])+==$/.test(note.body.slice(start, end))
    )
      fail();
    return [{ start, end }];
  }
  return changes;
}

// A drag may select only part of a mark, or cross several fragments of
// the same highlight. Ignore boundary whitespace left by word selection.
// [] means plain text. A mixed selection has no safe editing action.
export function selectionMarks(range) {
  const root = range.commonAncestorContainer;
  const parent = root.nodeType === 3 ? root.parentElement : root;
  const inside = parent.closest('mark');
  if (inside) return [inside];
  if (root.nodeType === 3 || !root.querySelector('mark')) return [];

  const walker = root.ownerDocument.createTreeWalker(root, 4);
  const marks = [];
  let plain = false;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!range.intersectsNode(node) || node.parentElement.closest(skip))
      continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (!node.data.slice(start, end).trim()) continue;
    const mark = node.parentElement.closest('mark');
    if (!mark) plain = true;
    else if (marks.at(-1) !== mark) marks.push(mark);
    if (plain && marks.length) return null;
  }
  return marks;
}

// Resolve complete fragments by source offsets, never by quote text. Asking
// for the first and last is enough because passage ranges are contiguous
// in reading order, even when links or emphasis split them into marks.
export function selectedPassage(root, marks, note, contexts, path) {
  const range = root.ownerDocument.createRange();
  // Both ends often share a paragraph. Limit reuse to this synchronous
  // selection so a later render or sync edit cannot reuse stale offsets.
  const resolved = marks.length > 1 ? new Map() : null;
  function resolveMark(mark) {
    range.selectNodeContents(mark);
    const [fragment] = planHighlight(
      root,
      range,
      note,
      contexts,
      path,
      true,
      resolved,
    );
    const passage = passageAt(note, fragment.start, fragment.end);
    if (!passage) fail();
    return passage;
  }
  const first = resolveMark(marks[0]);
  if (marks.length > 1 && first !== resolveMark(marks.at(-1))) return null;
  return first;
}
