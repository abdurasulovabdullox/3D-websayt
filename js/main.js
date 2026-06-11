import { initScene, setColorway, getColorways, phoneState } from './scene.js';

const canvas = document.getElementById('bg-canvas');
initScene(canvas);

gsap.registerPlugin(ScrollTrigger);

// ---------------------------------------------------------------------------
//  Master scroll choreography. We tween the shared `phoneState` object; the
//  render loop in scene.js eases the live phone toward it each frame.
// ---------------------------------------------------------------------------

// initial pose (hero) — turned to a 3/4 profile, screen dimmed (backdrop)
Object.assign(phoneState, {
  rotX: 0.14, rotY: -0.92, rotZ: 0.05, posX: 0.25, posY: -0.05,
  zoom: 8.1, explode: 0, screenGlow: 0.38,
});

const tl = gsap.timeline({
  scrollTrigger: {
    trigger: 'body',
    start: 'top top',
    end: 'bottom bottom',
    scrub: 1,
  },
});

// HERO  ->  HOW IT WORKS : glide right + tilt to reveal a face-up teardown
tl.to(phoneState, {
  rotY: -0.42, rotX: 0.34, rotZ: 0.05, posX: 1.55, posY: 0.05,
  zoom: 8.6, explode: 1, screenGlow: 0.6, ease: 'power2.inOut', duration: 1,
});

// HOW IT WORKS  ->  DEVICE SELECTION : reassemble + glide left + face front
tl.to(phoneState, {
  rotY: 0.42, rotX: 0.06, rotZ: -0.05, posX: -1.55, posY: 0,
  zoom: 7.2, explode: 0, screenGlow: 0.85, ease: 'power2.inOut', duration: 1,
});

// DEVICE SELECTION  ->  VALUATION : settle left, face screen toward viewer, glow up
tl.to(phoneState, {
  rotY: 0.16, rotX: 0.02, rotZ: 0, posX: -1.5, posY: 0,
  zoom: 6.6, explode: 0, screenGlow: 1.35, ease: 'power2.inOut', duration: 1,
});

// VALUATION  ->  FOOTER : drift back + tilt away
tl.to(phoneState, {
  rotY: -0.7, rotX: 0.2, posX: 0.4, posY: 0.25,
  zoom: 9.0, screenGlow: 0.6, ease: 'power2.inOut', duration: 0.7,
});

// ---------------------------------------------------------------------------
//  DOM reveals — process cards stagger in
// ---------------------------------------------------------------------------
gsap.to('#how-cards .card', {
  opacity: 1, y: 0, duration: 0.8, stagger: 0.15, ease: 'power3.out',
  scrollTrigger: { trigger: '#how', start: 'top 60%' },
});

// generic fade-ups for section headers (below-the-fold sections only)
document.querySelectorAll('.section').forEach((sec) => {
  if (sec.id === 'hero') return; // hero animates on load below
  const el = sec.querySelector('.inner');
  const kids = el.querySelectorAll('.eyebrow, h1, h2, .lead, .cta-row, .picker, .value-figure, .value-meta');
  gsap.from(kids, {
    opacity: 0, y: 26, duration: 0.7, stagger: 0.08, ease: 'power3.out',
    scrollTrigger: { trigger: sec, start: 'top 70%' },
  });
});

// hero entrance on load (it's already in view, so don't gate on scroll)
gsap.from('#hero .inner > *', {
  opacity: 0, y: 30, duration: 0.9, stagger: 0.1, ease: 'power3.out', delay: 0.25,
});

// ---------------------------------------------------------------------------
//  progress rail + scroll hint
// ---------------------------------------------------------------------------
const ticks = document.querySelectorAll('#progress .tick');
const sections = ['#hero', '#how', '#devices', '#value'];
sections.forEach((sel, i) => {
  ScrollTrigger.create({
    trigger: sel, start: 'top center', end: 'bottom center',
    onToggle: (self) => {
      if (self.isActive) {
        ticks.forEach((t, j) => t.classList.toggle('on', j === i));
      }
    },
  });
});
ScrollTrigger.create({
  trigger: 'body', start: 'top top', end: '+=200',
  onUpdate: (self) => {
    document.getElementById('scroll-hint').style.opacity = self.progress > 0.05 ? '0' : '1';
  },
});

// ---------------------------------------------------------------------------
//  Device picker — swatches recolor the phone + update offer figures
// ---------------------------------------------------------------------------
const OFFERS = { titanium: '$642', silver: '$671', emerald: '$698', blue: '$655' };
const swatchWrap = document.getElementById('swatches');
const COLORWAY_BG = {
  titanium: 'radial-gradient(circle at 32% 28%, #44474d, #1d1f24)',
  silver:   'radial-gradient(circle at 32% 28%, #f4f6fa, #b9c0cc)',
  emerald:  'radial-gradient(circle at 32% 28%, #2f7d63, #0c241d)',
  blue:     'radial-gradient(circle at 32% 28%, #4f76b8, #16243c)',
};

getColorways().forEach((cw, i) => {
  const s = document.createElement('div');
  s.className = 'swatch' + (i === 0 ? ' active' : '');
  s.style.background = COLORWAY_BG[cw.key] || '#333';
  s.dataset.key = cw.key;
  s.innerHTML = `<span class="name">${cw.name}</span>`;
  s.addEventListener('click', () => {
    document.querySelectorAll('.swatch').forEach((x) => x.classList.remove('active'));
    s.classList.add('active');
    setColorway(cw.key);
    document.getElementById('spec-model').textContent = cw.name;
    document.getElementById('spec-offer').textContent = OFFERS[cw.key];
    const bv = document.getElementById('big-value');
    gsap.fromTo(bv, { scale: 0.9, opacity: 0.4 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2)' });
    bv.textContent = OFFERS[cw.key];
    document.documentElement.style.setProperty('--accent', cw.accent);
  });
  swatchWrap.appendChild(s);
});

// CTA scrolls to valuation
function smoothScrollTo(sel) {
  const el = document.querySelector(sel);
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.pageYOffset;
  window.scrollTo({ top: y, behavior: 'smooth' });
}
document.getElementById('cta-main').addEventListener('click', () => smoothScrollTo('#value'));
document.querySelectorAll('.nav .links a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const href = a.getAttribute('href');
    if (href.length > 1) { e.preventDefault(); smoothScrollTo(href); }
  });
});

// refresh triggers once fonts/layout settle
window.addEventListener('load', () => ScrollTrigger.refresh());
