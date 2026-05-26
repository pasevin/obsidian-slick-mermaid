import type { GitGraphLaneStyle } from './settings';

/** Git lines / commits vs filled chart regions (pie slices, journey bars). */
export type ChartPaletteRole = 'geometry' | 'area';

/** Inputs shared by git-graph branch rules and indexed chart fills (pie, journey, …). */
export interface ChartPaletteParams {
  baseLightness: number;
  differentiationPercent: number;
  contrastPercent: number;
  laneStyle: GitGraphLaneStyle;
  hueSeed: number;
  monotoneHueDegrees: number;
  lightCanvas: boolean;
  role: ChartPaletteRole;
}

export interface ChromaticPaletteOptions {
  /** Git-graph commit dots get a small extra saturation bump. */
  saturationCommitBump?: number;
}

/** 0–1 strength from branch-variation × contrast sliders. */
export const resolvePaletteCoef = (
  differentiationPercent: number,
  contrastPercent: number,
): number => {
  const contrastFactor = Math.min(1.5, Math.max(0.5, contrastPercent / 100));
  return Math.min(
    1,
    Math.max(0, (differentiationPercent / 100) * contrastFactor),
  );
};

export const formatPaletteHsl = (h: number, s: number, l: number): string =>
  `hsl(${h.toFixed(4)}, ${s.toFixed(4)}%, ${l}%)`;

/** Golden-ratio conjugate — micro-jitter on monotone lightness ramp. */
const GOLDEN_RATIO_CONJUGATE = 0.6180339887498949;

const paletteMonotoneLightnessDark = (
  index: number,
  baseLightness: number,
  coef: number,
): number => {
  const band = 34 + 34 * coef;
  const lo = Math.max(26, Math.round(baseLightness - band));
  const hi = Math.min(88, Math.round(baseLightness + band));
  const range = hi - lo;
  if (range <= 1) return Math.round((lo + hi) / 2);

  const indexCap = Math.max(7.5, 5 + 8.5 * coef);
  const u = Math.min(1, index / indexCap);
  const margin = range * 0.01;
  const linear = lo + margin + u * (range - 2 * margin);

  const frac = ((((index + 0.37) * GOLDEN_RATIO_CONJUGATE) % 1) + 1) % 1;
  const jitterMax = 3 + 8 * coef;
  const jitter = (frac - 0.5) * Math.min(jitterMax, range * 0.065);

  return Math.min(hi, Math.max(lo, Math.round(linear + jitter)));
};

/** Light notes: geometry = git lanes; area = pie / journey fills. Kept airy by default. */
const paletteMonotoneLightnessLight = (
  index: number,
  coef: number,
  role: ChartPaletteRole,
): number => {
  const geometry = role === 'geometry';
  const lo = geometry ? 44 + 5 * coef : 56 + 6 * coef;
  const hi = geometry ? 66 + 12 * coef : 80 + 8 * coef;
  const range = hi - lo;
  const indexCap = geometry
    ? Math.max(3.5, 3 + 4 * coef)
    : Math.max(3, 2.5 + 3.5 * coef);
  const u = Math.min(1, index / indexCap);
  const margin = range * 0.02;
  const linear = lo + margin + u * (range - 2 * margin);

  const frac = ((((index + 0.37) * GOLDEN_RATIO_CONJUGATE) % 1) + 1) % 1;
  const jitter = (frac - 0.5) * Math.min(geometry ? 4 : 3, range * 0.08);

  return Math.min(hi, Math.max(lo, Math.round(linear + jitter)));
};

export const paletteMonotoneLightness = (
  index: number,
  baseLightness: number,
  coef: number,
  lightCanvas: boolean,
  role: ChartPaletteRole,
): number => {
  if (lightCanvas) {
    return paletteMonotoneLightnessLight(index, coef, role);
  }
  return paletteMonotoneLightnessDark(index, baseLightness, coef);
};

