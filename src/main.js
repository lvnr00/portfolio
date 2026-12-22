import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource/instrument-serif/400-italic.css';
import './style.css';

import gsap from 'gsap';
import Lenis from 'lenis';
import { projects } from './projects.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const pad = (n) => String(n).padStart(2, '0');
const base = import.meta.env.BASE_URL;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const n = projects.length;

const state = { detail: -1, panel: null, busy: false };

// ------------------------------------------------------------ static HUD

$('[data-total]').textContent = pad(n);
$('[data-d-total]').textContent = pad(n);
$('[data-ticks]').innerHTML = projects.map(() => '<span></span>').join('');

// accessible list of projects for keyboard and screen reader users
$('[data-work-list]').innerHTML = projects
  .map((p, i) => `<li><button data-open-index="${i}">${p.title} — ${p.brand}, ${p.type}</button></li>`)
  .join('');
$$('[data-open-index]').forEach((b) =>
  b.addEventListener('click', () => {
    const i = +b.dataset.openIndex;
    if (!carousel) return;
    carousel.jumpTo(i);
    openDetail(i);
  }),
);

// local time in Spain
const clock = $('[data-clock]');
const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const tick = () => (clock.textContent = fmt.format(new Date()));
tick();
setInterval(tick, 10_000);

// ------------------------------------------------------------ current project title

const titleEl = $('[data-current-title]');
function setCurrent(i) {
  const p = projects[i];
  $('[data-current-index]').textContent = pad(i + 1);
  $('[data-current-brand]').textContent = p.brand;
  $$('[data-ticks] span').forEach((t, j) => t.classList.toggle('is-active', j === i));

  titleEl.setAttribute('aria-label', p.title);
  titleEl.innerHTML = [...p.title].map((c) => `<span class="char" aria-hidden="true">${c}</span>`).join('');
  if (!reduced) {
    gsap.fromTo(
      $$('.char', titleEl),
      { yPercent: 110 },
      { yPercent: 0, duration: 0.9, ease: 'expo.out', stagger: 0.012, overwrite: true },
    );
  }
}

// ------------------------------------------------------------ cursor

const cursor = $('[data-cursor]');
const cursorLabel = $('[data-cursor-label]');
const hasCursor = matchMedia('(hover: hover) and (pointer: fine)').matches;
if (hasCursor) {
  document.documentElement.classList.add('has-cursor');
  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.45, ease: 'power3' });
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.45, ease: 'power3' });
  window.addEventListener('pointermove', (e) => {
    cursor.classList.add('is-ready');
    xTo(e.clientX);
    yTo(e.clientY);
  });
}
const labels = { view: 'Open', go: 'Go', drag: 'Drag' };
let cursorState;
function setCursor(kind) {
  if (!hasCursor) return;
  const overlay = state.detail >= 0 || state.panel;
  const k = overlay ? 'hidden' : kind ?? 'dot';
  if (k === cursorState) return;
  cursorState = k;
  cursor.classList.toggle('is-visible', k !== 'hidden');
  cursor.classList.toggle('is-label', !!labels[k]);
  if (labels[k]) cursorLabel.textContent = labels[k];
}

// ------------------------------------------------------------ carousel

let carousel;

const hasWebGL = () => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // free the test context
    return !!gl;
  } catch {
    return false;
  }
};

/** The 3D arc where the browser can draw it, a flat strip everywhere else. */
async function createCarousel() {
  const options = {
    canvas: $('[data-canvas]'),
    items: projects,
    onChange: setCurrent,
    onOpen: (i) => openDetail(i),
    onCursor: setCursor,
    onProgress: (p) => (loader.target = p),
  };
  if (hasWebGL()) {
    try {
      const { Carousel } = await import('./carousel.js');
      return new Carousel(options);
    } catch (err) {
      console.warn('3D view not available, using the flat one', err);
    }
  }
  const { FlatCarousel } = await import('./flat.js');
  return new FlatCarousel(options);
}

// ------------------------------------------------------------ loader + intro

const loader = { value: 0, target: 0 };
const countEl = $('[data-loader-count]');
const loaderTween = gsap.ticker.add(() => {
  loader.value += (loader.target - loader.value) * 0.12;
  countEl.textContent = String(Math.round(loader.value * 100)).padStart(3, '0');
});

gsap.set('.hud', { autoAlpha: 0 });

createCarousel()
  .then((c) => {
    carousel = c;
    return carousel.load();
  })
  .then(() => {
    loader.target = 1;
    carousel.start();
    return gsap.to(loader, { value: 1, duration: 0.5, ease: 'power2.out' });
  })
  .then(() => {
    gsap.ticker.remove(loaderTween);
    countEl.textContent = '100';
    const tl = gsap.timeline();
    tl.to('[data-loader]', { yPercent: -100, duration: 1.1, ease: 'expo.inOut' })
      .set('[data-loader]', { display: 'none' })
      .add(carousel.intro(), 0.45)
      .to('.hud', { autoAlpha: 1, duration: 1, stagger: 0.1 }, 1.1);
    tl.call(openFromHash, [], 1.8);
  })
  .catch((err) => {
    console.error(err);
    countEl.textContent = 'Error';
  });

// ------------------------------------------------------------ project view

const detail = $('[data-detail]');
const detailScroll = $('[data-detail-scroll]');
const detailImg = $('[data-d-img]');
const lenis = new Lenis({ wrapper: detailScroll, content: $('[data-detail-inner]'), autoRaf: true });
lenis.stop();

