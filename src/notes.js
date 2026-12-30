import { withoutNotes } from './annotation.js';
import { parseDocument, isMap, isScalar } from 'yaml';

export const defaults = {
  folder: 'Clippings',
  property: 'status',
  queueStatus: '',
  archive: '',
  remember: true,
  sync: true,
};
// Keep the on-disk format readable by older devices sharing plugin settings.
// The reader uses a single exact status everywhere, never a set of toggles.
export function readSettings(data) {
  const { inbox, ...rest } = data ?? {};
  const cfg = { ...defaults, ...rest };
  const status = Array.isArray(inbox) ? inbox[0] : cfg.queueStatus;
  cfg.queueStatus = typeof status === 'string' && status.trim() ? status : '';
  if (
    typeof cfg.archive !== 'string' ||
    !cfg.archive.trim() ||
    cfg.archive === cfg.queueStatus
  )
    cfg.archive = '';
  return cfg;
}
export function writeSettings({ queueStatus, ...rest }) {
  return { ...rest, inbox: queueStatus ? [queueStatus] : [] };
}
export function inQueue(row, cfg) {
  return !!cfg.queueStatus && row.status === cfg.queueStatus;
}
export function canArchive(row, cfg) {
  return (
    inQueue(row, cfg) &&
    !!cfg.archive &&
    cfg.archive !== cfg.queueStatus &&
    validKey(cfg.property)
  );
}
export const belongs = (file, cfg) =>
  file?.extension === 'md' && file.path.startsWith(cfg.folder + '/');
export const label = (s) =>
  s.replace(/[-_]+/g, ' ').replace(/^./u, (c) => c.toUpperCase());
const clean = (s) =>
  String(Array.isArray(s) ? s.join(', ') : (s ?? '')).replace(
    /\[\[([^\]|]+\|)?([^\]]+)\]\]/g,
    '$2',
  );
const readingKeys = ['reading-progress', 'reading-position', 'last-read'];
const reserved = new Set([
  'type',
  'title',
  'author',
  'published',
  'created',
  'url',
  'source',
  'tags',
  'kind',
  ...readingKeys,
  'constructor',
  'prototype',
  '__proto__',
]);
export const validKey = (k) =>
  /^[\p{L}][\p{L}\p{N} _-]*$/u.test(k) && !reserved.has(k.toLowerCase());
