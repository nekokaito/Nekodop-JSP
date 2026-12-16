const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

for (const { viewport, width } of [{ viewport: '500,800', width: 320 }, { viewport: '1280,800', width: 768 }]) {
  test(`profile tabs fit in one row and show the active state at ${viewport}`, () => {
    const webapp = resolve(__dirname, '../src/main/webapp');
    const page = readFileSync(join(webapp, 'profile.jsp'), 'utf8');
    const tabs = page.match(/<ul class="profile-links">[\s\S]*?<\/ul>/)[0];
    const directory = mkdtempSync(join(tmpdir(), 'nekodop-profile-tabs-'));
    try {
      const file = join(directory, 'profile.html');
      writeFileSync(file, `<!doctype html><base href="${pathToFileURL(webapp + '/').href}">
        <link rel="stylesheet" href="styles/global.css"><link rel="stylesheet" href="styles/profile.css">
        <main style="width: min(${width}px, 100%)">${tabs}</main><output></output>
        <script>
          const boxes = Array.from(document.querySelectorAll('.profile-links li'), tab => tab.getBoundingClientRect());
          const [active, inactive] = Array.from(document.querySelectorAll('.profile-links li'), tab => getComputedStyle(tab).backgroundColor);
          document.querySelector('output').textContent = active === 'rgb(222, 211, 248)' && inactive === 'rgb(248, 242, 254)' &&
            boxes.length === 4 && boxes.every((box, index) =>
            box.height >= 48 && box.top === boxes[0].top && box.right <= ${width} &&
            (index === 0 || box.left > boxes[index - 1].right)) ? 'PASS' : 'FAIL';
        </script>`);
      const result = spawnSync(process.env.CHROMIUM_PATH || 'chromium', [
        '--headless', '--disable-gpu', '--dump-dom', `--window-size=${viewport}`,
        `--user-data-dir=${join(directory, 'browser')}`, pathToFileURL(file).href,
      ], { encoding: 'utf8', timeout: 15000 });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /<output>PASS<\/output>/);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}