function fillDetail(i) {
  const p = projects[i];
  const next = projects[(i + 1) % n];
  $('[data-d-index]').textContent = pad(i + 1);
  $('[data-d-title]').textContent = p.title;
  $('[data-d-brand]').textContent = p.brand;
  $('[data-d-type]').textContent = p.type;
  $('[data-d-desc]').textContent = p.description || '';
  $('[data-d-next-title]').textContent = next.title;
  detailImg.src = `${base}work/${p.slug}.webp`;
  detailImg.alt = `${p.title}, email for ${p.brand}`;
}

const insetFrom = (r) =>
  `inset(${r.top}px ${window.innerWidth - r.left - r.width}px ${window.innerHeight - r.top - r.height}px ${r.left}px round 14px)`;
const insetFull = 'inset(0px 0px 0px 0px round 0px)';

function openDetail(i) {
  if (state.busy || state.detail >= 0) return;
  state.busy = true;
  state.detail = i;
  carousel.enabled = false;
  setCursor(null);
  fillDetail(i);
  detail.classList.add('is-open');
  detail.removeAttribute('inert');
  detail.setAttribute('aria-hidden', 'false');
  lenis.scrollTo(0, { immediate: true });
  history.replaceState(null, '', `#${projects[i].slug}`);

  const tl = gsap.timeline({
    onComplete: () => {
      state.busy = false;
      lenis.start();
      $('[data-detail-close]').focus({ preventScroll: true, focusVisible: false });
    },
  });
  tl.fromTo(detail, { clipPath: insetFrom(carousel.activeRect()) }, { clipPath: insetFull, duration: reduced ? 0.01 : 1.1, ease: 'expo.inOut' })
    .to(carousel, { fade: 0, duration: 0.5 }, 0.2)
    .to('.hud', { autoAlpha: 0, duration: 0.4 }, 0)
    .fromTo($$('[data-reveal]', detail), { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1, stagger: 0.06, ease: 'expo.out' }, 0.6);
}

function closeDetail() {
  if (state.busy || state.detail < 0) return;
  state.busy = true;
  lenis.stop();
  history.replaceState(null, '', location.pathname);
  gsap
    .timeline({
      onComplete: () => {
        detail.classList.remove('is-open');
        detail.setAttribute('inert', '');
        detail.setAttribute('aria-hidden', 'true');
        state.detail = -1;
        state.busy = false;
        carousel.enabled = true;
      },
    })
    .to($$('[data-reveal]', detail), { autoAlpha: 0, duration: 0.3 })
    .to(detail, { clipPath: insetFrom(carousel.activeRect()), duration: reduced ? 0.01 : 0.9, ease: 'expo.inOut' }, 0.1)
    .to(carousel, { fade: 1, duration: 0.6 }, 0.5)
    .to('.hud', { autoAlpha: 1, duration: 0.5 }, 0.7);
}

$('[data-detail-close]').addEventListener('click', closeDetail);

// next project, inside the project view
$('[data-d-next]').addEventListener('click', () => {
  if (state.busy) return;
  state.busy = true;
  const i = (state.detail + 1) % n;
  const items = $$('[data-reveal]', detail);
  gsap
    .timeline({ onComplete: () => (state.busy = false) })
    .to(items, { y: -30, autoAlpha: 0, duration: 0.4, stagger: 0.03, ease: 'power2.in' })
    .call(() => {
      state.detail = i;
      carousel.jumpTo(i); // behind the overlay
      fillDetail(i);
      lenis.scrollTo(0, { immediate: true });
      history.replaceState(null, '', `#${projects[i].slug}`);
    })
    .fromTo(items, { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.05, ease: 'expo.out' });
});

function openFromHash() {
  const slug = location.hash.slice(1);
  const i = projects.findIndex((p) => p.slug === slug);
  if (i < 0) return;
  carousel.jumpTo(i);
  openDetail(i);
}

// ------------------------------------------------------------ about / contact

function openPanel(name) {
  if (state.busy) return;
  if (state.panel) closePanel(true);
  const panel = $(`[data-panel="${name}"]`);
  state.panel = panel;
  carousel.enabled = false;
  setCursor(null);
  panel.classList.add('is-open');
  panel.removeAttribute('inert');
  panel.setAttribute('aria-hidden', 'false');
  gsap
    .timeline()
    .fromTo(panel, { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: reduced ? 0.01 : 1, ease: 'expo.inOut' })
    .fromTo($$('[data-reveal]', panel), { y: 50, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1, stagger: 0.08, ease: 'expo.out' }, 0.45);
  $('[data-panel-close]', panel).focus({ preventScroll: true, focusVisible: false });
}

function closePanel(instant = false) {
  const panel = state.panel;
  if (!panel) return;
  state.panel = null;
  const done = () => {
    panel.classList.remove('is-open');
    panel.setAttribute('inert', '');
    panel.setAttribute('aria-hidden', 'true');
    if (!state.panel && state.detail < 0) carousel.enabled = true;
  };
  if (instant) return done();
  gsap.to(panel, { clipPath: 'inset(0% 0% 100% 0%)', duration: reduced ? 0.01 : 0.9, ease: 'expo.inOut', onComplete: done });
}

$$('[data-panel-open]').forEach((b) =>
  b.addEventListener('click', () => {
    if (state.detail >= 0) return;
    openPanel(b.dataset.panelOpen);
  }),
);
$$('[data-panel-close]').forEach((b) => b.addEventListener('click', () => closePanel()));

$$('[data-copy]').forEach((b) =>
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      const text = b.textContent;
      b.textContent = 'Copied';
      setTimeout(() => (b.textContent = text), 1600);
    } catch {
      location.href = `mailto:${b.dataset.copy}`;
    }
  }),
);

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (state.panel) closePanel();
  else if (state.detail >= 0) closeDetail();
});
