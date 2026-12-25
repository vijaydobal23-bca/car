import { useEffect, useRef, useState } from 'react';
import RevealText from './RevealText.jsx';

// ============================================================================
// PRELOADED LUXURY AUTOMOTIVE PHOTOGRAPHY POOL (12 CURATED SHOTS)
// ============================================================================

const HERO_PHOTOS = [
  {
    src: 'https://images.unsplash.com/photo-1614200187524-dc4b892acf16?auto=format&fit=crop&w=900&q=85',
    w: 230,
    h: 145,
  },
  {
    src: 'https://images.unsplash.com/photo-1580274455191-1c62238fa333?auto=format&fit=crop&w=900&q=85',
    w: 195,
    h: 135,
  },
  {
    src: 'https://images.unsplash.com/photo-1603584173870-7f23fdae1b7a?auto=format&fit=crop&w=900&q=85',
    w: 250,
    h: 155,
  },
  {
    src: 'https://images.unsplash.com/photo-1544636331-e26879cd4d9b?auto=format&fit=crop&w=900&q=85',
    w: 180,
    h: 130,
  },
  {
    src: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=85',
    w: 215,
    h: 140,
  },
  {
    src: 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&q=85',
    w: 240,
    h: 150,
  },
  {
    src: 'https://images.unsplash.com/photo-1618843479313-40f8afb4b4d8?auto=format&fit=crop&w=900&q=85',
    w: 200,
    h: 135,
  },
  {
    src: 'https://images.unsplash.com/photo-1631295868223-63265b40d9e4?auto=format&fit=crop&w=900&q=85',
    w: 225,
    h: 142,
  },
  {
    src: 'https://images.unsplash.com/photo-1542362567-b07e54358753?auto=format&fit=crop&w=900&q=85',
    w: 245,
    h: 152,
  },
  {
    src: 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=900&q=85',
    w: 190,
    h: 132,
  },
  {
    src: 'https://images.unsplash.com/photo-1520031441872-265e4ff70366?auto=format&fit=crop&w=900&q=85',
    w: 220,
    h: 140,
  },
  {
    src: 'https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=900&q=85',
    w: 205,
    h: 136,
  },
];

