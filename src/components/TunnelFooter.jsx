import { useEffect, useRef, useState } from 'react';
import { useSharedCar } from '../context/SharedCarContext.jsx';
import RevealText from './RevealText.jsx';

export default function TunnelFooter({ onOpenModal, onBackToTop }) {
  const { slotsRef } = useSharedCar();
  const stageRef = useRef(null);
  const [playing, setPlaying] = useState(() => {
    if (typeof window === 'undefined') return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    slotsRef.current.tunnel = {
      stageEl: stageRef.current,
      playing,
    };
    return () => {
      slotsRef.current.tunnel = null;
    };
  }, [slotsRef, playing]);

  return (
    <footer
      ref={stageRef}
      id="tunnel-footer"
      className="relative w-full h-screen min-h-[600px] overflow-hidden border-t border-white/10"
    >
      {/* Opaque backdrop at z-0 sits behind the single shared z-10 WebGL canvas */}
      <div className="absolute inset-0 z-0 bg-[#050506] pointer-events-none" />

      {/* Subtle top vignette blending from Page 04 */}
      <div className="absolute inset-x-0 top-0 z-20 h-36 bg-gradient-to-b from-[#050507] via-[#050507]/50 to-transparent pointer-events-none" />

      {/* Subtle bottom vignette for crisp footer legibility */}
      <div className="absolute inset-x-0 bottom-0 z-20 h-56 bg-gradient-to-t from-[#050506] via-[#050506]/80 to-transparent pointer-events-none" />

      {/* Top Row: Editorial Headline + Private Consultation CTA */}
      <div className="absolute top-10 sm:top-14 inset-x-5 sm:inset-x-9 lg:inset-x-12 z-20 flex flex-col sm:flex-row sm:items-start justify-between gap-5">
        <div className="pointer-events-none max-w-[460px]">
          <div className="text-[10.5px] uppercase tracking-[0.22em] text-zinc-400 font-semibold flex items-center gap-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
            <RevealText effect="scramble" delay={80}>After Hours · Endless Drive</RevealText>
          </div>
          <h2 className="mt-2.5 text-[30px] sm:text-[46px] uppercase tracking-[0.02em] text-white leading-[0.98] drop-shadow-[0_6px_24px_rgba(0,0,0,0.8)]">
            <RevealText effect="mask" delay={160}>Built to Keep Moving.</RevealText>
          </h2>
          <p className="mt-2.5 text-[12.5px] sm:text-[13.5px] leading-[1.6] text-zinc-300/85">
            <RevealText effect="clip" delay={300} duration={0.9}>
              Bespoke carbon aerodynamics, forged center-lock wheels, and V12 calibration crafted for
              private collectors worldwide.
            </RevealText>
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2 shrink-0">
          <button
            onClick={() => onOpenModal('contact')}
            className="px-5 py-2.5 rounded-full bg-white hover:bg-red-500 text-zinc-950 hover:text-white text-[12px] font-semibold tracking-wide transition-all cursor-pointer shadow-[0_10px_28px_rgba(0,0,0,0.5)]"
          >
            Book Private Consultation →
          </button>
          <span className="text-[10px] uppercase tracking-[0.2em] text-zinc-400">
            Limited · 12 Commissions / Year
          </span>
        </div>
      </div>

      {/* Centered Editorial Closing Message */}
      <div className="absolute inset-0 z-20 pointer-events-none flex flex-col items-center justify-center px-6 text-center">
        <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.34em] text-zinc-300/80 font-medium">
          <RevealText effect="scramble" delay={120}>Ready to Commission</RevealText>
        </span>
        <h3
          className="mt-2.5 uppercase text-white leading-[0.95] tracking-[0.02em] drop-shadow-[0_10px_34px_rgba(0,0,0,0.92)]"
          style={{ fontSize: 'clamp(2.4rem, 6.2vw, 5.4rem)' }}
        >
          <RevealText effect="split" delay={200}>The Road Is</RevealText>{' '}
          <span className="text-red-500">
            <RevealText effect="mask" delay={460}>Yours.</RevealText>
          </span>
        </h3>
        <p className="mt-2.5 max-w-[440px] text-[12px] sm:text-[13.5px] text-zinc-300/80 leading-relaxed drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">
          <RevealText effect="clip" delay={560} duration={0.85}>
            Crafted to outlast trends. Engineered to own every mile.
          </RevealText>
        </p>
      </div>

      {/* Bottom Structured Footer Bar */}
      <div className="absolute inset-x-5 sm:inset-x-9 lg:inset-x-12 bottom-[calc(18px+env(safe-area-inset-bottom,0px))] z-20 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-4 border-b border-white/12">
          <div className="flex flex-wrap items-center gap-3.5">
            <button
              onClick={() => setPlaying((p) => !p)}
              className="bg-[#f2f3f4] hover:bg-white text-[#050506] border-0 rounded-lg px-5 py-2 text-xs font-bold uppercase tracking-[0.14em] cursor-pointer transition-transform active:scale-95 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-[-0.02em] text-white">
                turbotweak
              </div>
              <div className="text-[11px] text-zinc-400">
                Sant&apos;Agata · Los Angeles · Mon–Sat 09:00–19:00
              </div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-zinc-300">
            {[
              { key: 'specs', label: 'Specs' },
              { key: 'faq', label: 'FAQ' },
              { key: 'about', label: 'About us' },
              { key: 'contact', label: 'Contact' },
              { key: 'privacy', label: 'Privacy' },
              { key: 'terms', label: 'Terms' },
            ].map((item) => (
              <button
                key={item.key}
                onClick={() => onOpenModal(item.key)}
                className="hover:text-white transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 sm:gap-4">
            <a
              href="mailto:studio@turbotweak.io"
              className="hidden sm:inline text-[12px] text-zinc-300 hover:text-white transition-colors"
            >
              studio@turbotweak.io
            </a>
            <button
              onClick={onBackToTop}
              className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11.5px] font-medium text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Back to top ↑
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[10.5px] text-zinc-500">
          <span>© 2026 turbotweak Atelier. All rights reserved.</span>
          <span>
            3D previews are illustrative · Direct line:{' '}
            <span className="text-zinc-400">+39 051 959 7611</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
