import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const source = stripTypeScriptTypes(
  await readFile('src/scripts/cookie-consent.ts', 'utf8'),
).replace('export function', 'function');
function setup({
  stored = null,
  hostname = 'www.biharybalassa.hu',
  blocked = false,
  localPreview = false,
} = {}) {
  const elements = Object.fromEntries(
    ['banner', 'settings', 'accept', 'reject'].map((name) => [
      name,
      {
        hidden: true,
        focus(options) {
          this.focusOptions = options;
        },
        addEventListener(event, fn) {
          this.click = fn;
        },
      },
    ]),
  );
  const scripts = [];
  const win = {};
  let saved = stored;
  let reloads = 0;
  const context = {
    window: win,
    location: {
      hostname,
      reload() {
        reloads++;
      },
    },
    localStorage: {
      getItem() {
        if (blocked) throw Error();
        return saved;
      },
      setItem(key, value) {
        if (blocked) throw Error();
        saved = value;
      },
    },
    document: {
      cookie: '_ga=old',
      createElement() {
        return {};
      },
      head: {
        append(script) {
          scripts.push(script);
        },
      },
    },
    root: {
      dataset: {
        measurementId: 'G-15ZTQ8YTFK',
        localPreview: String(localPreview),
      },
      querySelector(selector) {
        return elements[selector.match(/cookie-(\w+)/)[1]];
      },
    },
  };
  runInNewContext(`${source}\ninitConsent(root);`, context);
  return {
    elements,
    scripts,
    win,
    saved: () => JSON.parse(saved),
    reloads: () => reloads,
  };
}
test('no tracking before consent, decline persists, later acceptance loads once', () => {
  const s = setup();
  assert.equal(s.scripts.length, 0);
  assert.equal(s.elements.banner.hidden, false);
  s.elements.reject.click();
  assert.equal(s.scripts.length, 0);
  assert.equal(s.saved().accepted, false);
  assert.equal(s.elements.settings.focusOptions, undefined);
  s.elements.settings.click();
  assert.equal(s.elements.banner.hidden, false);
  s.elements.accept.click();
  s.elements.accept.click();
  assert.equal(s.scripts.length, 1);
  assert.equal(s.elements.settings.focusOptions, undefined);
  assert.match(s.scripts[0].src, /G-15ZTQ8YTFK/);
  assert.equal(s.win['ga-disable-G-15ZTQ8YTFK'], false);
  s.elements.reject.click();
  assert.equal(s.win['ga-disable-G-15ZTQ8YTFK'], true);
  assert.equal(s.reloads(), 1);
});
test('saved choices, expiry, blocked storage and preview host', () => {
  for (const accepted of [true, false]) {
    const s = setup({
      stored: JSON.stringify({ accepted, expires: Date.now() + 100000 }),
    });
    assert.equal(s.scripts.length, accepted ? 1 : 0);
    assert.equal(s.elements.banner.hidden, true);
  }
  for (const stored of [
    'broken',
    JSON.stringify({ accepted: true, expires: 1 }),
  ]) {
    const s = setup({ stored });
    assert.equal(s.scripts.length, 0);
    assert.equal(s.elements.banner.hidden, false);
  }
  const blocked = setup({ blocked: true });
  blocked.elements.reject.click();
  assert.equal(blocked.scripts.length, 0);
  const preview = setup({ hostname: 'example.web.app' });
  assert.equal(preview.scripts.length, 0);
  assert.equal(preview.elements.settings.hidden, false);
  preview.elements.accept.click();
  assert.equal(preview.scripts.length, 0);
});

test('local preview shows consent controls without loading analytics after acceptance', () => {
  for (const hostname of ['127.0.0.1', 'localhost', '[::1]']) {
    const s = setup({ hostname, localPreview: true });
    assert.equal(s.elements.banner.hidden, false);
    s.elements.accept.click();
    assert.equal(s.elements.banner.hidden, true);
    assert.equal(s.saved().accepted, true);
    assert.equal(s.scripts.length, 0);
    s.elements.settings.click();
    assert.equal(s.elements.banner.hidden, false);
  }
  const preview = setup({ hostname: 'example.web.app', localPreview: true });
  assert.equal(preview.elements.settings.hidden, false);
  preview.elements.accept.click();
  assert.equal(preview.scripts.length, 0);
});

test('Firebase live hosts show consent controls without sending analytics', () => {
  for (const hostname of [
    'biharybalassa-99e15.web.app',
    'biharybalassa-99e15.firebaseapp.com',
  ]) {
    const s = setup({ hostname });
    assert.equal(s.elements.banner.hidden, false);
    assert.equal(s.elements.settings.hidden, false);
    s.elements.accept.click();
    assert.equal(s.elements.banner.hidden, true);
    assert.equal(s.scripts.length, 0);
    s.elements.settings.click();
    assert.equal(s.elements.banner.hidden, false);
  }
});

test('both apex and www domains load analytics only after acceptance', () => {
  for (const hostname of ['biharybalassa.hu', 'www.biharybalassa.hu']) {
    const s = setup({ hostname });
    assert.equal(s.scripts.length, 0);
    assert.equal(s.elements.banner.hidden, false);
    s.elements.accept.click();
    assert.equal(s.scripts.length, 1);
    assert.equal(s.saved().accepted, true);
  }
});
