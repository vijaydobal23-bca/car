import { useEffect, useRef, useState } from 'react';

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/·';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Single shared IntersectionObserver so dozens of text reveals cost near-zero overhead
let sharedObserver = null;
const observerCallbacks = new WeakMap();

function getObserver() {
  if (sharedObserver || typeof IntersectionObserver === 'undefined') return sharedObserver;
  sharedObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const cb = observerCallbacks.get(entry.target);
          if (cb) {
            cb();
            observerCallbacks.delete(entry.target);
            sharedObserver.unobserve(entry.target);
          }
        }
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -4% 0px' }
  );
  return sharedObserver;
}

/**
 * High-craft GPU-composited text reveal supporting:
 * - "mask"     : masked vertical line lift (cinema title style)
 * - "clip"     : horizontal razor clip-path wipe
 * - "split"    : word-by-word staggered masked lift + blur clear
 * - "scramble" : telemetry glyph decode effect into final text
 */
export default function RevealText({
  children,
  effect = 'mask',
  delay = 0,
  duration = 0.75,
  className = '',
  immediate = false,
}) {
  const ref = useRef(null);
  const [shown, setShown] = useState(() => prefersReducedMotion());
  const [scrambled, setScrambled] = useState(
    () => (typeof children === 'string' ? children : null)
  );

  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(true);
      return undefined;
    }

    if (immediate) {
      const id = window.requestAnimationFrame(() => setShown(true));
      return () => window.cancelAnimationFrame(id);
    }

    const el = ref.current;
    const obs = getObserver();
    if (!el || !obs) {
      setShown(true);
      return undefined;
    }

    observerCallbacks.set(el, () => setShown(true));
    obs.observe(el);
    return () => {
      observerCallbacks.delete(el);
      obs.unobserve(el);
    };
  }, [immediate]);

  // Telemetry character decode animation when effect="scramble"
  useEffect(() => {
    if (effect !== 'scramble' || !shown || typeof children !== 'string') return undefined;
    if (prefersReducedMotion()) {
      setScrambled(children);
      return undefined;
    }

    const target = children;
    const startDelay = setTimeout(() => {
      let frame = 0;
      const totalFrames = Math.max(12, Math.min(24, target.length));
      let rafId = 0;

      const step = () => {
        frame += 1;
        const progress = frame / totalFrames;
        const revealedCount = Math.floor(progress * target.length);
        let out = '';
        for (let i = 0; i < target.length; i++) {
          const ch = target[i];
          if (ch === ' ' || ch === '\u00a0') {
            out += ch;
          } else if (i < revealedCount) {
            out += ch;
          } else {
            out += SCRAMBLE_CHARS[(frame * 7 + i * 13) % SCRAMBLE_CHARS.length];
          }
        }
        setScrambled(out);
        if (frame < totalFrames) {
          rafId = window.requestAnimationFrame(step);
        } else {
          setScrambled(target);
        }
      };

      rafId = window.requestAnimationFrame(step);
      return () => window.cancelAnimationFrame(rafId);
    }, delay);

    return () => clearTimeout(startDelay);
  }, [effect, shown, children, delay]);

  if (effect === 'scramble' && typeof children === 'string') {
    return (
      <span
        ref={ref}
        className={`inline-block transition-opacity duration-300 ${className}`}
        style={{ opacity: shown ? 1 : 0 }}
      >
        {scrambled ?? children}
      </span>
    );
  }

  if (effect === 'clip') {
    return (
      <span
        ref={ref}
        className={`inline-block will-change-[clip-path,opacity] ${className}`}
        style={{
          clipPath: shown ? 'inset(0 0% 0 0)' : 'inset(0 100% 0 0)',
          opacity: shown ? 1 : 0,
          transition: `clip-path ${duration}s cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, opacity ${duration * 0.6}s ease ${delay}ms`,
        }}
      >
        {children}
      </span>
    );
  }

  if (effect === 'split' && typeof children === 'string') {
    const words = children.split(' ');
    return (
      <span ref={ref} className={`inline-block ${className}`}>
        {words.map((word, idx) => (
          <span key={`${word}-${idx}`} className="inline-block overflow-hidden align-bottom mr-[0.24em] last:mr-0">
            <span
              className="inline-block will-change-[transform,opacity,filter]"
              style={{
                transform: shown ? 'translate3d(0, 0%, 0)' : 'translate3d(0, 108%, 0)',
                opacity: shown ? 1 : 0,
                filter: shown ? 'none' : 'blur(4px)',
                transition: `transform ${duration}s cubic-bezier(0.16, 1, 0.3, 1) ${delay + idx * 65}ms, opacity ${duration * 0.7}s ease ${delay + idx * 65}ms, filter ${duration * 0.8}s ease ${delay + idx * 65}ms`,
              }}
            >
              {word}
            </span>
          </span>
        ))}
      </span>
    );
  }

  // Default: "mask" — vertical cinema line reveal
  return (
    <span ref={ref} className={`inline-block overflow-hidden align-bottom ${className}`}>
      <span
        className="inline-block will-change-[transform,opacity]"
        style={{
          transform: shown ? 'translate3d(0, 0%, 0)' : 'translate3d(0, 112%, 0)',
          opacity: shown ? 1 : 0,
          transition: `transform ${duration}s cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, opacity ${duration * 0.65}s ease ${delay}ms`,
        }}
      >
        {children}
      </span>
    </span>
  );
}
