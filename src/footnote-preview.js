import { hint } from './tooltip.js';
import { Component, MarkdownRenderer } from 'obsidian';

// The panel and margin share one detached inline rendering per passage.
// Plain text needs no renderer. Keep embeds, HTML and code blocks inert.
const previews = new WeakMap();
const inline = new Set([
  'STRONG',
  'EM',
  'B',
  'I',
  'DEL',
  'S',
  'MARK',
  'CODE',
  'BR',
]);

function copyInline(source, target) {
  const doc = target.ownerDocument;
  for (const node of source.childNodes) {
    if (node.nodeType === 3) {
      target.append(node.data);
      continue;
    }
    if (node.nodeType !== 1) continue;
    let out;
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      const dest = node.getAttribute('data-href') || href;
      if (
        node.classList.contains('internal-link') &&
        dest &&
        !/^[a-z][\w+.-]*:/i.test(dest)
      ) {
        out = doc.createElement('a');
        out.dataset.note = dest;
        out.setAttribute('role', 'link');
        out.tabIndex = 0;
      } else if (/^https?:\/\//i.test(href)) {
        out = doc.createElement('a');
        out.href = href;
        out.target = '_blank';
        out.rel = 'noopener noreferrer';
      }
    } else if (inline.has(node.tagName)) {
      out = doc.createElement(node.tagName.toLowerCase());
    }
    if (out) target.append(out);
    copyInline(node, out ?? target);
    if (out?.tagName === 'A') {
      const name = out.textContent.trim();
      hint(
        out,
        out.dataset.note
          ? 'Open note: ' + out.dataset.note
          : 'Open link: ' + (name || out.hostname),
      );
      if (name) out.setAttribute('aria-description', name);
    }
  }
}

async function render(app, path, text, doc) {
  const container = doc.createElement('div');
  const owner = new Component();
  owner.load();
  try {
    await MarkdownRenderer.render(app, text, container, path, owner);
    const result = doc.createDocumentFragment();
    const paragraphs = container.querySelectorAll('p');
    if (
      !paragraphs.length ||
      container.querySelector('pre,ul,ol,table,blockquote,h1,h2,h3,h4,h5,h6,hr')
    )
      return;
    for (const p of paragraphs) {
      if (result.childNodes.length) result.append('\n\n');
      copyInline(p, result);
    }
    return result;
  } finally {
    owner.unload();
  }
}

export function previewFootnote(label, mark, app, path) {
  const text = mark.annotation;
  // A body edit creates new mark objects even for unrelated footnotes.
  // Carry the shared render across revisions via the retained label.
  const previous = previews.get(label);
  if (previous?.text === text && previous.path === path) {
    previews.set(mark, previous);
    return;
  }
  label.textContent = text;
  let cached = previews.get(mark);
  if (!cached || cached.path !== path || cached.text !== text) {
    const formatted =
      /(?:\[|\*|_|~~|==|`|https?:\/\/)/i.test(text) &&
      !/!\[|<|^\s*(?:```|~~~)/m.test(text);
    cached = {
      path,
      text,
      ready: formatted
        ? render(app, path, text, label.ownerDocument).catch(() => null)
        : null,
    };
    previews.set(mark, cached);
  }
  previews.set(label, cached);
  cached.ready?.then((fragment) => {
    if (fragment?.textContent && previews.get(label) === cached)
      label.replaceChildren(fragment.cloneNode(true));
  });
}
