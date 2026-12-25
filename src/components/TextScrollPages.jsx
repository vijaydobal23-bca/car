import { useEffect, useRef } from 'react';
import RevealText from './RevealText.jsx';

const GSAP_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js';
const ST_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js';

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function ensureGsapWithScrollTrigger() {
  if (!window.gsap) await loadScript(GSAP_SRC);
  if (!window.ScrollTrigger) await loadScript(ST_SRC);
  if (window.gsap && window.ScrollTrigger) {
    window.gsap.registerPlugin(window.ScrollTrigger);
    return { gsap: window.gsap, ScrollTrigger: window.ScrollTrigger };
  }
  throw new Error('GSAP ScrollTrigger unavailable');
}

const STATEMENT_WORDS = [
  { text: 'Speed', accent: false },
  { text: "isn't", accent: false },
  { text: 'built', accent: false },
  { text: 'in', accent: false },
  { text: 'straight', accent: false },
  { text: 'lines.', accent: false },
  { text: 'It', accent: false },
  { text: 'is', accent: false },
  { text: 'forged', accent: true },
  { text: 'in', accent: false },
  { text: 'carbon,', accent: true },
  { text: 'sharpened', accent: false },
  { text: 'by', accent: false },
  { text: 'air,', accent: true },
  { text: 'and', accent: false },
  { text: 'heard', accent: false },
  { text: 'miles', accent: true },
  { text: 'before', accent: false },
  { text: 'it', accent: false },
  { text: 'arrives.', accent: false },
];

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));

export default function TextScrollPages() {
  const page3Ref = useRef(null);
  const wordRefs = useRef([]);
  const bgWordRef = useRef(null);
  const spotlightRef = useRef(null);
  const pct3Ref = useRef(null);
  const bar3Ref = useRef(null);

  useEffect(() => {
    const el = page3Ref.current;
    if (!el) return undefined;

    let disposed = false;
    let ctx = null;
    let rafId = 0;
    let cleanupFallback = null;

    const lastWordState = STATEMENT_WORDS.map(() => -1);

    const applyProgress = (p) => {
      const count = STATEMENT_WORDS.length;
      const readProgress = clamp(p / 0.85);

      wordRefs.current.forEach((wordEl, idx) => {
        if (!wordEl) return;
        const wordPos = idx / count;
        const local = clamp((readProgress - wordPos) / 0.16);
        const rounded = Math.round(local * 100);
        if (lastWordState[idx] === rounded) return;
        lastWordState[idx] = rounded;
        const eased = 1 - Math.pow(1 - local, 3);
        const opacity = 0.14 + eased * 0.86;
        const blur = (1 - eased) * 5;
        const y = (1 - eased) * 14;
        wordEl.style.opacity = String(opacity);
        wordEl.style.filter = blur > 0.15 ? `blur(${blur.toFixed(1)}px)` : 'none';
        wordEl.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      });

      if (bgWordRef.current) {
        const s = 0.86 + p * 0.38;
        bgWordRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${s.toFixed(3)})`;
      }

      if (spotlightRef.current) {
        const x = 30 + readProgress * 40;
        const y = 40 + Math.sin(readProgress * Math.PI) * 16;
        spotlightRef.current.style.transform = `translate3d(${x - 50}%, ${y - 50}%, 0)`;
      }

      if (pct3Ref.current) {
        pct3Ref.current.textContent = `${String(Math.round(p * 100)).padStart(2, '0')}%`;
      }
      if (bar3Ref.current) {
        bar3Ref.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
    };

    const startFallback = () => {
      const onScroll = () => {
        if (rafId) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          const rect = el.getBoundingClientRect();
          const maxTravel = Math.max(1, el.offsetHeight - window.innerHeight);
          applyProgress(clamp(-rect.top / maxTravel));
        });
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
      return () => {
        window.removeEventListener('scroll', onScroll);
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    };

    ensureGsapWithScrollTrigger()
      .then(({ gsap, ScrollTrigger }) => {
        if (disposed) return;
        ctx = gsap.context(() => {
          const proxy = { p: 0 };
          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: el,
              start: 'top top',
              end: 'bottom bottom',
              scrub: 0.55,
              onUpdate: (self) => {
                proxy.p = self.progress;
                applyProgress(self.progress);
              },
            },
          });
          tl.to(proxy, { p: 1, duration: 1, ease: 'none' });
          applyProgress(0);
          ScrollTrigger.refresh();
        }, el);
      })
      .catch(() => {
        if (!disposed) cleanupFallback = startFallback();
      });

    return () => {
      disposed = true;
      ctx?.revert();
      cleanupFallback?.();
    };
  }, []);

  return (
    <section
      ref={page3Ref}
      id="philosophy-page"
      className="relative z-30 w-full h-[180vh] bg-[#050507] border-t border-white/10"
    >
      <div className="sticky top-0 w-full h-screen min-h-[600px] overflow-hidden flex items-center justify-center px-6 sm:px-12 lg:px-20 bg-[#050507]">
        {/* Top header */}
        <div className="absolute top-7 inset-x-6 sm:inset-x-10 z-20 flex items-center justify-between pointer-events-none text-[10px] uppercase tracking-[0.26em] text-zinc-400">
          <div className="flex items-center gap-3">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_10px_#ef4444]" />
            <RevealText effect="scramble">03 · THE PHILOSOPHY</RevealText>
          </div>
          <span ref={pct3Ref} className="font-mono text-zinc-400 tabular-nums">
            00%
          </span>
        </div>

        {/* Soft drifting spotlight glow */}
        <div
          ref={spotlightRef}
          className="absolute w-[62vw] h-[62vw] max-w-[820px] max-h-[820px] rounded-full pointer-events-none will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(255, 255, 255, 0.08) 0%, rgba(185, 28, 28, 0.05) 38%, rgba(0, 0, 0, 0) 70%)',
          }}
        />

        {/* Subtle scaling ghost background word */}
        <span
          ref={bgWordRef}
          aria-hidden="true"
          className="absolute left-1/2 top-1/2 pointer-events-none select-none font-bold uppercase tracking-[0.18em] text-white whitespace-nowrap will-change-transform"
          style={{
            fontSize: 'clamp(4.5rem, 18vw, 16rem)',
            opacity: 0.055,
            transform: 'translate3d(-50%, -50%, 0) scale(0.86)',
          }}
        >
          VELOCITY
        </span>

        {/* Word-by-word illuminated statement */}
        <p
          className="relative z-10 max-w-[1060px] text-center leading-[1.12] uppercase tracking-[0.02em]"
          style={{
            fontSize: 'clamp(2rem, 5vw, 4.4rem)',
          }}
        >
          {STATEMENT_WORDS.map((word, idx) => (
            <span
              key={`${word.text}-${idx}`}
              ref={(el) => {
                wordRefs.current[idx] = el;
              }}
              className={`inline-block mr-[0.28em] will-change-[opacity,filter,transform] ${
                word.accent
                  ? 'text-red-500 drop-shadow-[0_0_24px_rgba(239,68,68,0.45)]'
                  : 'text-[#f5f5f7]'
              }`}
              style={{ opacity: 0.14, filter: 'blur(5px)' }}
            >
              {word.text}
            </span>
          ))}
        </p>

        {/* Bottom progress hairline */}
        <div className="absolute bottom-7 inset-x-6 sm:inset-x-10 z-20 pointer-events-none">
          <div className="w-full h-[1px] bg-white/12 overflow-hidden">
            <div
              ref={bar3Ref}
              className="h-full w-full bg-gradient-to-r from-white/70 to-red-500 origin-left will-change-transform"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
