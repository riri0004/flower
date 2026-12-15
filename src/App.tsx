import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  Film,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
} from 'lucide-react';
import { RoseCanvas, RoseCanvasHandle } from './components/RoseCanvas';
import { PALETTE_PRESETS, PalettePreset, RenderMode, RoseStats } from './rose/types';

const MODE_OPTIONS: Array<{ id: RenderMode; label: string }> = [
  { id: 'letters', label: 'Pure Letters' },
  { id: 'hybrid', label: 'Letters & Petals' },
  { id: 'petals', label: 'Velvet Petals' },
];

const PALETTE_LIST = Object.values(PALETTE_PRESETS);

export default function App() {
  const roseRef = useRef<RoseCanvasHandle>(null);

  const [mode, setMode] = useState<RenderMode>('letters');
  const [palette, setPalette] = useState<PalettePreset>('scarlet');
  const [message, setMessage] = useState('I LOVE YOU');
  const [draftMessage, setDraftMessage] = useState('I LOVE YOU');
  const [isEditingMessage, setIsEditingMessage] = useState(false);

  const [autoOrbit, setAutoOrbit] = useState(true);
  const [cinemaBars, setCinemaBars] = useState(true);
  const [hudVisible, setHudVisible] = useState(true);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [stats, setStats] = useState<RoseStats>({
    letterCount: 0,
    petalCount: 28,
    floatingPetalCount: 110,
  });

  // Build animation state (0..1)
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [buildProgress, setBuildProgress] = useState(prefersReducedMotion ? 1 : 0.01);
  const [isBuilding, setIsBuilding] = useState(!prefersReducedMotion);

  // Smooth RAF build progression
  useEffect(() => {
    if (!isBuilding) return;
    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setBuildProgress((prev) => {
        const next = prev + dt * 0.135; // ~7.4s full sculptural assembly
        if (next >= 1) {
          setIsBuilding(false);
          return 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isBuilding]);

  const handleReplayBuild = useCallback(() => {
    setBuildProgress(0.01);
    setIsBuilding(true);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (buildProgress >= 0.995) {
      setBuildProgress(0.01);
      setIsBuilding(true);
    } else {
      setIsBuilding((prev) => !prev);
    }
  }, [buildProgress]);

  const handleScatterPetals = useCallback(() => {
    roseRef.current?.scatterPetals();
  }, []);

  const handleSaveImage = useCallback(() => {
    const dataUrl = roseRef.current?.captureSnapshot();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.download = `crimson-letter-rose-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  }, []);

  const handleApplyMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftMessage.trim().toUpperCase() || 'I LOVE YOU';
    setMessage(trimmed);
    setDraftMessage(trimmed);
    setIsEditingMessage(false);
  };

  const activePal = PALETTE_PRESETS[palette];
  const buildPct = Math.round(buildProgress * 100);

  return (
    <main
      className="relative w-screen h-screen overflow-hidden select-none"
      style={{
        background: `radial-gradient(circle at 50% 46%, ${activePal.bgInner} 0%, ${activePal.bgOuter} 74%)`,
      }}
    >
      {/* Full-Viewport 3D Rose Canvas */}
      <RoseCanvas
        ref={roseRef}
        mode={mode}
        palette={palette}
        message={message}
        buildProgress={buildProgress}
        autoOrbit={autoOrbit}
        onStatsReady={setStats}
        onDoubleClickRose={handleScatterPetals}
      />

      {/* Atmospheric Filmic Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(0,0,0,0) 44%, rgba(0,0,0,0.68) 100%)',
        }}
      />

      {/* Optional 2.39:1 Cinema Letterbox Bars */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed top-0 left-0 right-0 bg-black z-10 transition-all duration-300 ${
          cinemaBars ? 'h-[4.5vh] md:h-[5.5vh]' : 'h-0'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed bottom-0 left-0 right-0 bg-black z-10 transition-all duration-300 ${
          cinemaBars ? 'h-[4.5vh] md:h-[5.5vh]' : 'h-0'
        }`}
      />

      {/* Top Overlay Header */}
      <header
        className={`fixed left-0 right-0 z-20 flex items-start justify-between gap-4 px-5 md:px-8 transition-all duration-300 pointer-events-none ${
          cinemaBars ? 'top-[calc(4.5vh+12px)] md:top-[calc(5.5vh+14px)]' : 'top-5 md:top-7'
        }`}
      >
        {/* Title Lockup */}
        <div
          className={`pointer-events-auto transition-opacity duration-300 ${
            hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-wide text-rose-50 leading-tight">
            Crimson Rose
          </h1>
          <p className="mt-1 text-xs md:text-[13px] text-rose-100/65 flex items-center gap-2 font-mono-tabular">
            <span>{stats.letterCount > 0 ? `${stats.letterCount.toLocaleString()} letters` : 'Sculpting letters'}</span>
            <span aria-hidden="true">·</span>
            <span>{stats.petalCount} spiral petals</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline font-sans text-rose-200/80 truncate max-w-[180px]">
              {message}
            </span>
          </p>
        </div>

        {/* Top-Right Primary Utilities */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {hudVisible && (
            <>
              <button
                type="button"
                onClick={handleScatterPetals}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white text-xs md:text-sm font-medium border border-rose-300/25 backdrop-blur-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Scatter Petals</span>
              </button>

              <button
                type="button"
                onClick={handleSaveImage}
                className="hidden sm:inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-black/45 hover:bg-black/65 text-rose-50 text-xs md:text-sm font-medium border border-white/12 backdrop-blur-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
              >
                <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{savedNotice ? 'Saved' : 'Save Image'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setHudVisible((v) => !v)}
            aria-label={hudVisible ? 'Hide Controls' : 'Show Controls'}
            title={hudVisible ? 'Hide Controls' : 'Show Controls'}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-black/45 hover:bg-black/65 text-rose-100/85 border border-white/12 backdrop-blur-md transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
          >
            {hudVisible ? (
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Bottom Interactive Sculpture Dock */}
      {hudVisible && (
        <section
          aria-label="Rose sculpture controls"
          className={`fixed left-0 right-0 z-20 flex flex-col items-center px-4 md:px-6 pointer-events-none transition-all duration-300 ${
            cinemaBars ? 'bottom-[calc(4.5vh+12px)] md:bottom-[calc(5.5vh+14px)]' : 'bottom-4 md:bottom-6'
          }`}
        >
          {/* Optional Custom Letter Message Popover */}
          {isEditingMessage && (
            <form
              onSubmit={handleApplyMessage}
              className="pointer-events-auto mb-3 w-full max-w-md flex items-center gap-2 p-2.5 rounded-xl bg-black/75 backdrop-blur-xl border border-white/15 shadow-2xl"
            >
              <label htmlFor="rose-message-input" className="sr-only">
                Letter inscription on bricks
              </label>
              <input
                id="rose-message-input"
                type="text"
                maxLength={28}
                value={draftMessage}
                onChange={(e) => setDraftMessage(e.target.value)}
                placeholder="I LOVE YOU"
                autoFocus
                className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-white/8 border border-white/15 text-sm text-rose-50 placeholder:text-rose-200/40 focus:outline-none focus:border-rose-400"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftMessage(message);
                  setIsEditingMessage(false);
                }}
                className="h-10 px-3 rounded-lg bg-white/8 hover:bg-white/15 text-rose-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}

          {/* Mobile Compact Toggle Bar */}
          <div className="pointer-events-auto flex md:hidden items-center justify-between w-full max-w-sm gap-2 px-3 py-2 rounded-2xl bg-black/55 backdrop-blur-md border border-white/12">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-white/10 text-rose-50 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isBuilding ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isBuilding ? 'Pause' : buildPct >= 100 ? 'Rebuild' : 'Build'}</span>
            </button>

            <span className="font-mono-tabular text-xs text-rose-200/80">{buildPct}%</span>

            <button
              type="button"
              onClick={() => setMobilePanelOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-white/10 text-rose-50 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{mobilePanelOpen ? 'Close' : 'Customize'}</span>
            </button>
          </div>

          {/* Main Sculptural Control Dock */}
          <div
            className={`pointer-events-auto w-full max-w-4xl rounded-2xl bg-black/50 backdrop-blur-md border border-white/12 shadow-2xl p-3.5 md:px-5 md:py-3.5 transition-all duration-200 ${
              mobilePanelOpen ? 'mt-2 flex flex-col gap-3' : 'hidden md:flex md:flex-col md:gap-3'
            }`}
          >
            {/* Row 1: Build Choreography Scrubber */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={isBuilding ? 'Pause build' : 'Play build'}
                  className="inline-flex items-center gap-1.5 h-11 md:h-10 px-4 rounded-lg bg-white/10 hover:bg-white/18 text-rose-50 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
                >
                  {isBuilding ? (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{isBuilding ? 'Pause' : buildPct >= 100 ? 'Replay' : 'Build'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleReplayBuild}
                  aria-label="Restart build from stem"
                  title="Restart build from stem"
                  className="inline-flex items-center justify-center w-11 h-11 md:w-10 md:h-10 rounded-lg bg-white/8 hover:bg-white/16 text-rose-100/85 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-w-[160px] flex items-center gap-3">
                <label
                  htmlFor="build-progress-slider"
                  className="text-xs text-rose-100/70 whitespace-nowrap shrink-0"
                >
                  Rose Bloom
                </label>
                <input
                  id="build-progress-slider"
                  type="range"
                  min={0.01}
                  max={1}
                  step={0.002}
                  value={buildProgress}
                  onChange={(e) => {
                    setIsBuilding(false);
                    setBuildProgress(parseFloat(e.target.value));
                  }}
                  className="rose-slider flex-1 h-10"
                />
                <span className="font-mono-tabular text-xs text-rose-200/85 w-10 text-right shrink-0">
                  {buildPct}%
                </span>
              </div>

              <div className="hidden lg:flex items-center gap-2 text-xs text-rose-100/50 shrink-0">
                <span>Drag to orbit</span>
                <span aria-hidden="true">·</span>
                <span>Scroll to zoom</span>
              </div>
            </div>

            <div className="h-px bg-white/8" />

            {/* Row 2: Material Mode, Palettes, Inscription & Camera Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Segmented Sculpture Mode */}
              <div
                role="group"
                aria-label="Sculpture surface mode"
                className="flex items-center gap-1 p-1 rounded-xl bg-white/6 border border-white/8"
              >
                {MODE_OPTIONS.map((opt) => {
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`h-10 md:h-9 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer ${
                        active
                          ? 'bg-rose-600/90 text-white shadow-sm'
                          : 'text-rose-100/70 hover:text-white hover:bg-white/8'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Palette Presets */}
              <div
                role="group"
                aria-label="Color palette"
                className="flex flex-wrap items-center gap-1.5"
              >
                {PALETTE_LIST.map((p) => {
                  const active = palette === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPalette(p.id)}
                      className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer ${
                        active
                          ? 'bg-white/14 border-rose-300/45 text-white'
                          : 'bg-transparent border-white/8 text-rose-100/70 hover:text-white hover:bg-white/8'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.swatch }}
                      />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Inscription, Orbit & Cinema Actions */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDraftMessage(message);
                    setIsEditingMessage((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer ${
                    isEditingMessage
                      ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                      : 'bg-white/8 hover:bg-white/14 border-white/10 text-rose-100/85'
                  }`}
                >
                  <Type className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Letters</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAutoOrbit((v) => !v)}
                  aria-pressed={autoOrbit}
                  className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer ${
                    autoOrbit
                      ? 'bg-white/14 border-white/25 text-white'
                      : 'bg-white/5 border-white/8 text-rose-100/65 hover:text-white'
                  }`}
                >
                  <span>Auto Orbit</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCinemaBars((v) => !v)}
                  aria-pressed={cinemaBars}
                  aria-label="Toggle cinema frame"
                  title="Toggle cinema frame"
                  className={`inline-flex items-center justify-center w-10 h-10 rounded-lg border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer ${
                    cinemaBars
                      ? 'bg-white/14 border-white/25 text-white'
                      : 'bg-white/5 border-white/8 text-rose-100/65 hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => roseRef.current?.resetView()}
                  aria-label="Reset camera view"
                  title="Reset camera view"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-rose-100/85 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
