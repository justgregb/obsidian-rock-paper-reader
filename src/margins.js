import { footnoteView } from './footnotes.js';
import { mountedMarks } from './current.js';
import { el, noteButton, updateNoteButton } from './ui.js';

// Minimal constrains individual paragraphs inside a full-width sizer.
// The native theme usually constrains the sizer itself.
export function textColumn(page) {
  const sizer = page.querySelector(':scope > .markdown-preview-sizer');
  return sizer?.querySelector(':scope > div > p')?.parentElement ?? sizer;
}

// Keep annotations outside the virtualized Markdown. Only the currently
// visible passages need DOM nodes. The Article panel shares their positions.
// Only uniquely attached native definitions carry a stable ID.
const cardKey = (mark) => mark.footnote?.id ?? mark;
function marginNotes(reader) {
  const { page, contentEl, win } = reader;
  const layer = el(contentEl, 'div', 'rpr-margins');
  const cards = new Map();
  const firstLine = page.ownerDocument.createRange();
  let sizer, narrow, lastX, lastWidth, lastLines;
  // Reuse the measurements the browser already gives us. Only new cards
  // need a synchronous height before their first resize notification.
  const heights = new WeakMap();
  const size = new win.ResizeObserver((changes) => {
    for (const { target, borderBoxSize } of changes) {
      const height = borderBoxSize?.[0]?.blockSize;
      if (height) heights.set(target, height);
      else heights.delete(target);
    }
    reader.passages?.schedule();
  });
  function layout(visible, bounds) {
    const column = sizer?.isConnected ? sizer : textColumn(page);
    if (column !== sizer) {
      if (sizer) size.unobserve(sizer);
      sizer = column;
      if (sizer) size.observe(sizer);
    }
    const box = layer.getBoundingClientRect();
    const right = Math.min(bounds.left + page.clientWidth, box.right);
    const edge = column?.getBoundingClientRect().right ?? right;
    const gutter = right - edge;
    // Leave room for a tappable marker even with readable line length off.
    if (!narrow && gutter < 32 && page.clientWidth > 100) {
      page.style.setProperty(
        '--rpr-note-space',
        2 * (38 - Math.max(0, gutter)) + 'px',
      );
      page.classList.add('rpr-note-inset');
      narrow = true;
      reader.passages?.schedule();
      return;
    }
    if (narrow && gutter > 80) {
      page.classList.remove('rpr-note-inset');
      page.style.removeProperty('--rpr-note-space');
      narrow = false;
      reader.passages?.schedule();
      return;
    }
    const room =
      Math.min(bounds.bottom, box.bottom) - Math.max(bounds.top, box.top);
    const compact = gutter < 150 || visible.size * 46 > room;
    const width = compact
      ? Math.min(38, Math.max(28, gutter - 2))
      : Math.min(224, gutter - 28);
    const x =
      edge -
      box.left +
      (compact ? Math.max(0, Math.min(10, (gutter - width) / 2)) : 18);
    const modeChanged = layer.classList.contains('is-compact') !== compact;
    if (modeChanged) layer.classList.toggle('is-compact', compact);
    for (const [id, { card }] of cards) {
      if (!visible.has(id)) {
        size.unobserve(card);
        card.remove();
        cards.delete(id);
      }
    }
    if (!visible.size) return;
    const file = reader.session.row.file;
    let cursor = layer.firstElementChild;
    for (const [id, { mark }] of visible) {
      let item = cards.get(id);
      if (!item) {
        // The click handler follows the latest offsets across body edits.
        item = { mark, compact };
        item.card = noteButton(
          layer,
          'rpr-sidenote',
          mark,
          reader.app,
          file,
          () =>
            reader.editNote(item.mark, null, item.card.getBoundingClientRect()),
          !compact,
        );
        cards.set(id, item);
        size.observe(item.card, { box: 'border-box' });
      } else if (item.mark !== mark || item.compact !== compact) {
        item.mark = mark;
        item.compact = compact;
        updateNoteButton(item.card, mark, compact ? null : reader.app, file);
      }
      // Scrolling up brings earlier notes back before the retained cards.
      // Keep Tab order consistent with their positions on the page.
      if (item.card !== cursor && (cursor || item.card.nextSibling))
        layer.insertBefore(item.card, cursor);
      cursor = item.card.nextSibling;
    }
    const lines = Math.max(
      1,
      Math.min(6, Math.floor((room / visible.size - 14) / 22)),
    );
    const reflow = modeChanged || lastWidth !== width || lastLines !== lines;
    if (lastX !== x)
      layer.style.setProperty('--rpr-note-left', (lastX = x) + 'px');
    if (lastWidth !== width)
      layer.style.setProperty('--rpr-note-width', (lastWidth = width) + 'px');
    if (lastLines !== lines)
      layer.style.setProperty('--rpr-note-lines', String((lastLines = lines)));
    const top = Math.max(bounds.top - box.top, 0) + 4;
    const bottom = Math.min(bounds.bottom, box.bottom) - box.top - 4;
    // Compare the rendered text with the first line of the mark. The
    // button's hit area and the theme's line spacing can be much taller.
    const sample = layer.firstElementChild;
    const boxTop = sample.getBoundingClientRect().top;
    firstLine.selectNodeContents(sample.lastElementChild);
    const line =
      (!compact && firstLine.getClientRects()[0]) ||
      sample.firstElementChild.getBoundingClientRect();
    const offset = line.top + line.height / 2 - boxTop;
    let next = top;
    const placed = [];
    for (const [id, { rect }] of visible) {
      const { card } = cards.get(id);
      const height = reflow
        ? card.offsetHeight
        : (heights.get(card) ?? card.offsetHeight);
      const y = Math.max(next, rect.top + rect.height / 2 - box.top - offset);
      placed.push({ card, y, height });
      next = y + height + 5;
    }
    // Back up near the bottom edge rather than drawing over another note.
    let limit = bottom;
    for (let i = placed.length - 1; i >= 0; i--) {
      const item = placed[i];
      item.y = Math.min(item.y, limit - item.height);
      limit = item.y - 5;
    }
    const shift = Math.max(0, top - placed[0].y);
    for (const { card, y } of placed) {
      const position = y + shift + 'px';
      if (card.style.top !== position) card.style.top = position;
    }
  }
  return {
    layout,
    renumber(mark) {
      const item = cards.get(cardKey(mark));
      if (item?.mark === mark) updateNoteButton(item.card, mark);
    },
    close() {
      size.disconnect();
      page.classList.remove('rpr-note-inset');
      page.style.removeProperty('--rpr-note-space');
      layer.remove();
    },
  };
}

