import { withoutNotes } from './annotation.js';
import { bodyIndex } from './notes.js';
// Obsidian's preview scroll coordinate includes the YAML lines. Store it relative
// to the body, so adding progress properties doesn't advance the next resume.
function signature(line) {
  let h = 0;
  for (const c of withoutNotes(line).replaceAll('==', '').trim().slice(0, 100))
    h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
}
export function lineMap(note) {
  return {
    header: note.header,
    lines: bodyIndex(note).lines,
  };
}
function signatureAt(map, index) {
  if (map.index !== index) {
    map.index = index;
    map.hash = signature(map.lines[index]);
  }
  return map.hash;
}
// Keep the scroll handler numeric. Signing and formatting the anchor can
// wait until a checkpoint, even if the native preview has since closed.
export function sample(
  scroller,
  preview,
  map,
  top = scroller.scrollTop,
  height = scroller.clientHeight,
) {
  const span = scroller.scrollHeight - height;
  const y = Math.max(0, Math.min(span, top));
  const percent = !y
    ? 0
    : span - y < 2
      ? 100
      : Math.max(1, Math.min(99, Math.round((y / span) * 100)));
  const line = percent ? preview.getScroll() - map.header : -1;
  return {
    at: Date.now(),
    percent,
    line: line >= 0 && line < map.lines.length ? line : undefined,
  };
}
export function encodePosition(point, map) {
  if (point.position !== undefined) return point;
  const { at, percent, line } = point;
  const index = Math.floor(line);
  const position =
    line === undefined
      ? ''
      : [index, (line - index).toFixed(5), signatureAt(map, index)].join(':');
  return { at, percent, position };
}
export function capture(scroller, preview, map) {
  return encodePosition(sample(scroller, preview, map), map);
}
// A phone and a desktop can show different percentages at the same line.
// Compare body coordinates when available and keep the estimate monotonic.
function coordinate({ position, line: measured }, map) {
  if (measured !== undefined) return measured;
  if (!position) return;
  if (map?.restored === position) return map.target;
  const [line, fraction] = position.split(':', 2);
  return Number(line) + Number(fraction);
}

export function furthest(previous, candidate, map) {
  if (!candidate?.percent || previous?.percent === 100) return previous;
  if (!previous?.percent || candidate.percent === 100) return candidate;
  const delta = coordinate(candidate, map) - coordinate(previous, map);
  if (!Number.isFinite(delta))
    return candidate.percent > previous.percent ? candidate : previous;
  if (delta <= 0) return previous;
  return candidate.percent >= previous.percent
    ? candidate
    : { ...candidate, percent: previous.percent };
}

export function restore(scroller, preview, map, p) {
  if (!p) return;
  if (p.percent > 0 && p.percent < 100 && p.position) {
    // All settling attempts for this preview use the same body-relative line.
    if (map.restored !== p.position) {
      map.restored = p.position;
      map.target = resolveLine(map, p.position);
    }
    if (map.target !== undefined) {
      preview.applyScroll(map.header + map.target);
      return;
    }
  }
  scroller.scrollTop =
    (Math.max(0, scroller.scrollHeight - scroller.clientHeight) * p.percent) /
    100;
}

function resolveLine(map, position) {
  const [line, fraction, hash] = position.split(':');
  const i = Number(line);
  if (!hash || !Number.isInteger(i) || !(+fraction >= 0 && +fraction <= 1))
    return;
  if (map.lines[i] !== undefined && signatureAt(map, i) === hash)
    return i + Number(fraction);
  let match;
  for (let j = 0; j < map.lines.length; j++) {
    if (signature(map.lines[j]) !== hash) continue;
    if (match !== undefined) return;
    match = j;
  }
  if (match !== undefined) return match + Number(fraction);
}
