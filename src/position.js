// Obsidian's preview scroll coordinate includes the YAML lines. Store it relative
// to the body, so adding progress properties doesn't advance the next resume.
function signature(line) {
  let h = 0;
  for (const c of line.replaceAll('==', '').trim().slice(0, 100))
    h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
}
export function lineMap(note) {
  return {
    header: note.header,
    lines: note.body.split(/\r?\n/),
  };
}
function signatureAt(map, index) {
  if (map.index !== index) {
    map.index = index;
    map.hash = signature(map.lines[index]);
  }
  return map.hash;
}
export function capture(scroller, preview, map) {
  const span = scroller.scrollHeight - scroller.clientHeight;
  const y = Math.max(0, Math.min(span, scroller.scrollTop));
  const percent =
    span <= 0 || !y
      ? 0
      : span - y < 2
        ? 100
        : Math.max(1, Math.min(99, Math.round((y / span) * 100)));
  if (!percent) return { at: Date.now(), percent, position: '' };
  const line = preview.getScroll() - map.header;
  const index = Math.floor(line);
  const position =
    index >= 0 && index < map.lines.length
      ? [index, (line - index).toFixed(5), signatureAt(map, index)].join(':')
      : '';
  return { at: Date.now(), percent, position };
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