export function followPassages(reader, entries, panel) {
  const { page, win } = reader;
  let active, mounted, frame, margins;
  const footnotes = footnoteView(page, (entry) => {
    if (entry.annotation) updateNoteButton(entry.annotation, entry.mark);
    margins?.renumber(entry.mark);
  });
  let annotated = footnotes.bind(entries, reader.session.note.body);
  const marks = () => {
    if (!mounted) {
      footnotes.update();
      mounted = mountedMarks(reader, entries);
    }
    return mounted;
  };
  const update = () => {
    frame = null;
    if (!reader.valid()) return;
    const showPanel = panel?.getClientRects().length;
    if (!showPanel && !annotated) return;

    const index = marks();
    const visible = annotated ? new Map() : null;

    const bounds = page.getBoundingClientRect();
    const center = (bounds.top + bounds.bottom) / 2;
    let nearest,
      distance = Infinity;
    for (const [node, entry] of index) {
      if (!showPanel && !entry.mark.annotation) continue;
      const rect = node.getBoundingClientRect();
      if (
        rect.height <= 0 ||
        rect.bottom <= bounds.top ||
        rect.top >= bounds.bottom
      )
        continue;
      if (entry.mark.annotation && visible && !visible.has(cardKey(entry.mark)))
        // An inline mark can wrap over several lines. Its bounding box
        // covers the whole passage, but the note belongs on the first line.
        visible.set(cardKey(entry.mark), {
          mark: entry.mark,
          rect: node.getClientRects()[0] ?? rect,
        });
      if (!showPanel) continue;
      const d = Math.abs((rect.top + rect.bottom) / 2 - center);
      if (d < distance) {
        distance = d;
        nearest = entry.quote;
      }
    }
    if (annotated) (margins ??= marginNotes(reader)).layout(visible, bounds);
    if (active === nearest) return;
    active?.removeAttribute('aria-current');
    active = nearest;
    active?.setAttribute('aria-current', 'location');
  };
  const schedule = () => {
    frame ??= win.requestAnimationFrame(update);
  };
  const tracker = {
    schedule,
    marks,
    get entries() {
      return entries;
    },
    rebind(next, nextPanel) {
      if (panel !== nextPanel) {
        if (panel) size.unobserve(panel);
        panel = nextPanel;
        if (panel) size.observe(panel);
      }
      entries = next;
      annotated = footnotes.bind(entries, reader.session.note.body);
      if (!annotated && margins) {
        margins.close();
        margins = null;
      }
      tracker.invalidate();
    },
    invalidate() {
      mounted = null;
      schedule();
    },
  };

  const size = new win.ResizeObserver(schedule);
  if (panel) size.observe(panel);
  schedule();
  tracker.close = () => {
    footnotes.close();
    margins?.close();
    size.disconnect();
    if (frame != null) win.cancelAnimationFrame(frame);
    active?.removeAttribute('aria-current');
  };
  return tracker;
}
