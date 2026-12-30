import { launch } from './browser.mjs';
import { setup } from './fixture.mjs';
import assert from 'node:assert/strict';

const browser = await launch();
try {
  const desktop = await browser.newPage({
    viewport: { width: 1160, height: 770 },
  });
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  for (const page of [desktop, phone]) {
    page.setDefaultTimeout(4500);
    page.on('pageerror', (err) => console.error(err.message));
    await setup(page);
    await page.evaluate(async () => {
      if (Platform.isMobile) document.body.classList.add('is-mobile');
      right.collapse();
      await plugin.open('note', file);
      window.receive = (raw) => {
        notes.set(file, raw);
        file.stat.mtime++;
        if (leaf.view.file === file) leaf.view.render();
        events.modify.forEach((cb) => cb(file));
      };
      window.background = (hidden) => {
        Object.defineProperty(document, 'hidden', {
          value: hidden,
          configurable: true,
        });
        document.dispatchEvent(new Event('visibilitychange'));
      };
    });
  }
  async function send(from, to, line) {
    await from.evaluate((i) => {
      reader.interact();
      reader.preview.applyScroll(reader.session.map.header + i + 0.25);
    }, line);
    await from.waitForFunction(() => reader.session.pending);
    const raw = await from.evaluate(async () => {
      background(true);
      window.dispatchEvent(new Event('pagehide'));
      await reader.serial;
      return notes.get(file);
    });
    assert.ok(raw.includes('reading-position: "' + line + ':'));
    await to.evaluate((value) => receive(value), raw);
    await to.waitForFunction((value) => reader.session.note.raw === value, raw);
    await to.evaluate(() => background(false));
    await to.waitForFunction(
      (i) =>
        Math.abs(
          reader.preview.getScroll() - reader.session.map.header - i - 0.25,
        ) < 0.1,
      line,
    );
    assert.equal(await to.evaluate(() => notes.get(file)), raw);
    const label = await from.locator('.rpr-read-time').textContent();
    assert.match(label, /min left$/);
    assert.equal(await to.locator('.rpr-read-time').textContent(), label);
  }
  await send(desktop, phone, 22);
  await send(phone, desktop, 48);
  for (const page of [desktop, phone])
    assert.equal(await page.evaluate(() => changes.length), 1);
  console.log(
    'Two isolated WebKit sessions resumed the same body line in both directions. Each background save wrote once.',
  );
  await phone.evaluate(() => {
    background(false);
    reader.interact();
    reader.page.scrollTop = 0;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t) => (window.copied = t) },
    });
  });
  await phone.waitForFunction(
    () => reader.page.scrollTop === 0 && reader.session.top === 0,
  );
  await phone.evaluate(() => reader.flush());
  assert.equal(await phone.evaluate(() => changes.length), 1);
  assert.match(
    await phone.evaluate(() => reader.session.row.progress.position),
    /^48:/,
  );
  await phone.evaluate(() => {
    const p = reader.body.querySelectorAll('p')[1];
    const range = document.createRange();
    range.selectNodeContents(p);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    p.dispatchEvent(new Event('pointercancel', { bubbles: true }));
  });
  const button = phone.locator('.rpr-tip [aria-label="Highlight"]');
  await button.waitFor();
  const box = await button.boundingBox();
  assert.ok(
    box.width >= 44 &&
      box.height >= 44 &&
      box.x >= 0 &&
      box.x + box.width <= 390,
  );
  await button.tap();
  await phone.waitForFunction(
    () => reader.body.querySelectorAll('mark').length === 4,
  );
  await phone.locator('strong mark').tap();
  await phone.locator('.rpr-tip [aria-label="Copy with source"]').tap();
  assert.ok(
    (await phone.evaluate(() => copied)).startsWith(
      '> The same path and the same path.',
    ),
  );
  await phone.evaluate(() => commands.article.callback());
  const quote = phone.locator('.rpr-quote');
  const press = async () =>
    quote.dispatchEvent('pointerdown', {
      pointerId: 7,
      pointerType: 'touch',
      isPrimary: true,
      button: 0,
      clientX: 60,
      clientY: 100,
    });
  await press();
  await quote.dispatchEvent('pointermove', {
    pointerId: 7,
    pointerType: 'touch',
    clientX: 60,
    clientY: 180,
  });
  await phone.waitForTimeout(550);
  assert.equal(await phone.locator('.menu').count(), 0);
  await press();
  await phone.locator('.menu').waitFor();
  await quote.dispatchEvent('contextmenu');
  await quote.dispatchEvent('pointerup', {
    pointerId: 7,
    pointerType: 'touch',
  });
  await quote.dispatchEvent('click');
  assert.equal(await phone.locator('.menu').count(), 1);
  assert.ok(await quote.isVisible());
  await phone.locator('.menu').getByText('Copy highlight').tap();
  assert.equal(
    await phone.evaluate(() => copied),
    'The same path and the same path.',
  );
  await quote.tap();
  await phone.waitForFunction(() => right.collapsed);
  await phone.evaluate(() => commands.article.callback());
  await press();
  await quote.dispatchEvent('pointermove', {
    pointerType: 'mouse',
    pointerId: 1,
  });
  await phone.locator('.menu').getByText('Select text').tap();
  await phone.waitForFunction(
    () => getSelection().toString() === 'The same path and the same path.',
  );
  await phone.keyboard.press('Escape');
  await press();
  await phone.locator('.menu').getByText('Remove highlight').tap();
  await phone.waitForFunction(() => !document.querySelector('.rpr-quote'));
  await phone.waitForFunction(() => !reader.body.querySelector('mark'));
  assert.ok(
    await phone.evaluate(() =>
      notes
        .get(file)
        .includes(
          'The **same** [path](https://example.org/path) and the same path.',
        ),
    ),
  );
  console.log('Touch selection, grouped copy and grouped removal passed.');
  await desktop.evaluate(async () => {
    await commands.article.callback();
    receive(
      notes
        .get(file)
        .replace('Alex Rivers', 'New Author')
        .replace('Walking', '==Walking=='),
    );
  });
  await desktop.waitForFunction(
    () =>
      reader.session.row.author === 'New Author' &&
      document.querySelector('.rpr-subheader .rpr-byline')?.textContent ===
        'New Author' &&
      document.querySelector('.rpr-quote')?.textContent === 'Walking',
  );
  // A note synced while the menu is open must never lose a different mark.
  await desktop.locator('.rpr-quote').click({ button: 'right' });
  await desktop.evaluate(() =>
    receive(notes.get(file).replace('==Walking==', '==Reading==')),
  );
  await desktop.waitForFunction(
    () => document.querySelector('.rpr-quote')?.textContent === 'Reading',
  );
  await desktop.locator('.menu').getByText('Remove highlight').click();
  await desktop.waitForFunction(() =>
    notices.some((n) => n.includes('passage changed')),
  );
  assert.ok(
    await desktop.evaluate(
      () => notes.get(file).includes('==Reading==') && changes.length === 1,
    ),
  );
  await desktop.evaluate(() =>
    receive(notes.get(file).replace('status: pending', 'status: done')),
  );
  await desktop.waitForFunction(
    () => !reader.archiveButton && plugin.rows.length === 1,
  );
  assert.equal(
    await desktop.locator('.rpr-read-time').textContent(),
    '6 min read',
  );
  assert.equal(
    await desktop.evaluate(() => commands.next.checkCallback(true)),
    false,
  );
  await desktop.evaluate(() =>
    receive(notes.get(file).replace('status: done', 'status: pending')),
  );
  await desktop.waitForFunction(
    () => reader.archiveButton && plugin.rows.length === 2,
  );
  await desktop.evaluate(async () => {
    right.collapse();
    reader.interact();
    reader.preview.applyScroll(reader.session.map.header + 62.25);
  });
  await desktop.waitForFunction(() => reader.session.pending);
  await desktop.evaluate(async () => {
    notes.set(
      file,
      notes
        .get(file)
        .replace('author:', 'category: example # preserve\nauthor:'),
    );
    await reader.flush();
  });
  assert.ok(
    await desktop.evaluate(
      () =>
        notes.get(file).includes('category: example # preserve') &&
        changes.length === 2,
    ),
  );
  console.log(
    'Live edits, status changes, and a concurrent property edit passed.',
  );
  const tab = await desktop.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const article = reader;
    const pos = article.page.scrollTop;
    const otherLeaf = makeLeaf(
      null,
      document.body.appendChild(document.createElement('div')),
    );
    otherLeaf.containerEl.style.position = 'absolute';
    otherLeaf.containerEl.style.inset = '0';
    await otherLeaf.openFile(next, { state: { mode: 'preview' } });
    app.workspace.setActiveLeaf(otherLeaf);
    await plugin.syncView();
    otherLeaf.containerEl.hidden = true;
    app.workspace.setActiveLeaf(leaf);
    let restores = 0;
    const original = leaf.view.previewMode.applyScroll;
    leaf.view.previewMode.applyScroll = (x) => {
      restores++;
      original(x);
    };
    await plugin.syncView();
    await new Promise((resolve) => setTimeout(resolve, 510));
    return { restores, before: pos, after: reader.page.scrollTop };
  });
  assert.deepEqual(tab, { restores: 0, before: tab.before, after: tab.before });
  await desktop.evaluate(() => {
    overrides['rock-paper-reader:next'] = [{ modifiers: [], key: 'n' }];
    overrides['rock-paper-reader:previous'] = [];
  });
  await desktop.keyboard.press('j');
  assert.ok(await desktop.evaluate(() => reader.session.row.file === file));
  await desktop.keyboard.press('n');
  await desktop.waitForFunction(() => reader?.session.row.file === next);
  await desktop.keyboard.press('k');
  assert.ok(await desktop.evaluate(() => reader.session.row.file === next));
  await desktop.evaluate(async () => {
    const third = addFile('Oldest', '2020-03-20');
    events.create.forEach((cb) => cb(third));
    await plugin.reload(false);
    await plugin.open('note', third);
    await reader.archive();
  });
  assert.ok(await desktop.evaluate(() => reader.session.row.file === next));
  for (const page of [desktop, phone])
    assert.deepEqual(await page.evaluate(() => errors), []);
  console.log(
    'Tab return, remapped and disabled hotkeys, queue boundaries and archive order passed.',
  );
} finally {
  await browser.close();
}
