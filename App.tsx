// tslint:disable
/* eslint-disable */
import {
  HelpCircle,
  Home,
  Menu,
  Play,
  RotateCw,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  getConfig,
  PALETTE_STOPS,
  PERFECT_CHIME_NOTES,
  STORAGE_KEYS,
  THEME,
} from './constants';
import {createTouchState, useTouchMode, useTouchReset} from './TouchControls';
import {
  clamp,
  createFixedStepper,
  gameAudio,
  GameState,
  MenuOverlay,
  prepareCanvas,
  useAssets,
  useIsMobile,
  useInput,
} from './utils/helper';
import {
  safeGetBool,
  safeGetNumber,
  safeSetBool,
  safeSetNumber,
} from './utils/safeStorage';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';

// 100% self-contained: zero external image/audio/font URLs
const ASSETS_MANIFEST: Record<string, string> = {};

/** Crisp cyberpunk-neon inline SVG speaker (sound on). */
function SoundOnIcon({size = 18}: {size?: number}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_0_6px_rgba(34,211,238,0.75)]">
      <path
        d="M4 9.5H8L13.5 5V19L8 14.5H4V9.5Z"
        stroke="#22d3ee"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="rgba(34,211,238,0.18)"
      />
      <path
        d="M16.5 8.5C17.8 9.6 18.5 10.7 18.5 12C18.5 13.3 17.8 14.4 16.5 15.5"
        stroke="#67e8f9"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19.2 5.8C21.1 7.4 22 9.5 22 12C22 14.5 21.1 16.6 19.2 18.2"
        stroke="#22d3ee"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

/** Crisp cyberpunk-neon inline SVG muted speaker (sound off). */
function SoundOffIcon({size = 18}: {size?: number}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_0_6px_rgba(232,121,249,0.65)]">
      <path
        d="M4 9.5H8L13.5 5V19L8 14.5H4V9.5Z"
        stroke="#c084fc"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="rgba(192,132,252,0.15)"
      />
      <path
        d="M16.5 9L21.5 15M21.5 9L16.5 15"
        stroke="#f472b6"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Crisp cyberpunk-neon inline SVG crown for Best Score badges. */
function CrownIcon({size = 18}: {size?: number}) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.78)}
      viewBox="0 0 24 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]">
      <path
        d="M2.5 14L4 4.5L9 9L12 2.5L15 9L20 4.5L21.5 14H2.5Z"
        stroke="#fbbf24"
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill="rgba(251,191,36,0.22)"
      />
      <line
        x1="3"
        y1="16.5"
        x2="21"
        y2="16.5"
        stroke="#fde047"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Crisp cyberpunk-neon inline SVG 4-point diamond starburst for streak badges. */
function StarburstIcon({size = 14}: {size?: number}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_0_6px_rgba(232,121,249,0.8)]">
      <path
        d="M12 1.5L14.6 9.4L22.5 12L14.6 14.6L12 22.5L9.4 14.6L1.5 12L9.4 9.4L12 1.5Z"
        fill="#f5d0fe"
        stroke="#e879f9"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

export interface AppProps {
  /** Optional modular lifecycle hook fired when a stacking run ends. */
  onGameOver?: (finalScore: number, bestScore: number) => void;
  /** Optional modular lifecycle hook fired when a player uses their single-run revive. */
  onRevive?: (currentScore: number, stackHeight: number) => void;
}

let activeReviveHandler: (() => boolean) | null = null;

/**
 * Modular Second Chance revive hook exposed cleanly alongside onGameOver().
 * Restores the top stack block to a comfortable width, resets camera zoom,
 * keeps score & height intact, and resumes gameplay once per run.
 */
export function triggerRevive(): boolean {
  return activeReviveHandler ? activeReviveHandler() : false;
}

interface TowerBlock {
  x: number;
  y: number;
  width: number;
  height: number;
  layerIndex: number;
  flashAlpha: number;
  widenFlash: number;
}

interface ActiveBlock {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  layerIndex: number;
  trailBuf: number[];
  trailHead: number;
  trailCount: number;
}

interface DebrisPiece {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  alpha: number;
  layerIndex: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  width: number;
  height: number;
  progress: number;
  duration: number;
  color: string;
  isWiden: boolean;
}

interface StarBurstEffect {
  x: number;
  y: number;
  size: number;
  rotation: number;
  vRot: number;
  progress: number;
  duration: number;
  vx: number;
  vy: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingCallout {
  text: string;
  subtext?: string;
  x: number;
  y: number;
  startY: number;
  riseDistance: number;
  alpha: number;
  scale: number;
  color: string;
  subtextColor?: string;
  life: number;
  maxLife: number;
}

interface DustMote {
  nx: number;
  ny: number;
  radius: number;
  speedY: number;
  driftPhase: number;
  alpha: number;
}

interface BgStar {
  nx: number;
  ny: number;
  radius: number;
  parallax: number;
  twinkleSpeed: number;
  twinklePhase: number;
  revealOffset: number;
  color: [number, number, number];
  hasCrossGlint: boolean;
}

interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  centerX: number;
  baseBlockWidth: number;
  travelHalfSpan: number;
  speedScale: number;
  headerSafeTop: number;
  scoreFontSize: number;
  scoreY: number;
  pipY: number;
  streakPillTop: number;
}

interface PaletteSample {
  bgTop: string;
  bgBottom: string;
  blockTop: string;
  blockMid: string;
  blockBottom: string;
  glow: string;
  glowRgb: [number, number, number];
}

interface EdgeGradientSet {
  top: CanvasGradient;
  bottom: CanvasGradient;
  left: CanvasGradient;
  right: CanvasGradient;
  band: number;
}

interface RenderCache {
  width: number;
  height: number;
  blockBevelCanvas: HTMLCanvasElement | null;
  starSpriteCanvas: HTMLCanvasElement | null;
  goldEdges: EdgeGradientSet | null;
  magentaEdges: EdgeGradientSet | null;
  whiteEdges: EdgeGradientSet | null;
  paletteCycle: number;
  layerPaletteCache: PaletteSample[];
  lastMilestoneFontSize: number;
  lastMilestoneFont: string;
  lastScoreFontSize: number;
  lastScoreFont: string;
  calloutMainFont: string;
}

interface SimulationState {
  tower: TowerBlock[];
  activeObj: ActiveBlock;
  active: ActiveBlock | null;
  debris: DebrisPiece[];
  rings: ShockwaveRing[];
  stars: StarBurstEffect[];
  sparks: SparkParticle[];
  callouts: FloatingCallout[];
  dustMotes: DustMote[];
  bgStars: BgStar[];
  cameraY: number;
  targetCameraY: number;
  cameraZoom: number;
  targetCameraZoom: number;
  shakeIntensity: number;
  score: number;
  currentStreak: number;
  bestStreak: number;
  scorePulse: number;
  altitudeColorIndex: number;
  smoothColorIndex: number;
  smoothTowerHeight: number;
  elapsedTime: number;
  nextSpawnSide: -1 | 1;
  hasUsedRevive: boolean;
  feverActive: boolean;
  feverIntensity: number;
  supernovaActive: boolean;
  supernovaIntensity: number;
  supernovaFlash: number;
  reviveFlash: number;
  inputLockTimer: number;
  milestoneFlashes: Record<number, number>;
}

const CALLOUT_MAIN_FONT_WIDE = `800 22px ${THEME.fontDisplay}`;
const CALLOUT_MAIN_FONT_COMPACT = `800 17px ${THEME.fontDisplay}`;
const CALLOUT_SUB_FONT = `700 12px ${THEME.fontDisplay}`;

function readViewportDimensions(rootEl?: HTMLElement | null): {
  width: number;
  height: number;
} {
  if (typeof window === 'undefined') {
    return {width: 1280, height: 720};
  }
  const rect = rootEl?.getBoundingClientRect();
  const rawW =
    window.innerWidth ||
    (rect && rect.width >= 200 ? rect.width : 0) ||
    document.documentElement.clientWidth ||
    1280;
  const rawH =
    window.innerHeight ||
    (rect && rect.height >= 200 ? rect.height : 0) ||
    document.documentElement.clientHeight ||
    720;
  return {
    width: Math.max(240, Math.round(rawW)),
    height: Math.max(240, Math.round(rawH)),
  };
}

function computeViewportMetrics(
  width: number,
  height: number,
  measuredHeaderH = 0,
): ViewportMetrics {
  const w = Math.max(240, Math.round(width));
  const h = Math.max(240, Math.round(height));
  const dpr =
    typeof window !== 'undefined'
      ? Math.min(window.devicePixelRatio || 1, 2)
      : 1;
  const centerX = w * 0.5;
  const baseBlockWidth = Math.min(w * 0.45, 260);
  const sideMargin = clamp(w * 0.04, 12, 32);
  const maxSafeHalfSpan = Math.max(
    baseBlockWidth * 0.72,
    w * 0.5 - sideMargin,
  );
  const desiredHalfSpan = Math.min(
    getConfig('travelHalfSpan') as number,
    Math.max(baseBlockWidth * 1.45, w * 0.34),
  );
  const travelHalfSpan = Math.min(maxSafeHalfSpan, desiredHalfSpan);
  const travelDist = Math.max(120, 2 * travelHalfSpan - baseBlockWidth);
  const speedScale = clamp(Math.pow(travelDist / 460, 0.65), 0.56, 1.0);

  const isShort = h <= 450;
  const headerSafeTop = Math.max(
    isShort ? 42 : 48,
    Math.ceil(measuredHeaderH) + (isShort ? 4 : 6),
  );
  const scoreFontSize = Math.round(clamp(h * 0.096, 34, 72));
  const scoreY = Math.round(headerSafeTop + scoreFontSize * 0.52);
  const pipY = Math.round(
    scoreY + scoreFontSize * 0.5 + (isShort ? 7 : 11),
  );
  const streakPillTop = pipY + (isShort ? 10 : 14);

  return {
    width: w,
    height: h,
    dpr,
    centerX,
    baseBlockWidth,
    travelHalfSpan,
    speedScale,
    headerSafeTop,
    scoreFontSize,
    scoreY,
    pipY,
    streakPillTop,
  };
}

function clearActiveTrail(a: ActiveBlock): void {
  a.trailHead = 0;
  a.trailCount = 0;
}

function pushActiveTrail(a: ActiveBlock, x: number, maxLen: number): void {
  if (maxLen <= 0) return;
  if (a.trailBuf.length < maxLen) {
    a.trailBuf.length = maxLen;
  }
  a.trailHead = (a.trailHead - 1 + maxLen) % maxLen;
  a.trailBuf[a.trailHead] = x;
  if (a.trailCount < maxLen) {
    a.trailCount += 1;
  }
}

function swapRemoveAt<T>(arr: T[], idx: number): void {
  const last = arr.length - 1;
  if (idx !== last) {
    arr[idx] = arr[last];
  }
  arr.pop();
}

function createBlockBevelSprite(blockHeight: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = Math.max(8, Math.round(blockHeight));
  const bctx = c.getContext('2d');
  if (!bctx) return null;

  const vGrad = bctx.createLinearGradient(0, 0, 0, c.height);
  vGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  vGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  vGrad.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
  bctx.fillStyle = vGrad;
  bctx.fillRect(0, 0, c.width, c.height);

  const hGrad = bctx.createLinearGradient(0, 0, c.width, 0);
  hGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  hGrad.addColorStop(0.25, 'rgba(255, 255, 255, 0.03)');
  hGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.03)');
  hGrad.addColorStop(1, 'rgba(255, 255, 255, 0.22)');
  bctx.fillStyle = hGrad;
  bctx.fillRect(0, 0, c.width, c.height);

  return c;
}

function createStarBurstSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const sctx = c.getContext('2d');
  if (!sctx) return null;

  const haloR = half * 0.82;
  const haloGrad = sctx.createRadialGradient(half, half, 0, half, half, haloR);
  haloGrad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  haloGrad.addColorStop(0.32, 'rgba(34, 211, 238, 0.58)');
  haloGrad.addColorStop(0.68, 'rgba(232, 121, 249, 0.22)');
  haloGrad.addColorStop(1, 'rgba(232, 121, 249, 0)');
  sctx.fillStyle = haloGrad;
  sctx.beginPath();
  sctx.arc(half, half, haloR, 0, Math.PI * 2);
  sctx.fill();

  const traceDiamond = (outer: number, inner: number) => {
    sctx.beginPath();
    sctx.moveTo(half, half - outer);
    sctx.lineTo(half + inner, half - inner);
    sctx.lineTo(half + outer, half);
    sctx.lineTo(half + inner, half + inner);
    sctx.lineTo(half, half + outer);
    sctx.lineTo(half - inner, half + inner);
    sctx.lineTo(half - outer, half);
    sctx.lineTo(half - inner, half - inner);
    sctx.closePath();
  };

  // Layered low-alpha cyan bloom around the diamond (zero shadowBlur)
  sctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
  traceDiamond(half * 0.94, half * 0.2);
  sctx.fill();

  sctx.fillStyle = 'rgba(103, 232, 249, 0.45)';
  traceDiamond(half * 0.86, half * 0.15);
  sctx.fill();

  // Sharp incandescent white core rays
  sctx.fillStyle = '#ffffff';
  traceDiamond(half * 0.8, half * 0.11);
  sctx.fill();

  return c;
}

function createEdgeGradientSet(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  band: number,
  rgb: [number, number, number],
  peakAlpha: number,
): EdgeGradientSet {
  const peak = rgbStr(rgb, peakAlpha);
  const zero = rgbStr(rgb, 0);

  const top = ctx.createLinearGradient(0, 0, 0, band);
  top.addColorStop(0, peak);
  top.addColorStop(1, zero);

  const bottom = ctx.createLinearGradient(0, height, 0, height - band);
  bottom.addColorStop(0, peak);
  bottom.addColorStop(1, zero);

  const left = ctx.createLinearGradient(0, 0, band, 0);
  left.addColorStop(0, peak);
  left.addColorStop(1, zero);

  const right = ctx.createLinearGradient(width, 0, width - band, 0);
  right.addColorStop(0, peak);
  right.addColorStop(1, zero);

  return {top, bottom, left, right, band};
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    Math.round(lerpNum(a[0], b[0], t)),
    Math.round(lerpNum(a[1], b[1], t)),
    Math.round(lerpNum(a[2], b[2], t)),
  ];
}

function rgbStr(c: [number, number, number], alpha = 1): string {
  return alpha >= 1
    ? `rgb(${c[0]}, ${c[1]}, ${c[2]})`
    : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
}

function samplePalette(layerIndex: number): PaletteSample {
  const cycle = Math.max(5, getConfig('paletteCycleLayers') as number);
  const count = PALETTE_STOPS.length;
  const wrapped = (((layerIndex % cycle) + cycle) % cycle) / cycle;
  const scaled = wrapped * count;
  const idx0 = Math.floor(scaled) % count;
  const idx1 = (idx0 + 1) % count;
  const t = scaled - Math.floor(scaled);
  const s0 = PALETTE_STOPS[idx0];
  const s1 = PALETTE_STOPS[idx1];

  const bgTop = lerpRgb(s0.bgTop, s1.bgTop, t);
  const bgBottom = lerpRgb(s0.bgBottom, s1.bgBottom, t);
  const blockTop = lerpRgb(s0.blockTop, s1.blockTop, t);
  const blockBottom = lerpRgb(s0.blockBottom, s1.blockBottom, t);
  const blockMid = lerpRgb(blockTop, blockBottom, 0.5);
  const glow = lerpRgb(s0.glow, s1.glow, t);

  return {
    bgTop: rgbStr(bgTop),
    bgBottom: rgbStr(bgBottom),
    blockTop: rgbStr(blockTop),
    blockMid: rgbStr(blockMid),
    blockBottom: rgbStr(blockBottom),
    glow: rgbStr(glow),
    glowRgb: glow,
  };
}

function getLayerPalette(cache: RenderCache, layerIndex: number): PaletteSample {
  const cycle = cache.paletteCycle;
  const idx = ((Math.floor(layerIndex) % cycle) + cycle) % cycle;
  return cache.layerPaletteCache[idx] ?? samplePalette(layerIndex);
}

function createDustMotes(): DustMote[] {
  const count = getConfig('dustMoteCount') as number;
  const motes: DustMote[] = [];
  for (let i = 0; i < count; i++) {
    motes.push({
      nx: Math.random(),
      ny: Math.random(),
      radius: 1 + Math.random() * 2.2,
      speedY: 8 + Math.random() * 20,
      driftPhase: Math.random() * Math.PI * 2,
      alpha: 0.14 + Math.random() * 0.36,
    });
  }
  return motes;
}

const STAR_TINTS: readonly [number, number, number][] = [
  [248, 250, 255],
  [224, 242, 254],
  [254, 243, 199],
  [237, 233, 254],
];

function createBgStars(): BgStar[] {
  const count = getConfig('bgStarCount') as number;
  const stars: BgStar[] = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      nx: Math.random(),
      ny: Math.pow(Math.random(), 1.2) * 0.94,
      radius: 0.75 + Math.random() * 1.85,
      parallax: 0.05 + Math.random() * 0.13,
      twinkleSpeed: 1.5 + Math.random() * 3.1,
      twinklePhase: Math.random() * Math.PI * 2,
      revealOffset: Math.random() * 0.72,
      color: STAR_TINTS[i % STAR_TINTS.length],
      hasCrossGlint: Math.random() < 0.24,
    });
  }
  return stars;
}

