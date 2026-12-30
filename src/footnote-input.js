import { hint } from './tooltip.js';
import { el } from './ui.js';

let nextList = 0;
// Cache search keys only for visited files, invalidating on rename. A
// WeakMap lets deleted files disappear without extra vault event handlers.
const keys = new WeakMap();
function searchKey(file) {
  let key = keys.get(file);
  if (key?.path !== file.path) {
    key = {
      path: file.path,
      title: file.basename.toLowerCase(),
      location: file.path.slice(0, -3).toLowerCase(),
    };
    keys.set(file, key);
  }
  return key;
}

// The field stays plain Markdown, including when a link is chosen by touch.
export function footnoteInput(reader, root, field) {
  const { app } = reader;
  const doc = field.ownerDocument;
  const list = el(root, 'div', 'rpr-note-matches');
  list.hidden = true;
  list.id = 'rpr-links-' + ++nextList;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Vault notes');
  field.setAttribute('aria-controls', list.id);
  field.setAttribute('aria-autocomplete', 'list');
  let files, matches, current, active, replacing;

  function replace(start, end, text, from, to = from) {
    if (field.readOnly) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(start, end);
    // Keep the edit in the native textarea undo stack where available.
    replacing = true;
    if (
      !text ||
      doc.activeElement !== field ||
      !doc.execCommand?.('insertText', false, text)
    ) {
      field.setRangeText(text, start, end, 'end');
      field.dispatchEvent(
        new doc.defaultView.Event('input', { bubbles: true }),
      );
    }
    replacing = false;
    field.setSelectionRange(start + from, start + to);
    suggest();
  }

  function wrap(marker) {
    const { selectionStart: a, selectionEnd: b, value } = field;
    const text = value.slice(a, b);
    // Italic toggles a single star or the outer star of bold italic.
    const boldOnly =
      marker === '*' &&
      ((value.slice(0, a).endsWith('**') &&
        !value.slice(0, a).endsWith('***') &&
        value.slice(b).startsWith('**')) ||
        (text.startsWith('**') &&
          !text.startsWith('***') &&
          text.endsWith('**')));
    if (boldOnly) return replace(a, b, '*' + text + '*', 1, 1 + text.length);
    if (
      a >= marker.length &&
      value.slice(a - marker.length, a) === marker &&
      value.slice(b, b + marker.length) === marker
    ) {
      replace(a - marker.length, b + marker.length, text, 0, text.length);
    } else if (
      text.length >= 2 * marker.length &&
      text.startsWith(marker) &&
      text.endsWith(marker)
    ) {
      const inner = text.slice(marker.length, -marker.length);
      replace(a, b, inner, 0, inner.length);
    } else {
      const start = marker.length;
      replace(a, b, marker + text + marker, start, start + text.length);
    }
  }

  function webLink() {
    const { selectionStart: a, selectionEnd: b, value } = field;
    const text = value.slice(a, b);
    const url = /^https?:\/\/\S+$/i.test(text);
    const start = url || !text ? 1 : text.length + 3;
    replace(a, b, url ? '[](' + text + ')' : '[' + text + ']()', start);
  }

  const shortcuts = new Map([
    ['b', () => wrap('**')],
    ['i', () => wrap('*')],
    ['k', webLink],
  ]);
  field.setAttribute(
    'aria-keyshortcuts',
    'Meta+b Control+b Meta+i Control+i Meta+k Control+k',
  );
  list.onmousedown = (e) => e.preventDefault();

  function close() {
    list.hidden = true;
    field.removeAttribute('aria-activedescendant');
    list.replaceChildren();
    current = null;
  }

  function query() {
    const end = field.selectionStart;
    if (end !== field.selectionEnd || field.readOnly) return;
    const match = /\[\[([^\[\]\n|#]*)$/.exec(field.value.slice(0, end));
    if (!match) return;
    return { start: match.index, end, text: match[1].trim().toLowerCase() };
  }

  function choose(i) {
    const q = query();
    if (
      !q ||
      q.start !== current?.start ||
      q.end !== current.end ||
      q.text !== current.text
    )
      return close();
    const file = matches[i];
    if (app.vault.getFileByPath(file.path) !== file) {
      files = null;
      close();
      suggest();
      return;
    }
    const path = app.metadataCache.fileToLinktext(
      file,
      reader.session.row.file.path,
      true,
    );
    const tail = field.value.slice(q.end);
    // Replacing an existing target should retain its heading and alias.
    const rest = /^[^\n\[\]|#]*([#|][^\n\[\]]*)?\]\]/.exec(tail);
    const text = '[[' + path + (rest?.[1] ?? '') + ']]';
    close();
    replace(q.start, q.end + (rest?.[0].length ?? 0), text, text.length);
  }

  function select(index) {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = (index + matches.length) % matches.length;
    const row = list.children[active];
    row.setAttribute('aria-selected', 'true');
    field.setAttribute('aria-activedescendant', row.id);
    row.scrollIntoView({ block: 'nearest' });
  }

  function suggest() {
    const q = query();
    if (!q) {
      if (!list.hidden) close();
      return;
    }
    if (
      current?.start === q.start &&
      current.end === q.end &&
      current.text === q.text
    )
      return;
    // Take one snapshot on the first [[. No note bodies are read.
    files ??= app.vault.getMarkdownFiles();
    const prefix = [],
      other = [];
    for (const file of files) {
      const key = q.text && searchKey(file);
      if (!key || key.title.startsWith(q.text)) prefix.push(file);
      else if (other.length < 8 && key.location.includes(q.text))
        other.push(file);
      if (prefix.length === 8) break;
    }
    const next = prefix.concat(other).slice(0, 8);
    if (
      current &&
      next.length === matches.length &&
      next.every(
        (file, i) =>
          file === matches[i] && file.path === list.children[i].dataset.path,
      )
    ) {
      current = q;
      if (active) select(0);
      return;
    }
    matches = next;
    if (!matches.length) return close();
    current = q;
    list.replaceChildren();
    matches.forEach((file, i) => {
      const row = el(list, 'div', 'rpr-note-match');
      row.id = list.id + '-' + i;
      row.dataset.path = file.path;
      hint(row, file.path);
      row.setAttribute('role', 'option');
      el(row, 'span', '', file.basename);
      const folder = file.path.slice(0, file.path.lastIndexOf('/') + 1);
      if (folder) el(row, 'small', '', folder.slice(0, -1));
      row.onclick = () => choose(i);
    });
    list.hidden = false;
    select(0);
  }

  field.addEventListener('input', (e) => {
    if (!e.isComposing && !replacing) suggest();
  });
  field.addEventListener('compositionend', suggest);
  field.addEventListener('click', suggest);
  field.addEventListener('keydown', (e) => {
    if (e.isComposing || field.readOnly) return;
    if (e.metaKey || e.ctrlKey) {
      const action =
        !e.altKey && !e.shiftKey && shortcuts.get(e.key.toLowerCase());
      if (!action) return;
      e.preventDefault();
      action();
      return;
    }
    if (list.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') select(active + 1);
    else if (e.key === 'ArrowUp') select(active - 1);
    else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey))
      choose(active);
    else {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(e.key))
        close();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  });
}
