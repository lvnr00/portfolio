import * as THREE from 'three';
import gsap from 'gsap';
import { vertexShader, fragmentShader } from './shaders.js';

const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Infinite horizontal arc of email designs, bent around a large cylinder in
 * front of the camera. Scroll, drag, arrow keys or click to move.
 */
export class Carousel {
  constructor({ canvas, items, onChange, onOpen, onCursor, onProgress }) {
    this.canvas = canvas;
    this.items = items;
    this.n = items.length;
    this.onChange = onChange;
    this.onOpen = onOpen;
    this.onCursor = onCursor;
    this.onProgress = onProgress;

    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.touch = matchMedia('(hover: none)').matches;

    this.current = 0;
    this.target = 0;
    this.prev = 0;
    this.velocity = 0;
    this.active = -1;
    this.enabled = false;
    this.fade = 1;
    this.lastInput = 0;
    this.drag = null;
    this.pointer = { x: 0, y: 0, inside: false, cx: 0, cy: 0 };
    this.parallax = { x: 0, y: 0 };
    this.hover = -1;

    this.radius = 8;
    this.cardW = 2;
    this.cardH = 3.3;
    this.gap = 0.42;
    this.step = (this.cardW + this.gap) / this.radius;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.raycaster = new THREE.Raycaster();
    this.geometry = new THREE.PlaneGeometry(this.cardW, this.cardH, 48, 24);
    this.cards = [];
    this.timer = new THREE.Timer();

    this.layout = this.layout.bind(this);
    window.addEventListener('resize', this.layout);
    this.layout();
    this.bindInput();
  }

  /** Cards on each side of the middle one that are needed for the intro. */
  get reach() {
    const visible = Math.ceil(window.innerWidth / 2 / this.pxPerSlot);
    return Math.min(visible + 1, Math.floor(this.n / 2));
  }

  /**
   * Resolves once the covers in view are ready, and keeps loading the others.
   * A cover is the top of the email, exactly what a card shows at rest.
   */
  async load() {
    const blank = new THREE.DataTexture(new Uint8Array([26, 26, 25, 255]), 1, 1);
    blank.needsUpdate = true;

    this.items.forEach((item, i) => {
      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTex: { value: blank },
          uVisible: { value: 1 },
          uScroll: { value: 0 },
          uFocus: { value: 0 },
          uShade: { value: 1 },
          uAlpha: { value: 0 },
          uVelocity: { value: 0 },
          uAngle: { value: 0 },
          uRadius: { value: this.radius },
          uLift: { value: 0 },
          uScale: { value: 1 },
          uSize: { value: new THREE.Vector2(this.cardW, this.cardH) },
        },
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.frustumCulled = false; // vertices are placed in the shader
      this.cards[i] = { mesh, u: material.uniforms, ratio: 1, slot: 0, scroll: 0, full: null, intro: { lift: -7, alpha: 0 } };
      this.scene.add(mesh);
    });

    const distance = (i) => Math.min(i, this.n - i);
    const order = this.items.map((_, i) => i).sort((a, b) => distance(a) - distance(b));
    const first = order.filter((i) => distance(i) <= this.reach);
    const rest = order.filter((i) => distance(i) > this.reach);

