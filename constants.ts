import {SpriteConfig} from './utils/helper';

/**
 * Thematic palette and typography tokens for Neon Stack.
 */
export const THEME = {
  fontDisplay:
    "'Avenir Next', 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  fontBody:
    "'Avenir Next', 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  bgDeep: '#060714',
  panelBg: '#0b0e24',
  panelBorder: 'rgba(56, 189, 248, 0.35)',
  accentCyan: '#22d3ee',
  accentMagenta: '#e879f9',
  accentGold: '#fbbf24',
  accentCoral: '#fb7185',
  textPrimary: '#f8fafc',
  textMuted: '#94a3b8',
  borderRadius: '14px',
} as const;

export interface PaletteStop {
  bgTop: [number, number, number];
  bgBottom: [number, number, number];
  blockTop: [number, number, number];
  blockBottom: [number, number, number];
  glow: [number, number, number];
}

/**
 * Curated atmospheric & luminous block gradient progression:
 * deep indigo -> electric cyan -> vivid magenta -> sunset orange -> radiant gold.
 */
export const PALETTE_STOPS: readonly PaletteStop[] = [
  {
    bgTop: [10, 10, 34],
    bgBottom: [24, 18, 66],
    blockTop: [129, 140, 248],
    blockBottom: [79, 70, 229],
    glow: [99, 102, 241],
  },
  {
    bgTop: [6, 20, 36],
    bgBottom: [10, 44, 68],
    blockTop: [34, 211, 238],
    blockBottom: [6, 148, 184],
    glow: [56, 189, 248],
  },
  {
    bgTop: [28, 8, 38],
    bgBottom: [58, 12, 68],
    blockTop: [244, 114, 182],
    blockBottom: [192, 38, 211],
    glow: [232, 121, 249],
  },
  {
    bgTop: [36, 12, 16],
    bgBottom: [68, 24, 20],
    blockTop: [251, 146, 60],
    blockBottom: [234, 88, 12],
    glow: [249, 115, 22],
  },
  {
    bgTop: [30, 22, 8],
    bgBottom: [62, 42, 12],
    blockTop: [253, 224, 71],
    blockBottom: [217, 119, 6],
    glow: [250, 204, 21],
  },
];

/**
 * Ascending C-major pentatonic / Lydian harmonic frequencies (Hz) for consecutive Perfect Drops.
 */
export const PERFECT_CHIME_NOTES: readonly number[] = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  783.99, // G5
  880.0, // A5
  987.77, // B5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
  1479.98, // F#6
  1567.98, // G6
  1760.0, // A6
  2093.0, // C7
];

export const STORAGE_KEYS = {
  bestScore: 'neon_stack_best_score_v1',
  bestStreak: 'neon_stack_best_streak_v1',
  sfxMuted: 'neon_stack_sfx_muted_v1',
  musicMuted: 'neon_stack_music_muted_v1',
} as const;

/**
 * Configuration for Neon Stack.
 */
