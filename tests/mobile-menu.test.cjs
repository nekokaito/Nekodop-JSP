const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const webapp = join(__dirname, '../src/main/webapp');

test('the mobile profile photo is separate from the Profile link', () => {
  const fragment = readFileSync(join(webapp, 'WEB-INF/mobile-account-links.jspf'), 'utf8');
  assert.match(fragment, /class="mobile-account-link mobile-account-photo">\s*<img[^\n]+\n\s*<\/li>/);
  assert.match(fragment, /<a href="profile.jsp">Profile<\/a>/);
});

test('all hamburger menus include the shared account links and load the menu script', () => {
  for (const name of ['index.jsp', 'cat-details.jsp', 'profile.jsp', 'dashboard.jsp']) {
    const page = readFileSync(join(webapp, name), 'utf8');
    const menu = page.match(/<ul id="site-nav-links" class="nav-links">([\s\S]*?)<\/ul>/);
    assert.ok(menu?.[1].includes('<%@ include file="/WEB-INF/mobile-account-links.jspf" %>'), name);
    assert.match(page, /aria-controls="site-nav-links" aria-expanded="false"/, name);
    assert.match(page, /<script src="scripts\/reponsive\.js\?v=2"><\/script>/, name);
  }
});

test('the hamburger keeps its expanded state in sync when opening and closing', () => {
  function element() {
    const classes = new Set();
    const handlers = {};
    return {
      classList: {
        contains: (name) => classes.has(name),
        toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
      },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      trigger: (name, event) => handlers[name](event),
    };
  }

  const hamburger = element();
  const links = element();
  const profile = element();
  const document = element();
  const attributes = { 'aria-controls': 'site-nav-links', 'aria-expanded': 'false' };
  let focused = false;
  hamburger.getAttribute = (name) => attributes[name];
  hamburger.setAttribute = (name, value) => { attributes[name] = value; };
  hamburger.focus = () => { focused = true; };
  links.querySelectorAll = () => [profile];
  document.querySelector = () => hamburger;
  document.getElementById = (id) => id === 'site-nav-links' ? links : null;
  runInNewContext(readFileSync(join(webapp, 'scripts/reponsive.js'), 'utf8'), { document });

  function checkMenu(open) {
    assert.equal(attributes['aria-expanded'], String(open));
    assert.equal(hamburger.classList.contains('active'), open);
    assert.equal(links.classList.contains('active'), open);
  }

  checkMenu(false);
  hamburger.trigger('click');
  checkMenu(true);
  profile.trigger('click');
  checkMenu(false);
  hamburger.trigger('click');
  document.trigger('keydown', { key: 'Escape' });
  checkMenu(false);
  assert.equal(focused, true);
});
