// Obsidian numbers references in reading order and virtualizes the references
// and definitions independently. Remember the rendered targets for this body.
export function footnoteView(page, renumber) {
  const ids = new Map(),
    targets = new Set();
  let hiddenNodes = new Set(),
    numbered = new Set();
  let body, onlyNotes;
  function bind(entries, nextBody) {
    ids.clear();
    let annotated = false;
    for (const entry of entries) {
      if (entry.mark.annotation) annotated = true;
      if (entry.mark.footnote) ids.set(entry.mark.footnote.id, entry);
    }
    if (!ids.size) {
      if (hiddenNodes.size || numbered.size) close();
      targets.clear();
      body = undefined;
    } else if (body !== nextBody) {
      body = nextBody;
      targets.clear();
      // On a direct jump to the end the references may never have mounted.
      // Only suppress a whole section if all references belong to this reader.
      onlyNotes = !body.includes('^[');
      if (onlyNotes) {
        for (const [, id] of body.matchAll(/\[\^([^\]\n]+)\]/g)) {
          if (!ids.has(id)) {
            onlyNotes = false;
            break;
          }
        }
      }
    }
    return annotated;
  }
  // Reconcile just the nodes that mounted or disappeared. Resetting every
  // reference on each preview mutation triggers needless theme/layout work.
  function reconcile(nextHidden, nextNumbered) {
    for (const node of hiddenNodes)
      if (!nextHidden.has(node)) node.classList.remove('rpr-footnote-hidden');
    for (const li of numbered)
      if (!nextNumbered.has(li)) li.removeAttribute('value');
    hiddenNodes = nextHidden;
    numbered = nextNumbered;
  }
  function close() {
    reconcile(new Set(), new Set());
  }
  function update() {
    if (!ids.size) return;
    const nextHidden = new Set();
    const nextNumbered = new Set();
    const hide = (node) => {
      if (!node.classList.contains('rpr-footnote-hidden'))
        node.classList.add('rpr-footnote-hidden');
      nextHidden.add(node);
    };
    for (const link of page.querySelectorAll('.footnote-ref a[data-footref]')) {
      const entry = ids.get(link.dataset.footref);
      if (!entry || link.closest('.internal-embed,.markdown-embed')) continue;
      const href = link.getAttribute('href');
      if (!href?.startsWith('#fn-')) continue;
      // Prefer Obsidian's actual reference for nonstandard Markdown.
      const number = Number(link.textContent.trim());
      if (
        Number.isSafeInteger(number) &&
        number > 0 &&
        entry.mark.number !== number
      ) {
        entry.mark.number = number;
        renumber(entry);
      }
      targets.add(href.slice(1));
      hide(link.closest('.footnote-ref'));
    }
    for (const section of page.querySelectorAll('section.footnotes')) {
      if (section.closest('.internal-embed,.markdown-embed')) continue;
      const items = section.querySelectorAll(':scope > ol > li');
      if (!items.length) continue;
      if (onlyNotes && items.length === ids.size) {
        hide(section);
        continue;
      }
      let hidden = 0;
      for (const [i, li] of items.entries()) {
        if (targets.has(li.dataset.footnoteId) || targets.has(li.id)) {
          hide(li);
          hidden++;
        } else if (hidden && (numbered.has(li) || !li.hasAttribute('value'))) {
          // A hidden list item would otherwise renumber the author's citations.
          if (li.value !== i + 1) li.value = i + 1;
          nextNumbered.add(li);
        }
      }
      if (hidden === items.length) hide(section);
    }
    reconcile(nextHidden, nextNumbered);
  }
  return { bind, update, close };
}