export function parse(raw) {
  const m = /^(\uFEFF?---[ \t]*\r?\n)([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(
    raw,
  );
  if (!m || m.index !== 0) return;
  const doc = parseDocument(m[2], { logLevel: 'silent' });
  if (
    doc.errors.length ||
    !isMap(doc.contents) ||
    doc.get('type') !== 'clipping'
  )
    return;
  return {
    raw,
    header: m[0].split('\n').length - 1,
    doc,
    meta: doc.toJS({ maxAliasCount: 20 }),
    body: raw.slice(m[0].length),
    start: m[1].length,
    closing: m[1].length + m[2].length,
    end: m[0].length,
  };
}
// The reader, Article panel and inline tools share the same body. Keep CR
// characters in the lines so Markdown offsets also work with CRLF files.
const indexes = new WeakMap();
export function bodyIndex(note) {
  let index = indexes.get(note);
  if (!index) {
    index = { lines: note.body.split('\n') };
    indexes.set(note, index);
  }
  return index;
}

export function reuseBody(previous, next) {
  const index = indexes.get(previous);
  if (index && previous.body === next.body) indexes.set(next, index);
}

// A Web Clipper date often has no time. Keep that day authoritative even
// when Sync creates a local copy later. Never sort by edits or reading progress.
function savedAt(created, ctime) {
  const birth = Number.isFinite(ctime) ? ctime : 0;
  if (!created) return birth;
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(created);
  const time = Date.parse(dayOnly ? created + 'T00:00:00' : created);
  if (!Number.isFinite(time)) return birth;
  if (!dayOnly) return time;
  const tomorrow = new Date(time);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return birth >= time && birth < tomorrow.getTime() ? birth : time;
}
// A clipper may use the host or a parent domain in place of a byline.
// Only collapse credits we can match to the linked publication.
function byline(meta, site) {
  const author = clean(meta.author).trim();
  if (!author || !site) return author;
  const normalize = (value) =>
    clean(value).trim().toLowerCase().replace(/\s+/g, ' ');
  const publications = [
    meta.publication,
    meta.publisher,
    meta.site,
    meta.site_name,
    meta.siteName,
  ]
    .filter((name) => typeof name === 'string')
    .map(normalize);
  return (Array.isArray(meta.author) ? meta.author : [author])
    .map((name) => clean(name).trim())
    .filter((name) => {
      const key = normalize(name);
      if (!key || publications.includes(key)) return false;
      const host = key
        .replace(/^(?:https?:\/\/)?(?:www\.)?/, '')
        .replace(/[./]+$/, '');
      return (
        host !== site && !(host.includes('.') && site.endsWith('.' + host))
      );
    })
    .join(', ');
}
export function summary(file, parsed, cfg, minutes) {
  const { meta: m, body } = parsed;
  const status =
    Object.hasOwn(m, cfg.property) &&
    typeof m[cfg.property] === 'string' &&
    m[cfg.property].trim()
      ? m[cfg.property]
      : '';
  const created = clean(m.created);
  const title = clean(m.title) || file.basename,
    url = clean(m.url || m.source);
  let site = '';
  try {
    const u = new URL(url);
    if (/^https?:$/.test(u.protocol)) site = u.hostname.replace(/^www\./, '');
  } catch {}
  return {
    file,
    title,
    author: byline(m, site),
    url,
    site,
    status,
    created,
    savedAt: savedAt(created, file.stat?.ctime),
    published: clean(m.published),
    minutes:
      minutes ??
      Math.max(
        1,
        Math.round((withoutNotes(body).match(/\S+/g) || []).length / 225),
      ),
    progress: readProgress(m),
  };
}
export function readProgress(m) {
  const percent = Number(m['reading-progress']),
    at = Date.parse(m['last-read']);
  if (
    !Number.isFinite(at) ||
    !Number.isFinite(percent) ||
    percent < 0 ||
    percent > 100
  )
    return;
  return {
    percent,
    at,
    position:
      typeof m['reading-position'] === 'string' ? m['reading-position'] : '',
  };
}
export function remainingTime(minutes, percent) {
  if (!(percent > 0 && percent < 100)) return '';
  return (
    Math.max(1, Math.ceil((minutes * (100 - percent)) / 100)) + ' min left'
  );
}
export function queueTime(row, remember) {
  const percent = remember && row.progress?.percent;
  if (percent === 100) return '';
  return remainingTime(row.minutes, percent) || row.minutes + ' min';
}

function newestFirst(a, b) {
  return (
    b.savedAt - a.savedAt ||
    (b.file.stat?.ctime ?? 0) - (a.file.stat?.ctime ?? 0) ||
    a.title.localeCompare(b.title) ||
    (a.file.path ?? '').localeCompare(b.file.path ?? '')
  );
}
export function queue(clips, cfg) {
  return clips.filter((a) => inQueue(a, cfg)).sort(newestFirst);
}
// A single save usually only changes the progress label. Keep the existing
// order unless this file was added, removed or its sort keys changed.
export function updateQueue(rows, file, row, cfg) {
  const index = rows.findIndex((a) => a.file === file);
  const include = row && inQueue(row, cfg);
  if (index >= 0) {
    if (
      include &&
      (!index || newestFirst(rows[index - 1], row) <= 0) &&
      (index + 1 === rows.length || newestFirst(row, rows[index + 1]) <= 0)
    ) {
      rows[index] = row;
      return index;
    }
    rows.splice(index, 1);
  }
  if (!include) return -1;
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (newestFirst(rows[mid], row) <= 0) lo = mid + 1;
    else hi = mid;
  }
  rows.splice(lo, 0, row);
  return lo;
}
export function mostRecent(rows, cfg) {
  let recent = null;
  if (cfg.remember)
    for (const row of rows) {
      const p = row.progress;
      if (
        p?.percent > 0 &&
        p.percent < 100 &&
        (!recent || p.at > recent.progress.at)
      )
        recent = row;
    }
  return recent;
}
export function archivePatch(a, cfg) {
  if (!canArchive(a, cfg))
    throw Error(
      'Check Show in Queue and When I archive in Rock Paper Reader settings.',
    );
  const changes = { [cfg.property]: cfg.archive };
  for (const key of readingKeys) changes[key] = undefined;
  return changes;
}
// A stale progress write may be rebased only if every field it depends
// on is unchanged. Archive, undo and highlight edits keep exact guards.
export function sameReadingState(a, b, cfg) {
  return (
    a.body === b.body &&
    [cfg.property, ...readingKeys].every(
      (key) =>
        Object.hasOwn(a.meta, key) === Object.hasOwn(b.meta, key) &&
        a.meta[key] === b.meta[key],
    )
  );
}
export function progressBase(current, expected, cfg) {
  if (current === expected.raw) return expected;
  const fresh = parse(current);
  if (
    !fresh ||
    !sameReadingState(expected, fresh, cfg) ||
    !cfg.queueStatus ||
    fresh.meta[cfg.property] !== cfg.queueStatus
  )
    guard(current, expected.raw);
  reuseBody(expected, fresh);
  return fresh;
}
export function progressPatch(p) {
  return {
    'reading-progress': p.percent,
    'reading-position': p.position,
    'last-read': new Date(p.at).toISOString(),
  };
}
// Replace individual scalar tokens. Preserve unrelated YAML, comments, line endings and body.
export function patch(raw, changes) {
  return patchNote(parse(raw), changes).raw;
}
export function patchNote(note, changes) {
  if (!note || note.doc.contents.flow)
    throw Error('Open the note in Obsidian to check its properties.');
  const { raw, doc, start, closing, body } = note;
  const newline = raw.slice(0, start).endsWith('\r\n') ? '\r\n' : '\n';
  const edits = [];
  let header = raw.slice(0, closing),
    add = '';
  // Move only top-level reading fields. Keep other keys and nested values in
  // their original order, including inline comments and quoted key spellings.
  const entries = Object.entries(changes).filter(
    ([key]) => !readingKeys.includes(key),
  );
  for (const key of readingKeys) {
    if (Object.hasOwn(changes, key)) entries.push([key, changes[key]]);
    else if (doc.has(key)) entries.push([key, doc.get(key)]);
  }
  for (const [key, value] of entries) {
    const node = doc.get(key, true);
    const encoded = JSON.stringify(value);
    if (!node) {
      if (value !== undefined) add += key + ': ' + encoded + newline;
      continue;
    }
    if (
      !isScalar(node) ||
      node.anchor ||
      node.tag ||
      !['PLAIN', 'QUOTE_SINGLE', 'QUOTE_DOUBLE'].includes(node.type)
    )
      throw Error(
        'Cannot safely update ' + key + '. Check its format in Obsidian.',
      );
    const i = start + node.range[0],
      j = start + node.range[1];
    const replacement =
      node.value === value
        ? raw.slice(i, j)
        : (raw[i - 1] === ':' ? ' ' : '') +
          encoded +
          (raw[j] === '#' ? ' ' : '');
    if (value !== undefined && !readingKeys.includes(key)) {
      if (node.value !== value) edits.push([i, j, replacement]);
      continue;
    }
    const line = raw.lastIndexOf('\n', i - 1) + 1,
      stop = raw.indexOf('\n', j);
    const prefix = raw.slice(line, i).trimEnd();
    const name = prefix.slice(0, -1).trim();
    if (
      !prefix.endsWith(':') ||
      ![key, '"' + key + '"', "'" + key + "'"].includes(name) ||
      stop < 0 ||
      stop >= closing ||
      raw.slice(i, j).includes('\n')
    )
      throw Error('Check the ' + key + ' property in Obsidian.');
    const tail = raw.slice(j, stop + 1);
    if (value !== undefined) add += raw.slice(line, i) + replacement + tail;
    const comment = tail.trimStart();
    edits.push([
      line,
      stop + 1,
      value === undefined && comment.startsWith('#') ? comment : '',
    ]);
  }
  for (const [i, j, s] of edits.sort((a, b) => b[0] - a[0]))
    header = header.slice(0, i) + s + header.slice(j);
  const next = header + add + raw.slice(closing);
  const result = parse(next);
  if (
    !result ||
    result.body !== body ||
    entries.some(([k, v]) =>
      v === undefined ? result.doc.has(k) : result.doc.get(k) !== v,
    )
  )
    throw Error('Could not verify the new properties.');
  reuseBody(note, result);
  return result;
}
export function guard(raw, expected) {
  if (raw !== expected)
    throw Error(
      'This clipping changed. Reopen it before making another change.',
    );
}
export function marked(note, ranges, remove) {
  let body = note.body;
  for (const { start, end } of ranges) {
    const piece = body.slice(start, end);
    if (
      !piece ||
      start < 0 ||
      end > body.length ||
      (remove ? !/^==[\s\S]+==$/.test(piece) : piece.includes('=='))
    )
      throw Error('Select the passage again.');
    body =
      body.slice(0, start) +
      (remove ? piece.slice(2, -2) : '==' + piece + '==') +
      body.slice(end);
  }
  return note.raw.slice(0, note.end) + body;
}
