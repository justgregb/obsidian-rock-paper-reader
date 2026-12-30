// Map visible Markdown marks back to source lines. Obsidian replaces preview
// sections as they come into view. Never modify the preview or move the sidebar.
export function mountedMarks(reader, entries) {
  const { page, session, p } = reader;
  const header = session.map.header;
  const sections = new Map();
  const result = new Map();
  let byText;
  for (const node of page.querySelectorAll('mark')) {
    if (
      node.closest('.internal-embed,.markdown-embed,.metadata-container,.footnotes,.rpr')
    )
      continue;
    let section;
    for (
      let at = node.parentElement;
      at && at !== page;
      at = at.parentElement
    ) {
      const ctx = p.contexts.get(at);
      if (!ctx) continue;
      if (ctx.sourcePath !== session.row.file.path) break;
      if (!sections.has(at)) {
        const info = ctx.getSectionInfo(at);
        if (!info) continue;
        // Entries are in source order. Avoid scanning every stored quote
        // for every section that the native preview mounts.
        let lo = 0,
          hi = entries.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (entries[mid].mark.line + header < info.lineStart) lo = mid + 1;
          else hi = mid;
        }
        const matches = [];
        while (
          lo < entries.length &&
          entries[lo].mark.line + header <= info.lineEnd
        )
          matches.push(entries[lo++]);
        // One sidebar quote may span several inline Markdown marks.
        const ordered = matches.flatMap((entry) =>
          Array(entry.mark.fragments ?? 1).fill(entry),
        );
        sections.set(at, { matches, ordered, index: 0 });
      }
      section = sections.get(at);
      break;
    }
    const text = node.textContent.trim();
    const expected = section?.ordered[section.index++];
    if (!text) continue;
    let match = expected;
    if (!expected?.mark.text.includes(text)) {
      // Existing previews may predate the postprocessor. Never guess when
      // two passages could be the same rendered text.
      // Index unscoped previews once. A duplicate exact match stays ambiguous.
      if (!section && !byText) {
        byText = new Map();
        for (const entry of entries) {
          const key = entry.mark.text;
          byText.set(key, byText.has(key) ? null : entry);
        }
      }
      if (!section && byText.has(text)) match = byText.get(text);
      else {
        let exact, partial;
        for (const entry of section?.matches ?? entries) {
          const candidate = entry.mark.text;
          if (candidate === text) exact = exact === undefined ? entry : null;
          else if (candidate.includes(text))
            partial = partial === undefined ? entry : null;
        }
        match = exact === undefined ? partial : exact;
      }
    }
    if (match) result.set(node, match);
  }
  return result;
}
