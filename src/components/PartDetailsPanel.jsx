import { useEffect } from 'react';
import { PARTS_CATALOG } from '../data/partsCatalog.js';

/**
 * Engineering specification drawer displayed when a user clicks any part
 * (either via the floating 3D leader-line pins or bottom sub-assembly cards).
 */
export default function PartDetailsPanel({ partId, onSelectPart, onClose }) {
  const index = PARTS_CATALOG.findIndex((p) => p.id === partId);
  const part = index >= 0 ? PARTS_CATALOG[index] : null;

  useEffect(() => {
    if (!part) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [part, onClose]);

  if (!part) return null;

  const prevPart = PARTS_CATALOG[(index - 1 + PARTS_CATALOG.length) % PARTS_CATALOG.length];
  const nextPart = PARTS_CATALOG[(index + 1) % PARTS_CATALOG.length];

  return (
    <aside
      key={part.id}
      aria-label={`${part.label} specifications`}
      className="reveal-tab absolute right-5 sm:right-10 top-1/2 -translate-y-1/2 z-30 w-[calc(100vw-40px)] max-w-[330px] max-h-[calc(100vh-195px)] overflow-y-auto glass-panel rounded-2xl p-5 border border-white/15"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-red-400">
            <span className="font-mono">{part.num}</span>
            <span className="w-4 h-[1px] bg-red-500/60" />
            <span>Component Spec</span>
          </div>
          <h3 className="mt-1 text-[22px] uppercase leading-tight text-white">{part.label}</h3>
        </div>
        <button
          onClick={onClose}
          aria-label="Close part details"
          className="w-7 h-7 rounded-full border border-white/15 bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center text-xs cursor-pointer transition-colors shrink-0"
        >
          ✕
        </button>
      </div>

      {/* Price Callout */}
      <div className="mt-3.5 flex items-baseline justify-between gap-2 border-y border-white/10 py-2.5">
        <div>
          <div className="text-[9.5px] uppercase tracking-[0.22em] text-zinc-500">Est. Cost</div>
          <div className="text-[26px] leading-none text-white tabular-nums mt-0.5">{part.cost}</div>
        </div>
        <span className="text-[10.5px] uppercase tracking-[0.14em] text-zinc-400">
          {part.costNote}
        </span>
      </div>

      {/* Summary */}
      <p className="mt-3 text-[12px] leading-[1.55] text-zinc-300/90 font-sans tracking-normal">
        {part.summary}
      </p>

      {/* Material & Process */}
      <div className="mt-3.5 space-y-2 text-[11px]">
        <div className="flex items-start justify-between gap-3">
          <span className="uppercase tracking-[0.18em] text-zinc-500 shrink-0">Material</span>
          <span className="text-right text-zinc-100">{part.material}</span>
        </div>
        <div className="flex items-start justify-between gap-3">
          <span className="uppercase tracking-[0.18em] text-zinc-500 shrink-0">Build</span>
          <span className="text-right text-zinc-200">{part.process}</span>
        </div>
        <div className="flex items-start justify-between gap-3">
          <span className="uppercase tracking-[0.18em] text-zinc-500 shrink-0">Warranty</span>
          <span className="text-right text-emerald-400">{part.warranty}</span>
        </div>
      </div>

      {/* Strength & Weight Bars */}
      <div className="mt-4 space-y-3">
        <div>
          <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.18em] mb-1">
            <span className="text-zinc-400">Tensile Strength</span>
            <span className="text-white tabular-nums">{part.strength}</span>
          </div>
          <div className="h-[3px] w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-red-500 to-white transition-all duration-700"
              style={{ width: `${part.strengthPct}%` }}
            />
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.18em] mb-1">
            <span className="text-zinc-400">Assembly Weight</span>
            <span className="text-white tabular-nums">{part.weight}</span>
          </div>
          <div className="h-[3px] w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-zinc-400 to-white transition-all duration-700"
              style={{ width: `${part.weightPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2x2 Technical Specs */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        {part.specs.map((s) => (
          <div
            key={s.key}
            className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2"
          >
            <div className="text-[9px] uppercase tracking-[0.18em] text-zinc-500">{s.key}</div>
            <div className="mt-0.5 text-[11.5px] text-zinc-100">{s.val}</div>
          </div>
        ))}
      </div>

      {/* Prev / Reset / Next Switcher */}
      <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-white/10">
        <button
          onClick={() => onSelectPart(prevPart.id)}
          className="px-3 py-1.5 rounded-full border border-white/12 bg-white/5 hover:bg-white/15 text-[10px] uppercase tracking-[0.16em] text-zinc-200 cursor-pointer transition-colors"
        >
          ← {prevPart.num}
        </button>
        <button
          onClick={onClose}
          className="px-3 py-1.5 rounded-full text-[10px] uppercase tracking-[0.16em] text-zinc-400 hover:text-white cursor-pointer transition-colors"
        >
          Overview
        </button>
        <button
          onClick={() => onSelectPart(nextPart.id)}
          className="px-3 py-1.5 rounded-full border border-white/12 bg-white/5 hover:bg-white/15 text-[10px] uppercase tracking-[0.16em] text-zinc-200 cursor-pointer transition-colors"
        >
          {nextPart.num} →
        </button>
      </div>
    </aside>
  );
}