const POOL_SIZE = 18;
const SPAWN_DISTANCE = 62;
const IDLE_RESUME_MS = 2600;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function loadGsapScript() {
  return new Promise((resolve, reject) => {
    if (window.gsap) {
      resolve(window.gsap);
      return;
    }
    const src = 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js';
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.gsap), { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve(window.gsap);
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

export default function EditorialTrailSection() {
  const [gsapReady, setGsapReady] = useState(false);

  const rootRef = useRef(null);
  const poolRefs = useRef([]);
  const imgRefs = useRef([]);
  const headlineLineRefs = useRef([]);

  // Preload all 12 photography assets in browser cache on mount
  useEffect(() => {
    HERO_PHOTOS.forEach((photo) => {
      const img = new Image();
      img.src = photo.src;
    });
  }, []);

  // Dynamically load GSAP 3.12.5 at runtime
  useEffect(() => {
    let active = true;
    loadGsapScript()
      .then(() => {
        if (active && window.gsap) {
          setGsapReady(true);
        }
      })
      .catch((err) => {
        console.warn('GSAP load failed:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Core GSAP Headline Reveal + Dual-Mode Orbital & Cursor Image Trail Engine
  useEffect(() => {
    if (!gsapReady || !window.gsap || !rootRef.current) return undefined;

    const gsap = window.gsap;
    const container = rootRef.current;

    let poolIndex = 0;
    let photoIndex = 0;
    let zCounter = 10;

    let isVisible = false;
    let hasRevealed = false;
    let isOrbiting = true;
    let orbitAngle = Math.PI / 2;
    let lastOrbitX = null;
    let lastOrbitY = null;

    let lastPointerX = null;
    let lastPointerY = null;
    let prevMoveX = null;
    let prevMoveY = null;
    let idleTimer = null;

    const spawnCard = (x, y, vx = 0, vy = 0) => {
      const cardEl = poolRefs.current[poolIndex];
      const imgEl = imgRefs.current[poolIndex];
      if (!cardEl || !imgEl) return;

      const photo = HERO_PHOTOS[photoIndex % HERO_PHOTOS.length];
      photoIndex += 1;
      poolIndex = (poolIndex + 1) % POOL_SIZE;
      zCounter += 1;

      const vw = container.clientWidth || window.innerWidth;
      const scaleFactor = vw < 640 ? 0.64 : vw < 1024 ? 0.82 : 1;
      const size = Math.round(((photo.w + photo.h) * 0.5) * scaleFactor);

      if (imgEl.getAttribute('src') !== photo.src) {
        imgEl.setAttribute('src', photo.src);
      }

      cardEl.style.width = `${size}px`;
      cardEl.style.height = 'auto';
      cardEl.style.zIndex = String(zCounter);

      const driftX = clamp(vx * 0.35, -36, 36);
      const driftY = clamp(vy * 0.35, -36, 36);

      gsap.killTweensOf(cardEl);

      const tl = gsap.timeline();
      tl.set(cardEl, {
        opacity: 0,
        scale: 0.76,
        x: x - size / 2,
        y: y - size / 2,
        clipPath: 'inset(10% 10% 10% 10%)',
      })
        .to(cardEl, {
          opacity: 1,
          scale: 1,
          clipPath: 'inset(0% 0% 0% 0%)',
          x: `+=${driftX}`,
          y: `+=${driftY}`,
          duration: 0.32,
          ease: 'power3.out',
        })
        .to(cardEl, {
          duration: 0.42,
        })
        .to(cardEl, {
          opacity: 0,
          scale: 0.86,
          clipPath: 'inset(0% 0% 14% 0%)',
          y: '+=10',
          duration: 0.48,
          ease: 'power2.inOut',
        });
    };

    const getOrbitPoint = (angle) => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const rx = Math.min(w * 0.3, 400);
      const ry = Math.min(h * 0.25, 220);
      return {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      };
    };

    const ctx = gsap.context(() => {
      const lines = headlineLineRefs.current.filter(Boolean);
      if (lines.length) {
        gsap.set(lines, { yPercent: 100 });
      }

      const playReveal = () => {
        if (hasRevealed) return;
        hasRevealed = true;
        if (lines.length) {
          gsap.to(lines, {
            yPercent: 0,
            duration: 1.0,
            stagger: 0.12,
            ease: 'power4.out',
            clearProps: 'transform',
          });
        }
        const startPt = getOrbitPoint(orbitAngle);
        lastOrbitX = startPt.x;
        lastOrbitY = startPt.y;
        spawnCard(startPt.x, startPt.y, -18, -8);
      };

      const observer = new IntersectionObserver(
        ([entry]) => {
          isVisible = entry.isIntersecting;
          if (entry.isIntersecting) playReveal();
        },
        { threshold: 0.15 }
      );
      observer.observe(container);

      const onTick = (_time, deltaTime) => {
        if (!isVisible || !isOrbiting) return;
        const dt = Math.min(deltaTime, 50) / 1000;
        orbitAngle += dt * 0.92;

        const pt = getOrbitPoint(orbitAngle);
        if (lastOrbitX === null || lastOrbitY === null) {
          lastOrbitX = pt.x;
          lastOrbitY = pt.y;
          return;
        }

        const dx = pt.x - lastOrbitX;
        const dy = pt.y - lastOrbitY;
        const dist = Math.hypot(dx, dy);

        if (dist >= SPAWN_DISTANCE) {
          spawnCard(pt.x, pt.y, dx, dy);
          lastOrbitX = pt.x;
          lastOrbitY = pt.y;
        }
      };

      gsap.ticker.add(onTick);

      const handlePointerMove = (e) => {
        if (!isVisible) return;
        const rect = container.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        if (isOrbiting) {
          isOrbiting = false;
          lastPointerX = x;
          lastPointerY = y;
          prevMoveX = x;
          prevMoveY = y;
        }

        const vx = prevMoveX !== null ? x - prevMoveX : 0;
        const vy = prevMoveY !== null ? y - prevMoveY : 0;
        prevMoveX = x;
        prevMoveY = y;

        const dist = Math.hypot(x - lastPointerX, y - lastPointerY);
        if (dist >= SPAWN_DISTANCE) {
          spawnCard(x, y, vx * 1.4, vy * 1.4);
          lastPointerX = x;
          lastPointerY = y;
        }

        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          const rx = Math.min(w * 0.3, 400);
          const ry = Math.min(h * 0.25, 220);
          orbitAngle = Math.atan2((y - h * 0.5) / ry, (x - w * 0.5) / rx);
          const resumePt = getOrbitPoint(orbitAngle);
          lastOrbitX = resumePt.x;
          lastOrbitY = resumePt.y;
          isOrbiting = true;
        }, IDLE_RESUME_MS);
      };

      container.addEventListener('pointermove', handlePointerMove, { passive: true });

      return () => {
        observer.disconnect();
        gsap.ticker.remove(onTick);
        container.removeEventListener('pointermove', handlePointerMove);
        if (idleTimer) clearTimeout(idleTimer);
      };
    }, rootRef);

    return () => ctx.revert();
  }, [gsapReady]);

  return (
    <section
      ref={rootRef}
      id="editorial-showcase"
      className="relative z-30 w-full h-screen min-h-[640px] overflow-hidden select-none bg-[#08080a] text-[#f5f4f0] border-t border-white/10"
      style={{
        background: 'radial-gradient(circle at 50% 45%, #141519 0%, #08080a 72%)',
      }}
    >
      {/* Subtle section-scoped top bar */}
      <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none flex items-center justify-between px-6 sm:px-10 py-6">
        <span
          className="uppercase"
          style={{
            fontSize: '10px',
            letterSpacing: '0.22em',
            color: 'rgba(255, 255, 255, 0.45)',
          }}
        >
          <RevealText effect="scramble" delay={80}>STUDIO</RevealText>
        </span>

        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path d="M12 3L21 19H3L12 3Z" stroke="#f5f4f0" strokeWidth="1.25" />
          <path
            d="M12 9.5L16.5 17H7.5L12 9.5Z"
            stroke="#f5f4f0"
            strokeWidth="0.9"
            strokeOpacity="0.6"
          />
        </svg>

        <span
          className="uppercase"
          style={{
            fontSize: '10px',
            letterSpacing: '0.22em',
            color: 'rgba(255, 255, 255, 0.45)',
          }}
        >
          <RevealText effect="scramble" delay={180}>BESPOKE</RevealText>
        </span>
      </div>

      {/* Reusable 18-Card DOM Node Pool Stage (z-index: 10) */}
      <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden">
        {Array.from({ length: POOL_SIZE }).map((_, idx) => (
          <div
            key={idx}
            ref={(el) => {
              poolRefs.current[idx] = el;
            }}
            className="absolute top-0 left-0 aspect-square bg-[#141418] overflow-hidden will-change-transform"
            style={{
              aspectRatio: '1 / 1',
              opacity: 0,
              borderRadius: '0px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.78)',
            }}
          >
            <img
              ref={(el) => {
                imgRefs.current[idx] = el;
              }}
              src={HERO_PHOTOS[idx % HERO_PHOTOS.length].src}
              alt=""
              draggable={false}
              className="w-full h-full object-cover block"
            />
          </div>
        ))}
      </div>

      {/* Centerpiece Editorial Headline (z-index: 20) */}
      <div className="relative z-20 w-full h-full flex items-center justify-center pointer-events-none select-none px-6 text-center">
        <h2
          className="uppercase"
          style={{
            fontSize: 'clamp(2.4rem, 5.4vw, 5.2rem)',
            lineHeight: 1.04,
            letterSpacing: '0.01em',
            color: '#f5f4f0',
            textShadow: '0 4px 28px rgba(0, 0, 0, 0.72)',
          }}
        >
          <span className="block overflow-hidden">
            <span
              ref={(el) => {
                headlineLineRefs.current[0] = el;
              }}
              className="block will-change-transform"
            >
              We Don&apos;t Modify Vehicles
            </span>
          </span>
          <span className="block overflow-hidden">
            <span
              ref={(el) => {
                headlineLineRefs.current[1] = el;
              }}
              className="block will-change-transform"
            >
              We Build Them For You
            </span>
          </span>
        </h2>
      </div>
    </section>
  );
}
