import { setTooltip } from 'obsidian';

// Obsidian delegates hover handling and positions hints in the owning window.
// Keep the options on the element so cloned footnote links work too.
const options = {
  delay: 650,
  placement: 'top',
  gap: 7,
  classes: ['rpr-tooltip'],
};

export function hint(control, label) {
  setTooltip(control, label, options);
}

// Reading view owns these elements and recycles them. Only decorate the
// hovered highlight, leaving links and other plugins' hints alone.
export function bindHighlightHints(reader) {
  let active;
  function clear() {
    if (!active) return;
    if (active.dataset.tooltipClasses === 'rpr-tooltip') {
      active.removeAttribute('aria-label');
      for (const key of [
        'tooltipClasses',
        'tooltipDelay',
        'tooltipGap',
        'tooltipPosition',
      ])
        delete active.dataset[key];
    }
    active = null;
  }
  reader.register(clear);
  reader.registerDomEvent(reader.body, 'pointerout', (e) => {
    if (active && !active.contains(e.relatedTarget)) clear();
  });
  reader.registerDomEvent(reader.body, 'pointerover', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons || !reader.tip.hidden) return;
    const mark = e.target.closest('mark');
    if (
      !mark ||
      mark === active ||
      e.target.closest(
        'a,button,[aria-label],[title],.internal-embed,.markdown-embed,.metadata-container,.rpr,.footnotes',
      ) ||
      mark.matches(
        '[data-tooltip-classes],[data-tooltip-delay],[data-tooltip-position],[data-tooltip-gap]',
      )
    )
      return;
    active = mark;
    hint(mark, 'Show highlight actions');
  });
}
