import { setup } from './fixture.mjs';
import assert from 'node:assert/strict';

export async function footnotePerf(browser, dense = false) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 800 },
  });
  await setup(page);
  if (!dense)
    await page.addStyleTag({
      content: '.markdown-preview-sizer > div > p {min-height:60px}',
    });
  const stats = await page.evaluate(async () => {
    const frames = async () => {
      for (let i = 0; i < 4; i++)
        await new Promise((resolve) => requestAnimationFrame(resolve));
    };
    let renders = 0;
    window.testRender = (text, container) => {
      renders++;
      const p = container.appendChild(document.createElement('p'));
      p.appendChild(document.createElement('strong')).textContent = text.slice(
        2,
        -2,
      );
    };
    const ids = Array.from({ length: 32 }, (_, i) => i + 1);
    const raw =
      notes.get(file).split('Walking')[0] +
      ids
        .map(
          (id) => '==Passage ' + id + '==[^reader-' + id + '] in the article.',
        )
        .join('\n\n') +
      '\n\n' +
      ids
        .map((id) => '[^reader-' + id + ']: **Footnote ' + id + '**')
        .join('\n');
    notes.set(file, raw);
    file.stat.mtime++;
    events.modify.forEach((fn) => fn(file));
    await commands.article.callback();
    let previewObservers = 0,
      initialRebinds = 0;
    const observe = MutationObserver.prototype.observe;
    MutationObserver.prototype.observe = function (target, options) {
      if (target.matches?.('.rpr-reading')) previewObservers++;
      return observe.call(this, target, options);
    };
    const attach = plugin.addChild;
    plugin.addChild = function (child) {
      const session = attach.call(this, child);
      const tracker = session.passages;
      if (tracker) {
        const rebind = tracker.rebind;
        tracker.rebind = (...args) => {
          initialRebinds++;
          return rebind(...args);
        };
      }
      return session;
    };
    await plugin.open('note', file);
    MutationObserver.prototype.observe = observe;
    plugin.addChild = attach;
    await frames();
    const card = () => document.querySelector('.rpr-sidenote');
    if (
      !card() ||
      document.querySelectorAll('.rpr-annotation strong').length !== ids.length
    )
      throw Error('Missing footnote previews');
    const before = card();
    const stats = {
      initial: renders,
      previewObservers,
      initialRebinds,
      visible: document.querySelectorAll('.rpr-sidenote').length,
    };
    // Repeat settled frames without changing the viewport. Count actual
    // geometry reads, independent of how fast the host runs WebKit.
    let heightReads = 0;
    const getter = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'offsetHeight',
    ).get;
    for (const card of document.querySelectorAll('.rpr-sidenote')) {
      Object.defineProperty(card, 'offsetHeight', {
        configurable: true,
        get() {
          heightReads++;
          return getter.call(this);
        },
      });
    }
    for (let i = 0; i < 5; i++) {
      reader.passages.schedule();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    stats.settledHeightReads = heightReads;
    for (const card of document.querySelectorAll('.rpr-sidenote'))
      delete card.offsetHeight;
    const changesSeen = [];
    const observer = new MutationObserver((records) =>
      changesSeen.push(...records),
    );
    observer.observe(reader.page, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'value'],
    });
    for (let i = 0; i < 8; i++) {
      reader.passages.invalidate();
      reader.passages.marks();
    }
    await frames();
    observer.disconnect();
    stats.citationMutations = changesSeen.length;
    const countScans = reader.page.querySelectorAll;
    let scans = 0;
    reader.page.querySelectorAll = function (selector) {
      if (selector === 'mark') scans++;
      return countScans.call(this, selector);
    };
    reader.page.querySelector('.metadata-container').textContent =
      'Updated properties';
    await frames();
    stats.propertyScans = scans;
    delete reader.page.querySelectorAll;
    renders = 0;
    const writes = changes.length;
    const pane = plugin.article();
    await pane.editNote(pane.entries[1]);
    const field = document.querySelector('.rpr-note-editor textarea');
    field.value = '**Updated**';
    field.dispatchEvent(new Event('input'));
    document.querySelector('.rpr-note-editor .mod-cta').click();
    await reader.serial;
    await plugin.reload(false);
    await frames();
    stats.editRenders = renders;
    stats.writes = changes.length - writes;
    stats.keptCard = before === card();
    const second = document.querySelectorAll('.rpr-sidenote')[1];
    stats.updated =
      second
        .querySelector('button')
        .getAttribute('aria-description')
        .endsWith('**Updated**') &&
      document.querySelectorAll('.rpr-annotation strong')[1]?.textContent ===
        'Updated' &&
      (second.closest('.is-compact') !== null ||
        second.querySelector('strong')?.textContent === 'Updated');
    renders = 0;
    reader.stopRestore();
    reader.page.scrollTop = reader.page.scrollHeight;
    await frames();
    reader.page.scrollTop = 0;
    await frames();
    stats.returnRenders = renders;
    // Simulate a sync change outside any highlight.
    renders = 0;
    const first = card();
    const tracker = reader.passages;
    notes.set(
      file,
      notes
        .get(file)
        .replace('==Passage 1==', 'Revised text before ==Passage 1=='),
    );
    file.stat.mtime++;
    leaf.view.render();
    events.modify.forEach((fn) => fn(file));
    await plugin.reload(false);
    await frames();
    stats.syncRenders = renders;
    stats.keptTracker = reader.passages === tracker;
    stats.keptOnSync = first === card();
    card().click();
    stats.currentDraft = document.querySelector(
      '.rpr-note-editor textarea',
    )?.value;
    // A blank [[ query only needs the first eight names in a large vault.
    let names = 0,
      snapshots = 0;
    const vaultNotes = Array.from({ length: 5000 }, (_, i) => ({
      path: 'Library/Journal ' + i + '.md',
      get basename() {
        names++;
        return this.path.slice(8, -3);
      },
    }));
    vault.getMarkdownFiles = () => {
      snapshots++;
      return vaultNotes;
    };
    const input = reader.editor.root.querySelector('textarea');
    const type = (value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const firstOption = () =>
      reader.editor.root.querySelector('.rpr-note-match');
    type('ordinary text');
    stats.plainLookups = snapshots;
    type('[[');
    stats.initialNames = names;
    const option = firstOption();
    type('[[jo');
    type('[[journal');
    stats.keptSuggestion = firstOption() === option;
    type('[[journal 4999');
    stats.lastFound = firstOption()?.firstChild.textContent;
    vaultNotes.at(-1).path = 'Library/Renamed.md';
    type('[[renamed');
    stats.renamed = firstOption()?.firstChild.textContent;
    stats.lookups = snapshots;
    reader.editor.close();
    return stats;
  });
  await page.close();
  console.log('Footnotes', JSON.stringify(stats));
  if (!process.env.BUNDLE) {
    assert.equal(stats.initial, 32);
    assert.equal(stats.previewObservers, 1);
    assert.equal(stats.initialRebinds, 0);
    assert.equal(stats.settledHeightReads, 0);
    assert.equal(stats.propertyScans, 0);
    assert.equal(stats.plainLookups, 0);
    assert.equal(stats.initialNames, 8);
    assert.equal(stats.lookups, 1);
    assert.ok(stats.keptSuggestion);
    assert.equal(stats.lastFound, 'Journal 4999');
    assert.equal(stats.renamed, 'Renamed');
    assert.equal(stats.writes, 1);
    assert.equal(stats.updated, true);
    assert.equal(stats.currentDraft, '**Footnote 1**');
    assert.equal(stats.editRenders, 1);
    assert.equal(stats.returnRenders, 0);
    assert.equal(stats.syncRenders, 0);
    assert.equal(stats.citationMutations, 0);
    assert.ok(stats.keptCard && stats.keptTracker && stats.keptOnSync);
  }
}