function computeSlideSpeed(
  layerCount: number,
  assistActive: boolean,
  speedScale = 1,
): number {
  const base = getConfig('baseSlideSpeed') as number;
  const inc = getConfig('speedIncrementPerLayer') as number;
  const maxSpeed = getConfig('maxSlideSpeed') as number;
  const raw = Math.min(maxSpeed, base + layerCount * inc) * speedScale;
  return assistActive
    ? raw * (getConfig('assistSpeedMultiplier') as number)
    : raw;
}

export default function App({onGameOver, onRevive}: AppProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(false);
  const stepperRef = useRef<ReturnType<typeof createFixedStepper>>();
  const renderCacheRef = useRef<RenderCache | null>(null);
  const streakPillRef = useRef<HTMLDivElement>(null);
  const streakAnimRef = useRef<Animation | null>(null);

  // --- GLOBAL PAUSE & INPUT REFS ---
  const lastCancelRef = useRef(false);
  const wasConfirmRef = useRef(false);
  const wasGamepadConfirmRef = useRef(false);
  const wasGamepadPauseRef = useRef(false);

  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');

  // --- ASSETS (100% self-contained inline SVGs & procedural audio) ---
  const {isReady: assetsReady} = useAssets(ASSETS_MANIFEST);

  // --- RESPONSIVE & TOUCH DETECTION ---
  const isMobile = useIsMobile();
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  // --- FULL-BLEED DYNAMIC VIEWPORT METRICS (PORTRAIT & LANDSCAPE) ---
  const [viewport, setViewport] = useState<ViewportMetrics>(() => {
    const dims = readViewportDimensions();
    return computeViewportMetrics(dims.width, dims.height);
  });
  const viewportRef = useRef<ViewportMetrics>(viewport);

  if (!stepperRef.current) {
    const stepMs = getConfig('stepMs') as number;
    const maxSubSteps = getConfig('maxSubSteps') as number;
    stepperRef.current = createFixedStepper(stepMs, maxSubSteps);
  }

  const resetStepper = useCallback(() => {
    lastTimeRef.current = 0;
    stepperRef.current?.reset();
  }, []);

  // --- PERSISTENT BEST SCORE, BEST STREAK & AUDIO PREFERENCES (SAFE STORAGE) ---
  const [bestScore, setBestScore] = useState<number>(() =>
    safeGetNumber(STORAGE_KEYS.bestScore, 0),
  );
  const bestScoreRef = useRef<number>(bestScore);
  bestScoreRef.current = bestScore;

  const [bestStreak, setBestStreak] = useState<number>(() =>
    safeGetNumber(STORAGE_KEYS.bestStreak, 0),
  );
  const bestStreakRef = useRef<number>(bestStreak);
  bestStreakRef.current = bestStreak;

  const [isNewBest, setIsNewBest] = useState<boolean>(false);
  const isNewBestRef = useRef<boolean>(false);
  const [isNewBestStreak, setIsNewBestStreak] = useState<boolean>(false);
  const isNewBestStreakRef = useRef<boolean>(false);
  const [streakHud, setStreakHud] = useState<number>(0);
  const streakHudRef = useRef<number>(0);
  const [displayedStreak, setDisplayedStreak] = useState<number>(0);
  const displayedStreakRef = useRef<number>(0);
  const [hasUsedRevive, setHasUsedRevive] = useState<boolean>(false);
  const hasUsedReviveRef = useRef<boolean>(false);
  hasUsedReviveRef.current = hasUsedRevive;

  // Lightweight ref-driven pulse on Live Streak Pill (zero React key remounts)
  const triggerStreakPillPulse = useCallback(() => {
    const runPulse = () => {
      const el = streakPillRef.current;
      if (!el || typeof el.animate !== 'function') return;
      try {
        streakAnimRef.current?.cancel();
        streakAnimRef.current = el.animate(
          [
            {transform: 'scale(1)', filter: 'brightness(1)'},
            {transform: 'scale(1.2)', filter: 'brightness(1.45)', offset: 0.35},
            {transform: 'scale(1)', filter: 'brightness(1)'},
          ],
          {duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)'},
        );
      } catch {
        // Ignore environments without Web Animations API
      }
    };
    if (streakPillRef.current) {
      runPulse();
    } else {
      requestAnimationFrame(runPulse);
    }
  }, []);

  const [sfxMuted, setSfxMuted] = useState<boolean>(() =>
    safeGetBool(STORAGE_KEYS.sfxMuted, false),
  );
  const [musicMuted, setMusicMuted] = useState<boolean>(() =>
    safeGetBool(STORAGE_KEYS.musicMuted, false),
  );

  // Assist toggle (OFF by default, shown in Game Menu on every device)
  const [assistOn, setAssistOn] = useState<boolean>(false);
  const assistOnRef = useRef<boolean>(assistOn);
  assistOnRef.current = assistOn;

  // Separate overlay states so opening Game Menu / How to Play / Auto-Pause keeps gameState === 'PLAYING'
  const [isGameMenuOpen, setIsGameMenuOpen] = useState<boolean>(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState<boolean>(false);
  const [isAutoPaused, setIsAutoPaused] = useState<boolean>(false);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(false);
  const isGameMenuOpenRef = useRef<boolean>(isGameMenuOpen);
  isGameMenuOpenRef.current = isGameMenuOpen;
  const isHowToPlayOpenRef = useRef<boolean>(isHowToPlayOpen);
  isHowToPlayOpenRef.current = isHowToPlayOpen;
  const isAutoPausedRef = useRef<boolean>(isAutoPaused);
  isAutoPausedRef.current = isAutoPaused;
  const isTabHiddenRef = useRef<boolean>(isTabHidden);
  isTabHiddenRef.current = isTabHidden;

  // Single guarded RAF loop helper: cancels any prior rafIdRef cleanly before scheduling
  const loopFnRef = useRef<(time: number) => void>(() => {});
  const ensureSingleRafLoop = useCallback(() => {
    if (!isMountedRef.current) return;
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastTimeRef.current = 0;
    stepperRef.current?.reset();
    rafIdRef.current = requestAnimationFrame((t) => loopFnRef.current(t));
  }, []);

  // Initialize audio volumes & persisted mute states
  useEffect(() => {
    gameAudio.setVolume(getConfig('defaultSfxVolume') as number);
    gameAudio.setMuted(sfxMuted);
  }, [sfxMuted]);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      assetsReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = initialLevel;
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  // Reset touch tracking on status/menu transitions (placed strictly after useState declarations)
  useTouchReset(touchRef, gameState.status, showTouchControls, isGameMenuOpen);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey =
      gameState.status !== 'START' || isGameMenuOpen || isHowToPlayOpen;
    (window as CustomWindow).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, isGameMenuOpen, isHowToPlayOpen]);

  const inputRef = useInput(canvasRef, true);

  // --- SIMULATION STATE REF (60 FPS, ZERO REACT RE-RENDERS, IN-PLACE ARRAY REUSE) ---
  // All horizontal coordinates (x) are stored relative to tower center (0 = viewportWidth / 2).
  const resetSimInPlace = useCallback(
    (sim: SimulationState, seedScore = 0): void => {
      const vp = viewportRef.current;
      const baseWidth = vp.baseBlockWidth;
      const blockH = getConfig('blockHeight') as number;
      const baseY = vp.height * 0.72;
      const span = vp.travelHalfSpan;
      const speed = computeSlideSpeed(0, assistOnRef.current, vp.speedScale);
      const targetCamY =
        baseY - vp.height * (getConfig('cameraTargetRatioY') as number);

      // Clear mutable arrays in place without reallocating containers or regenerating stars/dust
      sim.tower.length = 0;
      sim.tower.push({
        x: -baseWidth * 0.5,
        y: baseY,
        width: baseWidth,
        height: blockH,
        layerIndex: seedScore,
        flashAlpha: 0,
        widenFlash: 0,
      });

      sim.debris.length = 0;
      sim.rings.length = 0;
      sim.stars.length = 0;
      sim.sparks.length = 0;
      sim.callouts.length = 0;
      for (const k in sim.milestoneFlashes) {
        delete sim.milestoneFlashes[k];
      }

      const active = sim.activeObj;
      active.x = -span;
      active.y = baseY - blockH;
      active.width = baseWidth;
      active.height = blockH;
      active.vx = speed;
      active.layerIndex = seedScore + 1;
      clearActiveTrail(active);
      sim.active = active;

      sim.cameraY = targetCamY;
      sim.targetCameraY = targetCamY;
      sim.cameraZoom = 1;
      sim.targetCameraZoom = 1;
      sim.shakeIntensity = 0;
      sim.score = seedScore;
      sim.currentStreak = 0;
      sim.bestStreak = 0;
      sim.scorePulse = 0;
      sim.altitudeColorIndex = seedScore;
      sim.smoothColorIndex = seedScore;
      sim.smoothTowerHeight = 0;
      sim.elapsedTime = 0;
      sim.nextSpawnSide = 1;
      sim.hasUsedRevive = false;
      sim.feverActive = false;
      sim.feverIntensity = 0;
      sim.supernovaActive = false;
      sim.supernovaIntensity = 0;
      sim.supernovaFlash = 0;
      sim.reviveFlash = 0;
      sim.inputLockTimer = 0;
    },
    [],
  );

  const simRef = useRef<SimulationState | null>(null);
  if (!simRef.current) {
    const maxTrail = Math.max(1, getConfig('trailLength') as number);
    const activeObj: ActiveBlock = {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      vx: 0,
      layerIndex: 1,
      trailBuf: new Array<number>(maxTrail).fill(0),
      trailHead: 0,
      trailCount: 0,
    };
    const initialSim: SimulationState = {
      tower: [],
      activeObj,
      active: activeObj,
      debris: [],
      rings: [],
      stars: [],
      sparks: [],
      callouts: [],
      dustMotes: createDustMotes(),
      bgStars: createBgStars(),
      cameraY: 0,
      targetCameraY: 0,
      cameraZoom: 1,
      targetCameraZoom: 1,
      shakeIntensity: 0,
      score: 0,
      currentStreak: 0,
      bestStreak: 0,
      scorePulse: 0,
      altitudeColorIndex: 0,
      smoothColorIndex: 0,
      smoothTowerHeight: 0,
      elapsedTime: 0,
      nextSpawnSide: 1,
      hasUsedRevive: false,
      feverActive: false,
      feverIntensity: 0,
      supernovaActive: false,
      supernovaIntensity: 0,
      supernovaFlash: 0,
      reviveFlash: 0,
      inputLockTimer: 0,
      milestoneFlashes: {},
    };
    resetSimInPlace(initialSim, 0);
    simRef.current = initialSim;
  }

  // --- ZERO-SHADOWBLUR CACHE BUILDER (CALLED ON RESIZE / ORIENTATION CHANGE) ---
  const ensureRenderCache = useCallback(
    (ctx: CanvasRenderingContext2D, vp: ViewportMetrics): RenderCache => {
      const cycle = Math.max(
        5,
        Math.round(getConfig('paletteCycleLayers') as number),
      );
      const blockH = getConfig('blockHeight') as number;
      let cache = renderCacheRef.current;
      if (
        !cache ||
        cache.width !== vp.width ||
        cache.height !== vp.height ||
        cache.paletteCycle !== cycle
      ) {
        let layerPaletteCache = cache?.layerPaletteCache;
        if (!layerPaletteCache || cache?.paletteCycle !== cycle) {
          layerPaletteCache = new Array(cycle);
          for (let i = 0; i < cycle; i++) {
            layerPaletteCache[i] = samplePalette(i);
          }
        }
        const minDim = Math.min(vp.width, vp.height);
        const goldBand = Math.round(clamp(minDim * 0.08, 30, 56));
        const magBand = Math.round(clamp(minDim * 0.095, 36, 68));
        const whiteBand = Math.round(clamp(minDim * 0.09, 34, 64));
        cache = {
          width: vp.width,
          height: vp.height,
          blockBevelCanvas:
            cache?.blockBevelCanvas ?? createBlockBevelSprite(blockH),
          starSpriteCanvas:
            cache?.starSpriteCanvas ?? createStarBurstSprite(),
          goldEdges: createEdgeGradientSet(
            ctx,
            vp.width,
            vp.height,
            goldBand,
            [251, 191, 36],
            0.52,
          ),
          magentaEdges: createEdgeGradientSet(
            ctx,
            vp.width,
            vp.height,
            magBand,
            [244, 114, 232],
            0.54,
          ),
          whiteEdges: createEdgeGradientSet(
            ctx,
            vp.width,
            vp.height,
            whiteBand,
            [255, 255, 255],
            0.68,
          ),
          paletteCycle: cycle,
          layerPaletteCache,
          lastMilestoneFontSize: 13,
          lastMilestoneFont: `700 13px ${THEME.fontDisplay}`,
          lastScoreFontSize: vp.scoreFontSize,
          lastScoreFont: `900 ${vp.scoreFontSize}px ${THEME.fontDisplay}`,
          calloutMainFont:
            vp.width < 430
              ? CALLOUT_MAIN_FONT_COMPACT
              : CALLOUT_MAIN_FONT_WIDE,
        };
        renderCacheRef.current = cache;
      }
      return cache;
    },
    [],
  );

  // --- DYNAMIC RESIZE & ORIENTATION CHANGE SYNC (FULL VIEWPORT + DPR + PROPORTIONAL RESCALE) ---
  const syncViewportRef = useRef<() => void>(() => {});

  useEffect(() => {
    let orientTimer: number | null = null;
    let orientRaf: number | null = null;

    const syncViewport = () => {
      const dims = readViewportDimensions(rootRef.current);
      const measuredHeaderH =
        headerRef.current?.getBoundingClientRect().height ?? 0;
      const prev = viewportRef.current;
      const next = computeViewportMetrics(
        dims.width,
        dims.height,
        measuredHeaderH,
      );
      const sizeChanged =
        prev.width !== next.width ||
        prev.height !== next.height ||
        prev.dpr !== next.dpr ||
        prev.headerSafeTop !== next.headerSafeTop;

      viewportRef.current = next;

      const canvas = canvasRef.current;
      if (canvas) {
        const pixelW = Math.round(next.width * next.dpr);
        const pixelH = Math.round(next.height * next.dpr);
        if (canvas.width !== pixelW || canvas.height !== pixelH) {
          canvas.width = pixelW;
          canvas.height = pixelH;
        }
        const ctx =
          ctxRef.current && ctxRef.current.canvas === canvas
            ? ctxRef.current
            : canvas.getContext('2d');
        if (ctx) {
          ctxRef.current = ctx;
          ctx.setTransform(next.dpr, 0, 0, next.dpr, 0, 0);
          ensureRenderCache(ctx, next);
        }
      }

      if (sizeChanged && simRef.current && simRef.current.tower.length > 0) {
        const sim = simRef.current;
        const widthRatio =
          prev.baseBlockWidth > 0
            ? next.baseBlockWidth / prev.baseBlockWidth
            : 1;

        if (Math.abs(widthRatio - 1) > 0.0005) {
          for (let i = 0; i < sim.tower.length; i++) {
            sim.tower[i].x *= widthRatio;
            sim.tower[i].width *= widthRatio;
          }
          // Anchor base foundation block with zero cumulative rounding drift
          sim.tower[0].width = next.baseBlockWidth;
          sim.tower[0].x = -next.baseBlockWidth * 0.5;

          if (sim.active) {
            sim.active.x *= widthRatio;
            sim.active.width =
              sim.tower.length === 1
                ? next.baseBlockWidth
                : sim.active.width * widthRatio;
            const minX = -next.travelHalfSpan;
            const maxX = next.travelHalfSpan - sim.active.width;
            sim.active.x = clamp(sim.active.x, minX, maxX);
            for (let i = 0; i < sim.active.trailBuf.length; i++) {
              sim.active.trailBuf[i] *= widthRatio;
            }
          }
          for (let i = 0; i < sim.debris.length; i++) {
            sim.debris[i].x *= widthRatio;
            sim.debris[i].width *= widthRatio;
          }
          for (let i = 0; i < sim.rings.length; i++) {
            sim.rings[i].x *= widthRatio;
            sim.rings[i].width *= widthRatio;
          }
          for (let i = 0; i < sim.stars.length; i++) {
            sim.stars[i].x *= widthRatio;
          }
          for (let i = 0; i < sim.sparks.length; i++) {
            sim.sparks[i].x *= widthRatio;
          }
          const maxCalloutOffset = Math.max(0, next.width * 0.5 - 96);
          for (let i = 0; i < sim.callouts.length; i++) {
            sim.callouts[i].x = clamp(
              sim.callouts[i].x * widthRatio,
              -maxCalloutOffset,
              maxCalloutOffset,
            );
          }
        } else if (sim.active) {
          const minX = -next.travelHalfSpan;
          const maxX = next.travelHalfSpan - sim.active.width;
          sim.active.x = clamp(sim.active.x, minX, maxX);
        }

        // Re-frame camera cleanly for the new viewport height & orientation
        const topBlock = sim.tower[sim.tower.length - 1];
        const blockH = getConfig('blockHeight') as number;
        if (gameStateRef.current.status === 'GAME_OVER') {
          const bottomY = sim.tower[0].y + blockH;
          const topY = topBlock.y;
          const towerSpan = Math.max(180, bottomY - topY + 120);
          const usableH = Math.max(160, next.height - next.headerSafeTop);
          const fitZoom = clamp((usableH * 0.72) / towerSpan, 0.22, 1);
          sim.targetCameraZoom = fitZoom;
          sim.cameraZoom = fitZoom;
          const towerMidY = (topY + bottomY) * 0.5;
          sim.targetCameraY = towerMidY - next.height * 0.52;
          sim.cameraY = sim.targetCameraY;
        } else {
          const targetRatioY = getConfig('cameraTargetRatioY') as number;
          sim.targetCameraY = topBlock.y - next.height * targetRatioY;
          sim.cameraY = sim.targetCameraY;
        }
      }

      if (sizeChanged) {
        setViewport(next);
      }
    };

    syncViewportRef.current = syncViewport;

    const handleOrientationChange = () => {
      syncViewport();
      if (orientRaf !== null) cancelAnimationFrame(orientRaf);
      orientRaf = requestAnimationFrame(syncViewport);
      if (orientTimer !== null) window.clearTimeout(orientTimer);
      orientTimer = window.setTimeout(syncViewport, 120);
    };

    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', handleOrientationChange);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && rootRef.current) {
      ro = new ResizeObserver(syncViewport);
      ro.observe(rootRef.current);
      if (headerRef.current) {
        ro.observe(headerRef.current);
      }
    }

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', handleOrientationChange);
      vv?.removeEventListener('resize', syncViewport);
      ro?.disconnect();
      if (orientRaf !== null) cancelAnimationFrame(orientRaf);
      if (orientTimer !== null) window.clearTimeout(orientTimer);
    };
  }, [ensureRenderCache, assetsReady]);

  // Keep modular lifecycle callback refs fresh
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;
  const onReviveRef = useRef(onRevive);
  onReviveRef.current = onRevive;

  // --- REVIVE HARMONIC CHIME ---
  const playReviveChime = useCallback(() => {
    gameAudio.resume();
    gameAudio.playPowerupChime();
    gameAudio.playTone({
      type: 'sine',
      freq: 523.25,
      freqTo: 783.99,
      dur: 0.32,
      gain: 0.11,
    });
    gameAudio.playTone({
      type: 'triangle',
      freq: 659.25,
      freqTo: 1046.5,
      dur: 0.38,
      gain: 0.08,
    });
  }, []);

  // --- HARMONIC PERFECT CHIME SYNTHESIS (via gameAudio.playTone) ---
  const playPerfectHarmonicChime = useCallback(
    (streak: number, isWidenMilestone: boolean, isSupernova = false) => {
      const noteIdx = Math.min(
        Math.max(0, streak - 1),
        PERFECT_CHIME_NOTES.length - 1,
      );
      const fundamental = PERFECT_CHIME_NOTES[noteIdx];
      // Shimmering dual-oscillator glass bell chord
      gameAudio.playTone({
        type: 'sine',
        freq: fundamental,
        freqTo: fundamental * 1.004,
        dur: isSupernova ? 0.42 : 0.34,
        gain: isSupernova ? 0.16 : 0.14,
      });
      gameAudio.playTone({
        type: 'triangle',
        freq: fundamental * 1.5,
        freqTo: fundamental * 1.503,
        dur: isSupernova ? 0.3 : 0.24,
        gain: isSupernova ? 0.075 : 0.06,
      });
      gameAudio.playTone({
        type: 'sine',
        freq: fundamental * 2,
        dur: isSupernova ? 0.28 : 0.18,
        gain: isSupernova ? 0.065 : 0.045,
      });
      if (isSupernova) {
        // Radiant crystalline upper harmonic shimmer on Supernova placements
        gameAudio.playTone({
          type: 'triangle',
          freq: Math.min(3520, fundamental * 2.5),
          freqTo: Math.min(3951, fundamental * 2.52),
          dur: 0.22,
          gain: 0.05,
        });
      }
      if (isWidenMilestone) {
        gameAudio.playPowerupChime();
      }
    },
    [],
  );

  // --- CENTRALIZED RESET & RUN START (IN-PLACE ARRAY REUSE) ---
  const resetGameState = useCallback(
    (level: number, score: number) => {
      if (simRef.current) {
        resetSimInPlace(simRef.current, score);
      }
      resetStepper();
      if (isNewBestRef.current) {
        isNewBestRef.current = false;
        setIsNewBest(false);
      }
      if (isNewBestStreakRef.current) {
        isNewBestStreakRef.current = false;
        setIsNewBestStreak(false);
      }
      if (streakHudRef.current !== 0) {
        streakHudRef.current = 0;
        setStreakHud(0);
      }
      if (displayedStreakRef.current !== 0) {
        displayedStreakRef.current = 0;
        setDisplayedStreak(0);
      }
      if (hasUsedReviveRef.current) {
        hasUsedReviveRef.current = false;
        setHasUsedRevive(false);
      }
      if (isGameMenuOpenRef.current) {
        isGameMenuOpenRef.current = false;
        setIsGameMenuOpen(false);
      }
      if (isHowToPlayOpenRef.current) {
        isHowToPlayOpenRef.current = false;
        setIsHowToPlayOpen(false);
      }
      if (isAutoPausedRef.current) {
        isAutoPausedRef.current = false;
        setIsAutoPaused(false);
      }
      wasConfirmRef.current = true; // prevent held Space from dropping immediately on frame 1
      levelStartScoreRef.current = score;
      prevLevelRef.current = level;
      runWonRef.current = false;
      // Blur any focused HUD/Menu button so Spacebar cleanly drops blocks
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [resetSimInPlace, resetStepper],
  );

  // --- SECOND CHANCE CONTINUE / MODULAR REVIVE HANDLER ---
  const performRevive = useCallback((): boolean => {
    const sim = simRef.current;
    if (
      !sim ||
      gameStateRef.current.status !== 'GAME_OVER' ||
      hasUsedReviveRef.current ||
      !sim.tower.length
    ) {
      return false;
    }

    const vp = viewportRef.current;
    const topBlock = sim.tower[sim.tower.length - 1];
    const blockH = getConfig('blockHeight') as number;
    const initialW = vp.baseBlockWidth;
    const reviveMinW = Math.round(
      initialW * (getConfig('reviveWidthRatio') as number),
    );
    const targetW = Math.min(initialW, Math.max(topBlock.width, reviveMinW));
    const prevCenter = topBlock.x + topBlock.width * 0.5;
    const span = vp.travelHalfSpan;
    const minX = -span + 8;
    const maxX = span - 8 - targetW;
    const restoredX = clamp(prevCenter - targetW * 0.5, minX, maxX);

    // Restore top stack block cleanly with celebratory pulse
    topBlock.x = restoredX;
    topBlock.width = targetW;
    topBlock.flashAlpha = 1;
    topBlock.widenFlash = 1;

    // Mark single-use revive consumed for this run
    sim.hasUsedRevive = true;
    hasUsedReviveRef.current = true;
    setHasUsedRevive(true);

    // Clear mutable effect arrays in place without reallocating containers
    sim.debris.length = 0;
    sim.rings.length = 0;
    sim.stars.length = 0;
    sim.sparks.length = 0;
    sim.callouts.length = 0;
    sim.currentStreak = 0;
    sim.feverActive = false;
    sim.supernovaActive = false;
    sim.supernovaFlash = 0;
    if (streakHudRef.current !== 0) {
      streakHudRef.current = 0;
      setStreakHud(0);
    }
    if (displayedStreakRef.current !== 0) {
      displayedStreakRef.current = 0;
      setDisplayedStreak(0);
    }
    sim.reviveFlash = 1;
    sim.shakeIntensity = 4.5;
    sim.targetCameraZoom = 1;
    const targetRatioY = getConfig('cameraTargetRatioY') as number;
    sim.targetCameraY = topBlock.y - vp.height * targetRatioY;

    // Celebratory revive rings, sparks, starbursts, and callout
    sim.rings.push(
      {
        x: restoredX,
        y: topBlock.y,
        width: targetW,
        height: blockH,
        progress: 0,
        duration: 0.72,
        color: THEME.accentGold,
        isWiden: true,
      },
      {
        x: restoredX,
        y: topBlock.y,
        width: targetW,
        height: blockH,
        progress: 0.12,
        duration: 0.65,
        color: THEME.accentCyan,
        isWiden: true,
      },
    );

    const starBaseSize = getConfig('assetPerfectStarBurstHeight') as number;
    for (let i = 0; i < 5; i++) {
      const frac = i / 4;
      sim.stars.push({
        x: restoredX + targetW * frac,
        y: topBlock.y + blockH * 0.5,
        size: starBaseSize * 1.1,
        rotation: Math.random() * Math.PI * 0.5,
        vRot: (Math.random() > 0.5 ? 1 : -1) * 1.8,
        progress: 0,
        duration: 0.75,
        vx: (frac - 0.5) * 140,
        vy: -55 - Math.random() * 55,
      });
    }

    for (let i = 0; i < 20; i++) {
      const sx = restoredX + Math.random() * targetW;
      const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const spd = 90 + Math.random() * 170;
      sim.sparks.push({
        x: sx,
        y: topBlock.y + blockH * 0.5,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        radius: 1.8 + Math.random() * 2.4,
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
        color: i % 2 === 0 ? THEME.accentGold : THEME.accentCyan,
      });
    }

    sim.callouts.push({
      text: 'SECOND CHANCE!',
      subtext: 'WIDTH RESTORED',
      x: restoredX + targetW / 2,
      y: topBlock.y - 24,
      startY: topBlock.y - 24,
      riseDistance: 52,
      alpha: 1,
      scale: 1.12,
      color: THEME.accentGold,
      subtextColor: '#a5f3fc',
      life: 0,
      maxLife: 1.15,
    });

    // Reuse pre-allocated activeObj & ring buffer cleanly above the restored top block
    const spawnSide = sim.nextSpawnSide;
    sim.nextSpawnSide = spawnSide === 1 ? -1 : 1;
    const spawnX = spawnSide === -1 ? -span : span - topBlock.width;
    const speed = computeSlideSpeed(
      sim.tower.length - 1,
      assistOnRef.current,
      vp.speedScale,
    );

    const active = sim.activeObj;
    active.x = spawnX;
    active.y = topBlock.y - blockH;
    active.width = topBlock.width;
    active.height = blockH;
    active.vx = spawnSide === -1 ? speed : -speed;
    active.layerIndex = topBlock.layerIndex + 1;
    clearActiveTrail(active);
    sim.active = active;

    // Prevent the revive click/tap/Space from accidentally dropping the newly spawned block
    sim.inputLockTimer = 0.26;
    wasConfirmRef.current = true;
    wasGamepadConfirmRef.current = true;
    if (isAutoPausedRef.current) {
      isAutoPausedRef.current = false;
      setIsAutoPaused(false);
    }
    ensureSingleRafLoop();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    playReviveChime();

    setGameState((prev) => ({
      ...prev,
      status: 'PLAYING',
    }));

    onReviveRef.current?.(sim.score, Math.max(0, sim.tower.length - 1));
    return true;
  }, [playReviveChime, ensureSingleRafLoop]);

  useEffect(() => {
    activeReviveHandler = performRevive;
    return () => {
      if (activeReviveHandler === performRevive) {
        activeReviveHandler = null;
      }
    };
  }, [performRevive]);

  // Starts a run. Reset per-run entities here.
  const startRun = useCallback(
    (level: number, score: number) => {
      resetGameState(level, score);
      ensureSingleRafLoop();
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level,
        score,
      }));
      gameAudio.resume();
      gameAudio.playConfirmSelect();

      if (sdk) {
        sdk.startGame();
      }
    },
    [resetGameState, ensureSingleRafLoop, sdk],
  );

  // START and TRY AGAIN
  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  // PLAY AGAIN after VICTORY / fresh run from 0
  const resetGame = useCallback(() => {
    startRun(1, 0);
  }, [startRun]);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in the URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  // --- AUTO-PAUSE RESUME & TAB VISIBILITY / WINDOW BLUR LIFECYCLE ---
  const resumeFromAutoPause = useCallback(() => {
    if (!isAutoPausedRef.current) return;
    isAutoPausedRef.current = false;
    setIsAutoPaused(false);
    resetStepper();
    if (simRef.current) {
      simRef.current.inputLockTimer = 0.24;
    }
    wasConfirmRef.current = true;
    wasGamepadConfirmRef.current = true;
    gameAudio.resumeFromBackground();
    gameAudio.resume();
    gameAudio.playCrispClick();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [resetStepper]);

  const resumeFromAutoPauseRef = useRef(resumeFromAutoPause);
  resumeFromAutoPauseRef.current = resumeFromAutoPause;

  const resetStepperRef = useRef(resetStepper);
  resetStepperRef.current = resetStepper;

  useEffect(() => {
    const pauseForBackground = () => {
      if (!isTabHiddenRef.current) {
        isTabHiddenRef.current = true;
        setIsTabHidden(true);
      }
      gameAudio.suspendForBackground();
      resetStepperRef.current();
      wasConfirmRef.current = false;
      if (
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current &&
        !isAutoPausedRef.current
      ) {
        isAutoPausedRef.current = true;
        setIsAutoPaused(true);
      }
    };

    const restoreFromBackground = () => {
      if (document.hidden) return;
      if (isTabHiddenRef.current) {
        isTabHiddenRef.current = false;
        setIsTabHidden(false);
      }
      resetStepperRef.current();
      gameAudio.resumeFromBackground();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pauseForBackground();
      } else {
        restoreFromBackground();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', pauseForBackground);
    window.addEventListener('focus', restoreFromBackground);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', pauseForBackground);
      window.removeEventListener('focus', restoreFromBackground);
    };
  }, []);

  // --- GLOBAL M KEY MUTE SHORTCUT & AUTO-PAUSE SPACE/ENTER RESUME ---
  const toggleAllAudio = useCallback(() => {
    const anyUnmuted = !sfxMuted || !musicMuted;
    const nextMuted = anyUnmuted;
    gameAudio.setMuted(nextMuted);
    setSfxMuted(nextMuted);
    setMusicMuted(nextMuted);
    safeSetBool(STORAGE_KEYS.sfxMuted, nextMuted);
    safeSetBool(STORAGE_KEYS.musicMuted, nextMuted);
    if (!nextMuted) {
      gameAudio.resume();
      gameAudio.playCrispClick();
    }
  }, [sfxMuted, musicMuted]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('input, textarea, select')) return;

      if (
        isAutoPausedRef.current &&
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current &&
        (e.key === ' ' || e.code === 'Space' || e.key === 'Enter')
      ) {
        e.preventDefault();
        e.stopPropagation();
        resumeFromAutoPauseRef.current();
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleAllAudio();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [toggleAllAudio]);

  // Self-contained procedural Web Audio ambient synth pad (zero external audio URLs)
  const isMusicPlaying =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isAutoPaused &&
    !isTabHidden;

  useEffect(() => {
    gameAudio.setAmbientState(
      isMusicPlaying,
      musicMuted,
      getConfig('defaultMusicVolume') as number,
    );
  }, [isMusicPlaying, musicMuted]);

  useEffect(() => {
    return () => {
      gameAudio.disposeAmbient();
    };
  }, []);

  // --- CORE BLOCK DROP MECHANIC ---
  const dropActiveBlock = useCallback(() => {
    const sim = simRef.current;
    if (!sim || !sim.active) return;
    if (sim.inputLockTimer > 0) return;
    if (
      gameStateRef.current.status !== 'PLAYING' ||
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isAutoPausedRef.current
    ) {
      return;
    }

    const vp = viewportRef.current;
    const active = sim.active;
    const topBlock = sim.tower[sim.tower.length - 1];
    if (!topBlock) return;

    const blockH = getConfig('blockHeight') as number;
    const initialW = vp.baseBlockWidth;
    const baseTolerance = getConfig('perfectTolerancePx') as number;
    const touchGrace = touchRef.current.usingTouch
      ? (getConfig('touchLatencyGracePx') as number)
      : 0;
    const assistBonus = assistOnRef.current
      ? (getConfig('assistToleranceBonusPx') as number)
      : 0;
    const effectiveTolerance = baseTolerance + touchGrace + assistBonus;

    const deltaX = active.x - topBlock.x;
    const absDelta = Math.abs(deltaX);
    const palette = samplePalette(active.layerIndex);
    let pointsEarned = 1;

    // 1. PERFECT DROP (Progressive Streak Bonus)
    if (absDelta <= effectiveTolerance) {
      let placedX = topBlock.x;
      let placedW = topBlock.width;
      const newStreak = sim.currentStreak + 1;
      sim.currentStreak = newStreak;

      if (newStreak > sim.bestStreak) {
        sim.bestStreak = newStreak;
      }
      // Persist all-time Best Streak live via safe storage helper
      if (newStreak > bestStreakRef.current) {
        bestStreakRef.current = newStreak;
        setBestStreak(newStreak);
        if (!isNewBestStreakRef.current) {
          isNewBestStreakRef.current = true;
          setIsNewBestStreak(true);
        }
        safeSetNumber(STORAGE_KEYS.bestStreak, newStreak);
      }

      const midThreshold = Math.max(
        2,
        getConfig('streakMidThreshold') as number,
      );
      const feverThreshold = Math.max(
        midThreshold + 1,
        getConfig('feverStreakThreshold') as number,
      );
      const supernovaThreshold = Math.max(
        feverThreshold + 1,
        getConfig('supernovaStreakThreshold') as number,
      );

      const isSupernovaNow = newStreak >= supernovaThreshold;
      const isFeverNow = newStreak >= feverThreshold;
      const isMidStreakNow = newStreak >= midThreshold && !isFeverNow;
      const enteredFeverNow = isFeverNow && !sim.feverActive;
      const enteredSupernovaNow = isSupernovaNow && !sim.supernovaActive;

      sim.feverActive = isFeverNow;
      sim.supernovaActive = isSupernovaNow;

      if (isSupernovaNow) {
        pointsEarned = getConfig('supernovaScorePoints') as number;
        // Bright screen border flash on every 10+ Supernova placement
        sim.supernovaFlash = 1;
      } else if (isFeverNow) {
        pointsEarned = getConfig('feverScorePoints') as number;
      } else if (isMidStreakNow) {
        pointsEarned = getConfig('streakMidPoints') as number;
      } else {
        pointsEarned = 1;
      }

      if (newStreak >= 2) {
        if (displayedStreakRef.current !== newStreak) {
          displayedStreakRef.current = newStreak;
          setDisplayedStreak(newStreak);
        }
        triggerStreakPillPulse();
      }

      const widenInterval = Math.max(
        1,
        getConfig('streakWidenInterval') as number,
      );
      const isWidenMilestone =
        newStreak > 0 && newStreak % widenInterval === 0;
      let didWiden = false;

      if (isWidenMilestone && placedW < initialW) {
        const widenBy = Math.max(
          12,
          Math.round(
            (getConfig('streakWidenAmountPx') as number) * (initialW / 260),
          ),
        );
        const expandedW = Math.min(initialW, placedW + widenBy);
        const diff = expandedW - placedW;
        if (diff > 0.5) {
          placedX -= diff * 0.5;
          // Keep widened block neatly centered inside travel bounds
          const span = vp.travelHalfSpan;
          const minX = -span + 8;
          const maxX = span - 8 - expandedW;
          placedX = clamp(placedX, minX, maxX);
          placedW = expandedW;
          didWiden = true;
        }
      }

      const placedBlock: TowerBlock = {
        x: placedX,
        y: active.y,
        width: placedW,
        height: blockH,
        layerIndex: active.layerIndex,
        flashAlpha: 1,
        widenFlash: didWiden || isFeverNow ? 1 : 0,
      };
      sim.tower.push(placedBlock);

      // Shockwave ring around seam (double radiant ring on Supernova)
      const ringColor = isSupernovaNow
        ? '#f5d0fe'
        : isFeverNow || didWiden
          ? THEME.accentGold
          : isMidStreakNow
            ? THEME.accentCyan
            : '#ffffff';
      sim.rings.push({
        x: placedX,
        y: active.y,
        width: placedW,
        height: blockH,
        progress: 0,
        duration:
          isSupernovaNow || didWiden || enteredFeverNow ? 0.72 : 0.46,
        color: ringColor,
        isWiden: didWiden || isFeverNow || isSupernovaNow,
      });
      if (isSupernovaNow) {
        sim.rings.push({
          x: placedX,
          y: active.y,
          width: placedW,
          height: blockH,
          progress: 0.14,
          duration: 0.62,
          color: THEME.accentGold,
          isWiden: true,
        });
      }

      // Celebratory perfect_star_burst flares
      const flareCount = isSupernovaNow
        ? 7
        : didWiden || isFeverNow
          ? 5
          : 3;
      const starBaseSize = getConfig('assetPerfectStarBurstHeight') as number;
      for (let i = 0; i < flareCount; i++) {
        const frac = i / (flareCount - 1);
        const sx = placedX + placedW * frac;
        const sy = active.y + blockH * 0.5 + (Math.random() - 0.5) * 14;
        sim.stars.push({
          x: sx,
          y: sy,
          size:
            starBaseSize *
            (isSupernovaNow
              ? 1.24
              : didWiden || isFeverNow
                ? 1.12
                : 0.72 + Math.random() * 0.35),
          rotation: Math.random() * Math.PI * 0.5,
          vRot: (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * 1.6),
          progress: 0,
          duration: isSupernovaNow ? 0.82 : didWiden || isFeverNow ? 0.75 : 0.52,
          vx: (frac - 0.5) * (isSupernovaNow ? 190 : didWiden || isFeverNow ? 150 : 70),
          vy: -45 - Math.random() * (isSupernovaNow ? 80 : 60),
        });
      }

      // Luminous sparks
      const sparkCount = isSupernovaNow
        ? 30
        : didWiden || isFeverNow
          ? 22
          : isMidStreakNow
            ? 16
            : 12;
      for (let i = 0; i < sparkCount; i++) {
        const sx = placedX + Math.random() * placedW;
        const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
        const spd = 85 + Math.random() * (isSupernovaNow ? 220 : 180);
        const sparkColor = isSupernovaNow
          ? i % 3 === 0
            ? '#ffffff'
            : i % 3 === 1
              ? THEME.accentMagenta
              : THEME.accentGold
          : isFeverNow || didWiden
            ? THEME.accentGold
            : isMidStreakNow && i % 2 === 0
              ? THEME.accentCyan
              : '#ffffff';
        sim.sparks.push({
          x: sx,
          y: active.y + blockH,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          radius: 1.5 + Math.random() * (isSupernovaNow ? 2.8 : 2.5),
          alpha: 1,
          life: 0,
          maxLife: 0.4 + Math.random() * 0.28,
          color: sparkColor,
        });
      }

      // Crisp floating tier callout directly above the newly placed block (clamped inside viewport edges):
      const popupStartY = active.y - 20;
      const maxCalloutOffset = Math.max(0, vp.width * 0.5 - 108);
      const calloutX = clamp(
        placedX + placedW * 0.5,
        -maxCalloutOffset,
        maxCalloutOffset,
      );
      if (isSupernovaNow) {
        sim.callouts.push({
          text: `SUPERNOVA x${newStreak}! +${pointsEarned}`,
          subtext: didWiden ? '+WIDTH RESTORED!' : undefined,
          x: calloutX,
          y: popupStartY,
          startY: popupStartY,
          riseDistance: 62,
          alpha: 1,
          scale: enteredSupernovaNow || didWiden ? 1.2 : 1.14,
          color: '#fef9c3',
          subtextColor: '#f5d0fe',
          life: 0,
          maxLife: 1.22,
        });
      } else if (isFeverNow) {
        sim.callouts.push({
          text: `FEVER x${newStreak}! +${pointsEarned}`,
          subtext: didWiden ? '+WIDTH RESTORED!' : undefined,
          x: calloutX,
          y: popupStartY,
          startY: popupStartY,
          riseDistance: 56,
          alpha: 1,
          scale: didWiden || enteredFeverNow ? 1.16 : 1.1,
          color: THEME.accentGold,
          subtextColor: '#fef9c3',
          life: 0,
          maxLife: 1.12,
        });
      } else if (isMidStreakNow) {
        sim.callouts.push({
          text: `PERFECT x${newStreak}! +${pointsEarned}`,
          subtext: undefined,
          x: calloutX,
          y: popupStartY,
          startY: popupStartY,
          riseDistance: 50,
          alpha: 1,
          scale: 1.08,
          color: '#67e8f9',
          life: 0,
          maxLife: 0.98,
        });
      } else {
        sim.callouts.push({
          text: newStreak >= 2 ? `PERFECT x${newStreak}!` : 'PERFECT!',
          subtext: undefined,
          x: calloutX,
          y: popupStartY,
          startY: popupStartY,
          riseDistance: 46,
          alpha: 1,
          scale: 1.04,
          color: '#ffffff',
          life: 0,
          maxLife: 0.9,
        });
      }

      // Micro screen shake scaled gently with streak tier
      sim.shakeIntensity = Math.min(
        9.5,
        2.2 +
          newStreak * 0.45 +
          (didWiden || enteredFeverNow || enteredSupernovaNow ? 2.6 : 0) +
          (isSupernovaNow ? 1.2 : 0),
      );
      playPerfectHarmonicChime(
        newStreak,
        isWidenMilestone || enteredFeverNow || enteredSupernovaNow,
        isSupernovaNow,
      );
    } else {
      // 2. COMPUTE HORIZONTAL OVERLAP
      const overlapLeft = Math.max(active.x, topBlock.x);
      const overlapRight = Math.min(
        active.x + active.width,
        topBlock.x + topBlock.width,
      );
      const overlapWidth = overlapRight - overlapLeft;

      // 3. COMPLETE MISS -> GAME OVER
      if (overlapWidth <= 0) {
        const missDir = active.x < topBlock.x ? -1 : 1;
        sim.debris.push({
          x: active.x,
          y: active.y,
          width: active.width,
          height: blockH,
          vx: active.vx * 0.35 + missDir * 50,
          vy: -40,
          rotation: 0,
          vRot: missDir * 2.4,
          alpha: 1,
          layerIndex: active.layerIndex,
        });
        sim.active = null;
        sim.currentStreak = 0;
        sim.feverActive = false;
        sim.supernovaActive = false;
        sim.supernovaFlash = 0;
        sim.shakeIntensity = 9;

        // Game Over bass fade + motif
        gameAudio.playDefeatMotif();
        gameAudio.playTone({
          type: 'sine',
          freq: 110,
          freqTo: 32,
          dur: 0.55,
          gain: 0.16,
        });

        // Compute zoom-out overview to showcase the full constructed tower across any viewport aspect
        const bottomY = sim.tower[0].y + blockH;
        const topY = sim.tower[sim.tower.length - 1].y;
        const towerSpan = Math.max(180, bottomY - topY + 120);
        const usableH = Math.max(160, vp.height - vp.headerSafeTop);
        const fitZoom = clamp((usableH * 0.72) / towerSpan, 0.22, 1);
        sim.targetCameraZoom = fitZoom;
        const towerMidY = (topY + bottomY) * 0.5;
        sim.targetCameraY = towerMidY - vp.height * 0.52;

        const finalScore = sim.score;
        let updatedBest = bestScoreRef.current;
        if (finalScore > updatedBest) {
          updatedBest = finalScore;
          bestScoreRef.current = updatedBest;
          setBestScore(updatedBest);
          if (!isNewBestRef.current) {
            isNewBestRef.current = true;
            setIsNewBest(true);
          }
          safeSetNumber(STORAGE_KEYS.bestScore, updatedBest);
        }

        if (streakHudRef.current !== 0) {
          streakHudRef.current = 0;
          setStreakHud(0);
        }
        setGameState((prev) => ({
          ...prev,
          status: 'GAME_OVER',
          score: finalScore,
        }));

        // Modular onGameOver lifecycle callback
        onGameOverRef.current?.(finalScore, updatedBest);
        return;
      }

      // 4. PARTIAL OVERLAP -> CLEAN OVERHANG SLICING & IMMEDIATE STREAK/FEVER/SUPERNOVA EXIT
      sim.currentStreak = 0;
      sim.feverActive = false;
      sim.supernovaActive = false;
      pointsEarned = 1;

      const placedBlock: TowerBlock = {
        x: overlapLeft,
        y: active.y,
        width: overlapWidth,
        height: blockH,
        layerIndex: active.layerIndex,
        flashAlpha: 0.35,
        widenFlash: 0,
      };
      sim.tower.push(placedBlock);

      // Severed overhang piece
      const isLeftOverhang = active.x < topBlock.x;
      const debrisX = isLeftOverhang ? active.x : overlapRight;
      const debrisW = active.width - overlapWidth;
      const dir = isLeftOverhang ? -1 : 1;

      if (debrisW > 0.5) {
        sim.debris.push({
          x: debrisX,
          y: active.y,
          width: debrisW,
          height: blockH,
          vx: dir * (70 + Math.random() * 55),
          vy: -30,
          rotation: 0,
          vRot: dir * (1.8 + Math.random() * 1.4),
          alpha: 1,
          layerIndex: active.layerIndex,
        });

        // Subtle crisp slice seam sparks
        const seamX = isLeftOverhang ? overlapLeft : overlapRight;
        for (let i = 0; i < 8; i++) {
          sim.sparks.push({
            x: seamX,
            y: active.y + Math.random() * blockH,
            vx: dir * (50 + Math.random() * 120),
            vy: -40 - Math.random() * 90,
            radius: 1.4 + Math.random() * 1.8,
            alpha: 0.95,
            life: 0,
            maxLife: 0.3 + Math.random() * 0.2,
            color: palette.blockTop,
          });
        }
      }

      sim.shakeIntensity = 1.6;
      gameAudio.playJumpLandingThud();
      gameAudio.playFootstepStone();
    }

    // Advance score (+2 in Fever Mode, +1 otherwise), altitude milestones, camera target, and next block
    sim.score += pointsEarned;
    sim.scorePulse = 1;

    const latestTop = sim.tower[sim.tower.length - 1];
    const towerHeight = Math.max(0, sim.tower.length - 1);
    sim.altitudeColorIndex = latestTop.layerIndex;

    const milestoneStep = Math.max(
      1,
      getConfig('levelMilestoneStep') as number,
    );
    const nextLevel = Math.floor(towerHeight / milestoneStep) + 1;

    if (towerHeight > 0 && towerHeight % milestoneStep === 0) {
      sim.milestoneFlashes[towerHeight] = 1;
      gameAudio.playLevelUpStinger();
      const altStartY = latestTop.y - 64;
      sim.callouts.push({
        text: `${towerHeight}M ALTITUDE`,
        x: 0,
        y: altStartY,
        startY: altStartY,
        riseDistance: 36,
        alpha: 1,
        scale: 0.96,
        color: THEME.accentCyan,
        life: 0,
        maxLife: 1.15,
      });
    }

    // Live best score update in HUD
    if (sim.score > bestScoreRef.current) {
      bestScoreRef.current = sim.score;
      setBestScore(sim.score);
      if (!isNewBestRef.current) {
        isNewBestRef.current = true;
        setIsNewBest(true);
      }
      safeSetNumber(STORAGE_KEYS.bestScore, sim.score);
    }

    if (streakHudRef.current !== sim.currentStreak) {
      streakHudRef.current = sim.currentStreak;
      setStreakHud(sim.currentStreak);
    }
    setGameState((prev) => ({
      ...prev,
      score: sim.score,
      level: nextLevel,
    }));

    // Update target camera Y to keep active top block smoothly around ~62% height
    const targetRatioY = getConfig('cameraTargetRatioY') as number;
    sim.targetCameraY = latestTop.y - vp.height * targetRatioY;

    // Spawn next active sliding block in place alternating left/right around tower center
    const spawnSide = sim.nextSpawnSide;
    sim.nextSpawnSide = spawnSide === 1 ? -1 : 1;
    const span = vp.travelHalfSpan;
    const spawnX = spawnSide === -1 ? -span : span - latestTop.width;
    const speed = computeSlideSpeed(
      sim.tower.length - 1,
      assistOnRef.current,
      vp.speedScale,
    );

    const nextActive = sim.activeObj;
    nextActive.x = spawnX;
    nextActive.y = latestTop.y - blockH;
    nextActive.width = latestTop.width;
    nextActive.height = blockH;
    nextActive.vx = spawnSide === -1 ? speed : -speed;
    nextActive.layerIndex = latestTop.layerIndex + 1;
    clearActiveTrail(nextActive);
    sim.active = nextActive;
  }, [playPerfectHarmonicChime, triggerStreakPillPulse]);

  const dropActiveBlockRef = useRef(dropActiveBlock);
  dropActiveBlockRef.current = dropActiveBlock;

  // --- SIMULATION UPDATE LOOP ---
  const update = (dt: number) => {
    const sim = simRef.current;
    if (!sim) return;

    const status = gameStateRef.current.status;
    const pausedByOverlay =
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isAutoPausedRef.current;

    // Poll gamepad confirm/pause edges cleanly
    let gamepadConfirm = false;
    let gamepadPause = false;
    try {
      const pads = navigator.getGamepads?.();
      if (pads) {
        for (let i = 0; i < pads.length; i++) {
          const pad = pads[i];
          if (!pad) continue;
          if (pad.buttons[0]?.pressed || pad.buttons[2]?.pressed) {
            gamepadConfirm = true;
          }
          if (pad.buttons[9]?.pressed) {
            gamepadPause = true;
          }
        }
      }
    } catch {
      // Ignore restricted gamepad environments
    }

    if (gamepadPause && !wasGamepadPauseRef.current) {
      if (status === 'PLAYING') {
        if (isHowToPlayOpenRef.current) {
          setIsHowToPlayOpen(false);
        } else if (isAutoPausedRef.current) {
          resumeFromAutoPauseRef.current();
        } else {
          setIsGameMenuOpen((open) => !open);
        }
      }
    }
    wasGamepadPauseRef.current = gamepadPause;

    // Keyboard & Gamepad confirm edge detection for dropping blocks & gamepad start/restart
    const confirmPressed = Boolean(inputRef.current?.actions.confirm);
    const gamepadConfirmEdge = gamepadConfirm && !wasGamepadConfirmRef.current;
    const confirmEdge =
      (confirmPressed && !wasConfirmRef.current) || gamepadConfirmEdge;
    wasConfirmRef.current = confirmPressed;
    wasGamepadConfirmRef.current = gamepadConfirm;

    if (gamepadConfirmEdge && isHowToPlayOpenRef.current) {
      setIsHowToPlayOpen(false);
      gameAudio.playCrispClick();
    } else if (
      status === 'PLAYING' &&
      isAutoPausedRef.current &&
      !isGameMenuOpenRef.current &&
      !isHowToPlayOpenRef.current &&
      confirmEdge
    ) {
      resumeFromAutoPauseRef.current();
      return;
    } else if (
      gamepadConfirmEdge &&
      !isGameMenuOpenRef.current &&
      (status === 'START' || status === 'GAME_OVER')
    ) {
      initGame();
      return;
    } else if (status === 'PLAYING' && !pausedByOverlay && confirmEdge) {
      dropActiveBlockRef.current();
    }

    if (pausedByOverlay) {
      return;
    }

    sim.elapsedTime += dt;
    sim.inputLockTimer = Math.max(0, sim.inputLockTimer - dt);

    // Smooth atmospheric color & altitude star progression
    sim.smoothColorIndex +=
      (sim.altitudeColorIndex - sim.smoothColorIndex) *
      (1 - Math.exp(-3.2 * dt));
    const currentTowerHeight = Math.max(0, sim.tower.length - 1);
    sim.smoothTowerHeight +=
      (currentTowerHeight - sim.smoothTowerHeight) * (1 - Math.exp(-3.0 * dt));

    // Smooth Fever Mode golden border pulse fade-in and fade-out
    const feverTarget = sim.feverActive ? 1 : 0;
    const feverRate = sim.feverActive ? 6.5 : 3.0;
    sim.feverIntensity +=
      (feverTarget - sim.feverIntensity) * (1 - Math.exp(-feverRate * dt));
    if (!sim.feverActive && sim.feverIntensity < 0.004) {
      sim.feverIntensity = 0;
    }

    // Smooth Supernova radiant border pulse fade-in and fade-out
    const superTarget = sim.supernovaActive ? 1 : 0;
    const superRate = sim.supernovaActive ? 7.5 : 3.2;
    sim.supernovaIntensity +=
      (superTarget - sim.supernovaIntensity) * (1 - Math.exp(-superRate * dt));
    if (!sim.supernovaActive && sim.supernovaIntensity < 0.004) {
      sim.supernovaIntensity = 0;
    }

    // Decay Supernova bright placement border flash, revive flash & milestone glows
    sim.supernovaFlash = Math.max(0, sim.supernovaFlash - dt * 2.25);
    sim.reviveFlash = Math.max(0, sim.reviveFlash - dt * 2.1);
    for (const key of Object.keys(sim.milestoneFlashes)) {
      const mHeight = Number(key);
      const nextFlash = sim.milestoneFlashes[mHeight] - dt * 0.9;
      if (nextFlash <= 0.01) {
        delete sim.milestoneFlashes[mHeight];
      } else {
        sim.milestoneFlashes[mHeight] = nextFlash;
      }
    }

    // Smooth camera Y & Zoom tracking
    const camLerp = 1 - Math.exp(-(getConfig('cameraLerpRate') as number) * dt);
    sim.cameraY += (sim.targetCameraY - sim.cameraY) * camLerp;
    sim.cameraZoom +=
      (sim.targetCameraZoom - sim.cameraZoom) * (1 - Math.exp(-4.5 * dt));

    // Decay micro screen shake & score pulse
    sim.shakeIntensity *= Math.exp(-16 * dt);
    if (sim.shakeIntensity < 0.05) sim.shakeIntensity = 0;
    sim.scorePulse = Math.max(0, sim.scorePulse - dt * 3.5);

    const vp = viewportRef.current;

    // Update ambient dust motes in normalized [0, 1] viewport coordinates
    const invH = 1 / Math.max(240, vp.height);
    const invW = 1 / Math.max(240, vp.width);
    for (let i = 0; i < sim.dustMotes.length; i++) {
      const m = sim.dustMotes[i];
      m.ny -= m.speedY * dt * invH;
      m.nx += Math.sin(sim.elapsedTime * 0.9 + m.driftPhase) * 9 * dt * invW;
      if (m.ny < -0.02) {
        m.ny = 1.02;
        m.nx = Math.random();
      }
      if (m.nx < -0.02) m.nx = 1.02;
      if (m.nx > 1.02) m.nx = -0.02;
    }

    // Active sliding block motion (runs in PLAYING, plus gentle idle preview in START)
    if (sim.active && (status === 'PLAYING' || status === 'START')) {
      const span = vp.travelHalfSpan;
      const minX = -span;
      const maxX = span - sim.active.width;
      const maxTrail = Math.max(1, getConfig('trailLength') as number);

      // O(1) ring-buffer motion trail recording (zero allocations / shifts)
      pushActiveTrail(sim.active, sim.active.x, maxTrail);

      // Live speed adjustment if Assist toggled or orientation changed mid-run
      const desiredMag =
        status === 'START'
          ? (getConfig('baseSlideSpeed') as number) * 0.55 * vp.speedScale
          : computeSlideSpeed(
              sim.tower.length - 1,
              assistOnRef.current,
              vp.speedScale,
            );
      sim.active.vx = (sim.active.vx >= 0 ? 1 : -1) * desiredMag;

      sim.active.x += sim.active.vx * dt;
      if (sim.active.x <= minX) {
        sim.active.x = minX;
        sim.active.vx = Math.abs(sim.active.vx);
        // Clear trail cleanly on wall bounce to prevent reverse smear artifacts
        clearActiveTrail(sim.active);
      } else if (sim.active.x >= maxX) {
        sim.active.x = maxX;
        sim.active.vx = -Math.abs(sim.active.vx);
        // Clear trail cleanly on wall bounce to prevent reverse smear artifacts
        clearActiveTrail(sim.active);
      }
    }

    // Decay block landing flashes
    const startCheck = Math.max(0, sim.tower.length - 6);
    for (let i = startCheck; i < sim.tower.length; i++) {
      const blk = sim.tower[i];
      if (blk.flashAlpha > 0) {
        blk.flashAlpha = Math.max(0, blk.flashAlpha - dt * 2.8);
      }
      if (blk.widenFlash > 0) {
        blk.widenFlash = Math.max(0, blk.widenFlash - dt * 2.0);
      }
    }

    // Update severed overhang debris under gravity (O(1) swap-and-pop removal)
    const gravity = getConfig('debrisGravity') as number;
    for (let i = sim.debris.length - 1; i >= 0; i--) {
      const d = sim.debris[i];
      d.vy += gravity * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rotation += d.vRot * dt;
      d.alpha -= dt * 0.95;
      if (d.alpha <= 0.01) {
        swapRemoveAt(sim.debris, i);
      }
    }

    // Update shockwave rings (O(1) swap-and-pop removal)
    for (let i = sim.rings.length - 1; i >= 0; i--) {
      const r = sim.rings[i];
      r.progress += dt / r.duration;
      if (r.progress >= 1) {
        swapRemoveAt(sim.rings, i);
      }
    }

    // Update starbursts (O(1) swap-and-pop removal)
    const starDragX = Math.exp(-3 * dt);
    const starDragY = Math.exp(-2 * dt);
    for (let i = sim.stars.length - 1; i >= 0; i--) {
      const s = sim.stars[i];
      s.progress += dt / s.duration;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= starDragX;
      s.vy *= starDragY;
      s.rotation += s.vRot * dt;
      if (s.progress >= 1) {
        swapRemoveAt(sim.stars, i);
      }
    }

    // Update slice/perfect spark particles (O(1) swap-and-pop removal)
    for (let i = sim.sparks.length - 1; i >= 0; i--) {
      const p = sim.sparks[i];
      p.life += dt;
      p.vy += gravity * 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);
      if (p.life >= p.maxLife) {
        swapRemoveAt(sim.sparks, i);
      }
    }

    // Update floating callouts with smooth ease-out rise and clean fade-out
    for (let i = sim.callouts.length - 1; i >= 0; i--) {
      const c = sim.callouts[i];
      c.life += dt;
      const t = clamp(c.life / Math.max(0.01, c.maxLife), 0, 1);
      const easeOutCubic = 1 - Math.pow(1 - t, 3);
      c.y = c.startY - c.riseDistance * easeOutCubic;
      // Stay crisp on initial pop, then fade out gracefully
      c.alpha = t < 0.35 ? 1 : Math.max(0, 1 - Math.pow((t - 0.35) / 0.65, 1.5));
      if (c.life >= c.maxLife) {
        sim.callouts.splice(i, 1);
      }
    }
  };

  // --- ZERO-SHADOWBLUR FULL-BLEED DPR CANVAS RENDERER ---
  const draw = (ctx: CanvasRenderingContext2D) => {
    // Self-heal immediately if viewport or DPR changed prior to a resize event (zero stretched frames)
    const liveW = Math.max(240, Math.round(window.innerWidth || 0));
    const liveH = Math.max(240, Math.round(window.innerHeight || 0));
    const liveDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (
      viewportRef.current.width !== liveW ||
      viewportRef.current.height !== liveH ||
      viewportRef.current.dpr !== liveDpr
    ) {
      syncViewportRef.current();
    }

    const vp = viewportRef.current;
    const vpW = vp.width;
    const vpH = vp.height;

    prepareCanvas(ctx, vpW, vpH);
    ctx.clearRect(0, 0, vpW, vpH);

    const sim = simRef.current;
    if (!sim || !sim.tower?.length) return;

    const cache = ensureRenderCache(ctx, vp);
    const currentPalette = samplePalette(sim.smoothColorIndex);

    // 1. ATMOSPHERIC VERTICAL GRADIENT BACKDROP (100% FULL VIEWPORT)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, vpH);
    bgGrad.addColorStop(0, currentPalette.bgTop);
    bgGrad.addColorStop(1, currentPalette.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, vpW, vpH);

    // Soft atmospheric radial core glow behind tower center
    const coreRadius = Math.max(vpW, vpH) * 0.56;
    const coreGrad = ctx.createRadialGradient(
      vp.centerX,
      vpH * 0.56,
      20,
      vp.centerX,
      vpH * 0.56,
      coreRadius,
    );
    coreGrad.addColorStop(0, rgbStr(currentPalette.glowRgb, 0.16));
    coreGrad.addColorStop(0.55, rgbStr(currentPalette.glowRgb, 0.05));
    coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(0, 0, vpW, vpH);

    // Subtle twinkling background stars fading in above 15 blocks (normalized 1:1 square pixels)
    const starStart = getConfig('starFadeStartBlocks') as number;
    const starFull = getConfig('starFullAltitudeBlocks') as number;
    const starVis = clamp(
      (sim.smoothTowerHeight - starStart) / Math.max(1, starFull - starStart),
      0,
      1,
    );
    if (starVis > 0.002 && sim.bgStars.length > 0) {
      ctx.save();
      ctx.lineWidth = 0.9;
      for (let i = 0; i < sim.bgStars.length; i++) {
        const st = sim.bgStars[i];
        const localVis = clamp(
          (starVis - st.revealOffset) / Math.max(0.05, 1 - st.revealOffset),
          0,
          1,
        );
        if (localVis <= 0.005) continue;
        const smoothVis = localVis * localVis * (3 - 2 * localVis);
        const sx = st.nx * vpW;
        const sy =
          (((st.ny * vpH - sim.cameraY * st.parallax) % vpH) + vpH) % vpH;
        const upperSkyFade = clamp(
          1 - Math.max(0, (sy - vpH * 0.7) / (vpH * 0.3)),
          0.14,
          1,
        );
        const twinkle =
          0.38 +
          0.62 * Math.sin(sim.elapsedTime * st.twinkleSpeed + st.twinklePhase);
        const alpha = smoothVis * upperSkyFade * twinkle * 0.9;
        if (alpha <= 0.01) continue;

        const r = Math.max(0.4, st.radius);
        ctx.fillStyle = rgbStr(st.color, alpha);
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();

        // Delicate 4-point starlight cross glint on brighter peaks
        if (st.hasCrossGlint && twinkle > 0.76 && alpha > 0.25) {
          const arm = r * 3.1;
          ctx.strokeStyle = rgbStr(st.color, alpha * 0.55);
          ctx.beginPath();
          ctx.moveTo(sx - arm, sy);
          ctx.lineTo(sx + arm, sy);
          ctx.moveTo(sx, sy - arm);
          ctx.lineTo(sx, sy + arm);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Subtle parallax cyberpunk depth gridlines (single batched path + stroke)
    ctx.save();
    ctx.strokeStyle = rgbStr(currentPalette.glowRgb, 0.08);
    ctx.lineWidth = 1;
    const gridSpacing = 64;
    const parallaxOffsetY =
      (((-sim.cameraY * 0.35) % gridSpacing) + gridSpacing) % gridSpacing;
    ctx.beginPath();
    for (let gx = vp.centerX % gridSpacing; gx < vpW; gx += gridSpacing) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, vpH);
    }
    for (let gy = parallaxOffsetY; gy < vpH; gy += gridSpacing) {
      ctx.moveTo(0, gy);
      ctx.lineTo(vpW, gy);
    }
    ctx.stroke();
    ctx.restore();

    // Floating ambient dust motes (single fillStyle, crisp 1:1 circles)
    ctx.save();
    ctx.fillStyle = currentPalette.glow;
    for (let i = 0; i < sim.dustMotes.length; i++) {
      const m = sim.dustMotes[i];
      ctx.globalAlpha = m.alpha;
      ctx.beginPath();
      ctx.arc(m.nx * vpW, m.ny * vpH, Math.max(0.5, m.radius), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. WORLD CAMERA TRANSFORM (WORLD X=0 ALWAYS LOCKED TO VIEWPORT HORIZONTAL CENTER)
    ctx.save();
    const shakeX =
      sim.shakeIntensity > 0 ? (Math.random() - 0.5) * 2 * sim.shakeIntensity : 0;
    const shakeY =
      sim.shakeIntensity > 0 ? (Math.random() - 0.5) * 2 * sim.shakeIntensity : 0;

    ctx.translate(vp.centerX + shakeX, vpH * 0.5 + shakeY);
    ctx.scale(sim.cameraZoom, sim.cameraZoom);
    ctx.translate(0, -sim.cameraY - vpH * 0.5);

    const visibleTopWorldY =
      sim.cameraY + vpH * 0.5 - (vpH * 0.5) / sim.cameraZoom - 120;
    const visibleBottomWorldY =
      sim.cameraY + vpH * 0.5 + (vpH * 0.5) / sim.cameraZoom + 180;

    // 3. GLOWING HORIZONTAL ALTITUDE MILESTONES EVERY 10 BLOCKS (ZERO shadowBlur)
    const baseBlock = sim.tower[0];
    const blockH = getConfig('blockHeight') as number;
    const span = vp.travelHalfSpan;
    const halfVisibleW = (vpW * 0.5) / Math.max(0.1, sim.cameraZoom);
    const visLeftWorldX = -halfVisibleW;
    const visRightWorldX = halfVisibleW;
    const milestoneStep = Math.max(1, getConfig('levelMilestoneStep') as number);
    const currentStackedHeight = Math.max(0, sim.tower.length - 1);

    const minLayerVis = Math.max(
      milestoneStep,
      Math.floor((baseBlock.y - visibleBottomWorldY) / blockH),
    );
    const maxLayerVis = Math.max(
      milestoneStep,
      Math.ceil((baseBlock.y - visibleTopWorldY) / blockH) + milestoneStep,
    );
    const firstMilestone =
      Math.ceil(minLayerVis / milestoneStep) * milestoneStep;

    ctx.save();
    const labelFontSize = Math.round(
      clamp(13 / Math.max(0.55, sim.cameraZoom), 11, 22),
    );
    if (cache.lastMilestoneFontSize !== labelFontSize) {
      cache.lastMilestoneFontSize = labelFontSize;
      cache.lastMilestoneFont = `700 ${labelFontSize}px ${THEME.fontDisplay}`;
    }
    ctx.font = cache.lastMilestoneFont;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const leftLabelX = Math.max(visLeftWorldX + 14, -span - 58);
    const rightLabelX = Math.min(visRightWorldX - 14, span + 58);

    for (let m = firstMilestone; m <= maxLayerVis; m += milestoneStep) {
      const my = baseBlock.y - m * blockH;
      const mp = getLayerPalette(cache, m);
      const flash = sim.milestoneFlashes[m] ?? 0;
      const isCrossed = currentStackedHeight >= m;
      const lineAlpha = (isCrossed ? 0.28 : 0.16) + flash * 0.65;

      // Soft outer neon halo line (layered low-alpha stroke replaces shadowBlur)
      ctx.setLineDash([]);
      ctx.strokeStyle = flash > 0.2 ? '#ffffff' : mp.glow;
      ctx.globalAlpha = clamp((isCrossed ? 0.12 : 0.06) + flash * 0.28, 0, 0.55);
      ctx.lineWidth = 7 + flash * 10;
      ctx.beginPath();
      ctx.moveTo(visLeftWorldX, my);
      ctx.lineTo(visRightWorldX, my);
      ctx.stroke();

      // Crisp core milestone line
      ctx.globalAlpha = clamp(lineAlpha, 0, 1);
      ctx.strokeStyle = mp.glow;
      ctx.lineWidth = 1.2 + flash * 2.4;
      ctx.setLineDash(flash > 0.1 ? [] : [8, 8]);
      ctx.beginPath();
      ctx.moveTo(visLeftWorldX, my);
      ctx.lineTo(visRightWorldX, my);
      ctx.stroke();

      // Bright luminous center core flash when crossing milestone
      if (flash > 0.02) {
        ctx.setLineDash([]);
        ctx.globalAlpha = clamp(flash * 0.85, 0, 1);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(visLeftWorldX, my);
        ctx.lineTo(visRightWorldX, my);
        ctx.stroke();
      }

      // Crisp minimalist glowing side labels (zero edge clipping at 360px & 1920px)
      const labelText = `${m}M`;
      const labelAlpha = clamp((isCrossed ? 0.72 : 0.52) + flash * 0.48, 0, 1);
      const labelY = my - 10;

      ctx.setLineDash([]);
      ctx.strokeStyle = flash > 0.25 ? '#ffffff' : mp.glow;
      ctx.lineWidth = 4.5 + flash * 3;
      ctx.globalAlpha = labelAlpha * (0.22 + flash * 0.22);
      ctx.textAlign = 'left';
      ctx.strokeText(labelText, leftLabelX, labelY);
      ctx.textAlign = 'right';
      ctx.strokeText(labelText, rightLabelX, labelY);

      ctx.globalAlpha = labelAlpha;
      ctx.fillStyle = flash > 0.25 ? '#ffffff' : mp.glow;
      ctx.textAlign = 'left';
      ctx.fillText(labelText, leftLabelX, labelY);
      ctx.textAlign = 'right';
      ctx.fillText(labelText, rightLabelX, labelY);
    }
    ctx.restore();

    // 4. NEON FOUNDATION PEDESTAL ANCHOR (CENTERED AT WORLD X = 0)
    const pedTopY = baseBlock.y + baseBlock.height;
    const pedDepth = Math.max(260, vpH * 0.55);
    if (pedTopY < visibleBottomWorldY + pedDepth) {
      const pedGrad = ctx.createLinearGradient(
        baseBlock.x,
        pedTopY,
        baseBlock.x,
        pedTopY + pedDepth,
      );
      pedGrad.addColorStop(0, 'rgba(30, 41, 82, 0.92)');
      pedGrad.addColorStop(0.5, 'rgba(13, 18, 44, 0.85)');
      pedGrad.addColorStop(1, 'rgba(6, 7, 20, 0.15)');

      const pedFlare = Math.round(clamp(baseBlock.width * 0.18, 28, 48));
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(baseBlock.x, pedTopY);
      ctx.lineTo(baseBlock.x + baseBlock.width, pedTopY);
      ctx.lineTo(baseBlock.x + baseBlock.width + pedFlare, pedTopY + pedDepth);
      ctx.lineTo(baseBlock.x - pedFlare, pedTopY + pedDepth);
      ctx.closePath();
      ctx.fillStyle = pedGrad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(baseBlock.x, pedTopY);
      ctx.lineTo(baseBlock.x - pedFlare, pedTopY + pedDepth);
      ctx.moveTo(baseBlock.x + baseBlock.width, pedTopY);
      ctx.lineTo(baseBlock.x + baseBlock.width + pedFlare, pedTopY + pedDepth);
      ctx.stroke();

      // Subtle glowing vertical conduit line on pedestal center
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.beginPath();
      ctx.moveTo(0, pedTopY + 4);
      ctx.lineTo(0, pedTopY + pedDepth * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // Ultra-fast luminous neon block renderer: ZERO shadowBlur, ZERO per-block gradient allocations
    const bevelSprite = cache.blockBevelCanvas;
    const drawNeonBlock = (
      x: number,
      y: number,
      w: number,
      h: number,
      layerIdx: number,
      isActive: boolean,
      flashAlpha: number,
      widenFlash: number,
      alpha: number,
    ) => {
      const p = getLayerPalette(cache, layerIdx);
      const glowColor = widenFlash > 0 ? THEME.accentGold : p.glow;

      // Soft outer neon bloom via layered expanding low-alpha rects (replaces shadowBlur)
      ctx.fillStyle = glowColor;
      if (isActive || flashAlpha > 0.05 || widenFlash > 0.05) {
        const boost = isActive ? 1 : Math.max(flashAlpha, widenFlash);
        const padOuter = 10 + boost * 5;
        ctx.globalAlpha = alpha * (0.065 + boost * 0.045);
        ctx.fillRect(
          x - padOuter,
          y - padOuter * 0.55,
          w + padOuter * 2,
          h + padOuter * 1.1,
        );
        const padMid = 5 + boost * 2.5;
        ctx.globalAlpha = alpha * (0.13 + boost * 0.08);
        ctx.fillRect(
          x - padMid,
          y - padMid * 0.65,
          w + padMid * 2,
          h + padMid * 1.3,
        );
        ctx.globalAlpha = alpha * (0.24 + boost * 0.1);
        ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
      } else {
        ctx.globalAlpha = alpha * 0.075;
        ctx.fillRect(x - 7, y - 4, w + 14, h + 8);
        ctx.globalAlpha = alpha * 0.16;
        ctx.fillRect(x - 3, y - 2, w + 6, h + 4);
      }

      // Smooth 3-band vertical gradient body (zero createLinearGradient per block)
      ctx.globalAlpha = alpha;
      const band1 = h * 0.36;
      const band2 = h * 0.34;
      ctx.fillStyle = p.blockTop;
      ctx.fillRect(x, y, w, band1 + 0.5);
      ctx.fillStyle = p.blockMid;
      ctx.fillRect(x, y + band1, w, band2 + 0.5);
      ctx.fillStyle = p.blockBottom;
      ctx.fillRect(x, y + band1 + band2, w, h - band1 - band2);

      // Cached offscreen glass sheen + subtle vertical bevel overlay
      if (bevelSprite) {
        ctx.drawImage(bevelSprite, x, y, w, h);
      }

      // Crisp bright top rim highlight
      ctx.fillStyle = isActive
        ? 'rgba(255, 255, 255, 0.92)'
        : 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(x, y, w, 2.5);

      // Crisp dark lower grounding seam
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(x, y + h - 2, w, 2);

      // High-contrast vertical edge rims for sub-pixel alignment legibility
      ctx.fillStyle = isActive
        ? 'rgba(255, 255, 255, 0.85)'
        : 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(x, y, 2, h);
      ctx.fillRect(x + w - 2, y, 2, h);

      // Landing white pulse flash + outer crisp white halo
      if (flashAlpha > 0.005) {
        ctx.globalAlpha = alpha * flashAlpha * 0.28;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 5, y - 3, w + 10, h + 6);
        ctx.globalAlpha = alpha * flashAlpha * 0.82;
        ctx.fillRect(x, y, w, h);
      }

      // 5-streak widening golden glow border (layered strokes, zero shadowBlur)
      if (widenFlash > 0.005) {
        ctx.strokeStyle = THEME.accentGold;
        ctx.globalAlpha = alpha * widenFlash * 0.32;
        ctx.lineWidth = 7;
        ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
        ctx.globalAlpha = alpha * widenFlash;
        ctx.lineWidth = 2.6;
        ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
      }
    };

    // 5. DRAW STACKED TOWER BLOCKS (viewport-culled, single save/restore)
    ctx.save();
    for (let i = 0; i < sim.tower.length; i++) {
      const blk = sim.tower[i];
      if (
        blk.y + blk.height < visibleTopWorldY ||
        blk.y > visibleBottomWorldY
      ) {
        continue;
      }
      drawNeonBlock(
        blk.x,
        blk.y,
        blk.width,
        blk.height,
        blk.layerIndex,
        false,
        blk.flashAlpha,
        blk.widenFlash,
        1,
      );
    }
    ctx.restore();

    // Subtle vertical alignment hairs above the top stacked block
    const topBlk = sim.tower[sim.tower.length - 1];
    if (sim.active && topBlk && gameStateRef.current.status === 'PLAYING') {
      ctx.save();
      const hairGrad = ctx.createLinearGradient(
        0,
        topBlk.y,
        0,
        topBlk.y - blockH * 2.2,
      );
      hairGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      hairGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = hairGrad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(topBlk.x, topBlk.y);
      ctx.lineTo(topBlk.x, topBlk.y - blockH * 2.2);
      ctx.moveTo(topBlk.x + topBlk.width, topBlk.y);
      ctx.lineTo(topBlk.x + topBlk.width, topBlk.y - blockH * 2.2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. DRAW ACTIVE SLIDING BLOCK + SLEEK NEON MOTION TRAIL (RING BUFFER)
    if (sim.active) {
      const a = sim.active;
      const ap = getLayerPalette(cache, a.layerIndex);
      const moveDir = a.vx >= 0 ? 1 : -1;
      const maxTrail = a.trailBuf.length;

      if (a.trailCount >= 2 && maxTrail > 0) {
        const oldestX = a.trailBuf[(a.trailHead + a.trailCount - 1) % maxTrail];
        const isBehind =
          moveDir > 0 ? oldestX < a.x - 1 : oldestX > a.x + 1;

        if (isBehind && Number.isFinite(oldestX) && Number.isFinite(a.x)) {
          // 6a. Tapered luminous ribbon seamlessly behind the trailing edge
          const tailEdgeX = moveDir > 0 ? oldestX : oldestX + a.width;
          const leadEdgeX = moveDir > 0 ? a.x : a.x + a.width;
          const ribbonW = Math.abs(leadEdgeX - tailEdgeX);

          if (ribbonW > 1 && Number.isFinite(ribbonW)) {
            ctx.save();
            const ribbonGrad = ctx.createLinearGradient(
              tailEdgeX,
              a.y,
              leadEdgeX,
              a.y,
            );
            ribbonGrad.addColorStop(0, rgbStr(ap.glowRgb, 0));
            ribbonGrad.addColorStop(0.55, rgbStr(ap.glowRgb, 0.11));
            ribbonGrad.addColorStop(1, rgbStr(ap.glowRgb, 0.28));

            ctx.fillStyle = ribbonGrad;
            ctx.beginPath();
            ctx.moveTo(leadEdgeX, a.y + 1);
            ctx.lineTo(tailEdgeX, a.y + a.height * 0.34);
            ctx.lineTo(tailEdgeX, a.y + a.height * 0.66);
            ctx.lineTo(leadEdgeX, a.y + a.height - 1);
            ctx.closePath();
            ctx.fill();

            // Sleek neon top & bottom edge filaments
            const filamentGrad = ctx.createLinearGradient(
              tailEdgeX,
              a.y,
              leadEdgeX,
              a.y,
            );
            const rimRgb: [number, number, number] =
              sim.feverIntensity > 0.25 ? [253, 224, 71] : ap.glowRgb;
            filamentGrad.addColorStop(0, rgbStr(rimRgb, 0));
            filamentGrad.addColorStop(1, rgbStr(rimRgb, 0.55));
            ctx.strokeStyle = filamentGrad;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(leadEdgeX, a.y + 1.5);
            ctx.lineTo(tailEdgeX, a.y + a.height * 0.32);
            ctx.moveTo(leadEdgeX, a.y + a.height - 1.5);
            ctx.lineTo(tailEdgeX, a.y + a.height * 0.68);
            ctx.stroke();
            ctx.restore();
          }

          // 6b. Multi-step faint luminous ghost afterimages (single save/restore)
          ctx.save();
          for (let i = a.trailCount - 1; i >= 0; i--) {
            const tx = a.trailBuf[(a.trailHead + i) % maxTrail];
            if (moveDir > 0 ? tx >= a.x : tx <= a.x) continue;
            const frac = 1 - (i + 1) / (a.trailCount + 1);
            const insetY = (1 - frac) * 4.5;
            const ghostH = Math.max(2, a.height - insetY * 2);
            const ghostAlpha = Math.pow(frac, 1.85) * 0.22;

            ctx.globalAlpha = ghostAlpha;
            ctx.fillStyle = ap.blockTop;
            ctx.fillRect(tx, a.y + insetY, a.width, ghostH);
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = ghostAlpha * 0.85;
            ctx.fillRect(tx, a.y + insetY, a.width, 1.5);
          }
          ctx.restore();
        }
      }

      ctx.save();
      drawNeonBlock(
        a.x,
        a.y,
        a.width,
        a.height,
        a.layerIndex,
        true,
        0,
        sim.feverIntensity * 0.55,
        1,
      );
      ctx.restore();
    }

    // 7. DRAW SEVERED OVERHANG DEBRIS
    for (let i = 0; i < sim.debris.length; i++) {
      const d = sim.debris[i];
      ctx.save();
      ctx.translate(d.x + d.width / 2, d.y + d.height / 2);
      ctx.rotate(d.rotation);
      drawNeonBlock(
        -d.width / 2,
        -d.height / 2,
        d.width,
        d.height,
        d.layerIndex,
        false,
        0,
        0,
        clamp(d.alpha, 0, 1),
      );
      ctx.restore();
    }

    // 8. DRAW PERFECT DROP SHOCKWAVE RINGS (LAYERED HALO STROKES, ZERO shadowBlur)
    if (sim.rings.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < sim.rings.length; i++) {
        const r = sim.rings[i];
        const eased = 1 - Math.pow(1 - r.progress, 3);
        const expandX = eased * (r.isWiden ? 68 : 42);
        const expandY = eased * (r.isWiden ? 22 : 14);
        const alpha = Math.max(0, 1 - r.progress);
        const baseW = (r.isWiden ? 4 : 2.8) * (1 - r.progress * 0.6);
        const rx = r.x - expandX;
        const ry = r.y - expandY;
        const rw = r.width + expandX * 2;
        const rh = r.height + expandY * 2;

        ctx.strokeStyle = r.color;
        // Wide outer neon bloom
        ctx.globalAlpha = alpha * 0.16;
        ctx.lineWidth = baseW * 3.8;
        ctx.strokeRect(rx, ry, rw, rh);
        // Mid glow halo
        ctx.globalAlpha = alpha * 0.36;
        ctx.lineWidth = baseW * 2.0;
        ctx.strokeRect(rx, ry, rw, rh);
        // Crisp bright core ring
        ctx.globalAlpha = alpha;
        ctx.lineWidth = baseW;
        ctx.strokeRect(rx, ry, rw, rh);
      }
      ctx.restore();
    }

    // 9. DRAW CELEBRATORY PERFECT STARBURST FLARES (CACHED OFFSCREEN SPRITE, ZERO shadowBlur)
    if (sim.stars.length > 0 && cache.starSpriteCanvas) {
      const starSprite = cache.starSpriteCanvas;
      const starAspect = getConfig('assetPerfectStarBurstAspectRatio') as number;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < sim.stars.length; i++) {
        const s = sim.stars[i];
        const pop =
          s.progress < 0.25
            ? s.progress / 0.25
            : Math.max(0, 1 - (s.progress - 0.25) / 0.75);
        if (pop <= 0.005) continue;
        const drawH = Math.max(4, s.size * (0.45 + pop * 0.85));
        const drawW = drawH * starAspect;

        ctx.save();
        ctx.globalAlpha = pop;
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rotation);
        ctx.drawImage(starSprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
      }
      ctx.restore();
    }

    // 10. DRAW SPARK PARTICLES (ADDITIVE CONCENTRIC CIRCLES, ZERO shadowBlur)
    if (sim.sparks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < sim.sparks.length; i++) {
        const p = sim.sparks[i];
        const a = clamp(p.alpha, 0, 1);
        if (a <= 0.01) continue;
        const r = Math.max(0.5, p.radius);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a * 0.26;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 11. DRAW FLOATING CALLOUTS (CACHED FONTS + UNDERLAY STROKE, ZERO shadowBlur)
    if (sim.callouts.length > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (let i = 0; i < sim.callouts.length; i++) {
        const c = sim.callouts[i];
        const a = clamp(c.alpha, 0, 1);
        if (a <= 0.01) continue;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(c.scale, c.scale);
        ctx.font = cache.calloutMainFont;

        // Soft outer colored glow pass
        ctx.globalAlpha = a * 0.28;
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 8;
        ctx.strokeText(c.text, 0, 0);

        // Crisp dark contrast outline
        ctx.globalAlpha = a * 0.78;
        ctx.strokeStyle = '#060714';
        ctx.lineWidth = 3.5;
        ctx.strokeText(c.text, 0, 0);

        // Luminous foreground fill
        ctx.globalAlpha = a;
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, 0, 0);

        if (c.subtext) {
          const subColor = c.subtextColor ?? '#fef08a';
          ctx.font = CALLOUT_SUB_FONT;
          ctx.globalAlpha = a * 0.26;
          ctx.strokeStyle = subColor;
          ctx.lineWidth = 5;
          ctx.strokeText(c.subtext, 0, 22);
          ctx.globalAlpha = a * 0.75;
          ctx.strokeStyle = '#060714';
          ctx.lineWidth = 2.5;
          ctx.strokeText(c.subtext, 0, 22);
          ctx.globalAlpha = a;
          ctx.fillStyle = subColor;
          ctx.fillText(c.subtext, 0, 22);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.restore(); // End world camera transform

    // 12. FEVER MODE & SUPERNOVA SCREEN BORDER (CACHED EDGE GRADIENTS + LAYERED STROKES, ZERO shadowBlur)
    if (
      sim.feverIntensity > 0.005 ||
      sim.supernovaIntensity > 0.005 ||
      sim.supernovaFlash > 0.01
    ) {
      const sInt = sim.supernovaIntensity;
      const fInt = sim.feverIntensity;
      const pulseSpeed = 5.2 + sInt * 2.4;
      const pulse = 0.64 + 0.36 * Math.sin(sim.elapsedTime * pulseSpeed);
      const edgeAlpha = Math.max(fInt, sInt) * pulse;
      const flash = sim.supernovaFlash;

      const drawEdgeSet = (set: EdgeGradientSet | null, alpha: number) => {
        if (!set || alpha <= 0.005) return;
        const b = set.band;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.fillStyle = set.top;
        ctx.fillRect(0, 0, vpW, b);
        ctx.fillStyle = set.bottom;
        ctx.fillRect(0, vpH - b, vpW, b);
        ctx.fillStyle = set.left;
        ctx.fillRect(0, 0, b, vpH);
        ctx.fillStyle = set.right;
        ctx.fillRect(vpW - b, 0, b, vpH);
      };

      ctx.save();
      // Cached luminous vignettes along all 4 viewport edges (zero per-frame gradient allocation)
      const goldWeight = clamp(
        (0.5 * fInt * (1 - sInt * 0.55) + 0.25 * flash) * pulse,
        0,
        1,
      );
      const magentaWeight = clamp(
        (0.65 * sInt + 0.45 * flash * sInt) * pulse,
        0,
        1,
      );
      drawEdgeSet(cache.goldEdges, goldWeight);
      drawEdgeSet(cache.magentaEdges, magentaWeight);

      // Bright incandescent white screen-border flash burst on every 10+ Supernova drop
      if (flash > 0.01) {
        drawEdgeSet(cache.whiteEdges, flash * flash * 0.85);
      }

      // Layered perimeter neon bloom strokes (replaces expensive shadowBlur)
      const bloomColor =
        flash > 0.15
          ? '#ffffff'
          : sInt > 0.35
            ? THEME.accentMagenta
            : THEME.accentGold;
      const coreAlpha = clamp(0.88 * edgeAlpha + flash, 0, 1);

      ctx.strokeStyle = bloomColor;
      ctx.globalAlpha = coreAlpha * 0.16;
      ctx.lineWidth = 16 + sInt * 6 + flash * 12;
      ctx.strokeRect(4, 4, vpW - 8, vpH - 8);

      ctx.globalAlpha = coreAlpha * 0.34;
      ctx.lineWidth = 8 + sInt * 3 + flash * 7;
      ctx.strokeRect(4, 4, vpW - 8, vpH - 8);

      // Crisp incandescent outer perimeter core frame
      const outerStrokeRgb = lerpRgb(
        [253, 224, 71],
        [255, 250, 235],
        clamp(sInt * 0.65 + flash, 0, 1),
      );
      ctx.globalAlpha = coreAlpha;
      ctx.strokeStyle = rgbStr(outerStrokeRgb);
      ctx.lineWidth = 3.2 + sInt * 1.4 + flash * 4;
      ctx.strokeRect(4, 4, vpW - 8, vpH - 8);

      // Inner crisp radiant accent frame
      const innerRgb = lerpRgb([254, 249, 195], [253, 224, 71], sInt * 0.5);
      ctx.globalAlpha = clamp(0.45 * edgeAlpha + flash * 0.85, 0, 1);
      ctx.strokeStyle = rgbStr(innerRgb);
      ctx.lineWidth = 1.1 + sInt * 0.8 + flash * 2;
      ctx.strokeRect(10, 10, vpW - 20, vpH - 20);
      ctx.restore();
    }

    // Celebratory radial revive pulse flash
    if (sim.reviveFlash > 0.01) {
      ctx.save();
      const rf = sim.reviveFlash;
      const revRadius = Math.max(vpW, vpH) * 0.6;
      const revGrad = ctx.createRadialGradient(
        vp.centerX,
        vpH * 0.55,
        40,
        vp.centerX,
        vpH * 0.55,
        revRadius,
      );
      revGrad.addColorStop(0, `rgba(253, 224, 71, ${rf * 0.22})`);
      revGrad.addColorStop(0.5, `rgba(34, 211, 238, ${rf * 0.14})`);
      revGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = revGrad;
      ctx.fillRect(0, 0, vpW, vpH);
      ctx.restore();
    }

    // 13. UPPER SAFE-ZONE MINIMALIST SCORE WATERMARK & STREAK PIPS (ZERO shadowBlur)
    if (gameStateRef.current.status === 'PLAYING') {
      ctx.save();
      const scoreScale = 1 + sim.scorePulse * 0.14;
      const scoreText = String(sim.score);
      const glowColor =
        sim.supernovaIntensity > 0.3
          ? THEME.accentMagenta
          : sim.feverIntensity > 0.3
            ? THEME.accentGold
            : currentPalette.glow;
      ctx.translate(vp.centerX, vp.scoreY);
      ctx.scale(scoreScale, scoreScale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      if (cache.lastScoreFontSize !== vp.scoreFontSize) {
        cache.lastScoreFontSize = vp.scoreFontSize;
        cache.lastScoreFont = `900 ${vp.scoreFontSize}px ${THEME.fontDisplay}`;
      }
      ctx.font = cache.lastScoreFont;

      // Two soft layered glow strokes replacing shadowBlur
      ctx.strokeStyle = glowColor;
      ctx.globalAlpha =
        0.16 + sim.feverIntensity * 0.08 + sim.supernovaIntensity * 0.12;
      ctx.lineWidth = 14 + sim.supernovaIntensity * 6;
      ctx.strokeText(scoreText, 0, 0);

      ctx.globalAlpha =
        0.28 + sim.feverIntensity * 0.12 + sim.supernovaIntensity * 0.14;
      ctx.lineWidth = 6 + sim.supernovaIntensity * 2;
      ctx.strokeText(scoreText, 0, 0);

      ctx.globalAlpha = 1;
      ctx.fillStyle =
        sim.supernovaIntensity > 0.3
          ? 'rgba(255, 252, 245, 0.99)'
          : sim.feverIntensity > 0.3
            ? 'rgba(254, 249, 195, 0.96)'
            : 'rgba(248, 250, 252, 0.94)';
      ctx.fillText(scoreText, 0, 0);
      ctx.restore();

      // 5-Streak Fever / Widen Progress Pips cleanly below score (additive halo discs, zero shadowBlur)
      const widenGoal = Math.max(1, getConfig('streakWidenInterval') as number);
      const filledPips = sim.feverActive
        ? widenGoal
        : sim.currentStreak > 0
          ? sim.currentStreak % widenGoal === 0
            ? widenGoal
            : sim.currentStreak % widenGoal
          : 0;
      const pipSpacing = 18;
      const startPipX =
        vp.centerX - ((widenGoal - 1) * pipSpacing) * 0.5;
      const pipY = vp.pipY;

      ctx.save();
      for (let i = 0; i < widenGoal; i++) {
        const px = startPipX + i * pipSpacing;
        const lit = i < filledPips;
        if (lit) {
          const superLit = sim.supernovaActive;
          const goldLit = sim.feverActive || filledPips === widenGoal;
          const haloCol = superLit
            ? THEME.accentMagenta
            : goldLit
              ? THEME.accentGold
              : THEME.accentCyan;
          const coreCol = superLit
            ? '#fef9c3'
            : goldLit
              ? THEME.accentGold
              : THEME.accentCyan;

          ctx.fillStyle = haloCol;
          ctx.globalAlpha = 0.22;
          ctx.beginPath();
          ctx.arc(px, pipY, superLit ? 12 : 10, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = 0.42;
          ctx.beginPath();
          ctx.arc(px, pipY, superLit ? 7.5 : 6.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = 1;
          ctx.fillStyle = coreCol;
          ctx.beginPath();
          ctx.arc(px, pipY, 4.4, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.beginPath();
          ctx.arc(px, pipY, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  };

  // --- GAME LOOP (STABLE SINGLE-RAF REF-CACHED LOOP, ZERO DEPENDENCY ARRAY) ---
  const updateRef = useRef(update);
  const drawRef = useRef(draw);
  updateRef.current = update;
  drawRef.current = draw;

  useEffect(() => {
    isMountedRef.current = true;
    const loop = (time: number) => {
      rafIdRef.current = null;
      if (!isMountedRef.current) return;

      // --- GLOBAL PAUSE / ESCAPE LOGIC ---
      if (inputRef.current) {
        const cancelPressed = inputRef.current.actions.cancel;
        if (cancelPressed && !lastCancelRef.current) {
          const currentStatus = gameStateRef.current.status;
          if (isHowToPlayOpenRef.current) {
            setIsHowToPlayOpen(false);
            gameAudio.playCrispClick();
          } else if (currentStatus === 'PLAYING') {
            if (isAutoPausedRef.current) {
              isAutoPausedRef.current = false;
              setIsAutoPaused(false);
              setIsGameMenuOpen(true);
            } else {
              setIsGameMenuOpen((open) => {
                const nextOpen = !open;
                if (!nextOpen) {
                  resetStepperRef.current();
                  if (simRef.current) {
                    simRef.current.inputLockTimer = 0.18;
                  }
                }
                return nextOpen;
              });
            }
            gameAudio.playCrispClick();
          } else if (currentStatus === 'PAUSED') {
            setGameState((prev) => ({...prev, status: 'PLAYING'}));
            setIsGameMenuOpen(false);
          } else if (currentStatus === 'START') {
            exitChat({}).catch(() => {});
          } else if (
            ['GAME_OVER', 'VICTORY', 'LEVEL_COMPLETE'].includes(currentStatus)
          ) {
            setGameState((prev) => ({...prev, status: 'START'}));
          }
        }
        lastCancelRef.current = cancelPressed;
      }

      const isFrozen =
        isAutoPausedRef.current ||
        isGameMenuOpenRef.current ||
        isHowToPlayOpenRef.current;

      if (isFrozen) {
        // Keep stepper & lastTimeRef clean so returning from pause/blur never causes a dt jump
        lastTimeRef.current = 0;
        stepperRef.current?.reset();
        updateRef.current(0);
      } else {
        lastTimeRef.current = time;
        stepperRef.current?.(time, (dt) => updateRef.current(dt));
      }

      const canvas = canvasRef.current;
      if (canvas) {
        if (!ctxRef.current || ctxRef.current.canvas !== canvas) {
          ctxRef.current = canvas.getContext('2d');
        }
        if (ctxRef.current) {
          drawRef.current(ctxRef.current);
        }
      }

      if (isMountedRef.current && rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(loop);
      }
    };

    loopFnRef.current = loop;
    ensureSingleRafLoop();

    return () => {
      isMountedRef.current = false;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [ensureSingleRafLoop]);

  // Direct zero-latency tap/click anywhere on the playfield to drop the block (or resume from auto-pause)
  const handlePlayfieldPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpenRef.current &&
        !isHowToPlayOpenRef.current
      ) {
        if (isAutoPausedRef.current) {
          resumeFromAutoPauseRef.current();
          return;
        }
        gameAudio.resume();
        dropActiveBlockRef.current();
      }
    },
    [],
  );

  // Audio toggle handlers inside Game Menu
  const handleToggleSfx = useCallback(() => {
    const nextMuted = gameAudio.toggleMute();
    setSfxMuted(nextMuted);
    safeSetBool(STORAGE_KEYS.sfxMuted, nextMuted);
    if (!nextMuted) {
      gameAudio.resume();
      gameAudio.playCrispClick();
    }
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicMuted((prev) => {
      const next = !prev;
      safeSetBool(STORAGE_KEYS.musicMuted, next);
      return next;
    });
    gameAudio.resume();
    gameAudio.playCrispClick();
  }, []);

  const handleQuitToMenu = useCallback(() => {
    gameAudio.playCrispClick();
    if (isGameMenuOpenRef.current) {
      isGameMenuOpenRef.current = false;
      setIsGameMenuOpen(false);
    }
    if (isHowToPlayOpenRef.current) {
      isHowToPlayOpenRef.current = false;
      setIsHowToPlayOpen(false);
    }
    if (isAutoPausedRef.current) {
      isAutoPausedRef.current = false;
      setIsAutoPaused(false);
    }
    if (simRef.current) {
      resetSimInPlace(simRef.current, 0);
    }
    ensureSingleRafLoop();
    if (streakHudRef.current !== 0) {
      streakHudRef.current = 0;
      setStreakHud(0);
    }
    if (displayedStreakRef.current !== 0) {
      displayedStreakRef.current = 0;
      setDisplayedStreak(0);
    }
    if (isNewBestRef.current) {
      isNewBestRef.current = false;
      setIsNewBest(false);
    }
    if (isNewBestStreakRef.current) {
      isNewBestStreakRef.current = false;
      setIsNewBestStreak(false);
    }
    if (hasUsedReviveRef.current) {
      hasUsedReviveRef.current = false;
      setHasUsedRevive(false);
    }
    setGameState((prev) => ({
      ...prev,
      status: 'START',
      score: 0,
      level: 1,
    }));
  }, [resetSimInPlace, ensureSingleRafLoop]);

  const handleTryAgainFromPause = useCallback(() => {
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsAutoPaused(false);
    isAutoPausedRef.current = false;
    startRun(gameStateRef.current.level, levelStartScoreRef.current);
  }, [startRun]);

  const allAudioMuted = sfxMuted && musicMuted;

  const renderAudioGlyph = (muted: boolean, size = 18) =>
    muted ? <SoundOffIcon size={size} /> : <SoundOnIcon size={size} />;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 w-full h-full overflow-hidden touch-none flex flex-col bg-[#060714] text-slate-100 select-none"
      style={{fontFamily: THEME.fontBody}}>
      {!assetsReady && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060714] text-cyan-300 gap-3">
          <div
            className="text-lg font-bold tracking-[0.25em] uppercase animate-pulse"
            style={{fontFamily: THEME.fontDisplay}}>
            LOADING NEON STACK
          </div>
        </div>
      )}

      {/* FULL-BLEED 100% VIEWPORT CANVAS LAYER (ZERO BLACK BARS, ZERO LETTERBOXING) */}
      {assetsReady && (
        <div
          onPointerDown={handlePlayfieldPointerDown}
          className="fixed inset-0 w-full h-full overflow-hidden touch-none cursor-pointer">
          <canvas
            ref={canvasRef}
            width={Math.round(viewport.width * viewport.dpr)}
            height={Math.round(viewport.height * viewport.dpr)}
            style={{
              width: '100%',
              height: '100%',
              touchAction: 'none',
            }}
            className="block w-full h-full"
          />

          {/* LIVE STREAK PILL UI (right below main score, tier-upgraded glow, smooth fade-out without x0 flicker) */}
          {gameState.status === 'PLAYING' && displayedStreak >= 2 && (
            <div
              aria-live="polite"
              style={{top: `${viewport.streakPillTop}px`}}
              className="pointer-events-none fixed inset-x-0 z-10 flex justify-center px-4">
              <div
                className={`transition-all duration-300 ease-out ${
                  streakHud >= 2
                    ? 'opacity-100 scale-100 translate-y-0'
                    : 'opacity-0 scale-90 -translate-y-1.5'
                }`}>
                <div
                  ref={streakPillRef}
                  className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full border backdrop-blur-sm whitespace-nowrap tabular-nums will-change-transform ${
                    displayedStreak >=
                    (getConfig('supernovaStreakThreshold') as number)
                      ? 'bg-gradient-to-r from-fuchsia-950/90 via-amber-950/90 to-fuchsia-950/90 border-fuchsia-200/90 text-amber-50 shadow-[0_0_22px_rgba(244,114,232,0.75),0_0_12px_rgba(254,240,138,0.65)]'
                      : displayedStreak >=
                          (getConfig('feverStreakThreshold') as number)
                        ? 'bg-amber-950/90 border-amber-300/90 text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.65)]'
                        : 'bg-slate-950/85 border-cyan-300/75 text-cyan-100 shadow-[0_0_14px_rgba(34,211,238,0.48),0_0_8px_rgba(251,146,60,0.35)]'
                  }`}>
                  <span
                    className="text-[10px] sm:text-xs md:text-sm font-black tracking-wider"
                    style={{fontFamily: THEME.fontDisplay}}>
                    🔥 STREAK x{displayedStreak}
                  </span>
                  {displayedStreak >=
                  (getConfig('supernovaStreakThreshold') as number) ? (
                    <span
                      className="px-1.5 py-0.5 rounded-full bg-fuchsia-300/25 border border-amber-200/70 text-[9px] sm:text-[10px] font-black tracking-wider text-amber-100"
                      style={{fontFamily: THEME.fontDisplay}}>
                      SUPERNOVA +{getConfig('supernovaScorePoints')}
                    </span>
                  ) : displayedStreak >=
                    (getConfig('feverStreakThreshold') as number) ? (
                    <span
                      className="px-1.5 py-0.5 rounded-full bg-amber-400/25 border border-amber-300/70 text-[9px] sm:text-[10px] font-black tracking-wider text-amber-200"
                      style={{fontFamily: THEME.fontDisplay}}>
                      FEVER +{getConfig('feverScorePoints')}
                    </span>
                  ) : displayedStreak >=
                    (getConfig('streakMidThreshold') as number) ? (
                    <span
                      className="px-1.5 py-0.5 rounded-full bg-orange-400/20 border border-orange-300/60 text-[9px] sm:text-[10px] font-black tracking-wider text-orange-200"
                      style={{fontFamily: THEME.fontDisplay}}>
                      +{getConfig('streakMidPoints')}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {/* CRISP MINIMALIST AUTO-PAUSE OVERLAY (triggered on tab hidden / window blur) */}
          {gameState.status === 'PLAYING' &&
            isAutoPaused &&
            !isGameMenuOpen &&
            !isHowToPlayOpen && (
              <div
                role="dialog"
                aria-label="Paused"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  resumeFromAutoPause();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                className="fixed inset-0 z-30 flex items-center justify-center bg-[#060714]/72 backdrop-blur-[3px] p-4 cursor-pointer">
                <div className="w-full max-w-xs max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0b0e24]/95 border border-cyan-400/55 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-2.5 [@media(max-height:450px)]:gap-1.5 shadow-[0_0_40px_rgba(34,211,238,0.28)]">
                  <h2
                    className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl leading-tight font-black tracking-[0.2em] text-cyan-300 text-center"
                    style={{fontFamily: THEME.fontDisplay}}>
                    PAUSED
                  </h2>
                  <p className="text-[11px] sm:text-xs font-semibold tracking-[0.14em] uppercase text-slate-300 text-center">
                    TAP OR PRESS SPACE TO RESUME
                  </p>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      resumeFromAutoPause();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      resumeFromAutoPause();
                    }}
                    className="mt-1 w-full min-h-[48px] px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 active:scale-[0.98] text-slate-950 font-black text-sm sm:text-base tracking-wider uppercase shadow-[0_0_20px_rgba(34,211,238,0.45)] transition-all flex items-center justify-center gap-2 cursor-pointer"
                    style={{fontFamily: THEME.fontDisplay}}>
                    <Play size={16} className="shrink-0 fill-slate-950" />
                    <span>RESUME</span>
                  </button>
                </div>
              </div>
            )}
        </div>
      )}

      {/* COMPACT FLOATING TOP HUD BAR (POINTER-ISOLATED OVER FULL-BLEED CANVAS) */}
      <header
        ref={headerRef}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          paddingTop: 'max(6px, env(safe-area-inset-top, 0px))',
          paddingLeft: 'max(10px, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(10px, env(safe-area-inset-right, 0px))',
        }}
        className="relative w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 z-20 shrink-0 bg-[#070a1d]/75 backdrop-blur-sm border-b border-cyan-500/20">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 px-1.5 sm:px-2 py-0.5 rounded-md bg-slate-900/90 border border-cyan-400/30 text-[10px] sm:text-xs whitespace-nowrap">
            <span className="text-cyan-300/80 font-semibold tracking-wider">
              SCORE
            </span>
            <span
              className="text-white font-extrabold tabular-nums"
              style={{fontFamily: THEME.fontDisplay}}>
              {gameState.score}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-1.5 sm:px-2 py-0.5 rounded-md bg-slate-900/90 border border-amber-400/35 text-[10px] sm:text-xs whitespace-nowrap">
            <CrownIcon size={15} />
            <span className="text-amber-300/80 font-semibold tracking-wider max-[400px]:hidden">
              BEST
            </span>
            <span
              className="text-amber-200 font-extrabold tabular-nums"
              style={{fontFamily: THEME.fontDisplay}}>
              {bestScore}
            </span>
          </div>
        </div>

        {/* POINTER-ISOLATED TOP-RIGHT MUTE TOGGLE + GAME MENU */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0 min-w-0">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              toggleAllAudio();
            }}
            aria-label={allAudioMuted ? 'Unmute Audio' : 'Mute Audio'}
            title={allAudioMuted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
            className={`shrink-0 flex items-center justify-center px-2 py-1 rounded-md border transition-all active:scale-95 cursor-pointer ${
              allAudioMuted
                ? 'bg-slate-900/90 hover:bg-slate-800 border-fuchsia-400/45 text-fuchsia-200'
                : 'bg-cyan-950/80 hover:bg-cyan-900/90 border-cyan-400/45 text-cyan-100'
            }`}>
            {renderAudioGlyph(allAudioMuted, 16)}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              gameAudio.playCrispClick();
              if (gameState.status === 'PLAYING') {
                isAutoPausedRef.current = false;
                setIsAutoPaused(false);
                setIsGameMenuOpen(true);
              } else {
                setIsHowToPlayOpen(true);
              }
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Open Game Menu"
            className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-cyan-950/80 hover:bg-cyan-900/90 active:scale-95 border border-cyan-400/45 text-cyan-100 text-xs font-bold tracking-wider uppercase transition-all cursor-pointer">
            <Menu size={14} className="shrink-0" />
            <span>Menu</span>
          </button>
        </div>
      </header>

      {/* START OVERLAY */}
      {gameState.status === 'START' && !autoStartPending && assetsReady && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0b0e24] border border-cyan-400/45 rounded-2xl p-4 sm:p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-[0_0_45px_rgba(34,211,238,0.22)]">
            <div className="text-[11px] uppercase tracking-[0.32em] text-cyan-300/90 font-semibold [@media(max-height:450px)]:hidden">
              ENDLESS PRECISION ARCADE
            </div>

            <h1
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-center tracking-wider bg-gradient-to-r from-cyan-300 via-fuchsia-300 to-amber-300 bg-clip-text text-transparent"
              style={{fontFamily: THEME.fontDisplay}}>
              {getConfig('title')}
            </h1>

            <p className="text-slate-300 text-sm text-center line-clamp-2 max-w-xs">
              Drop sliding neon blocks skyward. Hit within 4px for Perfect
              streaks &amp; block widening.
            </p>

            {bestScore > 0 && (
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-amber-950/60 border border-amber-400/40 [@media(max-height:450px)]:hidden">
                <CrownIcon size={18} />
                <span className="text-xs text-amber-200/90 font-semibold tracking-wider">
                  BEST TOWER:
                </span>
                <span
                  className="text-sm font-extrabold text-amber-300 tabular-nums"
                  style={{fontFamily: THEME.fontDisplay}}>
                  {bestScore}
                </span>
              </div>
            )}

            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={initGame}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 active:scale-[0.98] text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm tracking-wider uppercase shadow-[0_0_24px_rgba(34,211,238,0.45)] transition-all flex items-center justify-center gap-2 cursor-pointer"
                style={{fontFamily: THEME.fontDisplay}}>
                <Play size={18} className="shrink-0 fill-slate-950" />
                <span>TAP TO PLAY</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 active:scale-[0.98] border border-cyan-400/35 text-cyan-100 font-bold text-sm sm:text-base [@media(max-height:450px)]:text-sm tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer">
                <HelpCircle size={18} className="shrink-0 text-cyan-300" />
                <span>How to Play</span>
              </button>
            </div>

            <div className="text-[11px] text-slate-400 text-center tracking-wide [@media(max-height:450px)]:hidden">
              {isMobile
                ? 'Tap anywhere on screen to drop each block'
                : 'Click, tap, or press Spacebar to drop each block'}
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GAME MENU / PAUSE OVERLAY (Primary gameState stays 'PLAYING') */}
      {gameState.status === 'PLAYING' && isGameMenuOpen && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0b0e24] border border-cyan-400/45 rounded-2xl p-4 sm:p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-[0_0_45px_rgba(34,211,238,0.22)]">
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl leading-tight font-black tracking-wider text-cyan-300 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              GAME MENU
            </h2>

            {/* Full-width primary Resume CTA */}
            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.resume();
                gameAudio.playConfirmSelect();
                setIsGameMenuOpen(false);
                isAutoPausedRef.current = false;
                setIsAutoPaused(false);
                resetStepper();
                if (simRef.current) {
                  simRef.current.inputLockTimer = 0.2;
                }
                wasConfirmRef.current = true;
                if (document.activeElement instanceof HTMLElement) {
                  document.activeElement.blur();
                }
              }}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 active:scale-[0.98] text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm tracking-wider uppercase shadow-[0_0_20px_rgba(34,211,238,0.4)] transition-all flex items-center justify-center gap-2 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              <Play size={18} className="shrink-0 fill-slate-950" />
              <span>Resume</span>
            </button>

            {/* All secondary buttons in 2-column grid (3 rows -> 4 rows total with Resume) */}
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={handleTryAgainFromPause}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800/95 hover:bg-slate-700 border border-slate-600/70 text-slate-100 font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer">
                <RotateCw size={15} className="shrink-0 text-cyan-300" />
                <span>Try Level Again</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800/95 hover:bg-slate-700 border border-slate-600/70 text-slate-100 font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer">
                <HelpCircle size={15} className="shrink-0 text-fuchsia-300" />
                <span>How to Play</span>
              </button>

              <button
                type="button"
                onClick={handleToggleSfx}
                className={`min-h-[48px] px-3 py-2 rounded-xl border font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  sfxMuted
                    ? 'bg-slate-900/95 border-fuchsia-500/40 text-slate-300 hover:bg-slate-800'
                    : 'bg-cyan-950/75 border-cyan-400/50 text-cyan-100 hover:bg-cyan-900/80'
                }`}>
                {renderAudioGlyph(sfxMuted)}
                <span>SFX: {sfxMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMusic}
                className={`min-h-[48px] px-3 py-2 rounded-xl border font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  musicMuted
                    ? 'bg-slate-900/95 border-fuchsia-500/40 text-slate-300 hover:bg-slate-800'
                    : 'bg-cyan-950/75 border-cyan-400/50 text-cyan-100 hover:bg-cyan-900/80'
                }`}>
                {renderAudioGlyph(musicMuted)}
                <span>Music: {musicMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((prev) => !prev);
                }}
                className={`min-h-[48px] px-3 py-2 rounded-xl border font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  assistOn
                    ? 'bg-amber-950/80 border-amber-400/60 text-amber-100 hover:bg-amber-900/80'
                    : 'bg-slate-800/95 border-slate-600/70 text-slate-200 hover:bg-slate-700'
                }`}>
                <Sparkles
                  size={15}
                  className={`shrink-0 ${assistOn ? 'text-amber-300' : 'text-slate-400'}`}
                />
                <span>Assist: {assistOn ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={handleQuitToMenu}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-rose-950/85 hover:bg-rose-900 border border-rose-500/45 text-rose-100 font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer">
                <Home size={15} className="shrink-0 text-rose-300" />
                <span>Quit to Menu</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY OVERLAY (Renders above Game Menu / Start with heavy dimming) */}
      {isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={50}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#090c1f] border border-fuchsia-400/50 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-[0_0_50px_rgba(232,121,249,0.28)]">
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl leading-tight font-black tracking-wider text-fuchsia-300 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              HOW TO PLAY
            </h2>

            <div className="w-full flex flex-col gap-2 text-xs sm:text-sm text-slate-200 bg-slate-950/90 border border-slate-700/80 rounded-xl p-3.5 [@media(max-height:450px)]:p-2.5">
              <div className="flex items-start gap-2">
                <span className="text-cyan-300 font-black">1.</span>
                <span>
                  <strong className="text-white">Drop to Stack:</strong> Tap
                  anywhere, click, or press{' '}
                  <strong className="text-cyan-300">Space</strong> to drop the
                  sliding neon block onto the tower.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-fuchsia-300 font-black">2.</span>
                <span>
                  <strong className="text-white">Clean Slicing:</strong> Any
                  overhanging edge is sliced off cleanly, narrowing your landing
                  zone. Missing completely ends the run.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-amber-300 font-black">3.</span>
                <span>
                  <strong className="text-white">Progressive Streak Bonus:</strong>{' '}
                  Align within 4px for escalating points:{' '}
                  <strong className="text-cyan-300">+2 at x3</strong>,{' '}
                  <strong className="text-amber-300">FEVER +3 &amp; block widening at x5</strong>,
                  and <strong className="text-fuchsia-300">SUPERNOVA +5 at x10+</strong>!
                </span>
              </div>
              <div className="flex items-start gap-2 [@media(max-height:450px)]:hidden">
                <span className="text-emerald-300 font-black">4.</span>
                <span>
                  <strong className="text-white">Shortcuts:</strong> Press{' '}
                  <strong className="text-slate-100">Esc</strong> for Game Menu
                  or <strong className="text-slate-100">M</strong> to mute
                  audio.
                </span>
              </div>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsHowToPlayOpen(false);
              }}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-r from-fuchsia-400 to-cyan-400 hover:from-fuchsia-300 hover:to-cyan-300 active:scale-[0.98] text-slate-950 font-black text-base [@media(max-height:450px)]:text-sm tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              <X size={18} className="shrink-0" />
              <span>Close</span>
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* GAME OVER OVERLAY */}
      {gameState.status === 'GAME_OVER' && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0b0e24]/95 border border-rose-400/50 rounded-2xl p-4 sm:p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-[0_0_50px_rgba(244,63,94,0.28)]">
            {(isNewBest || isNewBestStreak) && (
              <div className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/60 text-amber-300 text-[11px] sm:text-xs font-black tracking-[0.18em] uppercase">
                <Sparkles size={13} className="shrink-0" />
                <span>
                  {isNewBest && isNewBestStreak
                    ? 'NEW BEST SCORE & STREAK!'
                    : isNewBest
                      ? 'NEW BEST!'
                      : 'NEW BEST STREAK!'}
                </span>
              </div>
            )}

            <h1
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black tracking-wider text-rose-400 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              GAME OVER
            </h1>

            <div className="w-full grid grid-cols-3 gap-1.5 sm:gap-2">
              <div className="flex flex-col items-center justify-center bg-slate-950/85 border border-cyan-400/35 rounded-xl py-2 [@media(max-height:450px)]:py-1.5 px-1 sm:px-2 min-w-0">
                <span className="text-[9px] sm:text-[11px] text-cyan-300/85 font-semibold tracking-normal sm:tracking-wider uppercase whitespace-nowrap">
                  Score
                </span>
                <span
                  className="text-xl sm:text-2xl [@media(max-height:450px)]:text-lg font-black text-white tabular-nums"
                  style={{fontFamily: THEME.fontDisplay}}>
                  {gameState.score}
                </span>
              </div>

              <div
                className={`flex flex-col items-center justify-center bg-slate-950/85 rounded-xl py-2 [@media(max-height:450px)]:py-1.5 px-1 sm:px-2 min-w-0 ${
                  isNewBest
                    ? 'border border-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.35)]'
                    : 'border border-amber-400/40'
                }`}>
                <div className="flex items-center gap-0.5 sm:gap-1">
                  <CrownIcon size={12} />
                  <span className="text-[9px] sm:text-[11px] text-amber-300/90 font-semibold tracking-normal sm:tracking-wider uppercase whitespace-nowrap">
                    Best Score
                  </span>
                </div>
                <span
                  className="text-xl sm:text-2xl [@media(max-height:450px)]:text-lg font-black text-amber-300 tabular-nums"
                  style={{fontFamily: THEME.fontDisplay}}>
                  {bestScore}
                </span>
              </div>

              <div
                className={`flex flex-col items-center justify-center bg-slate-950/85 rounded-xl py-2 [@media(max-height:450px)]:py-1.5 px-1 sm:px-2 min-w-0 ${
                  isNewBestStreak
                    ? 'border border-fuchsia-300 shadow-[0_0_16px_rgba(232,121,249,0.4)]'
                    : 'border border-fuchsia-400/40'
                }`}>
                <div className="flex items-center gap-0.5 sm:gap-1">
                  <StarburstIcon size={11} />
                  <span className="text-[9px] sm:text-[11px] text-fuchsia-300/90 font-semibold tracking-normal sm:tracking-wider uppercase whitespace-nowrap">
                    Best Streak
                  </span>
                </div>
                <span
                  className="text-xl sm:text-2xl [@media(max-height:450px)]:text-lg font-black text-fuchsia-200 tabular-nums"
                  style={{fontFamily: THEME.fontDisplay}}>
                  x{bestStreak}
                </span>
              </div>
            </div>

            <div className="w-full flex flex-col gap-2 [@media(max-height:450px)]:gap-1.5 pt-0.5">
              {!hasUsedRevive ? (
                <>
                  <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        initGame();
                      }}
                      autoFocus
                      data-testid="start-button"
                      className="w-full min-h-[52px] [@media(max-height:450px)]:min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-fuchsia-400 hover:from-cyan-300 hover:to-fuchsia-300 active:scale-[0.98] text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm tracking-wider uppercase shadow-[0_0_28px_rgba(34,211,238,0.58)] ring-2 ring-cyan-200/90 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      style={{fontFamily: THEME.fontDisplay}}>
                      <RotateCw size={19} className="shrink-0 stroke-[2.5]" />
                      <span>PLAY AGAIN</span>
                    </button>

                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerRevive();
                      }}
                      data-testid="continue-button"
                      className="relative w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-300 hover:from-amber-200 hover:to-emerald-200 active:scale-[0.98] text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm tracking-wider uppercase shadow-[0_0_24px_rgba(251,191,36,0.5)] border border-amber-200/80 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      style={{fontFamily: THEME.fontDisplay}}>
                      <Zap
                        size={18}
                        className="shrink-0 fill-slate-950 animate-pulse"
                      />
                      <span>CONTINUE (1x)</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleQuitToMenu();
                    }}
                    className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 active:scale-[0.98] border border-slate-600/70 text-slate-100 font-bold text-sm sm:text-base [@media(max-height:450px)]:text-sm tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer">
                    <Home size={17} className="shrink-0 text-slate-300" />
                    <span>Main Menu</span>
                  </button>
                </>
              ) : (
                <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      initGame();
                    }}
                    autoFocus
                    data-testid="start-button"
                    className="w-full min-h-[52px] [@media(max-height:450px)]:min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-fuchsia-400 hover:from-cyan-300 hover:to-fuchsia-300 active:scale-[0.98] text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm tracking-wider uppercase shadow-[0_0_28px_rgba(34,211,238,0.58)] ring-2 ring-cyan-200/90 transition-all flex items-center justify-center gap-2 cursor-pointer"
                    style={{fontFamily: THEME.fontDisplay}}>
                    <RotateCw size={19} className="shrink-0 stroke-[2.5]" />
                    <span>PLAY AGAIN</span>
                  </button>

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleQuitToMenu();
                    }}
                    className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 active:scale-[0.98] border border-slate-600/70 text-slate-100 font-bold text-sm sm:text-base [@media(max-height:450px)]:text-sm tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer">
                    <Home size={18} className="shrink-0 text-slate-300" />
                    <span>Main Menu</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* VICTORY OVERLAY (preserved for completeness if triggered) */}
      {gameState.status === 'VICTORY' && (
        <MenuOverlay tone="victory" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#0b0e24] border border-emerald-400/50 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h1
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-emerald-300 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              YOU WIN
            </h1>
            <p className="text-slate-200 text-base text-center">
              Final Score: {gameState.score}
            </p>
            <button
              type="button"
              onClick={resetGame}
              autoFocus
              data-testid="start-button"
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-base tracking-wider uppercase flex items-center justify-center gap-2 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              <RotateCw size={18} className="shrink-0" />
              <span>PLAY AGAIN</span>
            </button>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}
