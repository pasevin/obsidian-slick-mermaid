/**
 * Resolves Obsidian theme CSS variables into concrete colors that we can
 * stamp directly onto SVG elements. Reading variables once per render lets us
 * apply them as inline `style="fill:..."` and `<style>` text replacements,
 * which is the only reliable path in Live Preview (external CSS doesn't
 * repaint cached SVG bitmaps inside CodeMirror's `contain: paint` widget).
 */

export interface MermaidTheme {
  nodeFill: string;
  nodeStroke: string;
  clusterFill: string;
  clusterStroke: string;
  edgeStroke: string;
  textColor: string;
  edgeLabelBg: string;
  canvas: string;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const FALLBACK: MermaidTheme = {
  nodeFill: '#262626',
  nodeStroke: '#363636',
  clusterFill: '#1e1e1e',
  clusterStroke: '#363636',
  edgeStroke: '#9a9a9a',
  textColor: '#dadada',
  edgeLabelBg: '#1e1e1e',
  canvas: '#1e1e1e',
};

type CssColorProperty = 'background-color' | 'color' | 'border-color';

const computedStyleProperty = (
  property: CssColorProperty,
): 'backgroundColor' | 'color' | 'borderColor' => {
  if (property === 'color') return 'color';
  if (property === 'border-color') return 'borderColor';
  return 'backgroundColor';
};

/** Resolve an Obsidian CSS variable to a computed color (never raw `calc()`). */
const readComputedCssColor = (
  cssVarName: string,
  property: CssColorProperty,
): string | null => {
  const probe = activeDocument.createElement('span');
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;${property}:var(${cssVarName})`;
  activeDocument.body.appendChild(probe);
  const value = getComputedStyle(probe)[computedStyleProperty(property)];
  probe.remove();
  if (!value || value === 'transparent' || value === 'rgba(0, 0, 0, 0)') {
    return null;
  }
  return value;
};

/** Mermaid themeVariables only accept hex — not rgb(), hsl(), or calc(). */
export function toMermaidSafeColor(color: string, fallback: string): string {
  const trimmed = color.trim();
  if (!trimmed || /calc\s*\(/i.test(trimmed) || /var\s*\(/i.test(trimmed)) {
    const fb = parseCssColor(fallback) ?? parseAnyCssColor(fallback);
    return fb ? toHexString(fb) : fallback;
  }
  const rgb = parseCssColor(trimmed) ?? parseAnyCssColor(trimmed);
  if (rgb) return toHexString(rgb);
  const fb = parseCssColor(fallback) ?? parseAnyCssColor(fallback);
  return fb ? toHexString(fb) : fallback;
}

const clampColor = (value: number): number =>
  Math.max(0, Math.min(255, Math.round(value)));

const parseCssColor = (color: string): RgbColor | null => {
  const trimmed = color.trim();
  if (trimmed === '' || trimmed === 'transparent') return null;

  const hex = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const value = hex[1];
    const expanded =
      value.length === 3
        ? value
            .split('')
            .map((part) => part + part)
            .join('')
        : value;
    return {
      r: Number.parseInt(expanded.slice(0, 2), 16),
      g: Number.parseInt(expanded.slice(2, 4), 16),
      b: Number.parseInt(expanded.slice(4, 6), 16),
      a: 1,
    };
  }

  const rgb = trimmed.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i,
  );
  if (!rgb) return null;

  return {
    r: Number.parseFloat(rgb[1]),
    g: Number.parseFloat(rgb[2]),
    b: Number.parseFloat(rgb[3]),
    a: rgb[4] === undefined ? 1 : Number.parseFloat(rgb[4]),
  };
};

const toRgbString = (color: RgbColor): string =>
  `rgb(${clampColor(color.r)}, ${clampColor(color.g)}, ${clampColor(color.b)})`;

const toHexString = (color: RgbColor): string => {
  const r = clampColor(color.r).toString(16).padStart(2, '0');
  const g = clampColor(color.g).toString(16).padStart(2, '0');
  const b = clampColor(color.b).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
};

/** Parse `#rgb`, `rgb()`, `rgba()`, and `hsl()` for contrast checks. */
export function parseAnyCssColor(color: string): RgbColor | null {
  const parsed = parseCssColor(color);
  if (parsed) return parsed;

  const hsl =
    /^hsl\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%\s*\)$/i.exec(
      color.trim(),
    );
  if (!hsl) return null;

  const h = ((Number.parseFloat(hsl[1]) % 360) + 360) % 360;
  const s = Number.parseFloat(hsl[2]) / 100;
  const l = Number.parseFloat(hsl[3]) / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - chroma / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) {
    rp = chroma;
    gp = x;
  } else if (h < 120) {
    rp = x;
    gp = chroma;
  } else if (h < 180) {
    gp = chroma;
    bp = x;
  } else if (h < 240) {
    gp = x;
    bp = chroma;
  } else if (h < 300) {
    rp = x;
    bp = chroma;
  } else {
    rp = chroma;
    bp = x;
  }

