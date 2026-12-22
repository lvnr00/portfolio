import gsap from 'gsap';

const mod = (a, n) => ((a % n) + n) % n;

/**
 * Carousel without WebGL: a flat, native scrolling strip with the same
 * interface as Carousel, used when the browser cannot draw the 3D arc.
 */
export class FlatCarousel {
  constructor({ canvas, items, onChange, onOpen, onCursor, onProgress }) {
    this.n = items.length;
    this.onChange = onChange;
    this.onOpen = onOpen;
    this.onProgress = onProgress;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.active = -1;
    this.enabled = false;
    this.lastWheel = 0;

    canvas.style.display = 'none';
    document.documentElement.classList.add('is-flat');

    // Like the canvas, the strip is hidden from assistive tech:
    // the project list in <main> covers keyboard and screen reader use.
    this.el = document.createElement('div');
    this.el.className = 'flat';
    this.el.setAttribute('aria-hidden', 'true');
    this.cards = items.map((item, i) => {
      const card = document.createElement('button');
      card.className = 'flat__card';
      card.tabIndex = -1;
      const img = new Image(600, 990);
      img.alt = '';
      img.draggable = false;
      img.loading = i < 3 ? 'eager' : 'lazy';
      img.src = `${import.meta.env.BASE_URL}work/${item.slug}-cover.webp`;
      card.append(img);
      card.addEventListener('click', () => {
        if (!this.enabled) return;
        if (i === this.active) this.onOpen?.(i);
        else this.goTo(i);
      });
      card.addEventListener('pointerenter', () => onCursor?.(i === this.active ? 'view' : 'go'));
      card.addEventListener('pointerleave', () => onCursor?.(null));
      this.el.append(card);
      return card;
    });
    canvas.after(this.el);

    this.el.addEventListener('scroll', () => this.update(), { passive: true });
    window.addEventListener('resize', () => this.jumpTo(this.active));
    window.addEventListener(
      'wheel',
      (e) => {
        // sideways gestures already scroll the strip
        if (!this.enabled || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        e.preventDefault();
        const now = performance.now();
        if (Math.abs(e.deltaY) < 4 || now - this.lastWheel < 400) return;
        this.lastWheel = now;
        this.goTo(this.active + Math.sign(e.deltaY));
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.key === 'ArrowRight') this.goTo(this.active + 1);
      else if (e.key === 'ArrowLeft') this.goTo(this.active - 1);
      else if (e.key === 'Enter' && document.activeElement === document.body) this.onOpen?.(this.active);
    });
  }

  /** Ready once the first design has loaded, or failed to. */
  async load() {
    await this.cards[0].firstChild.decode().catch(() => {});
    this.onProgress?.(1);
  }

  start() {
    this.update();
  }

  intro() {
    const tl = gsap.timeline({ onComplete: () => (this.enabled = true) });
    return tl.from(this.el, { y: this.reduced ? 0 : 80, autoAlpha: 0, duration: 1.2, ease: 'expo.out' });
  }

  scrollTo(index, behavior) {
    const card = this.cards[mod(index, this.n)];
    this.el.scrollTo({ left: card.offsetLeft - (this.el.clientWidth - card.offsetWidth) / 2, behavior });
  }

  goTo(index) {
    this.scrollTo(index, this.reduced ? 'instant' : 'smooth');
  }

  jumpTo(index) {
    this.scrollTo(index, 'instant');
    this.update();
  }

  update() {
    const step = this.cards[1].offsetLeft - this.cards[0].offsetLeft;
    const active = Math.min(this.n - 1, Math.max(0, Math.round(this.el.scrollLeft / step)));
    if (active === this.active) return;
    this.cards[this.active]?.classList.remove('is-active');
    this.cards[active].classList.add('is-active');
    this.active = active;
    this.onChange?.(active);
  }

  /** Screen rectangle of the card in the middle, for the open transition. */
  activeRect() {
    return this.cards[this.active].getBoundingClientRect();
  }

  get fade() {
    return +this.el.style.opacity || (this.el.style.opacity === '0' ? 0 : 1);
  }

  set fade(v) {
    this.el.style.opacity = v;
  }
}
