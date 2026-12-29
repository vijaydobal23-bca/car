import { useEffect, useRef, useState } from 'react';
import { useSharedCar } from '../context/SharedCarContext.jsx';
import { PARTS_CATALOG } from '../data/partsCatalog.js';
import PartDetailsPanel from './PartDetailsPanel.jsx';
import RevealText from './RevealText.jsx';

export default function DisassemblyPage() {
  const { slotsRef } = useSharedCar();
  const wrapperRef = useRef(null);
  const stageRef = useRef(null);
  const pctRef = useRef(null);
  const barRef = useRef(null);
  const phaseTitleRef = useRef(null);
  const pinElsRef = useRef([]);
  const pinLinesRef = useRef([]);
  const pinDotsRef = useRef([]);
  const [activeFocus, setActiveFocus] = useState(null);

  useEffect(() => {
    slotsRef.current.disassembly = {
      wrapperEl: wrapperRef.current,
      stageEl: stageRef.current,
      activeFocus,
      refs: {
        pct: pctRef,
        bar: barRef,
        phaseTitle: phaseTitleRef,
        pinEls: pinElsRef,
        pinLines: pinLinesRef,
        pinDots: pinDotsRef,
      },
    };
    return () => {
      slotsRef.current.disassembly = null;
    };
  }, [slotsRef, activeFocus]);

  const handleTogglePart = (id) => {
    setActiveFocus((prev) => (prev === id ? null : id));
  };

  return (
    <section
      ref={wrapperRef}
      id="disassembly-page"
      className="relative w-full h-[300vh] border-t border-white/10"
    >
      <div ref={stageRef} className="sticky top-0 w-full h-screen min-h-[620px] overflow-hidden">
        {/* Backdrop (z-0 sits behind the single shared z-10 WebGL canvas) */}
        <div
          className="absolute inset-0 z-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 68% 58% at 50% 52%, rgba(44, 14, 18, 0.38) 0%, rgba(8, 8, 12, 0.96) 58%, #040406 100%)',
          }}
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 -translate-y-[56%] text-center uppercase text-white/[0.035] leading-none tracking-[0.22em] pl-[0.22em] select-none whitespace-nowrap"
            style={{ fontSize: 'clamp(4.5rem, 18vw, 15rem)' }}
          >
            EXPLODED
          </span>
        </div>

        {/* Top bar */}
        <div className="absolute top-7 inset-x-6 sm:inset-x-10 z-20 flex items-center justify-between text-[10px] uppercase tracking-[0.24em] text-zinc-400">
          <div className="flex items-center gap-3 pointer-events-none">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_10px_#ef4444]" />
            <RevealText effect="scramble">04 · TEARDOWN</RevealText>
            <span className="hidden sm:inline text-zinc-600">|</span>
            <span ref={phaseTitleRef} className="hidden sm:inline text-red-400">
              ASSEMBLED CHASSIS
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setActiveFocus((prev) => (prev === 'full' ? null : 'full'))}
              className={`px-3.5 py-1.5 rounded-full border text-[10px] uppercase tracking-[0.18em] transition-all cursor-pointer ${
                activeFocus === 'full'
                  ? 'bg-red-500 border-red-500 text-white'
                  : 'border-white/15 bg-black/50 hover:bg-red-500 hover:border-red-500 text-zinc-100'
              }`}
            >
              {activeFocus === 'full' ? 'Sync Scroll' : 'Explode All'}
            </button>
            <span ref={pctRef} className="font-mono text-zinc-300 tabular-nums pointer-events-none">
              00%
            </span>
          </div>
        </div>

        {/* Left editorial title */}
        <div className="absolute top-16 sm:top-20 left-6 sm:left-10 z-20 pointer-events-none max-w-[400px]">
          <h2
            className="uppercase text-white leading-[0.92]"
            style={{ fontSize: 'clamp(2.3rem, 4.9vw, 4.2rem)' }}
          >
            <span className="block">
              <RevealText effect="mask" delay={80}>Stripped</RevealText>
            </span>
            <span className="block text-red-500">
              <RevealText effect="mask" delay={200}>To The Bone.</RevealText>
            </span>
          </h2>
          <p className="mt-2.5 text-[12px] sm:text-[13px] text-zinc-400 leading-relaxed max-w-[290px]">
            <RevealText effect="clip" delay={320} duration={0.85}>
              Click any pin or card below to fly in and inspect material, strength, weight, and
              build cost.
            </RevealText>
          </p>
        </div>

        {/* Live 3D-to-2D SVG Leader-Line Callout Pins (clickable on desktop!) */}
        <svg className="hidden md:block absolute inset-0 z-20 w-full h-full pointer-events-none">
          {PARTS_CATALOG.map((part, i) => (
            <g key={part.id}>
              <line
                ref={(el) => {
                  pinLinesRef.current[i] = el;
                }}
                stroke={activeFocus === part.id ? '#ef4444' : 'rgba(255,255,255,0.45)'}
                strokeWidth="1"
                strokeDasharray="3 3"
                style={{ opacity: 0 }}
              />
              <circle
                ref={(el) => {
                  pinDotsRef.current[i] = el;
                }}
                r="3.4"
                fill="#ef4444"
                style={{ opacity: 0 }}
              />
            </g>
          ))}
        </svg>
        <div className="hidden md:block absolute inset-0 z-20 pointer-events-none overflow-hidden">
          {PARTS_CATALOG.map((part, i) => {
            const isActive = activeFocus === part.id;
            return (
              <button
                key={part.id}
                type="button"
                ref={(el) => {
                  pinElsRef.current[i] = el;
                }}
                onClick={() => handleTogglePart(part.id)}
                className={`absolute top-0 left-0 px-2.5 py-1 rounded border backdrop-blur-sm text-[9.5px] uppercase tracking-[0.2em] whitespace-nowrap will-change-transform cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-red-500/85 border-red-400 text-white shadow-[0_0_16px_rgba(239,68,68,0.6)]'
                    : 'bg-black/75 border-white/20 text-zinc-100 hover:border-red-400 hover:text-white'
                }`}
                style={{ opacity: 0, pointerEvents: 'none' }}
              >
                {part.num} · {part.pinText}
              </button>
            );
          })}
        </div>

        {/* Part Details Inspector Drawer (opens when any part card or 3D pin is clicked) */}
        <PartDetailsPanel
          partId={activeFocus && activeFocus !== 'full' ? activeFocus : null}
          onSelectPart={(id) => setActiveFocus(id)}
          onClose={() => setActiveFocus(null)}
        />

        {/* Interactive Camera-Focus Buttons */}
        <div className="absolute bottom-11 inset-x-6 sm:inset-x-10 z-20 grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
          {PARTS_CATALOG.map((item) => {
            const isSelected = activeFocus === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleTogglePart(item.id)}
                className={`text-left rounded-xl border backdrop-blur-md px-3.5 py-2.5 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-red-500 bg-red-500/20 shadow-[0_0_24px_rgba(239,68,68,0.28)]'
                    : 'border-white/12 bg-black/60 hover:border-white/35 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between text-[9.5px] uppercase tracking-[0.2em]">
                  <span className="flex items-center gap-2 text-zinc-300">
                    <span className="font-mono text-red-400">{item.num}</span>
                    <span>{item.label}</span>
                  </span>
                  <span className="text-[9px] text-zinc-500">
                    {isSelected ? 'OPEN' : 'SPECS'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-400">
                  {item.detail} · <span className="text-zinc-300">{item.cost}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom progress bar */}
        <div className="absolute bottom-5 inset-x-6 sm:inset-x-10 z-20 pointer-events-none">
          <div className="w-full h-[1px] bg-white/12 overflow-hidden">
            <div
              ref={barRef}
              className="h-full w-full bg-gradient-to-r from-white via-red-400 to-red-600 origin-left will-change-transform"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