    let done = 0;
    await Promise.all(
      first.map(async (i) => {
        await this.loadTexture(i, 'cover');
        this.onProgress?.(++done / first.length);
      }),
    );
    rest.forEach((i) => this.loadTexture(i, 'cover'));
  }

  /** Loads the cover or the whole email ("tex") into a card. */
  async loadTexture(i, kind) {
    const card = this.cards[i];
    try {
      const url = `${import.meta.env.BASE_URL}work/${this.items[i].slug}-${kind}.webp`;
      const tex = await new THREE.TextureLoader().loadAsync(url);
      if (kind === 'cover' && card.full === 'ready') return tex.dispose();
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      const old = card.u.uTex.value;
      card.ratio = tex.image.height / tex.image.width;
      card.u.uTex.value = tex;
      card.u.uVisible.value = Math.min(1, this.cardH / this.cardW / card.ratio);
      if (old.image.width > 1) old.dispose();
      if (kind === 'tex') card.full = 'ready';
    } catch {
      // one missing image must not block the site: the card keeps what it had
      console.warn(`Could not load the ${kind} of ${this.items[i].slug}`);
    }
  }

  start() {
    this.renderer.setAnimationLoop(() => this.update());
  }

  /** Cards rise into place while the arc spins to the first design. */
  intro() {
    this.current = this.prev = -Math.min(2.6, this.reach - 1);
    this.target = 0;
    const tl = gsap.timeline({ onComplete: () => (this.enabled = true) });
    this.cards.forEach((card, i) => {
      const slot = mod(i + this.n / 2, this.n) - this.n / 2;
      tl.to(card.intro, { lift: 0, alpha: 1, duration: 1.6, ease: 'expo.out' }, 0.05 * Math.abs(slot + 2));
    });
    return tl;
  }

  layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / h;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));

    // Distance at which the middle card takes ~60% of the height,
    // or ~70% of the width on narrow screens.
    const dH = this.cardH / 0.6 / (2 * tanHalf);
    const dW = this.cardW / (0.7 * 2 * tanHalf * aspect);
    const d = Math.max(dH, dW);

    this.camera.aspect = aspect;
    this.camera.position.set(0, 0, d);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.pxPerSlot = (h / (2 * d * tanHalf)) * (this.cardW + this.gap);
  }

  // ---------------------------------------------------------------- input

  bindInput() {
    const c = this.canvas;

    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
        const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
        this.target += clamp(delta, -120, 120) * 0.0032;
        this.lastInput = performance.now();
      },
      { passive: false },
    );

    c.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.button !== 0) return;
      this.drag = { x: e.clientX, start: this.target, moved: false, t: performance.now(), lastX: e.clientX, v: 0 };
      c.setPointerCapture(e.pointerId);
    });

    c.addEventListener('pointermove', (e) => {
      this.pointer.cx = e.clientX;
      this.pointer.cy = e.clientY;
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.pointer.inside = true;
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      if (Math.abs(dx) > 6) this.drag.moved = true;
      const now = performance.now();
      this.drag.v = (e.clientX - this.drag.lastX) / Math.max(1, now - this.drag.t);
      this.drag.lastX = e.clientX;
      this.drag.t = now;
      this.target = this.drag.start - dx / this.pxPerSlot;
      this.lastInput = now;
    });

    c.addEventListener('pointerleave', () => (this.pointer.inside = false));

    const end = (e) => {
      if (!this.drag) return;
      const { moved, v } = this.drag;
      this.drag = null;
      if (moved) {
        // throw: keep moving with the release speed
        this.target -= (v * 220) / this.pxPerSlot;
        this.lastInput = performance.now();
        return;
      }
      const hit = this.pick(e.clientX, e.clientY);
      if (hit < 0) return;
      if (hit === this.active) this.onOpen?.(hit);
      else this.goTo(hit);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', () => (this.drag = null));

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.key === 'ArrowRight') this.goTo(this.active + 1);
      else if (e.key === 'ArrowLeft') this.goTo(this.active - 1);
      else if (e.key === 'Enter' && document.activeElement === document.body) this.onOpen?.(this.active);
    });
  }

  goTo(index) {
    const base = Math.round(this.target);
    let d = mod(index - mod(base, this.n), this.n);
    if (d > this.n / 2) d -= this.n;
    this.target = base + d;
    this.lastInput = 0; // no snap delay needed
  }

  /** Move without animation, for changes behind an overlay. */
  jumpTo(index) {
    this.goTo(index);
    this.current = this.prev = this.target;
  }

  /** Index of the card under a screen point, or -1. */
  pick(x, y) {
    if (!this.cards.length) return -1;
    const ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const { origin: o, direction: d } = this.raycaster.ray;
    // near intersection of the ray with the cylinder x² + (z + R)² = R²
    const R = this.radius;
    const oz = o.z + R;
    const a = d.x * d.x + d.z * d.z;
    const b = 2 * (o.x * d.x + oz * d.z);
    const cc = o.x * o.x + oz * oz - R * R;
    const disc = b * b - 4 * a * cc;
    if (disc < 0) return -1;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    const p = o.clone().addScaledVector(d, t);
    const angle = Math.atan2(p.x, p.z + R);
    for (let i = 0; i < this.n; i++) {
      const card = this.cards[i];
      if (Math.abs(card.slot) > 3.5) continue;
      const local = (angle - card.u.uAngle.value) * this.radius;
      if (Math.abs(local) < this.cardW / 2 && Math.abs(p.y) < this.cardH / 2) return i;
    }
    return -1;
  }

  /** Screen rectangle of the card in the middle, for the open transition. */
  activeRect() {
    const card = this.cards[this.active];
    const R = this.radius;
    const half = this.cardW / 2 / R;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const v = new THREE.Vector3();
    for (let s = -1; s <= 1; s += 0.25) {
      const a = card.u.uAngle.value + s * half;
      for (const y of [-this.cardH / 2, this.cardH / 2]) {
        v.set(Math.sin(a) * R, y, Math.cos(a) * R - R).project(this.camera);
        const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
        minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
        minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
      }
    }
    return { left: minX, top: minY, width: maxX - minX, height: maxY - minY };
  }

  // ---------------------------------------------------------------- frame

  update() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    const k = (rate) => 1 - Math.pow(1 - rate, dt * 60);
    const now = performance.now();

    // snap to the nearest card once input stops
    if (!this.drag && now - this.lastInput > 140) this.target = Math.round(this.target);

    this.current += (this.target - this.current) * k(0.075);
    const vel = (this.current - this.prev) / Math.max(dt * 60, 0.001);
    this.prev = this.current;
    this.velocity += (vel - this.velocity) * k(0.2);
    const bend = this.reduced ? 0 : clamp(this.velocity * 2.4, -1.2, 1.2);

    const active = mod(Math.round(this.current), this.n);
    if (active !== this.active) {
      this.active = active;
      this.onChange?.(active);
    }

    // hover: which card is under the pointer
    const moving = Math.abs(this.velocity) > 0.01 || this.drag?.moved;
    const hover = this.enabled && this.pointer.inside && !this.touch ? this.pick(this.pointer.cx, this.pointer.cy) : -1;
    if (hover !== this.hover) this.hover = hover;
    this.onCursor?.(this.drag?.moved ? 'drag' : hover < 0 ? null : hover === active ? 'view' : 'go');

    for (let i = 0; i < this.n; i++) {
      const card = this.cards[i];
      const u = card.u;
      const slot = mod(i - this.current + this.n / 2, this.n) - this.n / 2;
      card.slot = slot;
      const dist = Math.abs(slot);
      const focus = 1 - THREE.MathUtils.smoothstep(dist, 0, 1);

      u.uAngle.value = slot * this.step;
      u.uFocus.value = focus;
      // linear-space brightness: ~45% on the neighbours, darker beyond
      u.uShade.value = (0.13 + 0.87 * focus) * (1 - 0.45 * clamp((dist - 1) / 2, 0, 1));
      u.uVelocity.value = bend;
      u.uLift.value = card.intro.lift;
      // cards fade out before they wrap around behind the cylinder
      const edge = 1 - THREE.MathUtils.smoothstep(dist, 3.2, 4.4);
      u.uAlpha.value = card.intro.alpha * this.fade * edge;

      // read the email: hovering the middle card scrolls through it
      const reading = i === active && hover === i && !moving;
      if (reading && !this.reduced && !card.full) {
        card.full = 'loading';
        this.loadTexture(i, 'tex');
      }
      if (reading && card.full === 'ready') {
        const seconds = (1 - u.uVisible.value) * card.ratio * 0.9;
        card.scroll = Math.min(1, card.scroll + dt / Math.max(seconds, 1));
      } else {
        card.scroll += (0 - card.scroll) * k(0.08);
      }
      u.uScroll.value = this.reduced ? 0 : easeInOut(card.scroll);
    }

    // subtle camera parallax with the pointer
    const px = this.touch ? 0 : this.pointer.x;
    const py = this.touch ? 0 : this.pointer.y;
    this.parallax.x += (px - this.parallax.x) * k(0.05);
    this.parallax.y += (py - this.parallax.y) * k(0.05);
    this.camera.rotation.y = -this.parallax.x * 0.035;
    this.camera.rotation.x = this.parallax.y * 0.025;

    this.renderer.render(this.scene, this.camera);
  }
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