  return {
    r: (rp + m) * 255,
    g: (gp + m) * 255,
    b: (bp + m) * 255,
    a: 1,
  };
}

/** Text that stays readable on top of an indexed chart fill. */
export function contrastingTextForFill(
  background: string,
  theme: MermaidTheme,
  options?: { areaFill?: boolean },
): string {
  const onDarkFill = '#f4f4f0';
  const onLightFill = isLightCanvas(theme) ? theme.textColor : '#161616';
  /** Area fills (pie, journey) stay lighter — flip to dark text sooner. */
  const hslLightTextBelow = options?.areaFill ? 48 : 56;

  const hslMatch =
    /^hsl\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%\s*\)$/i.exec(
      background.trim(),
    );
  if (hslMatch) {
    const lightness = Number.parseFloat(hslMatch[3]);
    return lightness < hslLightTextBelow ? onDarkFill : onLightFill;
  }

  const rgb = parseAnyCssColor(background);
  if (!rgb) return theme.textColor;

  return relativeLuminance(rgb) < 0.38 ? onDarkFill : onLightFill;
}

export function relativeLuminanceFromCss(color: string): number | null {
  const rgb = parseAnyCssColor(color);
  return rgb ? relativeLuminance(rgb) : null;
}

const mix = (from: RgbColor, to: RgbColor, amount: number): RgbColor => ({
  r: from.r + (to.r - from.r) * amount,
  g: from.g + (to.g - from.g) * amount,
  b: from.b + (to.b - from.b) * amount,
  a: 1,
});

const relativeLuminance = (color: RgbColor): number => {
  const channel = (value: number): number => {
    const normalized = value / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };

  return (
    0.2126 * channel(color.r) +
    0.7152 * channel(color.g) +
    0.0722 * channel(color.b)
  );
};

const visibleBackgroundFor = (root: Element): string | null => {
  let current: Element | null = root;
  while (current) {
    const color = parseCssColor(getComputedStyle(current).backgroundColor);
    if (color && color.a > 0) return toRgbString(color);
    current = current.parentElement;
  }

  const bodyColor = parseCssColor(
    getComputedStyle(activeDocument.body).backgroundColor,
  );
  return bodyColor && bodyColor.a > 0 ? toRgbString(bodyColor) : null;
};

const varySurface = (surface: RgbColor, amount: number): string => {
  const dark = relativeLuminance(surface) < 0.5;
  const target = dark
    ? { r: 255, g: 255, b: 255, a: 1 }
    : { r: 0, g: 0, b: 0, a: 1 };
  return toRgbString(mix(surface, target, amount));
};

/** HSL "L" (0–100) from sRGB channels — same definition as canonical HSL. */
const hslLightnessFromRgb = (c: RgbColor): number => {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return ((max + min) / 2) * 100;
};

/** HSL "S" (0–100) from sRGB — used to match note surface chroma in tints. */
const hslSaturationFromRgb = (c: RgbColor): number => {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta < 1e-4) return 0;
  const l = (max + min) / 2;
  return (delta / (1 - Math.abs(2 * l - 1))) * 100;
};

