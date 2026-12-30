import { Platform } from 'obsidian';
import { hint } from './tooltip.js';
import { footnoteInput } from './footnote-input.js';
import { textColumn } from './margins.js';
import { el, button, noteAction, deleteFootnote } from './ui.js';

// Shared inline editor for the Article panel and Reading view. Keep the
// draft until Save succeeds, including during progress writes and conflicts.
export function openEditor(reader, passage, parent, anchor, save) {
  if (reader.editor?.root.isConnected) {
    reader.editor.root.scrollIntoView({ block: 'nearest' });
    reader.editor.focus();
    return;
  }
  reader.editor?.close();
  const { win, contentEl } = reader;
  const root = el(parent ?? contentEl, 'div', 'rpr-note-editor');
  root.setAttribute('role', 'group');
  hint(root, noteAction(passage).label);
  const old = parent?.querySelector('.rpr-annotation');
  if (old) old.hidden = true;
  const field = el(root, 'textarea', '');
  field.rows = 4;
  hint(field, 'Footnote');
  field.placeholder = 'Add a footnote…';
  field.value = passage.annotation ?? '';
  footnoteInput(reader, root, field);
  const error = el(root, 'div', 'rpr-note-error');
  error.setAttribute('role', 'alert');
  const actions = el(root, 'div', 'rpr-note-actions');
  let observer, busy;
  function close() {
    observer?.disconnect();
    win.visualViewport?.removeEventListener('resize', place);
    if (old) old.hidden = false;
    root.remove();
    reader.editor = null;
  }
  function focus() {
    field.focus({ preventScroll: true });
  }
  function place() {
    const box = contentEl.getBoundingClientRect();
    const available = Math.min(
      box.height,
      (win.visualViewport?.height ?? win.innerHeight) - box.top,
    );
    const edge =
      textColumn(reader.page)?.getBoundingClientRect().right ?? box.right;
    const gutter = box.right - edge;
    const wide = gutter >= 230;
    const desired = wide ? Math.min(288, gutter - 28) : 288;
    root.style.maxWidth = desired + 'px';
    root.style.maxHeight = Math.max(0, available - 12) + 'px';
    const width = root.offsetWidth;
    const height = root.offsetHeight;
    const x = anchor.left - box.left;
    const y = anchor.top - box.top;
    const left = wide ? edge - box.left + 14 : x + (anchor.width - width) / 2;
    const top = wide
      ? y
      : y + anchor.height + 9 + height <= available
        ? y + anchor.height + 9
        : y - height - 9;
    root.style.left = Math.max(6, Math.min(box.width - width - 6, left)) + 'px';
    root.style.top = Math.max(6, Math.min(available - height - 6, top)) + 'px';
  }
  async function submit(text) {
    if (busy) return;
    if (text === passage.annotation) return close();
    busy = true;
    field.readOnly = true;
    try {
      await save(text);
      close();
    } catch (e) {
      error.textContent = e.message || 'Could not save your footnote.';
      field.readOnly = false;
      busy = false;
      focus();
    }
  }
  if (passage.annotation) {
    const remove = button(
      actions,
      deleteFootnote.icon,
      deleteFootnote.label,
      () => {
        if (busy) return;
        remove.hidden = true;
        confirm.hidden = false;
        confirm.focus();
      },
    );
    const confirm = el(
      actions,
      'button',
      'rpr-note-confirm',
      'Delete footnote?',
    );
    hint(confirm, 'Delete footnote and keep the highlight');
    confirm.hidden = true;
    confirm.onclick = () => submit('');
    field.oninput = () => {
      remove.hidden = false;
      confirm.hidden = true;
    };
  }
  const cancel = el(actions, 'button', '', 'Cancel');
  hint(cancel, 'Cancel changes (Esc)');
  cancel.onclick = () => {
    if (!busy) close();
  };
  const commit = el(actions, 'button', 'mod-cta', 'Save');
  hint(
    commit,
    Platform.isMacOS ? 'Save footnote (⌘ Enter)' : 'Save footnote (Ctrl Enter)',
  );
  commit.onclick = () => {
    const text = field.value.trim();
    if (text) submit(text);
    else focus();
  };
  const enabled = () => {
    commit.disabled = !field.value.trim();
  };
  field.addEventListener('input', enabled);
  enabled();
  root.onkeydown = (e) => {
    if (e.isComposing) return;
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      if (e.key === 'Escape') cancel.click();
      else commit.click();
    }
  };
  if (parent) root.scrollIntoView({ block: 'nearest' });
  else {
    observer = new win.ResizeObserver(place);
    observer.observe(root);
    observer.observe(contentEl);
    win.visualViewport?.addEventListener('resize', place);
    place();
  }
  reader.editor = { root, close, focus };
  focus();
  field.setSelectionRange(field.value.length, field.value.length);
}
