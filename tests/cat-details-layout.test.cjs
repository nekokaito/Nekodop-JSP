const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');

const webapp = resolve(__dirname, '../src/main/webapp');
const page = readFileSync(join(webapp, 'cat-details.jsp'), 'utf8')
  .replace('<%= isAdmin %>', 'true')
  .replace(/<%[\s\S]*?%>/g, '')
  .replace(/^\s*<(?:link|script) [^\n]*https:\/\/[^\n]*$/gm, '');

for (const { viewport, mobile, hasVideo, longDescription = false, status = '0', statusLabel = 'Pending' } of [
  { viewport: '1920,1080', mobile: false, hasVideo: true },
  { viewport: '1920,1080', mobile: false, hasVideo: false, status: '1', statusLabel: 'Accepted' },
  { viewport: '1920,1080', mobile: false, hasVideo: false, longDescription: true, status: '2', statusLabel: 'Rejected' },
  { viewport: '500,800', mobile: true, hasVideo: true },
  { viewport: '500,800', mobile: true, hasVideo: false },
]) {
  test(`cat details layout at ${viewport} with ${longDescription ? 'a long description' : hasVideo ? 'video' : 'a photo only'}`, () => {
    const directory = mkdtempSync(join(tmpdir(), 'nekodop-details-layout-'));
    try {
      const file = join(directory, 'details.html');
      writeFileSync(file, page
        .replace('<head>', `<head><base href="${pathToFileURL(webapp + '/').href}">`)
        .replace('</body>', `<output id="result" hidden></output>
          <script>
            window.fetch = async () => ({ json: async () => ({
              id: 'cat-1', name: 'Mochi', image: 'images/white-fatty-cat.jpg',
              status: ${JSON.stringify(status)},
              description: ${longDescription} ? 'Mochi loves to sit by the window. '.repeat(450) : '',
              video: ${JSON.stringify(hasVideo ? 'test-video.mp4' : '')}
            }) });

            window.addEventListener('load', () => setTimeout(() => {
              const result = document.getElementById('result');
              const find = (selector) => document.querySelector(selector);
              const box = (selector) => find(selector).getBoundingClientRect();
              const check = (ok, message) => { if (!ok) throw new Error(message); };

              try {
                if (${mobile}) {
                  const menu = find('.nav-links');
                  const hamburger = find('.hamburger');
                  check(getComputedStyle(menu).visibility === 'hidden', 'Closed menu should hide its links');
                  hamburger.click();
                  check(getComputedStyle(menu).visibility === 'visible', 'Open menu should show its links');
                  hamburger.click();
                }

                for (const [selector, label] of [
                  ['.whatsapp-button', 'Chat on WhatsApp'], ['.email-button', 'Send an Email']
                ]) {
                  const button = find(selector);
                  const labelDisplay = getComputedStyle(button.querySelector('.contact-button-label')).display;
                  check((labelDisplay === 'none') === ${mobile}, 'Contact text should only be hidden on mobile');
                  check(button.getAttribute('aria-label') === label, 'Contact link should have an accessible name');
                  check(button.querySelector('i').getAttribute('aria-hidden') === 'true', 'Contact link should have a decorative icon');
                  check(box(selector).height >= 44 && box(selector).width >= 44, 'Contact link should have a large tap target');
                }

                const card = box('.cat-content');
                const cardPadding = parseFloat(getComputedStyle(find('.cat-content')).paddingTop);
                const badge = box('.approval-status');
                check(find('.approval-status').textContent === ${JSON.stringify(statusLabel)}, 'Show only the status result');
                check(!find('.approval-controls').textContent.includes('Post status'), 'Omit the old status label');
                check(Math.abs(badge.top - card.top - cardPadding) < 1 &&
                  Math.abs(card.right - badge.right - cardPadding) < 1, 'Status should sit at the top right of the card');
                check(badge.bottom <= box('.pet-name').top, 'Status should not overlap the heading');

                const panel = box('.cat-details');
                const rightGutter = document.documentElement.clientWidth - panel.right;
                check(Math.abs(panel.left - rightGutter) < 1, 'Cat details panel should be centered');
                check(${mobile ? 'panel.left <= 16' : 'panel.left >= 90 && panel.width === 1680'},
                  'Panel should have responsive side margins');
                if (!${mobile}) {
                  check(card.width >= 1360 && card.height - box('.cat-image').height >= 64,
                    'Desktop card should have more space around the media and details');
                  if (${longDescription}) {
                    check(card.bottom > innerHeight, 'Long listings should grow and keep the details visible');
                  } else {
                    check(Math.abs(innerHeight - panel.bottom - 20) < 1, 'Short listings should fill the first screen');
                    check(panel.bottom - card.bottom <= 29, 'The inner card should fill the panel');
                  }
                }
                const frame = box('#preview-container');
                check(Math.abs(frame.width - frame.height) < 1, 'Frame should be square');
                check(frame.width >= 200 && frame.width <= 480, 'Frame should fit the viewport');
                check(frame.right <= document.documentElement.clientWidth, 'Media should fit the page width');
                check(box('.cat-info-content').${mobile ? 'top >= frame.bottom' : 'left >= frame.right'},
                  'Details should follow the responsive layout');
                check(box('footer').top >= innerHeight - 1, 'Footer should start below the first screen');
                check(box('footer').top >= box('.cat-content').bottom, 'Footer should follow all details');

                const checkPreview = (selector) => {
                  const preview = box(selector);
                  check(preview.x === frame.x && preview.y === frame.y &&
                    preview.width === frame.width && preview.height === frame.height,
                    'Photo and video should occupy the same frame');
                  check(getComputedStyle(find(selector)).objectFit === 'contain', 'Media should fit without cropping');
                };
                checkPreview('#main-preview-image');

                if (${hasVideo}) {
                  find('#show-video').click();
                  check(box('#main-preview-image').width === 0, 'Photo should hide when video is selected');
                  checkPreview('#main-preview-video');
                  find('#show-image').click();
                  check(box('#main-preview-video').width === 0, 'Video should hide when photo is selected');
                  checkPreview('#main-preview-image');
                }

                window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
                check(box('footer').top < innerHeight, 'Footer should be visible after scrolling');
                result.textContent = 'PASS';
              } catch (error) {
                result.textContent = error.message;
              }
            }, 2100));
          </script></body>`));

      const browser = spawnSync(process.env.CHROMIUM_PATH || 'chromium', [
        '--headless', '--disable-gpu', '--no-first-run', '--dump-dom', '--virtual-time-budget=3500',
        `--window-size=${viewport}`, `--user-data-dir=${join(directory, 'browser')}`,
        `${pathToFileURL(file).href}?id=cat-1`,
      ], { encoding: 'utf8', timeout: 15000 });

      assert.ifError(browser.error);
      assert.equal(browser.status, 0, browser.stderr);
      assert.equal(browser.stdout.match(/<output id="result" hidden="">([^<]*)<\/output>/)?.[1], 'PASS');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}