/** sRGB hue (0°–360°, never negative); null when Δ is negligible (neutral gray). */
const hueDegreesFromRgb = (c: RgbColor): number | null => {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta < 1e-4) return null;

  let h = 0;
  if (max === r) {
    const k = ((((g - b) / delta) % 6) + 6) % 6;
    h = 60 * k;
  } else if (max === g) {
    h = ((b - r) / delta + 2) * 60;
  } else {
    h = ((r - g) / delta + 4) * 60;
  }
  return ((h % 360) + 360) % 360;
};

/** True when the diagram sits on a light note background. */
export function isLightCanvas(theme: MermaidTheme): boolean {
  const surface =
    parseCssColor(theme.canvas) ?? parseCssColor(theme.clusterFill);
  if (!surface) return false;
  return relativeLuminance(surface) >= 0.5;
}

/** Muddy hues from `--text-muted` / prose — skip as a last-resort fallback only. */
const isMuddyMonotoneHue = (hue: number): boolean =>
  (hue > 20 && hue < 130) || hue >= 330;

const parseHueFromCssVar = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const direct = Number.parseFloat(trimmed);
  if (Number.isFinite(direct)) return ((direct % 360) + 360) % 360;

  const hsl = /^hsl\(\s*(-?[\d.]+)/i.exec(trimmed);
  if (hsl) {
    const h = Number.parseFloat(hsl[1]);
    if (Number.isFinite(h)) return ((h % 360) + 360) % 360;
  }

  const rgb = parseCssColor(trimmed) ?? parseAnyCssColor(trimmed);
  if (!rgb) return null;
  const h = hueDegreesFromRgb(rgb);
  return h === null ? null : h;
};

const readComputedSurfaceColor = (cssVarName: string): string | null =>
  readComputedCssColor(cssVarName, 'background-color');

/** Skip warm/yellow accent hues when anchoring tints to the note surface. */
const acceptSurfaceHue = (raw: string | null | undefined): number | null => {
  if (!raw?.trim()) return null;
  const h = parseHueFromCssVar(raw);
  if (h === null || isMuddyMonotoneHue(h)) return null;
  return h;
};

/** Hue from the note canvas / primary surfaces — not Mermaid defaults or accents. */
export function readThemeBackgroundHueDegrees(
  theme?: MermaidTheme,
): number | null {
  if (theme) {
    for (const css of [theme.canvas, theme.clusterFill, theme.nodeFill]) {
      const h = acceptSurfaceHue(css);
      if (h !== null) return h;
    }
  }

  const cs = getComputedStyle(activeDocument.body);
  const cssVars = [
    '--background-primary',
    '--background-secondary',
    '--background-modifier-border',
    '--background-modifier-hover',
  ] as const;

  for (const name of cssVars) {
    const computed = readComputedSurfaceColor(name);
    const h =
      acceptSurfaceHue(computed) ?? acceptSurfaceHue(cs.getPropertyValue(name));
    if (h !== null) return h;
  }

  if (theme) {
    const h = acceptSurfaceHue(theme.nodeStroke);
    if (h !== null) return h;
  }

  return null;
}

/**
 * Single-family hue for monotone indexed colors — anchored to the note's
 * background / surface tokens, not accent colors.
 */
export function gitGraphMonotoneHueDegrees(theme: MermaidTheme): number {
  const coolDefault = 218;

  const surfaceHue = readThemeBackgroundHueDegrees(theme);
  if (surfaceHue !== null) return surfaceHue;

  const edgeHue = parseHueFromCssVar(theme.edgeStroke);
  if (edgeHue !== null && !isMuddyMonotoneHue(edgeHue)) return edgeHue;

  return coolDefault;
}

export interface ChartPaletteBaseColorOptions {
  chartPaletteUseCustomBaseColor: boolean;
  chartPaletteBaseColor: string;
}

/** Hue anchor for indexed charts — custom picker, then visible note surface, then theme. */
export function resolveChartPaletteBaseHue(
  theme: MermaidTheme,
  options: ChartPaletteBaseColorOptions,
  root?: Element,
): number {
  if (options.chartPaletteUseCustomBaseColor) {
    const customHue = parseHueFromCssVar(options.chartPaletteBaseColor);
    if (customHue !== null) return customHue;
    return 218;
  }
  if (root) {
    const surfaceHue = acceptSurfaceHue(visibleBackgroundFor(root));
    if (surfaceHue !== null) return surfaceHue;
  }
  return gitGraphMonotoneHueDegrees(theme);
}

