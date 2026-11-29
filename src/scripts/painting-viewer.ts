type Painting = {
  src: string;
  alt: string;
  width: number;
  height: number;
  position: string;
};

class PaintingViewer extends HTMLElement {
  private slides: Painting[] = [];
  private index = 0;
  private active!: HTMLImageElement;
  private buffer!: HTMLImageElement;
  private button!: HTMLButtonElement;
  private observer?: IntersectionObserver;
  private motion = matchMedia('(prefers-reduced-motion: reduce)');
  private abort?: AbortController;
  private timer?: ReturnType<typeof setTimeout>;
  private transition?: ReturnType<typeof setTimeout>;
  private visible = false;
  private paused = false;
  private busy = false;

  connectedCallback() {
    const images = this.querySelectorAll<HTMLImageElement>('.painting-slide');
    this.button = this.querySelector<HTMLButtonElement>('.painting-toggle')!;
    if (images.length !== 2 || !this.button) return;
    this.slides = JSON.parse(this.dataset.slides || '[]');
    if (this.slides.length < 2) return;
    this.index = Number(this.dataset.start || 0);
    [this.active, this.buffer] = [images[0], images[1]];
    this.abort = new AbortController();
    const { signal } = this.abort;
    this.button.addEventListener(
      'click',
      () => {
        this.paused = !this.paused;
        this.update();
      },
      { signal },
    );
    document.addEventListener('visibilitychange', () => this.update(), {
      signal,
    });
    this.motion.addEventListener('change', () => this.update(), { signal });
    this.observer = new IntersectionObserver(
      ([entry]) => {
        this.visible = entry.isIntersecting;
        this.update();
      },
      { threshold: 0.1 },
    );
    this.observer.observe(this);
    this.update();
  }

  disconnectedCallback() {
    this.abort?.abort();
    this.observer?.disconnect();
    clearTimeout(this.timer);
    clearTimeout(this.transition);
    this.buffer.onload = null;
    this.buffer.onerror = null;
  }

  private canRotate() {
    return (
      this.isConnected &&
      this.visible &&
      !this.paused &&
      !document.hidden &&
      !this.motion.matches &&
      this.slides.length > 1
    );
  }

  private update() {
    clearTimeout(this.timer);
    this.button.hidden = this.motion.matches || this.slides.length < 2;
    const label = this.paused
      ? this.button.dataset.playLabel!
      : this.button.dataset.pauseLabel!;
    this.button.setAttribute('aria-label', label);
    this.button.title = label;
    this.toggleAttribute('data-paused', this.paused);
    if (this.canRotate() && !this.busy) {
      // A long dwell and slight staggering keep nearby frames from changing together.
      this.timer = setTimeout(
        () => this.advance(),
        12000 + Number(this.dataset.start) * 500,
      );
    }
  }

  private advance() {
    if (!this.canRotate() || this.busy) return;
    this.busy = true;
    const nextIndex = (this.index + 1) % this.slides.length;
    const next = this.slides[nextIndex];
    const incoming = this.buffer;
    incoming.width = next.width;
    incoming.height = next.height;
    incoming.style.objectPosition = next.position;
    incoming.onload = async () => {
      incoming.onload = incoming.onerror = null;
      try {
        await incoming.decode();
      } catch {
        /* Already loaded; decoding can be unavailable. */
      }
      if (!this.canRotate()) {
        this.busy = false;
        this.update();
        return;
      }
      // Fade above the opaque current image, avoiding a flash of the frame background.
      incoming.setAttribute('data-entering', '');
      this.transition = setTimeout(() => {
        const outgoing = this.active;
        incoming.alt = next.alt;
        incoming.removeAttribute('aria-hidden');
        incoming.setAttribute('data-active', '');
        incoming.removeAttribute('data-entering');
        outgoing.removeAttribute('data-active');
        outgoing.alt = '';
        outgoing.setAttribute('aria-hidden', 'true');
        this.active = incoming;
        this.buffer = outgoing;
        this.index = nextIndex;
        this.busy = false;
        this.update();
      }, 1800);
    };
    incoming.onerror = () => {
      incoming.onload = incoming.onerror = null;
      // Keep the current painting visible; skip an unavailable asset on later rotations.
      this.slides.splice(nextIndex, 1);
      if (nextIndex < this.index) this.index--;
      this.busy = false;
      this.update();
    };
    incoming.src = next.src;
  }
}

if (!customElements.get('painting-viewer'))
  customElements.define('painting-viewer', PaintingViewer);
