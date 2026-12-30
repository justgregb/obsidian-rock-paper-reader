import { selectionMarks } from './highlights.js';
import { report } from './ui.js';
// A global single-letter binding can swallow editor input before Obsidian
// even checks command availability. Register commands without default hotkeys.
const actions = {
  j: ['next', 'Next Clipping'],
  k: ['previous', 'Previous Clipping'],
  h: ['highlight', 'Highlight Selection'],
  e: ['archive', 'Archive Clipping'],
};

export function registerActions(plugin) {
  for (const [id, name] of Object.values(actions)) {
    plugin.addCommand({
      id,
      name,
      checkCallback: (checking) => runAction(plugin, id, checking),
    });
  }
}

export function readerKey(plugin, event) {
  if (event.shiftKey || event.repeat || event.key.length !== 1) return;
  const action = actions[event.key.toLowerCase()];
  if (!action) return;
  const [id] = action;
  // Respect explicit overrides, including an empty binding list.
  if (plugin.app.hotkeyManager?.getHotkeys?.('rock-paper-reader:' + id) != null)
    return;
  if (runAction(plugin, id, false)) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function runAction(plugin, id, checking) {
  const r = plugin.reader;
  if (
    !r?.valid() ||
    plugin.opening ||
    r.session.busy ||
    plugin.app.workspace.activeLeaf !== r.leaf
  )
    return false;
  const focus = r.doc.activeElement;
  if (
    !checking &&
    (focus?.isContentEditable ||
      focus?.closest('input, textarea, select, [role="textbox"], .cm-editor'))
  )
    return false;
  if (id === 'highlight') {
    const selected = r.range();
    if (!selected || selectionMarks(selected)?.length !== 0) return false;
    if (!checking) r.mark(selected, false).catch(report);
  } else if (id === 'archive') {
    if (!r.archiveButton || !r.tip.hidden) return false;
    if (!checking) r.archive().catch(report);
  } else {
    const target = neighbor(
      plugin.rows,
      r.session.row.file,
      id === 'next' ? 1 : -1,
    );
    if (!target) return false;
    if (!checking) plugin.open('note', target);
  }
  return true;
}

export function neighbor(rows, file, step) {
  const index = rows.findIndex((row) => row.file === file);
  return index < 0 ? undefined : rows[index + step]?.file;
}