const tintCssColorWithHue = (
  color: string,
  hueDegrees: number,
  saturationPct: number,
): string => {
  const rgb = parseAnyCssColor(color);
  if (!rgb) return color;
  const lightness = hslLightnessFromRgb(rgb);
  const hue = (((hueDegrees % 360) + 360) % 360).toFixed(4);
  const sat = Math.max(0, Math.min(100, saturationPct)).toFixed(4);
  return `hsl(${hue}, ${sat}%, ${lightness.toFixed(4)}%)`;
};

/**
 * Subtle wash of the chart base hue onto diagram surfaces — keeps each fill's
 * lightness ladder while aligning flowcharts etc. with pie/git coloring.
 */
export function applyChartPaletteTintToTheme(
  theme: MermaidTheme,
  hueDegrees: number,
  contrastPercent: number,
  surfaceRgb?: RgbColor | null,
): MermaidTheme {
  const light = isLightCanvas(theme);
  const factor = Math.min(1.5, Math.max(0.5, contrastPercent / 100));
  let fillSat = light
    ? Math.min(22, 10 + 8 * factor)
    : Math.min(16, 5 + 6 * factor);
  if (surfaceRgb) {
    const surfaceSat = hslSaturationFromRgb(surfaceRgb);
    if (surfaceSat > 4) {
      const cap = light ? 22 : 18;
      fillSat = Math.max(fillSat, Math.min(cap, surfaceSat * 0.95));
    }
  }
  const clusterSat = fillSat * 0.85;
  const strokeSat = Math.min(light ? 26 : 18, fillSat * 1.15);

  return {
    ...theme,
    nodeFill: tintCssColorWithHue(theme.nodeFill, hueDegrees, fillSat),
    clusterFill: tintCssColorWithHue(theme.clusterFill, hueDegrees, clusterSat),
    nodeStroke: tintCssColorWithHue(theme.nodeStroke, hueDegrees, strokeSat),
    clusterStroke: tintCssColorWithHue(
      theme.clusterStroke,
      hueDegrees,
      strokeSat,
    ),
    edgeLabelBg: tintCssColorWithHue(theme.edgeLabelBg, hueDegrees, clusterSat),
  };
}

export interface DiagramThemeOptions extends ChartPaletteBaseColorOptions {
  chartPaletteTintSurfaces: boolean;
  surfaceContrast: number;
}

/** Contextual surface + optional chart-hue tint for a diagram (or Mermaid init). */
export function resolveDiagramTheme(
  baseTheme: MermaidTheme,
  options: DiagramThemeOptions,
  root?: Element,
): MermaidTheme {
  let theme = root
    ? contextualizeTheme(baseTheme, root, options.surfaceContrast)
    : baseTheme;
  if (!options.chartPaletteTintSurfaces) return theme;

  const hue = resolveChartPaletteBaseHue(theme, options, root);
  const surfaceRgb = root
    ? (parseCssColor(visibleBackgroundFor(root) ?? '') ?? null)
    : null;
  return applyChartPaletteTintToTheme(
    theme,
    hue,
    options.surfaceContrast,
    surfaceRgb,
  );
}

/** Colors safe for Mermaid `initialize` and SVG DOM theming. */
export function sanitizeThemeForMermaid(theme: MermaidTheme): MermaidTheme {
  return {
    nodeFill: toMermaidSafeColor(theme.nodeFill, FALLBACK.nodeFill),
    nodeStroke: toMermaidSafeColor(theme.nodeStroke, FALLBACK.nodeStroke),
    clusterFill: toMermaidSafeColor(theme.clusterFill, FALLBACK.clusterFill),
    clusterStroke: toMermaidSafeColor(
      theme.clusterStroke,
      FALLBACK.clusterStroke,
    ),
    edgeStroke: toMermaidSafeColor(theme.edgeStroke, FALLBACK.edgeStroke),
    textColor: toMermaidSafeColor(theme.textColor, FALLBACK.textColor),
    edgeLabelBg: toMermaidSafeColor(theme.edgeLabelBg, FALLBACK.edgeLabelBg),
    canvas: toMermaidSafeColor(theme.canvas, FALLBACK.canvas),
  };
}

