import { launch } from './browser.mjs';
import { setup } from './fixture.mjs';
import assert from 'node:assert/strict';

const browser = await launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 800 },
  });
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  for (const p of [page, phone]) {
    p.setDefaultTimeout(4500);
    p.on('pageerror', (err) => console.error(err.message));
    await setup(p);
    await p.evaluate(async () => {
      if (Platform.isMobile) document.body.classList.add('is-mobile');
      right.collapse();
      await plugin.open('note', file);
      window.receive = async (value) => {
        notes.set(file, value);
        file.stat.mtime++;
        leaf.view.render();
        events.modify.forEach((cb) => cb(file));
        await plugin.reload(false);
      };
      window.selectWord = () => {
        const t = reader.body.querySelector('p').firstChild;
        getSelection().setBaseAndExtent(t, 0, t, 7);
      };
    });
  }
  const editor = '.rpr-note-editor textarea';
  const add = '.rpr-tip [aria-label="Add footnote"]';
  const removeBoth = '.rpr-tip [aria-label="Remove highlight and footnote"]';
  const back = '.rpr-tip [aria-label="Back to highlight actions"]';
  const confirm = '.rpr-tip .rpr-note-confirm';
  const card = '.rpr-sidenote';
  const detail = '.rpr-annotation';
  const save = '.rpr-note-editor .mod-cta';
  for (const p of [page, phone]) {
    const original = await p.evaluate(() => notes.get(file));
    const match = '.rpr-note-match';
    await p.evaluate(() => selectWord());
    await p.click(add);
    assert.equal(
      await p
        .locator('.rpr-note-editor button:not(.rpr-note-actions button)')
        .count(),
      0,
    );
    await p.fill(editor, 'See [[');
    await p.waitForSelector(match);
    assert.ok(
      await p
        .locator('.rpr-note-match, .rpr-note-editor button')
        .evaluateAll((controls) =>
          controls.every(
            (el) =>
              !el.title && el.dataset.tooltipDelay === '650' && el.ariaLabel,
          ),
        ),
    );
    await p.keyboard.press('Escape');
    assert.equal(await p.locator(editor).isVisible(), true);
    await p.fill(editor, 'See [[noteb');
    assert.equal(await p.locator(match).count(), 1);
    if (p === phone) await p.tap(match);
    else await p.keyboard.press('Enter');
    assert.equal(await p.inputValue(editor), 'See [[The notebook]]');
    await p.fill(editor, 'Bold');
    await p.locator(editor).selectText();
    await p.keyboard.press('Meta+b');
    assert.equal(await p.inputValue(editor), '**Bold**');
    await p.keyboard.press('Control+i');
    assert.equal(await p.inputValue(editor), '***Bold***');
    await p.keyboard.press('Control+i');
    await p.keyboard.press('Control+b');
    assert.equal(await p.inputValue(editor), 'Bold');
    await p.keyboard.press('Meta+k');
    assert.equal(await p.inputValue(editor), '[Bold]()');
    await p.fill(editor, 'See ');
    await p.keyboard.type('[[qui');
    await p.keyboard.press('Tab');
    assert.equal(await p.inputValue(editor), 'See [[Quiet places]]');
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => changes.length), 0);
    const formatted = '**Read** [[The notebook#Quotes|my notes]]';
    await p.evaluate(() => selectWord());
    await p.click(add);
    await p.fill(editor, formatted);
    await p.click(save);
    await p.waitForSelector(editor, { state: 'detached' });
    assert.equal(await p.evaluate(() => changes.length), 1);
    assert.equal(
      await p.evaluate(() => notes.get(file)),
      original.replace('Walking', '==Walking==[^reader-1]') +
        '\n\n[^reader-1]: ' +
        formatted,
    );
    if (p === phone) {
      await p.waitForSelector('.is-compact .rpr-sidenote');
      assert.equal(await p.locator(card + ' .rpr-label').textContent(), '');
    } else await p.waitForSelector(card + ' a[data-note]');
    await p.evaluate(() => commands.article.callback());
    await p.waitForSelector(detail + ' strong');
    assert.equal(await p.locator(detail + ' a').textContent(), 'my notes');
    if (p === page)
      assert.equal(await p.locator(card + ' strong').textContent(), 'Read');
    assert.equal(
      await p.locator(detail + ' a').getAttribute('aria-label'),
      'Open note: The notebook#Quotes',
    );
    assert.ok(
      await p
        .locator(
          '.rpr-annotation, .rpr-sidenote, .rpr-annotation a, .rpr-sidenote a',
        )
        .evaluateAll((controls) =>
          controls.every((el) => el.dataset.tooltipClasses === 'rpr-tooltip'),
        ),
    );
    await p.click(detail + ' a');
    assert.deepEqual(await p.evaluate(() => lastLink), [
      'The notebook#Quotes',
      'Clippings/A walk before sunset.md',
      false,
    ]);
    assert.equal(await p.locator(editor).count(), 0);
    await p.click(detail + ' button');
    assert.equal(
      await p.inputValue(editor),
      '**Read** [[The notebook#Quotes|my notes]]',
    );
    await p.keyboard.press('Escape');
    await p.evaluate(async (value) => {
      await details.detach();
      right.collapse();
      await receive(value);
      changes.length = 0;
    }, original);
    await p.waitForSelector(card, { state: 'detached' });
  }
  // Selecting part of a highlighted paragraph must resolve the complete
  // passage, including fragments separated by formatting and links.
  for (const p of [page, phone]) {
    const original = await p.evaluate(() => notes.get(file));
    const grouped =
      original.replace(
        'Walking the same path every day',
        '==Walking== **==the same==** [==path==](https://example.org) ==every day==[^reader-3]',
      ) + '\n\n[^reader-3]: Existing';
    await p.evaluate((raw) => receive(raw), grouped);
    await p.waitForSelector(card);
    const select = (from, to) =>
      p.evaluate(
        ([from, to]) => {
          const nodes = reader.body.querySelectorAll('mark');
          const start = nodes[from].firstChild,
            end = nodes[to].firstChild;
          getSelection().setBaseAndExtent(start, 2, end, end.length);
        },
        [from, to],
      );
    const toolbar = p.locator('.rpr-tip:visible button');
    await select(3, 3);
    await p.waitForSelector(removeBoth);
    assert.deepEqual(
      await toolbar.evaluateAll((bs) =>
        bs.map((b) => b.getAttribute('aria-label')),
      ),
      ['Remove highlight and footnote', 'Edit footnote', 'Copy with source'],
    );
    assert.equal(
      await p.evaluate(() => commands.highlight.checkCallback(true)),
      false,
    );
    await p.keyboard.press('h');
    assert.equal(await p.evaluate(() => getSelection().toString()), 'ery day');
    const edit = '.rpr-tip [aria-label="Edit footnote"]';
    if (p === phone) await p.tap(edit);
    else await p.click(edit);
    assert.equal(await p.inputValue(editor), 'Existing');
    await p.keyboard.press('Escape');
    await p.evaluate(() => {
      const block = reader.page.querySelector('mark').closest('[data-lines]');
      const context = plugin.contexts.get(block);
      const original = context.getSectionInfo;
      window.sectionCalls = 0;
      context.getSectionInfo = (node) => {
        window.sectionCalls++;
        return original(node);
      };
    });
    await select(0, 3);
    await p.waitForSelector(edit);
    assert.equal(await p.evaluate(() => window.sectionCalls), 1);
    const cross = await p.locator(removeBoth).boundingBox();
    await p.click(removeBoth);
    await p.waitForSelector(confirm);
    const action = await p.locator(confirm).boundingBox();
    assert.ok(
      action.x >= cross.x + cross.width ||
        action.y >= cross.y + cross.height ||
        action.y + action.height <= cross.y,
    );
    assert.deepEqual(
      await toolbar.evaluateAll((buttons) =>
        buttons.map((b) => [
          b.textContent.trim(),
          b.querySelector('svg')?.getAttribute('data-i'),
          b.getAttribute('aria-label'),
          b.testTooltip.label,
          b.testTooltip.delay,
        ]),
      ),
      [
        [
          '',
          'arrow-left',
          'Back to highlight actions',
          'Back to highlight actions',
          650,
        ],
        [
          '',
          'check',
          'Confirm removal of highlight and footnote',
          'Confirm removal of highlight and footnote',
          650,
        ],
      ],
    );
    assert.ok(
      await p.locator(back).evaluate((b) => b === document.activeElement),
    );
    await p.click(back);
    await p.waitForSelector(edit);
    assert.equal(await toolbar.count(), 3);
    await select(1, 2);
    await p.waitForSelector(edit);
    await p.evaluate(() => {
      const block = reader.body.querySelector('p');
      const r = document.createRange();
      r.selectNodeContents(block);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await toolbar.first().waitFor({ state: 'hidden' });
    assert.equal(
      await p.evaluate(() => commands.highlight.checkCallback(true)),
      false,
    );
    assert.equal(await p.evaluate(() => notes.get(file)), grouped);
    assert.deepEqual(await p.evaluate(() => notices), []);
    await p.evaluate((raw) => receive(raw), original);
    await p.waitForSelector(card, { state: 'detached' });
  }
  await page.evaluate(() => selectWord());
  await page.waitForSelector(add);
  assert.equal(
    await page.locator(add + ' svg').getAttribute('data-i'),
    'asterisk',
  );
  assert.equal(await page.locator(removeBoth).count(), 0);
  await page.click(add);
  assert.equal(
    await page.locator(editor).getAttribute('aria-label'),
    'Footnote',
  );
  await page.fill(editor, 'Cancel me');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => changes.length), 0);
  await page.evaluate(() => selectWord());
  await page.click(add);
  await page.fill(editor, 'Thought about this');
  await page.keyboard.type(' hjke');
  // A progress update can arrive while a draft is open. Retain the new
  // frontmatter and commit the highlight and note in a single transaction.
  await page.evaluate(() =>
    receive(notes.get(file).replace(/^---\n/, '---\nreading-progress: 12\n')),
  );
  await page.waitForFunction(
    () => reader.session.note.meta['reading-progress'] === 12,
  );
  await page.keyboard.press('Meta+Enter');
  await page.waitForSelector(card);
  const value = await page.evaluate(() => notes.get(file));
  assert.match(value, /reading-progress: 12/);
  assert.ok(value.includes('==Walking==[^reader-1] the same'));
  assert.ok(value.endsWith('\n\n[^reader-1]: Thought about this hjke'));
  assert.equal(await page.evaluate(() => changes.length), 1);
  assert.equal(
    await page.evaluate(() =>
      reader.page.innerText.includes('Thought about this'),
    ),
    false,
  );
  assert.equal(await page.locator('.footnote-ref').count(), 1);
  assert.equal(await page.locator('.footnote-ref').isVisible(), false);
  assert.equal(await page.locator('section.footnotes').isVisible(), false);
  assert.equal(
    await page.locator(card + ' .rpr-label').innerText(),
    'Thought about this hjke',
  );
  await page.evaluate(() => commands.article.callback());
  await page.waitForSelector(detail);
  assert.equal(
    await page.locator(detail + ' .rpr-label').innerText(),
    'Thought about this hjke',
  );
  const box = await page.locator(card).boundingBox(),
    col = await page.locator('.markdown-preview-sizer').boundingBox();
  assert.ok(box.x >= col.x + col.width);
  async function checkAlignment() {
    await page.hover(card);
    const metrics = await page.evaluate(() => {
      const firstLine = document.querySelector('mark').getClientRects()[0];
      const rect = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const quote = rect('.rpr-quote');
      const note = rect('.rpr-annotation');
      const excerpt = rect('.rpr-quote .rpr-excerpt');
      const number = rect('.rpr-annotation sup');
      const range = document.createRange();
      range.selectNodeContents(
        document.querySelector('.rpr-sidenote .rpr-label'),
      );
      const label = range.getClientRects()[0];
      const style = getComputedStyle(document.querySelector('.rpr-sidenote'));
      const center = (r) => r.y + r.height / 2;
      return {
        gap: Math.abs(center(firstLine) - center(label)),
        fill: style.backgroundColor,
        markerInset: Math.abs(number.left - excerpt.left),
        wrap: note.right - rect('.rpr-annotation .rpr-label').right,
        inset:
          Math.abs(note.left - quote.left) + Math.abs(note.right - quote.right),
        numbers: [
          ...document.querySelectorAll(
            '.rpr-sidenote sup, .rpr-annotation sup',
          ),
        ].map((node) => node.textContent),
      };
    });
    assert.ok(metrics.gap <= 0.6, JSON.stringify(metrics));
    assert.equal(metrics.fill, 'rgba(0, 0, 0, 0)');
    assert.ok(metrics.inset <= 1, JSON.stringify(metrics));
    assert.ok(metrics.markerInset <= 1, JSON.stringify(metrics));
    assert.ok(metrics.wrap >= 0, JSON.stringify(metrics));
    assert.deepEqual(metrics.numbers, ['1', '1']);
  }
  await checkAlignment();
  await page.click(detail);
  await page.fill(editor, 'Two lines\nMore here');
  await page.click(save);
  await page.waitForFunction(
    () =>
      document.querySelector('.rpr-sidenote .rpr-label')?.textContent ===
      'Two lines\nMore here',
  );
  await checkAlignment();
  await page.click('mark');
  assert.equal(
    await page.locator('.rpr-tip [aria-label="Remove highlight"]').count(),
    0,
  );
  const edit = page.locator('.rpr-tip [aria-label="Edit footnote"]');
  assert.equal(await edit.locator('svg').getAttribute('data-i'), 'asterisk');
  assert.equal(
    await page.locator(removeBoth + ' svg').getAttribute('data-i'),
    'x',
  );
  const beforeCancel = await page.evaluate(() => changes.length);
  await page.click(removeBoth);
  await page.waitForSelector(confirm);
  assert.equal(await page.locator(editor).count(), 0);
  await page.keyboard.press('Enter');
  await edit.waitFor();
  await page.click(removeBoth);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator(confirm).isVisible(), false);
  assert.equal(await page.evaluate(() => changes.length), beforeCancel);
  await page.click('mark');
  await edit.click();
  assert.equal(await page.inputValue(editor), 'Two lines\nMore here');
  await page.keyboard.press('Escape');
  await page.evaluate(() => details.detach());
  await page.waitForSelector(card);
  await page.evaluate(() => {
    reader.page.scrollTop = 1000;
  });
  await page.waitForSelector(card, { state: 'detached' });
  await page.evaluate(() => {
    reader.page.scrollTop = 0;
  });
  await page.waitForSelector(card);
  const updated = await page.evaluate(() => notes.get(file));
  await phone.evaluate((raw) => receive(raw), updated);
  await phone.waitForSelector('.is-compact .rpr-sidenote');
  assert.equal(await phone.locator(card + ' sup').innerText(), '1');
  const marker = await phone.locator(card).boundingBox();
  assert.ok(marker.x + marker.width <= 390 && marker.width >= 28);
  assert.equal(
    await phone.evaluate(
      () => reader.page.scrollWidth > reader.page.clientWidth,
    ),
    false,
  );
  await phone.tap(card);
  assert.equal(await phone.inputValue(editor), 'Two lines\nMore here');
  await phone.fill(editor, 'Another thought');
  await phone.tap(save);
  await phone.waitForFunction(() =>
    notes.get(file).includes('Another thought'),
  );
  await phone.evaluate(() => commands.article.callback());
  await phone.waitForSelector(detail);
  assert.ok((await phone.locator(detail).boundingBox()).height >= 44);
  await phone.tap(detail);
  await phone.tap('.rpr-note-editor [aria-label="Delete footnote"]');
  await phone.tap('.rpr-note-editor .rpr-note-confirm');
  await phone.waitForSelector(detail, { state: 'detached' });
  assert.equal(
    await phone.evaluate(() =>
      notes.get(file).includes('==Walking== the same'),
    ),
    true,
  );
  assert.equal(
    await phone.evaluate(() => notes.get(file).includes('[^reader-')),
    false,
  );
  await phone.evaluate(() => right.collapse());
  await phone.evaluate(() => {
    const t = document.querySelector('mark').firstChild;
    getSelection().setBaseAndExtent(t, 6, t, 2);
  });
  await phone.waitForSelector(add);
  assert.deepEqual(
    await phone
      .locator('.rpr-tip button')
      .evaluateAll((bs) => bs.map((b) => b.ariaLabel)),
    ['Remove highlight', 'Add footnote', 'Copy with source'],
  );
  await phone.tap(add);
  await phone.fill(editor, 'Phone note');
  await phone.tap(save);
  await phone.waitForSelector(card);
  await page.evaluate(
    (raw) => receive(raw),
    await phone.evaluate(() => notes.get(file)),
  );
  await page.waitForFunction(
    () =>
      document.querySelector('.rpr-sidenote .rpr-label')?.textContent ===
      'Phone note',
  );
  // Removing both from the toolbar leaves the original text in a single write.
  await phone.tap('mark');
  const deleteBox = await phone.locator(removeBoth).boundingBox();
  await phone.tap(removeBoth);
  const confirmBox = await phone.locator(confirm).boundingBox();
  assert.ok(confirmBox.x + confirmBox.width <= 390 && confirmBox.height >= 44);
  assert.ok(confirmBox.x > deleteBox.x + deleteBox.width / 2);
  const beforeDelete = await phone.evaluate(() => changes.length);
  // A repeated tap at the original × must never approve deletion.
  await phone.touchscreen.tap(
    deleteBox.x + deleteBox.width / 2,
    deleteBox.y + deleteBox.height / 2,
  );
  assert.equal(await phone.evaluate(() => changes.length), beforeDelete);
  assert.equal(await phone.locator(confirm).isVisible(), false);
  if (!(await phone.locator(removeBoth).isVisible())) await phone.tap('mark');
  await phone.tap(removeBoth);
  await phone.tap(confirm);
  await phone.waitForSelector(card, { state: 'detached' });
  assert.equal(await phone.evaluate(() => changes.length), beforeDelete + 1);
  assert.ok(
    await phone.evaluate(
      () =>
        notes.get(file).includes('Walking the same') &&
        !notes.get(file).includes('==Walking==') &&
        !notes.get(file).includes('[^reader-'),
    ),
  );
  assert.equal(await phone.locator('mark').count(), 0);
  await phone.evaluate(() => selectWord());
  await phone.waitForSelector(add);
  assert.equal(await phone.locator(removeBoth).count(), 0);
  await page.click(card);
  await page.fill(editor, 'My draft');
  await page.evaluate(() =>
    receive(notes.get(file).replace('Phone note', 'Changed elsewhere')),
  );
  await page.click(save);
  await page.waitForSelector('.rpr-note-error:not(:empty)');
  assert.equal(await page.inputValue(editor), 'My draft');
  assert.equal(
    await page.evaluate(() => notes.get(file).includes('Changed elsewhere')),
    true,
  );
  await page.keyboard.press('Escape');
  await page.evaluate(() =>
    receive(
      notes.get(file).replace('the same', '==the same==[^reader-2]') +
        '\n\n[^reader-2]: More ideas',
    ),
  );
  await page.waitForFunction(
    () => document.querySelectorAll('.rpr-sidenote').length === 2,
  );
  const rects = await page
    .locator(card)
    .evaluateAll((bs) =>
      bs
        .map((b) => b.getBoundingClientRect().toJSON())
        .sort((a, b) => a.y - b.y),
    );
  assert.ok(rects[0].bottom <= rects[1].top);
  await page.evaluate(() => commands.article.callback());
  await page.evaluate(() => {
    const [a, b] = reader.body.querySelectorAll('mark');
    getSelection().setBaseAndExtent(a.firstChild, 0, b.firstChild, 3);
  });
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.rpr-tip').isVisible(), false);
  assert.equal(
    await page.evaluate(() => commands.highlight.checkCallback(true)),
    false,
  );
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.locator('.rpr-quote').nth(1).click({ button: 'right' });
  const editMenu = page.locator('.menu').getByText('Edit footnote');
  assert.equal(await editMenu.getAttribute('data-icon'), 'asterisk');
  await editMenu.click();
  assert.equal(await page.inputValue(editor), 'More ideas');
  await page.keyboard.press('Escape');
  await page.locator('mark').nth(1).click();
  await page.click(removeBoth);
  await page.click(confirm);
  await page.waitForFunction(
    () => document.querySelectorAll('.rpr-annotation').length === 1,
  );
  const remaining = await page.evaluate(() => notes.get(file));
  assert.ok(remaining.includes('==Walking==[^reader-1] the same'));
  assert.ok(remaining.includes('[^reader-1]: Changed elsewhere'));
  assert.ok(!remaining.includes('[^reader-2]'));
  assert.equal(await page.locator('mark').count(), 1);
  await page.evaluate(() =>
    receive(
      notes
        .get(file)
        .replace(
          /^==Walking==.*$/m,
          '==A whole passage that wraps onto several lines in the article. The note should stay beside the first line at larger type sizes.==[^reader-1]',
        )
        .replace('Changed elsewhere', 'First line'),
    ),
  );
  await page.waitForFunction(
    () =>
      document.querySelector('.rpr-sidenote .rpr-label')?.textContent ===
      'First line',
  );
  await page.addStyleTag({
    content:
      '.markdown-preview-view mark{font-size:22px} .rpr .rpr-sidenote{font-size:16px}',
  });
  await page.waitForFunction(
    () => document.querySelector('mark').getClientRects().length > 1,
  );
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await checkAlignment();
  await page.evaluate(() =>
    receive(
      notes.get(file).replace('==[^reader-1]', '==[^reader-1] and source[^1]') +
        '\n\n[^1]: Original reference',
    ),
  );
  await page.waitForSelector('section.footnotes li[value="2"]');
  assert.equal(await page.locator('.footnote-ref:visible').innerText(), '2');
  assert.equal(
    await page.locator('section.footnotes li:visible').innerText(),
    'Original reference',
  );
  await page.evaluate(async () => {
    const raw = notes
      .get(file)
      .replace(' and source[^1]', '')
      .replace('==A whole', 'Earlier[^1]. ==A whole')
      .replaceAll('[^reader-1]', '[^reader-9]');
    await receive(raw);
  });
  await page.waitForFunction(() =>
    ['.rpr-sidenote', '.rpr-annotation'].every(
      (s) =>
        document.querySelector(s + ' sup')?.textContent === '2' &&
        document.querySelector(s + ' button').getAttribute('aria-label') ===
          'Edit footnote 2' &&
        document
          .querySelector(s + ' button')
          .getAttribute('aria-description') === 'First line',
    ),
  );
  assert.equal(
    await page.locator('.footnote-ref:visible').first().innerText(),
    '1',
  );
  // A sync update invalidates an open confirmation.
  await page.click('mark');
  await page.click(removeBoth);
  await page.waitForSelector(confirm);
  await page.evaluate(() =>
    receive(notes.get(file).replace('First line', 'Remote edit')),
  );
  await page.waitForSelector(confirm, { state: 'hidden' });
  await page.waitForFunction(
    () =>
      document.querySelector('.rpr-annotation .rpr-label')?.textContent ===
      'Remote edit',
  );
  // A native reference may mount late or include numbering from an extension.
  await page.evaluate(() => {
    document.querySelector('[data-footref="reader-9"]').textContent = '12';
    reader.passages.invalidate();
  });
  await page.waitForFunction(() =>
    ['.rpr-sidenote', '.rpr-annotation'].every(
      (s) => document.querySelector(s + ' sup')?.textContent === '12',
    ),
  );
  await page.evaluate(() => {
    reader.passages.close();
  });
  assert.equal(await page.locator('.footnote-ref:visible').count(), 2);
  assert.equal(await page.locator('section.footnotes li:visible').count(), 2);
  assert.equal(await page.locator('section.footnotes li[value]').count(), 0);
  await page.evaluate(() => plugin.open('note', next));
  await page.waitForSelector(card, { state: 'detached' });
  for (const p of [page, phone])
    assert.deepEqual(await p.evaluate(() => errors), []);
  console.log(
    'Footnotes passed creation, cancellation, margin layout, sidebar editing, touch, handoff, deletion, conflicts and cleanup.',
  );
} finally {
  await browser.close();
}