export const CONFIG = {
  playerSprite: {
    value: undefined as SpriteConfig | undefined,
    type: 'sprite',
    label: 'Player Sprite',
    group: 'Visuals',
  },
  title: {
    value: 'NEON STACK',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'SYSTEM',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'SYSTEM',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'SYSTEM',
  },
  backgroundColor: {
    value: '#060714',
    type: 'color',
    label: 'Background Color',
    group: 'THEME',
  },
  primaryColor: {
    value: '#22d3ee',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value:
      "'Avenir Next', 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },
  defaultMusicVolume: {
    value: 0.2,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
  },

  // --- Core Stacking Rules & Physics ---
  initialBlockWidth: {
    value: 280,
    type: 'number',
    label: 'Base Block Width',
    group: 'Rules',
  },
  blockHeight: {
    value: 34,
    type: 'number',
    label: 'Block Height',
    group: 'Rules',
  },
  travelHalfSpan: {
    value: 360,
    type: 'number',
    label: 'Glide Span Half-Width',
    group: 'Physics',
  },
  baseSlideSpeed: {
    value: 270,
    type: 'number',
    label: 'Base Glide Speed',
    group: 'Physics',
  },
  speedIncrementPerLayer: {
    value: 8,
    type: 'number',
    label: 'Speed Gain Per Layer',
    group: 'Physics',
  },
  maxSlideSpeed: {
    value: 640,
    type: 'number',
    label: 'Max Glide Speed',
    group: 'Physics',
  },
  perfectTolerancePx: {
    value: 4,
    type: 'number',
    label: 'Perfect Snap Window (px)',
    group: 'Rules',
  },
  streakWidenInterval: {
    value: 5,
    type: 'number',
    label: 'Perfect Streak Widen Goal',
    group: 'Rules',
  },
  streakWidenAmountPx: {
    value: 24,
    type: 'number',
    label: 'Streak Width Bonus (px)',
    group: 'Rules',
  },
  debrisGravity: {
    value: 1450,
    type: 'number',
    label: 'Debris Gravity',
    group: 'Physics',
  },
  cameraLerpRate: {
    value: 6.5,
    type: 'number',
    label: 'Camera Track Speed',
    group: 'Physics',
  },
  cameraTargetRatioY: {
    value: 0.62,
    type: 'number',
    label: 'Active Block Vertical Ratio',
    group: 'Physics',
  },
  paletteCycleLayers: {
    value: 45,
    type: 'number',
    label: 'Palette Cycle Layers',
    group: 'Visuals',
  },
  trailLength: {
    value: 12,
    type: 'number',
    label: 'Motion Trail Length',
    group: 'Visuals',
  },
  dustMoteCount: {
    value: 42,
    type: 'number',
    label: 'Ambient Dust Motes',
    group: 'Visuals',
  },
  bgStarCount: {
    value: 96,
    type: 'number',
    label: 'Background Star Count',
    group: 'Visuals',
  },
  starFadeStartBlocks: {
    value: 15,
    type: 'number',
    label: 'Stars Start Altitude',
    group: 'Visuals',
  },
  starFullAltitudeBlocks: {
    value: 40,
    type: 'number',
    label: 'Stars Full Altitude',
    group: 'Visuals',
  },
  levelMilestoneStep: {
    value: 10,
    type: 'number',
    label: 'Layers Per Altitude Tier',
    group: 'Rules',
  },
  streakMidThreshold: {
    value: 3,
    type: 'number',
    label: 'Mid Streak Bonus Goal',
    group: 'Rules',
  },
  streakMidPoints: {
    value: 2,
    type: 'number',
    label: 'Mid Streak Points',
    group: 'Rules',
  },
  feverStreakThreshold: {
    value: 5,
    type: 'number',
    label: 'Fever Mode Streak Goal',
    group: 'Rules',
  },
  feverScorePoints: {
    value: 3,
    type: 'number',
    label: 'Fever Mode Points',
    group: 'Rules',
  },
  supernovaStreakThreshold: {
    value: 10,
    type: 'number',
    label: 'Supernova Streak Goal',
    group: 'Rules',
  },
  supernovaScorePoints: {
    value: 5,
    type: 'number',
    label: 'Supernova Points',
    group: 'Rules',
  },
  reviveWidthRatio: {
    value: 0.75,
    type: 'number',
    label: 'Revive Width Ratio',
    group: 'Rules',
  },

  // --- Controls & Assists ---
  touchLatencyGracePx: {
    value: 1.5,
    type: 'number',
    label: 'Touch Timing Grace (px)',
    group: 'CONTROLS',
  },
  assistToleranceBonusPx: {
    value: 4,
    type: 'number',
    label: 'Assist Snap Bonus (px)',
    group: 'CONTROLS',
  },
  assistSpeedMultiplier: {
    value: 0.82,
    type: 'number',
    label: 'Assist Speed Multiplier',
    group: 'CONTROLS',
  },

  // --- Assets Metadata (derived directly from read_assets_metadata) ---
  assetSoundOffIconAspectRatio: {
    value: 452 / 537,
    type: 'number',
    label: 'Sound Off Icon Aspect Ratio',
    group: 'ASSETS',
  },
  assetSoundOffIconWidth: {
    value: 20,
    type: 'number',
    label: 'Sound Off Icon Width',
    group: 'ASSETS',
  },
  assetSoundOffIconHeight: {
    value: 24,
    type: 'number',
    label: 'Sound Off Icon Height',
    group: 'ASSETS',
  },
  assetSoundOnIconAspectRatio: {
    value: 543 / 451,
    type: 'number',
    label: 'Sound On Icon Aspect Ratio',
    group: 'ASSETS',
  },
  assetSoundOnIconWidth: {
    value: 24,
    type: 'number',
    label: 'Sound On Icon Width',
    group: 'ASSETS',
  },
  assetSoundOnIconHeight: {
    value: 20,
    type: 'number',
    label: 'Sound On Icon Height',
    group: 'ASSETS',
  },
  assetCrownBestIconAspectRatio: {
    value: 573 / 379,
    type: 'number',
    label: 'Crown Best Icon Aspect Ratio',
    group: 'ASSETS',
  },
  assetCrownBestIconWidth: {
    value: 24,
    type: 'number',
    label: 'Crown Best Icon Width',
    group: 'ASSETS',
  },
  assetCrownBestIconHeight: {
    value: 16,
    type: 'number',
    label: 'Crown Best Icon Height',
    group: 'ASSETS',
  },
  assetPerfectStarBurstAspectRatio: {
    value: 794 / 796,
    type: 'number',
    label: 'Perfect Star Burst Aspect Ratio',
    group: 'ASSETS',
  },
  assetPerfectStarBurstWidth: {
    value: 64,
    type: 'number',
    label: 'Perfect Star Burst Width',
    group: 'ASSETS',
  },
  assetPerfectStarBurstHeight: {
    value: 64,
    type: 'number',
    label: 'Perfect Star Burst Height',
    group: 'ASSETS',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/**
 * Type helper for reading values in game code.
 */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/**
 * Optional presets.
 */
export const PRESETS = {};
