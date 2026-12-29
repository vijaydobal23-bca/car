import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import { SharedCarContext } from './context/SharedCarContext.jsx';
import SharedCarStage from './components/SharedCarStage.jsx';
import EditorialTrailSection from './components/EditorialTrailSection.jsx';
import StoryPagesSection from './components/StoryPagesSection.jsx';
import TextScrollPages from './components/TextScrollPages.jsx';
import DisassemblyPage from './components/DisassemblyPage.jsx';
import TunnelFooter from './components/TunnelFooter.jsx';
import RevealText from './components/RevealText.jsx';
import {
  CALIPER_SWATCHES,
  CHAPTERS,
  HEADLIGHT_OPTIONS,
  MENU_JUMPS,
  MODAL_CONTENT,
  PAINT_SWATCHES,
  SCRUBBER_MARKERS,
  WHEEL_FINISHES,
} from './data/studioContent.js';

function getStudioMaxScroll() {
  const track = document.getElementById('scroll-track');
  const trackHeight = track ? track.offsetHeight : document.documentElement.scrollHeight;
  return Math.max(1, trackHeight - window.innerHeight);
}

export default function App() {
  // Imperative DOM refs updated directly at 60fps from the Three.js render loop
  const heroLeftRef = useRef(null);
  const heroRightRef = useRef(null);
  const calloutSvgRef = useRef(null);
  const calloutLineRef = useRef(null);
  const calloutDotRef = useRef(null);
  const calloutRingRef = useRef(null);
  const specsCardRef = useRef(null);
  const hudAngleRef = useRef(null);
  const hudPhaseRef = useRef(null);
  const scrubberFillRef = useRef(null);
  const scrubberThumbRef = useRef(null);
  const scrollHintRef = useRef(null);
  const bottomHudRef = useRef(null);
  const chapterRefs = useRef([]);
  const customizerPanelRef = useRef(null);
  const scrubberTrackRef = useRef(null);
  const isScrubbingRef = useRef(false);
  const lenisRef = useRef(null);

  const smoothScrollToProgress = useCallback((progress, immediate = false) => {
    const top = progress * getStudioMaxScroll();
    if (lenisRef.current) {
      lenisRef.current.scrollTo(top, { immediate, duration: immediate ? 0 : 1.15 });
    } else {
      window.scrollTo({ top, behavior: immediate ? 'auto' : 'smooth' });
    }
  }, []);

  const uiRefs = useMemo(
    () => ({
      heroLeft: heroLeftRef,
      heroRight: heroRightRef,
      calloutSvg: calloutSvgRef,
      calloutLine: calloutLineRef,
      calloutDot: calloutDotRef,
      calloutRing: calloutRingRef,
      specsCard: specsCardRef,
      hudAngle: hudAngleRef,
      hudPhase: hudPhaseRef,
      scrubberFill: scrubberFillRef,
      scrubberThumb: scrubberThumbRef,
      scrollHint: scrollHintRef,
      bottomHud: bottomHudRef,
      chapterRefs,
    }),
    []
  );

  // Interactive UI state
  const [autoTour, setAutoTour] = useState(false);
  const [customizerPinned, setCustomizerPinned] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [loadState, setLoadState] = useState({ progress: 0, loaded: false, error: null });

  const slotsRef = useRef({
    story: null,
    disassembly: null,
    tunnel: null,
  });
  const sharedCarValue = useMemo(() => ({ slotsRef }), []);

  const handleLoadState = useCallback((next) => {
    setLoadState((prev) => ({ ...prev, ...next }));
  }, []);

  const [customization, setCustomization] = useState({
    paint: 'original',
    finish: 'gloss',
    wheelColor: 'original',
    caliperColor: 'original',
    headlights: true,
    headlightColor: 'red',
    wing: false,
    splitter: false,
    lowered: false,
    doorsOpen: false,
  });

  const stopAutoTour = useCallback(() => {
    setAutoTour(false);
  }, []);

  // Initialize Lenis smooth inertia scrolling across the whole site
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return undefined;

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.15,
    });
    lenisRef.current = lenis;

    // Keep GSAP ScrollTrigger tightly synchronized with Lenis scroll updates
    const handleLenisScroll = () => {
      if (window.ScrollTrigger) {
        window.ScrollTrigger.update();
      }
    };
    lenis.on('scroll', handleLenisScroll);

    let rafId = 0;
    const raf = (time) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);

    return () => {
      window.cancelAnimationFrame(rafId);
      lenis.off('scroll', handleLenisScroll);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Pause Lenis scroll while a modal or slide-over menu drawer is open
  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (menuOpen || activeModal) {
      lenis.stop();
    } else {
      lenis.start();
    }
  }, [menuOpen, activeModal]);

  // Stop auto-tour on manual wheel or touch input
  useEffect(() => {
    const onManualScroll = () => setAutoTour(false);
    window.addEventListener('wheel', onManualScroll, { passive: true });
    window.addEventListener('touchstart', onManualScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', onManualScroll);
      window.removeEventListener('touchstart', onManualScroll);
    };
  }, []);

  // Escape key closes modals and drawer
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveModal(null);
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleTour = () => {
    if (!autoTour && window.scrollY / getStudioMaxScroll() >= 0.99) {
      window.scrollTo(0, 0);
    }
    setAutoTour((prev) => !prev);
  };

  const handlePinCustomizer = () => {
    setCustomizerPinned((prev) => {
      const next = !prev;
      if (next && customizerPanelRef.current) {
        customizerPanelRef.current.classList.remove('highlight-pulse');
        void customizerPanelRef.current.offsetWidth;
        customizerPanelRef.current.classList.add('highlight-pulse');
      }
      return next;
    });
  };

  const scrubToClientX = (clientX) => {
    const track = scrubberTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    smoothScrollToProgress(pct, true);
  };

  const openModal = (key) => {
    setActiveModal(key);
    setMenuOpen(false);
  };

  const toggleMod = (key) => {
    setCustomization((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const modalData = activeModal ? MODAL_CONTENT[activeModal] : null;

  return (
    <SharedCarContext.Provider value={sharedCarValue}>
      <div className="relative w-full min-h-screen bg-obsidian text-zinc-100">
      {/* SCROLLABLE 600VH TRACK (Drives 360° camera orbit) */}
      <div
        id="scroll-track"
        className="relative w-full h-[600vh] pointer-events-none z-0"
        aria-hidden="true"
      />

      {/* LAYER 0: STUDIO BACKGROUND & GEOMETRIC 'LAMBO' WATERMARK */}
      <div className="fixed inset-0 studio-bg z-0 pointer-events-none overflow-hidden flex items-center justify-center">
        <span
          aria-hidden="true"
          className="watermark-reveal select-none font-bold uppercase text-[#71717a] leading-none text-center whitespace-nowrap pl-[0.22em]"
          style={{ fontSize: 'clamp(4.5rem, 18vw, 17rem)' }}
        >
          LAMBO
        </span>
      </div>

      {/* LAYER 1: SINGLE SHARED THREE.JS CANVAS (loads lambo.glb ONCE for all 4 3D sections) */}
      <SharedCarStage
        modelUrl="/lambo.glb"
        customization={customization}
        autoTour={autoTour}
        customizerPinned={customizerPinned}
        onStopAutoTour={stopAutoTour}
        onLoadState={handleLoadState}
        heroRefs={uiRefs}
        slotsRef={slotsRef}
      />

      {loadState.error ? (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-red-900/90 border border-red-500/40 text-xs text-red-100 backdrop-blur-md">
          {loadState.error}
        </div>
      ) : !loadState.loaded ? (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full glass-pill text-xs text-zinc-200 tabular-nums pointer-events-none">
          Loading Lamborghini model… {loadState.progress}%
        </div>
      ) : null}

      {/* LAYER 2: DYNAMIC 3D-TO-2D SVG LEADER LINE (SPECS -> FENDER) */}
      <svg
        ref={calloutSvgRef}
        className="fixed inset-0 w-full h-full z-20 pointer-events-none hidden md:block transition-opacity duration-500"
      >
        <polyline
          ref={calloutLineRef}
          points="0,0 0,0 0,0"
          fill="none"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.15"
        />
        <circle ref={calloutDotRef} cx="0" cy="0" r="3.5" fill="#ffffff" />
        <circle
          ref={calloutRingRef}
          cx="0"
          cy="0"
          r="8"
          fill="none"
          stroke="rgba(255,255,255,0.35)"
          strokeWidth="1"
        />
      </svg>

      {/* LAYER 3: FIXED TOP NAVIGATION BAR */}
      <header className="fixed top-0 inset-x-0 z-30 px-5 sm:px-9 lg:px-12 py-5 flex items-center justify-between pointer-events-none">
        {/* Left: Brand Wordmark + Spiral Turbocharger SVG */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            stopAutoTour();
            smoothScrollToProgress(0);
          }}
          className="flex items-center gap-2.5 pointer-events-auto group"
        >
          <svg
            className="w-6 h-6 text-white transition-transform duration-500 group-hover:rotate-180"
            viewBox="0 0 32 32"
            fill="none"
          >
            <path
              d="M16 5C10.5 5 6 9.5 6 15C6 20.5 10.5 25 16 25H26V20.5H16C13 20.5 10.5 18 10.5 15C10.5 12 13 9.5 16 9.5C18.5 9.5 20.5 11.1 21.2 13.3L25.4 11.8C24 7.8 20.3 5 16 5Z"
              fill="currentColor"
            />
            <circle cx="16" cy="15" r="2.8" fill="currentColor" />
          </svg>
          <span className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.03em] text-white">
            <RevealText effect="scramble" immediate delay={120}>
              turbotweak
            </RevealText>
          </span>
        </a>

        {/* Center: Luxury Crest Shield SVG */}
        <button
          title="Return to Opening View"
          onClick={() => {
            stopAutoTour();
            smoothScrollToProgress(0);
          }}
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-4 p-1 rounded-lg hover:scale-105 transition-transform cursor-pointer"
          aria-label="Crest - Reset to Opening View"
        >
          <svg
            className="w-9 h-11 drop-shadow-[0_4px_14px_rgba(0,0,0,0.8)]"
            viewBox="0 0 64 78"
            fill="none"
          >
            <path
              d="M6 6 H58 V42 C58 58 32 72 32 72 C32 72 6 58 6 42 V6 Z"
              fill="#C9A24B"
              stroke="#E8CB7D"
              strokeWidth="2"
            />
            <rect x="9" y="9" width="46" height="9" fill="#18181B" />
            <rect x="9" y="20" width="22" height="19" fill="#D4AF37" />
            <rect x="33" y="20" width="22" height="19" fill="#991B1B" />
            <rect x="9" y="41" width="22" height="16" fill="#991B1B" />
            <rect x="33" y="41" width="22" height="16" fill="#D4AF37" />
            <line x1="33" y1="26" x2="55" y2="26" stroke="#18181B" strokeWidth="2.5" />
            <line x1="33" y1="33" x2="55" y2="33" stroke="#18181B" strokeWidth="2.5" />
            <line x1="9" y1="47" x2="31" y2="47" stroke="#18181B" strokeWidth="2.5" />
            <line x1="9" y1="53" x2="31" y2="53" stroke="#18181B" strokeWidth="2.5" />
            <path
              d="M24 31 H40 V45 C40 50 32 54 32 54 C32 54 24 50 24 45 V31 Z"
              fill="#EAB308"
              stroke="#18181B"
              strokeWidth="1.5"
            />
            <circle cx="32" cy="41" r="3.2" fill="#18181B" />
          </svg>
        </button>

        {/* Right: Links + Two-Line Menu Button */}
        <nav className="flex items-center gap-5 sm:gap-7 pointer-events-auto">
          <button
            onClick={() => openModal('faq')}
            className="hidden sm:inline text-[13px] font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <RevealText effect="mask" immediate delay={180}>FAQ</RevealText>
          </button>
          <button
            onClick={() => openModal('contact')}
            className="hidden sm:inline text-[13px] font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <RevealText effect="mask" immediate delay={260}>Contact</RevealText>
          </button>
          <button
            onClick={() => openModal('about')}
            className="hidden sm:inline text-[13px] font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <RevealText effect="mask" immediate delay={340}>About us</RevealText>
          </button>
          <button
            onClick={() => setMenuOpen(true)}
            className="p-2 -mr-2 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Open Studio Menu"
          >
            <svg
              className="w-6 h-5"
              viewBox="0 0 24 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            >
              <line x1="2" y1="5" x2="22" y2="5" />
              <line x1="6" y1="13" x2="22" y2="13" />
            </svg>
          </button>
        </nav>
      </header>

      {/* LAYER 4: LEFT HERO OVERLAY */}
      <section
        ref={heroLeftRef}
        className="fixed left-5 sm:left-9 lg:left-12 top-[15%] sm:top-[18%] z-20 max-w-[290px] sm:max-w-[350px] pointer-events-auto transition-all duration-500"
      >
        <h1 className="text-[36px] sm:text-[48px] lg:text-[56px] uppercase font-medium leading-[0.98] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.75)]">
          <span className="block">
            <RevealText effect="mask" immediate delay={120}>Elevate Your</RevealText>
          </span>
          <span className="block">
            <RevealText effect="mask" immediate delay={240}>Drive to</RevealText>
          </span>
          <span className="block">
            <RevealText effect="mask" immediate delay={360} className="reveal-shimmer">
              Extraordinary
            </RevealText>
          </span>
          <span className="block">
            <RevealText effect="mask" immediate delay={480}>Heights</RevealText>
          </span>
        </h1>
        <p className="mt-4 sm:mt-5 text-[13.5px] sm:text-[14.5px] leading-[1.55] text-zinc-400 max-w-[285px]">
          <RevealText effect="clip" immediate delay={580} duration={0.9}>
            Crafting Power, Performance, and Style for the Ultimate Driving Experience
          </RevealText>
        </p>
        <div className="mt-6 sm:mt-7 pointer-events-auto flex items-center gap-3">
          <button
            onClick={() => {
              if (window.scrollY / getStudioMaxScroll() >= 0.99) window.scrollTo(0, 0);
              setAutoTour(true);
            }}
            className="px-7 py-3 rounded-full bg-zinc-100 hover:bg-white text-zinc-950 text-[13.5px] font-semibold tracking-[-0.01em] shadow-[0_10px_30px_rgba(255,255,255,0.16)] transition-all active:scale-95 cursor-pointer"
          >
            Get started
          </button>
        </div>
      </section>

      {/* LAYER 5: RIGHT SIDE OVERLAYS (SPECS CARD + 3-ICON CUSTOMIZER) */}
      <aside
        ref={heroRightRef}
        className="fixed right-5 sm:right-9 lg:right-12 top-[14%] sm:top-[15%] bottom-[13%] z-20 w-[275px] sm:w-[305px] hidden md:flex flex-col justify-between pointer-events-auto transition-all duration-500"
      >
        {/* Top-Right Frosted Specs Card */}
        <div ref={specsCardRef} className="glass-panel rounded-[20px] p-5 pointer-events-auto">
          <h2 className="text-[19px] font-medium tracking-[-0.02em] text-white">
            <RevealText effect="scramble" immediate delay={300}>Specs</RevealText>
          </h2>
          <p className="mt-2 text-[12.5px] leading-[1.55] text-zinc-400">
            <RevealText effect="clip" immediate delay={460} duration={0.9}>
              Powered by a mid-mounted naturally aspirated V12 hybrid powertrain, sculpted in carbon
              fiber and ready to customize live in 3D.
            </RevealText>
          </p>
          <button
            onClick={() => openModal('specs')}
            className="mt-4 px-5 py-1.5 rounded-full border border-white/25 hover:border-white/70 hover:bg-white/10 text-[12px] font-medium text-zinc-200 transition-all cursor-pointer"
          >
            View more
          </button>
        </div>

        {/* Bottom-Right 3-Icon Interactive Customizer Rail */}
        <div
          ref={customizerPanelRef}
          className="pointer-events-auto flex items-start gap-4 mt-4 rounded-2xl p-1"
        >
          {/* Vertical 3-Icon Selector Rail with Dashed Connector */}
          <div className="relative flex flex-col items-center gap-4 pt-1 shrink-0">
            <div className="absolute top-5 bottom-5 left-1/2 -translate-x-1/2 w-[1px] dashed-rail pointer-events-none" />

            {[
              {
                title: 'Aftermarket Performance',
                icon: (
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 14h18M5 10l4-4h6l4 4M7 14v4M17 14v4" />
                  </svg>
                ),
              },
              {
                title: 'Paint & Finish',
                icon: (
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="13.5" cy="6.5" r="1" fill="currentColor" />
                    <circle cx="17.5" cy="10.5" r="1" fill="currentColor" />
                    <circle cx="8.5" cy="7.5" r="1" fill="currentColor" />
                    <circle cx="6.5" cy="12.5" r="1" fill="currentColor" />
                    <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6z" />
                  </svg>
                ),
              },
              {
                title: 'Forged Wheels & Brakes',
                icon: (
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="3" />
                    <line x1="12" y1="3" x2="12" y2="9" />
                    <line x1="12" y1="15" x2="12" y2="21" />
                    <line x1="3" y1="12" x2="9" y2="12" />
                    <line x1="15" y1="12" x2="21" y2="12" />
                  </svg>
                ),
              },
            ].map((tab, idx) => {
              const active = activeTab === idx;
              return (
                <button
                  key={tab.title}
                  onClick={() => setActiveTab(idx)}
                  title={tab.title}
                  aria-label={tab.title}
                  className={
                    active
                      ? 'relative z-10 w-10 h-10 rounded-full flex items-center justify-center transition-all bg-white text-zinc-950 shadow-[0_0_18px_rgba(255,255,255,0.35)] cursor-pointer'
                      : 'relative z-10 w-10 h-10 rounded-full flex items-center justify-center transition-all bg-zinc-900/90 text-zinc-400 border border-white/15 hover:text-white hover:border-white/40 cursor-pointer'
                  }
                >
                  {tab.icon}
                </button>
              );
            })}
          </div>

          {/* Active Tab Content Area */}
          <div className="flex-1 min-w-0">
            {activeTab === 0 && (
              <div key="tab-0" className="reveal-tab">
                <h3 className="text-[17px] font-medium leading-snug text-white">
                  Aftermarket
                  <br />
                  Performance
                </h3>
                <p className="mt-1.5 text-[11.5px] leading-[1.5] text-zinc-400">
                  Upgrade your Lamborghini with carbon aero and track-calibrated suspension live in
                  3D.
                </p>
                <div className="mt-3 flex flex-col gap-1.5">
                  {[
                    { key: 'doorsOpen', label: 'Scissor Doors' },
                    { key: 'wing', label: 'Carbon GT Wing' },
                    { key: 'splitter', label: 'Carbon Front Splitter' },
                    { key: 'lowered', label: 'Lowered Track Stance' },
                  ].map((mod) => {
                    const isOn = customization[mod.key];
                    return (
                      <button
                        key={mod.key}
                        onClick={() => toggleMod(mod.key)}
                        className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg border text-[11.5px] text-zinc-200 transition-all cursor-pointer ${
                          isOn
                            ? 'bg-emerald-500/10 border-emerald-400/40'
                            : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                      >
                        <span>{mod.label}</span>
                        <span
                          className={`text-[10px] uppercase tracking-wider font-semibold ${
                            isOn ? 'text-emerald-400' : 'text-zinc-500'
                          }`}
                        >
                          {isOn ? 'On' : 'Off'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 1 && (
              <div key="tab-1" className="reveal-tab">
                <h3 className="text-[17px] font-medium leading-snug text-white">
                  Paint &amp;
                  <br />
                  Lights
                </h3>
                <p className="mt-1.5 text-[11.5px] leading-[1.5] text-zinc-400">
                  Choose body paint color, surface finish, and headlight glow color live in 3D.
                </p>
                <div className="mt-3 text-[10px] uppercase tracking-widest text-zinc-500">
                  Car Color
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  {PAINT_SWATCHES.map((sw) => {
                    const active = customization.paint === sw.id;
                    return (
                      <button
                        key={sw.id}
                        title={sw.label}
                        onClick={() => setCustomization((prev) => ({ ...prev, paint: sw.id }))}
                        className={`flex-1 py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          active
                            ? 'bg-white text-zinc-950'
                            : 'bg-white/8 text-zinc-300 border border-white/10 hover:bg-white/15'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/25 shrink-0"
                          style={{ background: sw.color }}
                        />
                        {sw.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 text-[10px] uppercase tracking-widest text-zinc-500">
                  Headlight Color
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  {HEADLIGHT_OPTIONS.map((opt) => {
                    const active = customization.headlightColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        title={`${opt.label} lights`}
                        onClick={() =>
                          setCustomization((prev) => ({
                            ...prev,
                            headlights: true,
                            headlightColor: opt.id,
                          }))
                        }
                        className={`flex-1 py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          active
                            ? 'bg-white text-zinc-950'
                            : 'bg-white/8 text-zinc-300 border border-white/10 hover:bg-white/15'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                          style={{
                            background: opt.color,
                            boxShadow: active ? `0 0 8px ${opt.color}` : 'none',
                          }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 flex items-center gap-1.5">
                  {['gloss', 'satin'].map((finish) => {
                    const active = customization.finish === finish;
                    return (
                      <button
                        key={finish}
                        onClick={() => setCustomization((prev) => ({ ...prev, finish }))}
                        className={`flex-1 py-1 rounded-md text-[11px] font-medium capitalize cursor-pointer ${
                          active
                            ? 'bg-white text-zinc-950'
                            : 'bg-white/8 text-zinc-300 border border-white/10'
                        }`}
                      >
                        {finish}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 2 && (
              <div key="tab-2" className="reveal-tab">
                <h3 className="text-[17px] font-medium leading-snug text-white">
                  Forged Wheels
                  <br />
                  &amp; Brakes
                </h3>
                <p className="mt-1.5 text-[11.5px] leading-[1.5] text-zinc-400">
                  Center-lock forged magnesium alloys paired with carbon-ceramic calipers.
                </p>
                <div className="mt-2.5 text-[10px] uppercase tracking-widest text-zinc-500">
                  Wheel Finish
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  {WHEEL_FINISHES.map((wf) => {
                    const active = customization.wheelColor === wf.id;
                    return (
                      <button
                        key={wf.id}
                        onClick={() => setCustomization((prev) => ({ ...prev, wheelColor: wf.id }))}
                        className={`flex-1 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                          active
                            ? 'bg-white text-zinc-950'
                            : 'bg-white/8 text-zinc-300 border border-white/10'
                        }`}
                      >
                        {wf.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 text-[10px] uppercase tracking-widest text-zinc-500">
                  Brake Calipers
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  {CALIPER_SWATCHES.map((cs) => {
                    const active = customization.caliperColor === cs.id;
                    return (
                      <button
                        key={cs.id}
                        title={cs.label}
                        onClick={() =>
                          setCustomization((prev) => ({ ...prev, caliperColor: cs.id }))
                        }
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110 ${
                          active ? 'border-2 border-white' : 'border border-white/25'
                        }`}
                        style={{ background: cs.color }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* LAYER 5B: SCROLL-SYNCED FLOATING CHAPTER CALLOUTS */}
      <div className="fixed inset-x-5 sm:inset-x-9 lg:inset-x-12 bottom-[106px] sm:bottom-[98px] z-20 pointer-events-none h-0">
        {CHAPTERS.map((ch, idx) => {
          const isEmerald = ch.accent === 'emerald';
          return (
            <div
              key={ch.id}
              ref={(el) => {
                chapterRefs.current[idx] = el;
              }}
              className={`chapter-card chapter-hidden glass-panel rounded-[18px] p-4 sm:p-5 w-[calc(100vw-40px)] max-w-[310px] absolute bottom-0 ${
                ch.align === 'right' ? 'right-0' : 'left-0'
              }`}
            >
              <div
                className={`flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] font-semibold ${
                  isEmerald ? 'text-emerald-400' : 'text-sky-400'
                }`}
              >
                <span>{ch.eyebrow}</span>
                <span
                  className={`w-4 h-[1px] ${isEmerald ? 'bg-emerald-400/50' : 'bg-sky-400/50'}`}
                />
                <span>{ch.tag}</span>
              </div>
              <h3 className="mt-1.5 text-[17px] font-semibold tracking-tight text-white">
                {ch.title}
              </h3>
              <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">{ch.description}</p>
            </div>
          );
        })}
      </div>

      {/* LAYER 6: BOTTOM-CENTER TELEMETRY HUD & 360° SCRUBBER */}
      <div
        ref={bottomHudRef}
        className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 w-[94vw] max-w-[740px] transition-opacity duration-300"
      >
        <div
          ref={scrollHintRef}
          className="text-[10.5px] tracking-[0.12em] uppercase text-zinc-400/90 flex items-center gap-2 transition-opacity duration-700 pointer-events-none"
        >
          <svg
            className="w-3.5 h-3.5 animate-bounce"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M12 5v14M7 14l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Scroll to Orbit 360° · Lamborghini Studio</span>
        </div>

        <div className="glass-pill rounded-full px-3 sm:px-4 py-2 flex items-center gap-2.5 sm:gap-3.5 w-full">
          {/* Play / Pause 360° Auto-Scroll Tour */}
          <button
            onClick={handleToggleTour}
            title="Play / Pause 360° Auto-Scroll Cinema Tour"
            className="w-8 h-8 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
            aria-label="Play or Pause 360 Auto-Scroll Tour"
          >
            {autoTour ? (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
              </svg>
            ) : (
              <svg
                className="w-3.5 h-3.5 translate-x-[1px]"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>

          {/* Live Angle Readout + Camera Phase Badge */}
          <div className="flex items-center gap-2 shrink-0">
            <span
              ref={hudAngleRef}
              className="font-mono text-[11.5px] font-semibold text-white w-[68px] text-right tabular-nums"
            >
              0° / 360°
            </span>
            <span
              ref={hudPhaseRef}
              className="px-2 py-0.5 rounded-full text-[9.5px] font-semibold tracking-[0.12em] uppercase bg-white/10 text-zinc-200 border border-white/10 whitespace-nowrap"
            >
              FAR AWAY
            </span>
          </div>

          {/* Interactive Clickable / Draggable 360° Scrubber */}
          <div
            ref={scrubberTrackRef}
            onPointerDown={(e) => {
              stopAutoTour();
              isScrubbingRef.current = true;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              scrubToClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (isScrubbingRef.current) scrubToClientX(e.clientX);
            }}
            onPointerUp={() => {
              isScrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              isScrubbingRef.current = false;
            }}
            className="relative flex-1 h-6 flex items-center cursor-pointer"
            title="Click or drag to scrub 360° orbit"
          >
            <div className="w-full h-[3px] rounded-full bg-white/15 overflow-hidden">
              <div ref={scrubberFillRef} className="h-full bg-white rounded-full w-0" />
            </div>
            {SCRUBBER_MARKERS.map((m) => (
              <span
                key={m.title}
                style={{ left: m.left }}
                title={m.title}
                className={`absolute w-[3px] h-2.5 rounded-full pointer-events-none ${m.color}`}
              />
            ))}
            <div
              ref={scrubberThumbRef}
              className="absolute left-0 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)] pointer-events-none"
            />
          </div>

          <span className="w-[1px] h-4 bg-white/15 shrink-0 hidden sm:block" />

          {/* Pin Customizer */}
          <button
            onClick={handlePinCustomizer}
            className={`hidden sm:inline-flex px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border border-white/10 transition-all cursor-pointer ${
              customizerPinned
                ? 'bg-white text-zinc-950'
                : 'text-zinc-200 hover:text-white bg-white/8 hover:bg-white/15'
            }`}
          >
            Customize
          </button>

          {/* Doors Toggle */}
          <button
            onClick={() => toggleMod('doorsOpen')}
            className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              customization.doorsOpen
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                customization.doorsOpen
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : 'bg-zinc-600'
              }`}
            />
            <span>{customization.doorsOpen ? 'Close Doors' : 'Doors'}</span>
          </button>

          {/* LEDs Toggle */}
          <button
            onClick={() => toggleMod('headlights')}
            className="px-2.5 sm:px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap bg-white/10 text-white hover:bg-white/20 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                customization.headlights
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : 'bg-zinc-600'
              }`}
            />
            <span className="hidden sm:inline">LEDs</span>
          </button>
        </div>
      </div>

      {/* SLIDE-OVER STUDIO MENU DRAWER */}
      {menuOpen && (
        <div className="fixed inset-0 z-40">
          <div
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="absolute right-0 top-0 bottom-0 w-72 glass-panel p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold tracking-wider uppercase text-zinc-400">
                  Studio Menu
                </span>
                <button
                  onClick={() => setMenuOpen(false)}
                  className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="mt-6 flex flex-col gap-2">
                {MENU_JUMPS.map((item) => (
                  <button
                    key={item.label}
                    onClick={() => {
                      stopAutoTour();
                      setMenuOpen(false);
                      smoothScrollToProgress(item.progress);
                    }}
                    className="text-left px-3 py-2 rounded-lg hover:bg-white/10 text-sm text-zinc-200 cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <hr className="my-5 border-white/10" />
              <div className="flex flex-col gap-2">
                {[
                  { key: 'specs', label: 'Specs & Stage 2 Dyno' },
                  { key: 'faq', label: 'FAQ' },
                  { key: 'contact', label: 'Contact' },
                  { key: 'about', label: 'About us' },
                ].map((link) => (
                  <button
                    key={link.key}
                    onClick={() => openModal(link.key)}
                    className="text-left px-3 py-2 rounded-lg hover:bg-white/10 text-sm text-zinc-300 cursor-pointer"
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="text-[11px] text-zinc-500">turbotweak · Bespoke Lamborghini Studio</div>
          </div>
        </div>
      )}

      {/* GLASSMORPHIC INFO & SPECS MODALS */}
      {modalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setActiveModal(null)}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />
          <div className="relative z-10 glass-panel rounded-2xl max-w-lg w-full p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-xl font-semibold text-white">{modalData.title}</h2>
              <button
                onClick={() => setActiveModal(null)}
                className="p-1 text-zinc-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="mt-4 text-sm text-zinc-300 leading-relaxed">
              {modalData.type === 'specs' && (
                <>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
                      <div className="text-zinc-400 uppercase tracking-wider text-[10px]">
                        Factory Spec
                      </div>
                      <div className="mt-2 text-lg font-semibold text-white">1,001 HP</div>
                      <div className="mt-1 text-zinc-400">6.5L NA V12 + Triple E-Motors</div>
                      <div className="mt-1 text-zinc-400">0–100 km/h: 2.5 s</div>
                      <div className="mt-1 text-zinc-400">Top Speed: 350 km/h</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30">
                      <div className="text-emerald-400 uppercase tracking-wider text-[10px]">
                        turbotweak Stage 2
                      </div>
                      <div className="mt-2 text-lg font-semibold text-white">1,150 HP</div>
                      <div className="mt-1 text-zinc-300">Inconel Exhaust + ECU Calibration</div>
                      <div className="mt-1 text-zinc-300">0–100 km/h: 2.2 s</div>
                      <div className="mt-1 text-zinc-300">Top Speed: 368 km/h</div>
                    </div>
                  </div>
                  <p className="mt-4 text-xs text-zinc-400">
                    All Stage 2 packages include wind-tunnel validated carbon aero, titanium
                    hardware, and full hybrid thermal recalibration.
                  </p>
                </>
              )}

              {modalData.items && (
                <div className="space-y-3 text-xs">
                  {modalData.items.map((item) => (
                    <div key={item.q}>
                      <strong className="text-white block">{item.q}</strong>
                      <span className="text-zinc-400">{item.a}</span>
                    </div>
                  ))}
                </div>
              )}

              {modalData.rows && (
                <>
                  <p className="text-xs text-zinc-400">{modalData.intro}</p>
                  <div className="mt-4 space-y-2.5 text-xs">
                    {modalData.rows.map((row) => (
                      <div
                        key={row.label}
                        className="p-3 rounded-xl bg-white/5 border border-white/10 flex justify-between"
                      >
                        <span className="text-zinc-400">{row.label}</span>
                        <span className="text-white font-medium">{row.value}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {modalData.paragraphs && (
                <div className="space-y-3 text-xs">
                  {modalData.paragraphs.map((p, idx) => (
                    <p key={idx} className={idx === 0 ? 'text-zinc-300' : 'text-zinc-400'}>
                      {p}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EDITORIAL GSAP IMAGE TRAIL SECTION (AFTER FIRST PAGE) */}
      <EditorialTrailSection />

      {/* TWO ANIMATED STORY PAGES WHERE THE CAR DRIVES FROM PAGE 1 -> PAGE 2 */}
      <StoryPagesSection />

      {/* PAGE 03: WORD-BY-WORD SPOTLIGHT SCROLL REVEAL */}
      <TextScrollPages />

      {/* PAGE 04: 3D EXPLODED DISASSEMBLY OVERLAPPED BY TUNNEL FOOTER */}
      <div className="relative">
        <DisassemblyPage />

        {/* INFINITE CAR TUNNEL FOOTER (overlaps bottom of Page 04 smoothly) */}
        <div className="relative -mt-[100vh]">
          <TunnelFooter
            onOpenModal={openModal}
            onBackToTop={() => {
              stopAutoTour();
              smoothScrollToProgress(0);
            }}
          />
        </div>
      </div>
    </div>
    </SharedCarContext.Provider>
  );
}
