export async function setup(page) {
  await page.setContent(
    '<meta name="viewport" content="width=device-width, initial-scale=1"><body class="theme-light minimal-light"><div class="view-content"></div></body>',
  );
  await page.addStyleTag({
    content:
      '*{box-sizing:border-box}body{display:flex;margin:0;--font-interface:-apple-system,sans-serif;--font-text:-apple-system,sans-serif;--font-text-size:15px;--text-highlight-bg:#ffdc80;--line-height-normal:1.55}.view-content{height:100vh!important}button{border:none}.view-content.rpr-list{flex:0 0 310px;background:#fafafa}.view-content[hidden]{display:none!important}.view-content:not(.rpr-list){min-width:0;flex:1}.markdown-preview-view{height:100vh;overflow:auto;line-height:var(--line-height-normal);font:var(--font-text-size)/var(--line-height-normal) var(--font-text)}.inline-title{font-size:25px;font-weight:600}.markdown-preview-sizer{max-width:var(--reader-line-width,540px);margin:auto;padding:35px 0 90px}.markdown-preview-view mark{background:var(--text-highlight-bg)}@media(max-width:500px){.rpr-list{position:fixed!important;right:0;z-index:5;max-width:90%;background:white!important}}',
  });
  if (process.env.READER_CSS)
    await page.addStyleTag({ path: process.env.READER_CSS });
  await page.addStyleTag({ path: 'styles.css' });
  await page.addScriptTag({ path: 'tests/host.js' });
  await page.addScriptTag({ path: 'dist/rock-paper-reader/main.js' });
  await page.evaluate(() => start());
}
