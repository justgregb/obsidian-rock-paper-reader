import { report } from './ui.js';
// Obsidian owns key dispatch, including remappings and disabled bindings.
export const actions = [
  ['next', 'Next Clipping', 'j', 'Next'],
  ['previous', 'Previous Clipping', 'k', 'Previous'],
  ['highlight', 'Highlight Selection', 'h', 'Highlight'],
  ['archive', 'Archive Clipping', 'e', 'Archive'],
];

export function registerActions(plugin) {
  for (const [id, name, key] of actions) {
    plugin.addCommand({
      id,
      name,
      hotkeys: [{ modifiers: [], key }],
      checkCallback(checking) {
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
            focus?.closest('input, textarea, select, [role="textbox"]'))
        )
          return false;
        if (id === 'highlight') {
          const selected = r.range();
          if (!selected) return false;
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
      },
    });
  }
}

export function neighbor(rows, file, step) {
  const index = rows.findIndex((row) => row.file === file);
  return index < 0 ? undefined : rows[index + step]?.file;
}

export function keyHints(plugin, reader) {
  const pairs = [];
  for (const [id, , key, label] of actions) {
    if (id === 'archive' && !reader.archiveButton) continue;
    if (!reader.tip.hidden && (id !== 'highlight' || reader.removing)) continue;
    // The optional manager is only used for display, never to dispatch keys.
    const custom = plugin.app.hotkeyManager?.getHotkeys?.(
      'rock-paper-reader:' + id,
    );
    if (custom?.length === 0) continue;
    const binding = custom?.[0];
    const parts = [
      ...(binding?.modifiers ?? []),
      (binding?.key ?? key).toUpperCase(),
    ];
    pairs.push([parts.join('+'), label]);
  }
  if (!reader.tip.hidden) pairs.push(['Esc', 'Close']);
  return pairs;
}
