/**
 * BAIA CAFE — Poster hero motion helpers
 *
 *  1. Marks the hero .is-offscreen when it leaves the screen, so hero.css can
 *     pause the idle loops (slow push-in, ink plate drift).
 *  2. Scroll depth fallback for browsers without CSS scroll-driven animations.
 *  3. Phones only: a small tilt parallax. The word drifts a few pixels one
 *     way, the picture (photo + cup together, so they never part) the other.
 *     The resting angle is whatever angle the phone is held at, and it keeps
 *     re-centring, so it only answers to movement, never to posture. iOS
 *     asks permission for motion data; we never prompt for a decoration, so
 *     there no events arrive and it simply stays still.
 *
 * No pointer tracking. Nothing runs with reduced motion.
 */

const TILT_WORD_PX = 7;
const TILT_PLANE_PX = 4;
const TILT_RANGE_DEG = 18;

export function initHeroPoster() {
  const hero = document.querySelector('.hero-poster');
  if (!hero) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches) return;

  let visible = true;
  const visibilityHooks = [];
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      hero.classList.toggle('is-offscreen', !visible);
      visibilityHooks.forEach((fn) => fn(visible));
    },
    { threshold: 0 }
  ).observe(hero);

  const stopScroll = initScrollFallback(hero, visibilityHooks);
  const stopTilt = initPhoneTilt(hero, () => visible, visibilityHooks);

  // Reduce Motion switched on mid-visit: everything goes still at once
  reducedMotion.addEventListener?.('change', (e) => {
    if (!e.matches) return;
    visibilityHooks.length = 0;
    stopScroll();
    stopTilt();
  });
}

const noop = () => {};

function initScrollFallback(hero, visibilityHooks) {
  const supportsScrollDriven =
    typeof CSS !== 'undefined' &&
    CSS.supports('(animation-timeline: view()) and (animation-range: entry)');
  if (supportsScrollDriven) return noop;

  const layers = [...hero.querySelectorAll('[data-parallax-layer]')];
  if (!layers.length) return noop;

  let ticking = false;
  const update = () => {
    ticking = false;
    const rect = hero.getBoundingClientRect();
    const h = rect.height || window.innerHeight;
    const progress = Math.max(0, Math.min(1, -rect.top / h));
    for (const layer of layers) {
      const depth = parseFloat(layer.dataset.depth || '0.5');
      const shiftPx = -progress * h * 0.15 * depth;
      layer.style.transform = `translate3d(0, ${shiftPx.toFixed(1)}px, 0)`;
    }
  };
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  };

  visibilityHooks.push((isVisible) => {
    if (isVisible) {
      window.addEventListener('scroll', onScroll, { passive: true });
      update();
    } else {
      window.removeEventListener('scroll', onScroll);
    }
  });

  return () => {
    window.removeEventListener('scroll', onScroll);
    for (const layer of layers) layer.style.transform = '';
  };
}

function initPhoneTilt(hero, isVisible, visibilityHooks) {
  const isPhone = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  if (!isPhone || typeof DeviceOrientationEvent === 'undefined') return noop;
  // We only listen, never call DeviceOrientationEvent.requestPermission():
  // where motion data needs a prompt (iOS) no events arrive and it stays still

  const word = hero.querySelector('.poster-word-svg');
  const planes = [...hero.querySelectorAll('.poster-plane-img')];
  if (!word || !planes.length) return noop;

  let base = null; // resting angle {b, g}
  let target = { x: 0, y: 0 };
  let current = { x: 0, y: 0 };
  let raf = 0;

  const clamp = (v) => Math.max(-1, Math.min(1, v / TILT_RANGE_DEG));

  const onOrientation = (e) => {
    if (e.beta == null || e.gamma == null) return;
    if (!base) base = { b: e.beta, g: e.gamma };
    // Drift the resting angle toward the current one (a second or two at
    // ~60 events a second), so a
    // new way of holding the phone becomes the new "still"
    base.b += (e.beta - base.b) * 0.012;
    base.g += (e.gamma - base.g) * 0.012;
    target = { x: clamp(e.gamma - base.g), y: clamp(e.beta - base.b) };
    if (!raf && isVisible()) raf = requestAnimationFrame(step);
  };

  const apply = () => {
    const wx = (current.x * TILT_WORD_PX).toFixed(2);
    const wy = (current.y * TILT_WORD_PX * 0.6).toFixed(2);
    const px = (current.x * -TILT_PLANE_PX).toFixed(2);
    const py = (current.y * -TILT_PLANE_PX * 0.6).toFixed(2);
    word.style.translate = `${wx}px ${wy}px`;
    for (const img of planes) img.style.translate = `${px}px ${py}px`;
  };

  function step() {
    raf = 0;
    // Heavy easing: the motion trails the hand, never snaps to it
    current.x += (target.x - current.x) * 0.06;
    current.y += (target.y - current.y) * 0.06;
    apply();
    const settled =
      Math.abs(target.x - current.x) < 0.002 && Math.abs(target.y - current.y) < 0.002;
    if (!settled && isVisible()) raf = requestAnimationFrame(step);
  }

  const start = () => window.addEventListener('deviceorientation', onOrientation);
  const stop = () => {
    window.removeEventListener('deviceorientation', onOrientation);
    cancelAnimationFrame(raf);
    raf = 0;
    base = null; // re-learn the resting angle when the hero comes back
  };

  visibilityHooks.push((visible) => (visible ? start() : stop()));

  return () => {
    stop();
    current = { x: 0, y: 0 };
    apply();
  };
}
