const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const script = readFileSync(join(__dirname, '../src/main/webapp/scripts/cat-details.js'), 'utf8');

async function loadDetails({ isAdmin = true, confirm = () => true, deleteResponse } = {}) {
  let click;
  const catInfo = { addEventListener: (type, listener) => { click = listener; } };
  const requests = [];
  const messages = [];
  const window = {
    location: { search: '?id=cat-1', href: 'http://localhost/cat-details.jsp?id=cat-1' },
    confirm,
    alert: (message) => messages.push(message),
  };

  runInNewContext(script, {
    document: {
      addEventListener: (type, listener) => listener(),
      getElementById: (id) => id === 'cat-info' ? catInfo : { appendChild() {} },
      createElement: () => ({}),
    },
    window,
    fetch: async (url, options) => {
      if (url === 'get-cat.jsp?id=cat-1') return { json: async () => ({ id: 'cat-1' }) };
      requests.push({ url, options });
      return deleteResponse || { ok: true, json: async () => ({ success: true }) };
    },
    currentUserId: '', isAdmin, URL, URLSearchParams, console,
  });
  await new Promise(setImmediate);

  const button = { disabled: false };
  return {
    html: catInfo.innerHTML, window, requests, messages, button,
    clickDelete: () => click({ target: { closest: (selector) => selector === '.delete-button' ? button : null } }),
  };
}

test('only admins see the trash button and can trigger its handler', async () => {
  const admin = await loadDetails();
  assert.match(admin.html, /class='delete-button'.*fa-trash.*Delete/);

  const user = await loadDetails({ isAdmin: false, confirm: () => assert.fail('Unexpected confirmation') });
  assert.doesNotMatch(user.html, /class='delete-button'/);
  assert.doesNotMatch(user.html, /class='approval-status/);
  await user.clickDelete();
  assert.equal(user.requests.length, 0);
});

test('canceling the confirmation leaves the cat post alone', async () => {
  const details = await loadDetails({ confirm: (message) => {
    assert.match(message, /Are you sure.*delete/);
    return false;
  } });
  await details.clickDelete();
  assert.equal(details.requests.length, 0);
  assert.equal(details.button.disabled, false);
});

test('confirming submits one deletion and returns to dashboard posts', async () => {
  const details = await loadDetails();
  await Promise.all([details.clickDelete(), details.clickDelete()]);
  assert.equal(details.requests.length, 1);
  const { url, options } = details.requests[0];
  assert.equal(url, 'delete-cat.jsp');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['X-Requested-With'], 'XMLHttpRequest');
  assert.equal(options.body.get('id'), 'cat-1');
  assert.equal(details.window.location.href, 'dashboard.jsp#posts');
});

test('a failed deletion displays the error and lets the admin retry', async () => {
  const details = await loadDetails({
    deleteResponse: { ok: false, json: async () => ({ success: false, message: 'Cat post not found.' }) },
  });
  await details.clickDelete();
  assert.deepEqual(details.messages, ['Cat post not found.']);
  assert.equal(details.button.disabled, false);
  assert.match(details.window.location.href, /cat-details\.jsp/);
});
