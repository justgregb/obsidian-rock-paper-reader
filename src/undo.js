import { Notice } from 'obsidian';
import { belongs, guard, summary } from './notes.js';
import { el, report } from './ui.js';

// Offer a brief undo that survives automatic navigation to the next clipping.
// Only restore a byte-for-byte match for our own archive transaction.
export function offerUndo(
  plugin,
  doc,
  { file, path, title, before, after, local },
) {
  if (plugin.closed) return;
  const fragment = doc.createDocumentFragment();
  const bar = el(fragment, 'div', 'rpr-undo');
  el(bar, 'span', '', 'Archived “' + title + '”');
  const undo = el(bar, 'button', '', 'Undo');
  undo.type = 'button';
  const notice = new Notice(fragment, 8000);
  const dismiss = () => {
    clearTimeout(timer);
    undo.onclick = null;
    notice.hide();
    plugin.undoNotices.delete(dismiss);
  };
  const timer = setTimeout(dismiss, 8000);
  plugin.undoNotices.add(dismiss);
  undo.onclick = async (event) => {
    event.stopPropagation();
    dismiss();
    try {
      if (plugin.closed || path !== file.path || !belongs(file, plugin.cfg))
        throw Error('Cannot undo. The clipping moved.');
      await plugin.app.vault.process(file, (current) => {
        guard(current, after);
        return before.raw;
      });
      if (local) {
        (plugin.local.positions ??= {})[path] = local;
        plugin.remember(file);
      }
      plugin.library.saved(file, before, summary(file, before, plugin.cfg));
      if (plugin.reader?.session.row.file === file) {
        await plugin.detach();
        await plugin.syncView();
      }
      await plugin.reload(false);
      new Notice('Restored to Queue', 1500);
    } catch (e) {
      report(e);
    }
  };
}
