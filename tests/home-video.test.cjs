const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { test } = require('node:test');

const webapp = resolve(__dirname, '../src/main/webapp');
const page = readFileSync(join(webapp, 'index.jsp'), 'utf8');

test('Watch Video uses one player and defers loading until the user opens it', () => {
  assert.equal([...page.matchAll(/id="custom-video-modal"/g)].length, 1);
  const players = [...page.matchAll(/<video\b([^>]*\bid="custom-video-player"[^>]*)>([\s\S]*?)<\/video>/g)];
  assert.equal(players.length, 1);
  const [, attributes, body] = players[0];
  assert.match(attributes, /\bpreload="none"/);
  assert.match(attributes, /\bplaysinline\b/);
  assert.doesNotMatch(attributes, /\bsrc=/);

  const sources = [...body.matchAll(/<source src="([^"]+)" type="video\/mp4"/g)].map((match) => match[1]);
  assert.equal(sources.length, 2);
  assert.match(sources[0], /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/c_limit,w_960,q_auto:good,vc_h264\//);
  assert.equal(sources[1], '${pageContext.request.contextPath}/feature/feature.mp4');
  assert.ok(existsSync(join(webapp, 'feature/feature.mp4')));
});
