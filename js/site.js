// Shared page effects, as on the Framer site (podvoiska.com):
// 1. Content fades and slides up 40px the first time it scrolls into view (once).
// 2. Progressive blur strips fixed to the bottom and the top of the screen.
// 3. Every page: the header is pinned in front of the top blur; both hide on scroll down and return on scroll up.
// Load after any script that adds content (e.g. pages.js adds the carousel buttons).
(() => {
  /* ---------- reveal on scroll ---------- */
  const targets = document.querySelectorAll('.grid > .card, .project__head, .project__body > *');
  const io = new IntersectionObserver((entries) => {
    // things that appear together (e.g. a row of cards) come in one after another
    entries.filter((e) => e.isIntersecting).forEach((e, i) => {
      const el = e.target;
      el.style.setProperty('--dl', `${0.1 + i * 0.08}s`);
      el.classList.add('is-in');
      io.unobserve(el);
      // once the rise has finished, the springy hover may take over the card's transform
      if (el.matches('.grid > .card')) {
        const settle = () => el.classList.add('is-settled');
        el.addEventListener('transitionend', (t) => { if (t.propertyName === 'transform') settle(); });
        setTimeout(settle, 2000);
      }
    });
  }, { threshold: 0, rootMargin: '0px 0px -40px 0px' });
  targets.forEach((el) => io.observe(el));

  /* ---------- springy hover on home cards: lift + tilt toward the cursor, wobble back on leave ----------
     Each value is a damped spring stepped every frame (stiffer while the pointer is on the card,
     looser on the way back, so it overshoots a little and settles). Mouse/trackpad only. */
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const ON = { k: 260, c: 20 };   // following the cursor: quick, barely any overshoot
  const OFF = { k: 140, c: 9 };   // letting go: softer, with a small wobble
  const MAX_TILT = 6;             // degrees
  const LIFT = 1.025;             // scale while hovered
  const active = new Set();
  let raf = 0, last = 0;

  const spring = (v, target, { k, c }, dt) => {
    for (let t = dt; t > 0; t -= 1 / 240) {
      const h = Math.min(t, 1 / 240);
      v.vel += ((target - v.pos) * k - v.vel * c) * h;
      v.pos += v.vel * h;
    }
  };
  const tick = (now) => {
    const dt = Math.min((now - last) / 1000, 0.064);
    last = now;
    for (const s of active) {
      const p = s.hover ? ON : OFF;
      spring(s.rx, s.hover ? s.tx : 0, p, dt);
      spring(s.ry, s.hover ? s.ty : 0, p, dt);
      spring(s.sc, s.hover ? LIFT : 1, p, dt);
      const resting = !s.hover && [s.rx, s.ry].every((v) => Math.abs(v.pos) < 0.02 && Math.abs(v.vel) < 0.05)
        && Math.abs(s.sc.pos - 1) < 0.0005 && Math.abs(s.sc.vel) < 0.005;
      if (resting) {
        s.el.style.transform = '';
        active.delete(s);
      } else {
        s.el.style.transform =
          `perspective(1000px) rotateX(${s.rx.pos.toFixed(3)}deg) rotateY(${s.ry.pos.toFixed(3)}deg) scale(${s.sc.pos.toFixed(4)})`;
      }
    }
    raf = active.size ? requestAnimationFrame(tick) : 0;
  };
  const wake = (s) => {
    active.add(s);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  };

  document.querySelectorAll('.grid > .card').forEach((el) => {
    const s = { el, hover: false, tx: 0, ty: 0,
      rx: { pos: 0, vel: 0 }, ry: { pos: 0, vel: 0 }, sc: { pos: 1, vel: 0 } };
    const aim = (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;  // -0.5 … 0.5
      const y = (e.clientY - r.top) / r.height - 0.5;
      s.ty = x * 2 * MAX_TILT;   // cursor on the right → right edge comes toward you
      s.tx = -y * 2 * MAX_TILT;  // cursor at the top → top edge comes toward you
    };
    const ok = (e) => fine.matches && !still.matches && e.pointerType !== 'touch' && el.classList.contains('is-settled');
    el.addEventListener('pointerenter', (e) => { if (!ok(e)) return; s.hover = true; aim(e); wake(s); });
    el.addEventListener('pointermove', (e) => { if (!ok(e) || !s.hover) return; aim(e); wake(s); });
    el.addEventListener('pointerleave', () => { if (!s.hover) return; s.hover = false; wake(s); });
  });

  /* ---------- progressive blur strips: 8 layers, each blurring twice as much and masked to its own band ---------- */
  // to = the edge where the blur is strongest ('bottom' or 'top')
  const blurStrip = (className, to) => {
    const strip = document.createElement('div');
    strip.className = className;
    strip.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 8; i++) {
      const layer = document.createElement('div');
      const amount = `blur(${0.234375 * 2 ** i}px)`;
      const s = 12.5 * i;
      const mask = `linear-gradient(to ${to}, transparent ${s}%, #000 ${s + 12.5}%, #000 ${s + 25}%, transparent ${s + 37.5}%)`;
      layer.style.cssText = `backdrop-filter:${amount};-webkit-backdrop-filter:${amount};mask-image:${mask};-webkit-mask-image:${mask}`;
      strip.appendChild(layer);
    }
    document.body.appendChild(strip);
    return strip;
  };
  blurStrip('bottom-blur', 'bottom');
  blurStrip('top-blur', 'top');

  /* ---------- header (name, nav / ✕): visible on load, slides away while scrolling down, back on any scroll up ---------- */
  const header = document.querySelector('.site-header');
  if (header) {
    const root = document.documentElement;
    let lastY = scrollY;
    // only scrolling the visitor does counts; the browser restoring the scroll position on reload doesn't hide it
    let byUser = false;
    const user = () => { byUser = true; };
    ['wheel', 'touchmove', 'keydown', 'pointerdown'].forEach((t) => addEventListener(t, user, { passive: true }));
    addEventListener('scroll', () => { // scroll events already fire at most once per frame
      const y = Math.max(0, scrollY);
      const dy = y - lastY;
      if (!byUser) { lastY = y; return; }
      if (Math.abs(dy) < 6) return; // ignore tiny jitters (trackpad, rubber-banding)
      root.classList.toggle('header-hidden', dy > 0 && y > 20 && !header.contains(document.activeElement));
      lastY = y;
    }, { passive: true });
    // tabbing into the header brings it back
    header.addEventListener('focusin', () => root.classList.remove('header-hidden'));
  }
})();
