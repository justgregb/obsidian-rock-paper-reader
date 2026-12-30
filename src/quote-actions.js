import { Menu } from 'obsidian';
import { copyHighlight, noteAction, report } from './ui.js';

// Keep one set of handlers per Article pane, including when highlights change.
export function bindQuotes(view) {
  const { panel, doc } = view;
  const win = doc.defaultView;
  let hold, blocked, selecting;

  function cancel() {
    if (!hold) return;
    win.clearTimeout(hold.timer);
    hold = null;
  }
  view.register(cancel);

  function select(quote) {
    if (!panel.contains(quote)) return;
    selecting = quote;
    quote.classList.add('rpr-selecting');
    quote.focus({ preventScroll: true });
    win.getSelection()?.selectAllChildren(quote);
  }
  function stopSelecting() {
    selecting?.classList.remove('rpr-selecting');
    selecting = null;
  }

  function jump(quote) {
    const { mark, row } = view.entries[quote.dataset.index];
    view.jump(row.file, mark).catch(report);
  }

  function show(quote, x, y) {
    cancel();
    if (!panel.contains(quote)) return;
    blocked = quote;
    const { mark, row, quote: container } = view.entries[quote.dataset.index];
    const menu = new Menu();
    const add = (title, icon, run) =>
      menu.addItem((item) =>
        item
          .setTitle(title)
          .setIcon(icon)
          .onClick(async () => {
            try {
              await run();
            } catch (error) {
              report(error);
            }
          }),
      );
    const note = noteAction(mark);
    add(note.label, note.icon, () =>
      view.editNote({ row, mark, quote: container }),
    );
    add('Copy highlight', 'copy', () =>
      copyHighlight(win, view.app, row, mark.text, false),
    );
    add('Copy with source', 'quote', () =>
      copyHighlight(win, view.app, row, mark.text),
    );
    add('Select text', 'text-select', () =>
      win.requestAnimationFrame(() => select(quote)),
    );
    if (!mark.annotation) {
      menu.addSeparator();
      add('Remove highlight', 'highlighter', () =>
        view.removeHighlight(row.file, mark),
      );
    }
    menu.showAtPosition({ x, y });
  }

  // Some touch webviews never dispatch contextmenu. Cancel on scroll or a
  // second finger, and consume the synthetic click following a long press.
  panel.onpointerdown = (event) => {
    cancel();
    blocked = null;
    const quote = event.target.closest('.rpr-quote');
    if (selecting && selecting !== quote) stopSelecting();
    if (
      !quote ||
      selecting ||
      event.pointerType === 'mouse' ||
      event.button !== 0 ||
      !event.isPrimary
    )
      return;
    const { clientX: x, clientY: y } = event;
    hold = {
      x,
      y,
      quote,
      pointerId: event.pointerId,
      timer: win.setTimeout(() => show(quote, x, y), 500),
    };
  };
  panel.onpointermove = (event) => {
    if (
      hold &&
      hold.pointerId === event.pointerId &&
      Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 10
    ) {
      blocked = hold.quote;
      cancel();
    }
  };
  panel.onpointerup = (event) => {
    if (hold?.pointerId === event.pointerId) cancel();
  };
  panel.onpointercancel = panel.onscroll = (event) => {
    if (
      hold &&
      (event.type === 'scroll' || event.pointerId === hold.pointerId)
    ) {
      blocked = hold.quote;
      cancel();
    }
  };
  panel.oncontextmenu = (event) => {
    const quote = event.target.closest('.rpr-quote');
    if (!quote || selecting === quote) return;
    event.preventDefault();
    event.stopPropagation();
    if (blocked !== quote) show(quote, event.clientX, event.clientY);
  };
  panel.addEventListener('focusout', (event) => {
    if (selecting === event.target) stopSelecting();
  });
  panel.onclick = (event) => {
    const quote = event.target.closest('.rpr-quote');
    if (!quote || blocked === quote) return;
    const selection = win.getSelection();
    if (
      selection?.rangeCount &&
      !selection.isCollapsed &&
      selection.getRangeAt(0).intersectsNode(quote)
    )
      return;
    if (selecting === quote) return stopSelecting();
    jump(quote);
  };
  panel.onkeydown = (event) => {
    const quote = event.target.closest('.rpr-quote');
    if (!quote || event.defaultPrevented || event.isComposing) return;
    const context =
      event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
    if (!context && !['Enter', ' ', 'Escape'].includes(event.key)) return;
    if (event.key === 'Escape' && !selecting) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    blocked = null;
    stopSelecting();
    if (context) {
      const rect = quote.getBoundingClientRect();
      show(
        quote,
        rect.left,
        Math.max(rect.top, panel.getBoundingClientRect().top),
      );
    } else if (event.key !== 'Escape') {
      jump(quote);
    } else win.getSelection()?.removeAllRanges();
  };
}
