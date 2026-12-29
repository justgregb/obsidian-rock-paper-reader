import { quotation } from './article.js';
import { Notice, setIcon, setTooltip } from 'obsidian';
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
  b.setAttribute('aria-label', name);
  const glyph = el(b, 'span', 'rpr-icon');
  glyph.setAttribute('aria-hidden', 'true');
  setIcon(glyph, icon);
  if (label) el(b, 'span', 'rpr-label', label);
  else {
    b.classList.add('rpr-icon-btn');
    setTooltip(b, name, { delay: 650, placement: 'top', gap: 7 });
  }
  b.onclick = () => Promise.resolve(action()).catch(report);
  return b;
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
    await win.navigator.clipboard.writeText(
      quotation(row, text, app.vault.getName()),
    );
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
