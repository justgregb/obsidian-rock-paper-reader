import { quotation } from './article.js';
import { previewFootnote } from './footnote-preview.js';
import { hint } from './tooltip.js';
import { Keymap, Notice, setIcon } from 'obsidian';
export const report = (e) =>
  new Notice(e.message || 'Could not update this clipping.');
export function el(parent, tag, cls, text) {
  const node = parent.ownerDocument.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}
export function button(parent, icon, name, action, label) {
  const b = el(parent, 'button', 'rpr-btn');
  b.type = 'button';
  hint(b, name);
  const glyph = el(b, 'span', 'rpr-icon');
  glyph.setAttribute('aria-hidden', 'true');
  if (icon) setIcon(glyph, icon);
  if (label) el(b, 'span', 'rpr-label', label);
  else b.classList.add('rpr-icon-btn');
  b.onclick = () => Promise.resolve(action()).catch(report);
  return b;
}

const addNote = { label: 'Add footnote', icon: 'asterisk' };
const editNote = { label: 'Edit footnote', icon: addNote.icon };
export const deleteFootnote = { label: 'Delete footnote', icon: 'x' };
export const noteAction = (mark) => (mark?.annotation ? editNote : addNote);

export function updateNoteButton(b, mark, app, file) {
  const number = String(mark.number);
  const marker = b.querySelector('.rpr-footnote-number');
  if (marker.textContent !== number) marker.textContent = number;
  if (app) previewFootnote(b.lastElementChild, mark, app, file.path);
  const control = b.firstElementChild;
  const name = editNote.label + ' ' + number;
  if (control.getAttribute('aria-label') !== name) hint(control, name);
  // Keep the text accessible even when only the margin number is visible.
  if (control.getAttribute('aria-description') !== mark.annotation)
    control.setAttribute('aria-description', mark.annotation);
}

export function noteButton(parent, cls, mark, app, file, edit, preview = true) {
  // Keep the edit control and interactive links as siblings.
  const b = el(parent, 'div', cls);
  hint(b, editNote.label);
  const control = el(b, 'button', 'rpr-btn rpr-icon');
  el(control, 'sup', 'rpr-footnote-number');
  const label = el(b, 'span', 'rpr-label');
  b.onclick = (event) => {
    const link = event.target.closest('a');
    if (!link) return Promise.resolve(edit()).catch(report);
    event.stopPropagation();
    if (link.dataset.note) {
      event.preventDefault();
      app.workspace
        .openLinkText(link.dataset.note, file.path, Keymap.isModEvent(event))
        .catch(report);
    }
  };
  label.onkeydown = (event) => {
    if (event.key === 'Enter' && event.target.matches('a[data-note]')) {
      event.preventDefault();
      event.stopPropagation();
      event.target.click();
    }
  };
  updateNoteButton(b, mark, preview ? app : null, file);
  return b;
}

export function sourceLink(parent, row) {
  const link = el(parent, 'a', 'rpr-original');
  link.href = row.url;
  hint(link, 'Open original article on ' + row.site);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  el(link, 'span', 'rpr-domain', row.site);
  return link;
}

export function finishButtons(group, archive, remove) {
  group.classList.add('rpr-finish');
  const primary = button(
    group,
    'archive',
    'Archive and keep the file',
    archive,
    'Archive',
  );
  button(
    group,
    'trash-2',
    'Delete file from vault…',
    remove,
    'Delete',
  ).classList.add('rpr-delete');
  return primary;
}

export function copyHighlight(win, app, row, text, withSource = true) {
  return win.navigator.clipboard.writeText(
    withSource ? quotation(row, text, app.vault.getName()) : text,
  );
}

// Keep success feedback on the control that wrote to the clipboard.
export function copyButton(parent, app, row, text, beforeCopy) {
  const name = Array.isArray(text)
    ? 'Copy all highlights with source'
    : 'Copy with source';
  const win = parent.ownerDocument.defaultView;
  let timer;
  const control = button(parent, 'copy', name, async () => {
    beforeCopy?.();
    await copyHighlight(win, app, row, text);
    if (!control.isConnected) return;
    win.clearTimeout(timer);
    const glyph = control.firstElementChild;
    setIcon(glyph, 'check');
    control.setAttribute('aria-label', 'Copied with source');
    timer = win.setTimeout(() => {
      if (!control.isConnected) return;
      setIcon(glyph, 'copy');
      control.setAttribute('aria-label', name);
      if (parent.classList.contains('rpr-tip')) parent.hidden = true;
    }, 1100);
  });
}