export const paletteMonotoneSaturation = (
  coef: number,
  index: number,
  lightCanvas: boolean,
  role: ChartPaletteRole,
): number => {
  if (lightCanvas) {
    const geometry = role === 'geometry';
    const floor = geometry ? 16 : 20;
    const ceil = geometry ? 34 : 40;
    const base = floor + (geometry ? 10 : 12) * coef;
    const rib = ((((index * 91) >>> 2) % 5) / 5) * (geometry ? 8 : 10) * coef;
    return Math.min(ceil, Math.max(floor, base + rib));
  }

  const floor = 4;
  const ceil = 23;
  const base = floor + 9 * coef;
  const rib = ((((index * 91) >>> 2) % 5) / 5) * 7 * coef;
  return Math.min(ceil, Math.max(floor, base + rib));
};

export const paletteChromaticHsl = (
  index: number,
  baseLightness: number,
  coef: number,
  hueSeed: number,
  lightCanvas: boolean,
  role: ChartPaletteRole,
  options?: ChromaticPaletteOptions,
): { h: number; s: number; l: number } => {
  const geometry = role === 'geometry';
  const maxLtDelta = lightCanvas
    ? geometry
      ? 8 + 14 * coef
      : 10 + 16 * coef
    : 5 + 12 * coef;
  const satSpread = lightCanvas ? 14 + 10 * coef : 10 * coef;
  const hueStepPerIndex = 26 + 50 * coef;

  const jitter = ((((index << 6) ^ (index * 173)) >>> 0) % 983) / 983;
  const ltDelta = (jitter - 0.5) * 2 * maxLtDelta;
  const ring = (((((index >>> 3) ^ (index * 91)) >>> 2) % 9) / 9) * satSpread;

  const lightLMin = geometry ? 44 : 56;
  const lightLMax = geometry ? 72 : 84;
  const darkLMin = 38;
  const darkLMax = 68;

  const l = lightCanvas
    ? Math.round(
        Math.min(lightLMax, Math.max(lightLMin, baseLightness + 18 + ltDelta)),
      )
    : Math.round(
        Math.min(darkLMax, Math.max(darkLMin, baseLightness + ltDelta)),
      );

  const h = (((hueSeed + index * hueStepPerIndex) % 360) + 360) % 360;
  const baseSat = lightCanvas ? 32 : 27;
  const commitBump = options?.saturationCommitBump ?? 0;
  const s = Math.min(
    lightCanvas ? 58 : 74,
    Math.max(
      lightCanvas ? 24 : 26,
      baseSat +
        (lightCanvas ? 8 : 4) +
        (lightCanvas ? 10 : 6) * coef +
        ring +
        commitBump +
        index * 2 * coef,
    ),
  );

  return { h, s, l };
};

export const paletteMonotoneHsl = (
  index: number,
  params: ChartPaletteParams,
  coef: number,
): { h: number; s: number; l: number } => {
  const l = paletteMonotoneLightness(
    index,
    params.baseLightness,
    coef,
    params.lightCanvas,
    params.role,
  );
  const s = paletteMonotoneSaturation(
    coef,
    index,
    params.lightCanvas,
    params.role,
  );
  /** Tiny hue drift on light notes keeps dense graphs legible without going rainbow. */
  const hueDrift = params.lightCanvas ? index * 2.4 : 0;
  const h = (((params.monotoneHueDegrees + hueDrift) % 360) + 360) % 360;
  return { h, s, l };
};

/** Stable fill for an indexed series (branch, pie slice, journey section, …). */
export const paletteColorAtIndex = (
  index: number,
  params: ChartPaletteParams,
  chromaticOptions?: ChromaticPaletteOptions,
): string => {
  const coef = resolvePaletteCoef(
    params.differentiationPercent,
    params.contrastPercent,
  );

  if (params.laneStyle === 'monotone') {
    const { h, s, l } = paletteMonotoneHsl(index, params, coef);
    return formatPaletteHsl(h, s, l);
  }

  const { h, s, l } = paletteChromaticHsl(
    index,
    params.baseLightness,
    coef,
    params.hueSeed,
    params.lightCanvas,
    params.role,
    chromaticOptions,
  );
  return formatPaletteHsl(h, s, l);
};

/** Parse hue from an inline `hsl(` fill, if present. */
export const hueSeedFromFill = (
  fill: string | null | undefined,
): number | undefined => {
  const hsl = /\bhsl\(\s*(-?[\d.]+)\s*,/i.exec(fill ?? '');
  if (!hsl?.[1]) return undefined;
  const h = Number.parseFloat(hsl[1]);
  return Number.isFinite(h) ? h : undefined;
};