export function readTheme(): MermaidTheme {
  const specs: Array<[keyof MermaidTheme, string, CssColorProperty, string]> = [
    [
      'nodeFill',
      '--background-secondary',
      'background-color',
      FALLBACK.nodeFill,
    ],
    [
      'nodeStroke',
      '--background-modifier-border',
      'border-color',
      FALLBACK.nodeStroke,
    ],
    [
      'clusterFill',
      '--background-primary',
      'background-color',
      FALLBACK.clusterFill,
    ],
    [
      'clusterStroke',
      '--background-modifier-border',
      'border-color',
      FALLBACK.clusterStroke,
    ],
    ['edgeStroke', '--text-muted', 'color', FALLBACK.edgeStroke],
    ['textColor', '--text-normal', 'color', FALLBACK.textColor],
    [
      'edgeLabelBg',
      '--background-primary',
      'background-color',
      FALLBACK.edgeLabelBg,
    ],
    ['canvas', '--background-primary', 'background-color', FALLBACK.canvas],
  ];

  const theme = { ...FALLBACK };
  for (const [key, varName, property, fallback] of specs) {
    const computed = readComputedCssColor(varName, property);
    theme[key] = toMermaidSafeColor(computed ?? fallback, fallback);
  }
  return theme;
}

/** Stable snapshot of resolved colors — used to detect dark/light or theme switches. */
export function themeFingerprint(theme: MermaidTheme): string {
  return [
    isLightCanvas(theme) ? 'light' : 'dark',
    theme.canvas,
    theme.nodeFill,
    theme.clusterFill,
    theme.nodeStroke,
    theme.clusterStroke,
    theme.edgeStroke,
    theme.textColor,
    theme.edgeLabelBg,
  ].join('|');
}

export function contextualizeTheme(
  theme: MermaidTheme,
  root: Element,
  contrastPercent: number,
): MermaidTheme {
  const surfaceColor = visibleBackgroundFor(root);
  const surface = surfaceColor ? parseCssColor(surfaceColor) : null;
  if (!surfaceColor || !surface) return theme;

  const factor = Math.min(1.5, Math.max(0.5, contrastPercent / 100));

  return {
    ...theme,
    canvas: surfaceColor,
    clusterFill: varySurface(surface, 0.025 * factor),
    edgeLabelBg: varySurface(surface, 0.08 * factor),
    nodeFill: varySurface(surface, 0.07 * factor),
    nodeStroke: varySurface(surface, 0.14 * factor),
    clusterStroke: varySurface(surface, 0.11 * factor),
  };
}

/**
 * Mermaid git graphs emit `hsl(H, S, 0%)` for commits/arrows/chips — black on dark
 * notes. Replace that lightness with values derived like the rest of Slick theming:
 * contextual `canvas` luminance ({@link contextualizeTheme}), muted edge semantics
 * from `edgeStroke` (`--text-muted`), and `surfaceContrast` damping (same 50%–150%
 * factor as surface variation).
 */
export function gitGraphGeometryLightnessPct(
  theme: MermaidTheme,
  contrastPercent: number,
): number {
  const surface =
    parseCssColor(theme.canvas) ?? parseCssColor(theme.clusterFill);
  if (!surface) return 56;

  const lum = relativeLuminance(surface);
  const factor = Math.min(1.5, Math.max(0.5, contrastPercent / 100));

  const edgeRgb = parseCssColor(theme.edgeStroke);
  const edgeL = edgeRgb ? hslLightnessFromRgb(edgeRgb) : lum < 0.5 ? 64 : 34;

  const darkNote = lum < 0.5;
  const boost = 18 * factor;

  if (darkNote) {
    const lift = edgeL + boost * (0.55 - Math.min(0.55, lum));
    // Cap so branch hues stay saturated; too-high L mashed everything into mush.
    return Math.round(Math.min(66, Math.max(44, lift)));
  }

  const sink = edgeL - boost * (Math.max(0.46, lum) - 0.46);
  return Math.round(Math.min(50, Math.max(20, sink)));
}
