import { useEffect, useRef, useState } from 'react';
import { useSharedCar } from '../context/SharedCarContext.jsx';
import RevealText from './RevealText.jsx';

const WAVE_BAR_COUNT = 28;

export default function StoryPagesSection() {
  const { slotsRef } = useSharedCar();
  const wrapperRef = useRef(null);
  const stageRef = useRef(null);
  const [revving, setRevving] = useState(false);

  const bgLayer1Ref = useRef(null);
  const bgLayer2Ref = useRef(null);
  const page1GroupRef = useRef(null);
  const page2GroupRef = useRef(null);
  const p1LinesRef = useRef([]);
  const p2LinesRef = useRef([]);
  const rpmArcRef = useRef(null);
  const rpmTextRef = useRef(null);
  const speedTextRef = useRef(null);
  const waveBarsRef = useRef([]);
  const coordRef = useRef(null);
  const wipeBarRef = useRef(null);
  const navPillRef = useRef(null);
  const stageBadgeRef = useRef(null);

  useEffect(() => {
    slotsRef.current.story = {
      wrapperEl: wrapperRef.current,
      stageEl: stageRef.current,
      revving,
      refs: {
        bgLayer1: bgLayer1Ref,
        bgLayer2: bgLayer2Ref,
        page1Group: page1GroupRef,
        page2Group: page2GroupRef,
        p1Lines: p1LinesRef,
        p2Lines: p2LinesRef,
        rpmArc: rpmArcRef,
        rpmText: rpmTextRef,
        speedText: speedTextRef,
        waveBars: waveBarsRef,
        coord: coordRef,
        wipeBar: wipeBarRef,
        navPill: navPillRef,
        stageBadge: stageBadgeRef,
      },
    };
    return () => {
      slotsRef.current.story = null;
    };
  }, [slotsRef, revving]);

  const circumference = 2 * Math.PI * 195;

  return (
    <section
      ref={wrapperRef}
      id="story-pages"
      className="relative w-full h-[280vh] border-t border-white/10"
    >
      <div ref={stageRef} className="sticky top-0 w-full h-screen min-h-[620px] overflow-hidden">
        {/* WORLD 1 BACKDROP (z-0 sits behind the single shared z-10 WebGL canvas) */}
        <div
          ref={bgLayer1Ref}
          className="absolute inset-0 z-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 68% 54% at 52% 58%, rgba(42, 44, 52, 0.42) 0%, rgba(12, 12, 16, 0.96) 56%, #060608 100%)',
          }}
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 -translate-y-[58%] text-center uppercase text-white/[0.045] leading-none tracking-[0.22em] pl-[0.22em] select-none whitespace-nowrap"
            style={{ fontSize: 'clamp(5.5rem, 22vw, 19rem)' }}
          >
            AERO
          </span>
          <div className="absolute inset-x-0 bottom-[26%] h-[1px] bg-gradient-to-r from-transparent via-white/10 to-transparent" />
        </div>

        {/* WORLD 2 BACKDROP */}
        <div
          ref={bgLayer2Ref}
          className="absolute inset-0 z-0 pointer-events-none"
          style={{
            opacity: 0,
            background:
              'radial-gradient(ellipse 64% 58% at 34% 55%, rgba(170, 20, 26, 0.36) 0%, rgba(22, 6, 8, 0.96) 55%, #060304 100%)',
          }}
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 -translate-y-[58%] text-center uppercase text-red-500/[0.05] leading-none tracking-[0.22em] pl-[0.22em] select-none whitespace-nowrap"
            style={{ fontSize: 'clamp(5.5rem, 22vw, 19rem)' }}
          >
            DYNO
          </span>
        </div>

        {/* Mid-transition diagonal light wipe */}
        <div
          ref={wipeBarRef}
          className="absolute inset-y-0 left-0 w-[26vw] bg-gradient-to-r from-transparent via-white to-transparent pointer-events-none z-20 will-change-transform"
          style={{ opacity: 0 }}
        />

        {/* Top labels */}
        <div className="absolute top-7 inset-x-6 sm:inset-x-10 z-20 flex items-center justify-between pointer-events-none text-[10px] uppercase tracking-[0.24em] text-zinc-400">
          <div className="flex items-center gap-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
            <span ref={stageBadgeRef}>01 · WIND TUNNEL</span>
          </div>
          <span ref={coordRef} className="text-zinc-400/90 tabular-nums hidden sm:inline">
            WIND TUNNEL · 105 KM/H
          </span>
        </div>

        {/* Vertical left margin label */}
        <div className="hidden lg:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 pointer-events-none">
          <span
            className="text-[9.5px] uppercase tracking-[0.34em] text-white/30 whitespace-nowrap"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          >
            Aerodynamic Study · Sant&apos;Agata Studio
          </span>
        </div>

        {/* PAGE 01 OVERLAY */}
        <div
          ref={page1GroupRef}
          className="absolute inset-0 z-20 flex flex-col justify-between px-6 sm:px-12 lg:px-16 pt-20 pb-16 sm:pb-20 pointer-events-auto"
        >
          <div className="max-w-[560px]">
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p1LinesRef.current[0] = el;
                }}
                className="will-change-transform flex items-center gap-3 text-[11px] uppercase tracking-[0.26em] text-zinc-400"
              >
                <span className="text-white">01</span>
                <span className="w-8 h-[1px] bg-white/30" />
                <span>Aerodynamics</span>
              </div>
            </div>
            <h2
              className="mt-3 text-white leading-[0.92] uppercase"
              style={{ fontSize: 'clamp(3.2rem, 6.8vw, 6.2rem)' }}
            >
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p1LinesRef.current[1] = el;
                  }}
                  className="block will-change-transform"
                >
                  Shaped
                </span>
              </span>
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p1LinesRef.current[2] = el;
                  }}
                  className="block will-change-transform text-zinc-400"
                >
                  For Speed.
                </span>
              </span>
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div className="overflow-hidden max-w-[380px]">
              <p
                ref={(el) => {
                  p1LinesRef.current[3] = el;
                }}
                className="will-change-transform text-[13.5px] sm:text-[15px] leading-[1.55] text-zinc-300/85"
              >
                Every line on the body serves one job — cutting air cleanly at 350 km/h and
                pressing all four wheels into the asphalt.
              </p>
            </div>
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p1LinesRef.current[4] = el;
                }}
                className="will-change-transform flex items-end gap-7 sm:gap-9 border-t border-white/15 pt-3.5"
              >
                <div>
                  <div className="text-[22px] sm:text-[26px] leading-none text-white tabular-nums">
                    420 KG
                  </div>
                  <div className="mt-1 text-[10px] uppercase tracking-[0.22em] text-zinc-400">
                    Downforce
                  </div>
                </div>
                <div className="h-7 w-[1px] bg-white/15" />
                <div>
                  <div className="text-[22px] sm:text-[26px] leading-none text-white tabular-nums">
                    0.29
                  </div>
                  <div className="mt-1 text-[10px] uppercase tracking-[0.22em] text-zinc-400">
                    Drag Coeff.
                  </div>
                </div>
                <div className="h-7 w-[1px] bg-white/15 hidden sm:block" />
                <div className="hidden sm:block">
                  <div className="text-[22px] sm:text-[26px] leading-none text-white tabular-nums">
                    1,520 KG
                  </div>
                  <div className="mt-1 text-[10px] uppercase tracking-[0.22em] text-zinc-400">
                    Dry Weight
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* PAGE 02 OVERLAY */}
        <div
          ref={page2GroupRef}
          className="absolute inset-0 z-20 flex flex-col justify-between px-6 sm:px-12 lg:px-16 pt-20 pb-20 pointer-events-none"
        >
          <div className="hidden md:flex absolute right-10 lg:right-16 top-1/2 -translate-y-1/2 w-[310px] h-[310px] lg:w-[370px] lg:h-[370px] items-center justify-center pointer-events-none">
            <svg viewBox="0 0 440 440" className="w-full h-full -rotate-[215deg]">
              <circle
                cx="220"
                cy="220"
                r="195"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="4"
                strokeDasharray={`${circumference * 0.72} ${circumference}`}
                strokeLinecap="round"
              />
              <circle
                ref={rpmArcRef}
                cx="220"
                cy="220"
                r="195"
                fill="none"
                stroke="url(#redlineGrad)"
                strokeWidth="6"
                strokeDasharray={circumference}
                strokeDashoffset={circumference}
                strokeLinecap="round"
              />
              <defs>
                <linearGradient id="redlineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#ff1e2e" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <div className="text-[10px] uppercase tracking-[0.26em] text-red-300/80 font-semibold">
                V12 Speedometer
              </div>
              <div
                ref={speedTextRef}
                className="mt-1 text-[58px] lg:text-[72px] font-light tracking-[-0.04em] text-white leading-none tabular-nums"
              >
                000
              </div>
              <div className="mt-1 text-[10px] uppercase tracking-[0.28em] text-zinc-400">
                KM / H
              </div>
              <div
                ref={rpmTextRef}
                className="mt-3 px-3 py-1 rounded-full bg-red-500/15 border border-red-400/35 font-mono text-[11px] font-semibold text-red-200 tabular-nums"
              >
                1,200 RPM
              </div>
            </div>
          </div>

          <div className="max-w-[520px] md:ml-auto md:text-right md:mr-[360px] lg:mr-[430px] pointer-events-none">
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p2LinesRef.current[0] = el;
                }}
                className="will-change-transform flex md:justify-end items-center gap-3 text-[10.5px] uppercase tracking-[0.24em] text-red-400 font-semibold"
                style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
              >
                <span>
                  <RevealText effect="scramble" delay={100}>Chapter 02</RevealText>
                </span>
                <span className="w-8 h-[1px] bg-red-400/60" />
                <span>
                  <RevealText effect="scramble" delay={220}>Ignition Sequence</RevealText>
                </span>
              </div>
            </div>
            <h2
              className="mt-3 text-white leading-[0.94] uppercase"
              style={{ fontSize: 'clamp(3rem, 6.4vw, 5.8rem)' }}
            >
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p2LinesRef.current[1] = el;
                  }}
                  className="block will-change-transform"
                  style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
                >
                  Pure
                </span>
              </span>
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p2LinesRef.current[2] = el;
                  }}
                  className="block will-change-transform text-red-500"
                  style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
                >
                  Instinct.
                </span>
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p2LinesRef.current[3] = el;
                }}
                className="will-change-transform flex flex-col gap-2"
                style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
              >
                <div className="flex items-end gap-[3px] h-9">
                  {Array.from({ length: WAVE_BAR_COUNT }).map((_, i) => (
                    <span
                      key={i}
                      ref={(el) => {
                        waveBarsRef.current[i] = el;
                      }}
                      className="w-[3px] h-full rounded-full bg-gradient-to-t from-red-600 via-orange-400 to-amber-200 origin-bottom will-change-transform"
                      style={{ transform: 'scaleY(0.2)' }}
                    />
                  ))}
                </div>
                <span className="text-[10px] uppercase tracking-[0.22em] text-red-200/70">
                  6.5L NA V12 · Exhaust Harmonic Profile
                </span>
              </div>
            </div>

            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p2LinesRef.current[4] = el;
                }}
                className="will-change-transform flex items-center gap-3 pointer-events-auto"
                style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
              >
                <button
                  onPointerDown={() => setRevving(true)}
                  onPointerUp={() => setRevving(false)}
                  onPointerLeave={() => setRevving(false)}
                  onPointerCancel={() => setRevving(false)}
                  onTouchEnd={() => setRevving(false)}
                  className={`px-6 py-3 rounded-full text-[11.5px] font-bold uppercase tracking-[0.18em] transition-all cursor-pointer select-none ${
                    revving
                      ? 'bg-red-500 text-white scale-95 shadow-[0_0_32px_rgba(255,30,46,0.75)]'
                      : 'bg-white text-zinc-950 hover:bg-red-500 hover:text-white shadow-[0_10px_30px_rgba(255,255,255,0.18)]'
                  }`}
                >
                  {revving ? 'Redlining · 9,500 RPM' : 'Hold to Rev V12'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom chapter progress line */}
        <div className="absolute bottom-7 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 pointer-events-none">
          <span className="text-[9.5px] uppercase tracking-[0.22em] text-zinc-300">01</span>
          <div className="w-28 sm:w-44 h-[2px] rounded-full bg-white/15 overflow-hidden">
            <div
              ref={navPillRef}
              className="h-full bg-gradient-to-r from-white via-zinc-300 to-red-500"
              style={{ width: '0%' }}
            />
          </div>
          <span className="text-[9.5px] uppercase tracking-[0.22em] text-red-400">02</span>
        </div>
      </div>
    </section>
  );
}
