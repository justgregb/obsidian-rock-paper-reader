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

export async function copyQuote(win, app, row, text) {
  await win.navigator.clipboard.writeText(
    quotation(row, text, app.vault.getName()),
  );
  new Notice(
    Array.isArray(text)
      ? 'Copied all highlights with source'
      : 'Copied with source',
    1400,
  );
}
