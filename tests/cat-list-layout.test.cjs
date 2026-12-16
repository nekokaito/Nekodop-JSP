const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');

const webapp = resolve(__dirname, '../src/main/webapp');
const index = readFileSync(join(webapp, 'index.jsp'), 'utf8');
const dashboard = readFileSync(join(webapp, 'dashboard.jsp'), 'utf8');
const sections = {
  explore: index.split('<!-- Explore Section -->')[1].split('<!-- Support Section -->')[0],
  posts: dashboard.split('<!-- Posts Section -->')[1].split(/\n      <\/div>\s*<\/main>/)[0],
  users: dashboard.split('<!-- Users Section -->')[1].split('<!-- Adopted Cats Section -->')[0],
  'adopted-cats': dashboard.split('<!-- Adopted Cats Section -->')[1].split('<!-- Posts Section -->')[0],
};
const viewports = ['1920,1080', '500,800'];
const cases = Object.keys(sections).flatMap((section) => viewports.map((viewport) => [section, viewport]));

for (const [section, viewport] of cases) {
  test(`${section} layout at ${viewport}`, () => {
    const isPosts = section === 'posts';
    const isTable = section === 'users' || section === 'adopted-cats';
    const directory = mkdtempSync(join(tmpdir(), 'nekodop-cat-list-'));
    const page = join(directory, `${section}.html`);
    try {
      writeFileSync(page, `<!doctype html>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <base href="${pathToFileURL(webapp + '/').href}">
        ${['global', 'dashboard', 'navbar', 'profile', 'feature', 'card', 'footer', 'table'].map(
          (name) => `<link rel="stylesheet" href="styles/${name}.css">`
        ).join('')}
        <main id="main-content">
          <nav class="navbar" style="height: 100px">Nekodop</nav>
          <div id="app" class="container">${sections[section]}</div>
        </main>
        <footer>Footer<output id="result"></output></footer>
        <div hidden>
          ${!isTable ? ['currentTime', 'currentDate', 'user-list', 'total-users', 'approved-count', 'pending-count',
            'rejected-count', 'adopted-count'].map((id) => `<span id="${id}"></span>`).join('') : ''}
        </div>
        <script>
          const cat = { id: 1, name: 'Mochi', age: '2 years', breed: 'Deshi',
                        gender: 'female', image: 'images/No_Cats.png', status: '1' };
          let dashboardCats = [cat];
          window.fetch = async (url) => ({
            json: async () => {
              if (url === 'get-users.jsp') return [];
              if (url === 'get-cats.jsp') return dashboardCats;
              return url.endsWith('breed=Deshi') ? Array(24).fill(cat) : [cat];
            },
          });
        </script>
        ${isTable ? '' : `<script src="scripts/${isPosts ? 'dashboard' : 'explore'}.js"></script>`}
        <script>
          window.addEventListener('load', async () => {
            const box = (selector) => document.querySelector(selector).getBoundingClientRect();
            const check = (condition, message) => { if (!condition) throw new Error(message); };
            const result = document.querySelector('#result');
            try {
              window.scrollTo({ top: 0, behavior: 'instant' });
              const table = document.querySelector('#app tbody');
              if (table) table.rows[0].cells[0].textContent = 'Sample record';
              const appBottom = box('#app').bottom;
              const appMargin = parseFloat(getComputedStyle(document.querySelector('#app')).marginBottom);
              check(Math.abs(box('footer').top - Math.max(window.innerHeight, appBottom + appMargin)) < 1,
                    'Footer should follow one screen or the end of the results, whichever is lower');

              if (table) {
                document.querySelector('footer').scrollIntoView({ behavior: 'instant' });
                check(box('footer').bottom <= window.innerHeight, 'Footer should be reachable by scrolling');
                for (let row = 0; row < 60; row++) {
                  table.insertRow().insertCell().textContent = 'Sample record';
                }
                check(box('footer').top >= box('#app table').bottom, 'Footer should follow the full table');
                result.textContent = 'PASS';
                return;
              }

              check(box('.cat-card-link').height > 0, 'The single cat should be visible');
              const filter = document.querySelector('${isPosts ? '#filter' : '#age-filter'}');
              filter.value = '${isPosts ? 'pending' : 'kitten'}';
              filter.dispatchEvent(new Event('change'));
              const empty = box('.no-cats');
              const filters = box('${isPosts ? '.posts-tools' : '.filter-section'}');
              check(empty.top >= filters.bottom && empty.top - filters.bottom <= 80,
                    'Empty state should sit close below the filters');
              check(Math.abs((empty.left + empty.width / 2) - (filters.left + filters.width / 2)) < 1,
                    'Empty state should be centered horizontally');
              check(box('footer').top >= window.innerHeight, 'Footer should stay below empty results');

              filter.value = 'all';
              filter.dispatchEvent(new Event('change'));
              check(box('.cat-card-link').height > 0, 'Clearing the filter should restore the card');
              document.querySelector('footer').scrollIntoView({ behavior: 'instant' });
              check(box('footer').bottom <= window.innerHeight, 'Footer should be reachable by scrolling');

              ${isPosts ? `dashboardCats = Array(24).fill(cat);
              document.querySelector('#refresh-posts').click();` : `const breed = document.querySelector('#breed-filter');
              breed.value = 'Deshi';
              breed.dispatchEvent(new Event('change'));`}
              await new Promise((resolve) => setTimeout(resolve, 0));
              check(document.querySelectorAll('.cat-card-link').length === 24, 'All cats should render');
              check(box('footer').top >= box('${isPosts ? '#post-container' : '#cat-container'}').bottom,
                    'Footer should follow the full list');
              result.textContent = 'PASS';
            } catch (error) {
              result.textContent = error.message;
            }
          });
        </script>`);

      const browser = spawnSync(process.env.CHROMIUM_PATH || 'chromium', [
        '--headless', '--disable-gpu', '--no-first-run', '--dump-dom',
        `--window-size=${viewport}`, `--user-data-dir=${join(directory, 'browser')}`,
        `${pathToFileURL(page).href}#${section}`,
      ], { encoding: 'utf8', timeout: 15000 });

      assert.ifError(browser.error);
      assert.equal(browser.status, 0, browser.stderr);
      assert.equal(browser.stdout.match(/<output id="result">([^<]*)<\/output>/)?.[1], 'PASS');
    } finally {
      rmSync(directory, { recursive: true });
    }
  });
}
