import { hint } from './tooltip.js';
import { Notice } from 'obsidian';
import { belongs, guard, summary, progressPatch, patchNote } from './notes.js';
import { el, report } from './ui.js';

// Offer a brief undo that survives automatic navigation to the next clipping.
// Only restore a byte-for-byte match for our own archive transaction.
export function offerUndo(
  plugin,
  doc,
  {
    file,
    path,
    title,
    before,
    after,
    local,
    successor,
    place,
    pending,
    minutes,
  },
) {
  if (plugin.closed) return;
  const fragment = doc.createDocumentFragment();
  const bar = el(fragment, 'div', 'rpr-undo');
  el(bar, 'span', '', 'Archived “' + title + '”');
  const undo = el(bar, 'button', '', 'Undo');
  undo.type = 'button';
  hint(undo, 'Undo archive and restore reading progress');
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
      let restored;
      await plugin.app.vault.process(file, (current) => {
        guard(current, after);
        restored = pending ? patchNote(before, progressPatch(pending)) : before;
        return restored.raw;
      });
      if (local) {
        (plugin.local.positions ??= {})[path] = local;
        plugin.remember(file);
      }
      // Only give the restored snapshot the active cache slot if the next
      // note is still untouched. Check again after the asynchronous refresh.
      const canReturn = () =>
        plugin.reader === successor &&
        successor?.valid() &&
        !successor.engaged &&
        !successor.session.busy &&
        !successor.range() &&
        !plugin.opening &&
        !plugin.closed &&
        plugin.app.workspace.activeLeaf === successor.leaf;
      plugin.library.saved(
        file,
        restored,
        summary(file, restored, plugin.cfg, minutes),
        canReturn(),
      );
      await plugin.reload(false);
      if (canReturn()) await plugin.open('note', file, false, place);
      else new Notice('Restored to Queue', 1500);
    } catch (e) {
      report(e);
    }
  };
}
