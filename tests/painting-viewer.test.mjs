import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(
  await readFile('src/scripts/painting-viewer.ts', 'utf8'),
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
    },
  },
).outputText;

// A minimal DOM and deterministic clock let us exercise the real browser controller.
function fixture({ reduced = false, visible = true } = {}) {
  let now = 0,
    sequence = 0,
    observer,
    Viewer;
  const timers = new Map();
  class Element extends EventTarget {
    attrs = new Map();
    dataset = {};
    style = {};
    hidden = false;
    setAttribute(name, value) {
      this.attrs.set(name, value);
    }
    removeAttribute(name) {
      this.attrs.delete(name);
    }
    toggleAttribute(name, present) {
      present ? this.setAttribute(name, '') : this.removeAttribute(name);
    }
  }
  class Image extends Element {
    src = '';
    alt = '';
    onload = null;
    onerror = null;
    async decode() {}
  }
  const images = [new Image(), new Image()];
  images[0].src = '/one.webp';
  images[0].alt = 'One';
  images[0].setAttribute('data-active', '');
  const button = new Element();
  button.dataset = { pauseLabel: 'Pause', playLabel: 'Play' };
  const motion = new EventTarget();
  motion.matches = reduced;
  const document = new EventTarget();
  document.hidden = false;
  class HTMLElement extends Element {
    isConnected = true;
    dataset = {
      start: '0',
      slides: JSON.stringify([
        {
          src: '/one.webp',
          alt: 'One',
          width: 100,
          height: 100,
          position: '50% 50%',
        },
        {
          src: '/two.webp',
          alt: 'Two',
          width: 100,
          height: 100,
          position: '50% 50%',
        },
        {
          src: '/three.webp',
          alt: 'Three',
          width: 100,
          height: 100,
          position: '50% 50%',
        },
      ]),
    };
    querySelectorAll() {
      return images;
    }
    querySelector() {
      return button;
    }
  }
  vm.runInNewContext(source, {
    HTMLElement,
    document,
    AbortController,
    matchMedia: () => motion,
    IntersectionObserver: class {
      constructor(callback) {
        observer = callback;
      }
      observe() {}
      disconnect() {
        observer = undefined;
      }
    },
    customElements: {
      get() {},
      define(_name, constructor) {
        Viewer = constructor;
      },
    },
    setTimeout(callback, delay) {
      const id = ++sequence;
      timers.set(id, { due: now + delay, callback });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });
  const viewer = new Viewer();
  viewer.connectedCallback();
  observer([{ isIntersecting: visible }]);
  return {
    viewer,
    images,
    button,
    motion,
    document,
    tick(ms) {
      const until = now + ms;
      for (;;) {
        const next = [...timers]
          .filter(([, item]) => item.due <= until)
          .sort((a, b) => a[1].due - b[1].due)[0];
        if (!next) break;
        now = next[1].due;
        timers.delete(next[0]);
        next[1].callback();
      }
      now = until;
    },
    visible(value) {
      observer([{ isIntersecting: value }]);
    },
  };
}

test('paintings load only after the visible dwell and crossfade above the current image', async () => {
  const f = fixture({ visible: false });
  f.tick(60000);
  assert.equal(f.images[1].src, '');
  f.visible(true);
  f.tick(5000);
  f.visible(false);
  f.tick(60000);
  assert.equal(f.images[1].src, '');
  f.visible(true);
  f.tick(11999);
  assert.equal(f.images[1].src, '');
  f.tick(1);
  assert.equal(f.images[1].src, '/two.webp');
  assert.ok(f.images[0].attrs.has('data-active'));
  await f.images[1].onload();
  assert.ok(f.images[1].attrs.has('data-entering'));
  assert.ok(
    f.images[0].attrs.has('data-active'),
    'No blank frame during the fade',
  );
  f.tick(1800);
  assert.ok(f.images[1].attrs.has('data-active'));
  assert.equal(f.images[1].alt, 'Two');
  assert.equal(f.images[0].alt, '');
});

test('pause, reduced motion and hidden tabs stop automatic rotation', () => {
  const f = fixture();
  f.button.dispatchEvent(new Event('click'));
  f.tick(60000);
  assert.equal(f.images[1].src, '');
  assert.equal(f.button.attrs.get('aria-label'), 'Play');
  f.button.dispatchEvent(new Event('click'));
  f.document.hidden = true;
  f.document.dispatchEvent(new Event('visibilitychange'));
  f.tick(60000);
  assert.equal(f.images[1].src, '');
  f.document.hidden = false;
  f.document.dispatchEvent(new Event('visibilitychange'));
  f.motion.matches = true;
  f.motion.dispatchEvent(new Event('change'));
  f.tick(60000);
  assert.equal(f.images[1].src, '');
  assert.equal(f.button.hidden, true);
  const reduced = fixture({ reduced: true });
  reduced.tick(60000);
  assert.equal(reduced.images[1].src, '');
  assert.equal(reduced.button.hidden, true);
});

test('pausing during image loading leaves the current painting in place', async () => {
  const f = fixture();
  f.tick(12000);
  f.button.dispatchEvent(new Event('click'));
  await f.images[1].onload();
  f.tick(60000);
  assert.ok(f.images[0].attrs.has('data-active'));
  assert.ok(!f.images[1].attrs.has('data-entering'));
});

test('a failed image is skipped without blanking the current painting', () => {
  const f = fixture();
  f.tick(12000);
  f.images[1].onerror();
  assert.ok(f.images[0].attrs.has('data-active'));
  f.tick(12000);
  assert.equal(f.images[1].src, '/three.webp');
});

test('disconnecting a frame cancels its pending rotation', () => {
  const f = fixture();
  f.viewer.isConnected = false;
  f.viewer.disconnectedCallback();
  f.tick(60000);
  assert.equal(f.images[1].src, '');
});
