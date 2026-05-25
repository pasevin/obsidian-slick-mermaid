import {
  MermaidTheme,
  contextualizeTheme,
  gitGraphGeometryLightnessPct,
  gitGraphMonotoneHueDegrees,
} from './theme';
import type { GitGraphLaneStyle, SlickMermaidSettings } from './settings';

const THEMED_FLAG = 'data-slick-themed';
/** Mermaid's base hue from `.commit0` before we rewrite; keeps branch colors stable across re-themes. */
const GIT_GRAPH_HUE_SEED_ATTR = 'data-slick-git-hue-seed';
const ORIGINAL_RX_ATTR = 'data-slick-original-rx';
const ORIGINAL_RY_ATTR = 'data-slick-original-ry';

const SHAPE_SELECTORS = [
  '.node rect',
  '.node circle',
  '.node ellipse',
  '.node polygon',
  '.node path',
  '.basic.label-container',
  '.label-container',
].join(',');

const CLUSTER_SELECTORS = [
  '.cluster rect',
  '.cluster polygon',
  '.cluster path',
].join(',');

const EDGE_PATH_SELECTORS = ['.edgePath .path', '.flowchart-link'].join(',');

const MARKER_SELECTORS = [
  '.marker',
  '.marker.cross',
  '.arrowMarkerPath',
  '.arrowheadPath',
].join(',');

/** Keep under `.edgeLabel` — bare `.labelBkg` exists in non-flowchart contexts. */
const EDGE_LABEL_BG_SELECTORS = [
  '.edgeLabel rect',
  '.edgeLabel .labelBkg',
  '.cluster-label rect',
].join(',');
const EDGE_LABEL_HTML_SELECTORS = [
  '.edgeLabel foreignObject .labelBkg',
  '.edgeLabel foreignObject span.edgeLabel',
  '.edgeLabel foreignObject span.edgeLabel p',
].join(',');

const EDGE_LABEL_BASE_X = 'data-slick-edge-label-base-x';
const EDGE_LABEL_BASE_Y = 'data-slick-edge-label-base-y';
const EDGE_LABEL_BASE_W = 'data-slick-edge-label-base-w';
const EDGE_LABEL_BASE_H = 'data-slick-edge-label-base-h';

const ER_ENTITY_SELECTORS = ['.er.entityBox'].join(',');

const ER_ATTRIBUTE_ODD_SELECTORS = ['.er.attributeBoxOdd'].join(',');

const ER_ATTRIBUTE_EVEN_SELECTORS = ['.er.attributeBoxEven'].join(',');

const CONTAINER_RADIUS_SELECTORS = [
  '.node rect',
  '.node .basic.label-container',
  '.node .label-container',
  '.cluster rect',
  '.er.entityBox',
  '.er.attributeBoxOdd',
  '.er.attributeBoxEven',
].join(',');

const isSvgElement = (el: Element): el is SVGElement =>
  el instanceof SVGElement;

const clearInlineStyle = (el: Element): void => {
  el.removeAttribute('style');
};

/** Only remove `fill` declarations so Mermaid typography (font-size, etc.) stays intact. */
const stripFillFromInlineStyle = (el: Element): void => {
  const raw = el.getAttribute('style');
  if (!raw) return;
  const kept = raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((decl) => !/^\s*fill\s*:/i.test(decl));
  if (kept.length === 0) el.removeAttribute('style');
  else el.setAttribute('style', `${kept.join('; ')};`);
};

const readNumericAttribute = (
  el: Element,
  attribute: string,
  fallback: number,
): number => {
  const value = Number.parseFloat(el.getAttribute(attribute) ?? '');
  return Number.isFinite(value) ? value : fallback;
};

const setSvgFill = (el: Element, color: string): void => {
  if (!isSvgElement(el)) return;
  clearInlineStyle(el);
  el.setCssProps({ fill: color });
  el.setAttribute('fill', color);
};

const setSvgStroke = (el: Element, color: string, width?: string): void => {
  if (!isSvgElement(el)) return;
  el.setCssProps({ stroke: color });
  el.setAttribute('stroke', color);
  if (width !== undefined) {
    el.setCssProps({ 'stroke-width': width });
    el.setAttribute('stroke-width', width);
  }
};

const rememberOriginalRadius = (el: SVGElement): void => {
  if (!el.hasAttribute(ORIGINAL_RX_ATTR)) {
    el.setAttribute(ORIGINAL_RX_ATTR, el.getAttribute('rx') ?? '');
  }
  if (!el.hasAttribute(ORIGINAL_RY_ATTR)) {
    el.setAttribute(ORIGINAL_RY_ATTR, el.getAttribute('ry') ?? '');
  }
};

const restoreRadiusAttribute = (
  el: SVGElement,
  originalAttribute: string,
  targetAttribute: string,
): void => {
  const originalValue = el.getAttribute(originalAttribute);
  if (originalValue === null) return;
  if (originalValue === '') {
    el.removeAttribute(targetAttribute);
    return;
  }
  el.setAttribute(targetAttribute, originalValue);
};

const setContainerRadius = (
  svg: SVGSVGElement,
  settings: SlickMermaidSettings,
): void => {
  svg.querySelectorAll<SVGElement>(CONTAINER_RADIUS_SELECTORS).forEach((el) => {
    if (!(el instanceof SVGRectElement)) return;

    rememberOriginalRadius(el);

    if (!settings.nodeRadiusEnabled) {
      restoreRadiusAttribute(el, ORIGINAL_RX_ATTR, 'rx');
      restoreRadiusAttribute(el, ORIGINAL_RY_ATTR, 'ry');
      return;
    }

    el.setAttribute('rx', String(settings.nodeRadius));
    el.setAttribute('ry', String(settings.nodeRadius));
  });
};

const themeShapes = (svg: SVGSVGElement, theme: MermaidTheme): void => {
  svg.querySelectorAll(SHAPE_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.nodeFill);
    setSvgStroke(el, theme.nodeStroke, '1');
  });
};

const themeClusters = (svg: SVGSVGElement, theme: MermaidTheme): void => {
  svg.querySelectorAll(CLUSTER_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.clusterFill);
    setSvgStroke(el, theme.clusterStroke, '1');
  });
};

const themeErTables = (svg: SVGSVGElement, theme: MermaidTheme): void => {
  svg.querySelectorAll(ER_ENTITY_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.nodeFill);
    setSvgStroke(el, theme.nodeStroke, '1');
  });
  svg.querySelectorAll(ER_ATTRIBUTE_ODD_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.nodeFill);
    setSvgStroke(el, theme.nodeStroke, '1');
  });
  svg.querySelectorAll(ER_ATTRIBUTE_EVEN_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.clusterFill);
    setSvgStroke(el, theme.nodeStroke, '1');
  });
};

const themeEdges = (svg: SVGSVGElement, theme: MermaidTheme): void => {
  svg.querySelectorAll(EDGE_PATH_SELECTORS).forEach((el) => {
    if (!isSvgElement(el)) return;
    clearInlineStyle(el);
    el.setCssProps({
      stroke: theme.edgeStroke,
      fill: 'none',
    });
    el.setAttribute('stroke', theme.edgeStroke);
    el.setAttribute('fill', 'none');
  });
  svg.querySelectorAll(MARKER_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.edgeStroke);
    setSvgStroke(el, theme.edgeStroke);
  });
};

const themeEdgeLabels = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
): void => {
  const padX = settings.edgeLabelPadding;
  const padY = settings.edgeLabelPadding;
  const corner = settings.edgeLabelCornerRadius;
  const borderRadiusCss =
    corner <= 0 ? '0' : corner >= 12 ? '999px' : `${corner}px`;

  svg.querySelectorAll(EDGE_LABEL_BG_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.edgeLabelBg);
    if (isSvgElement(el)) {
      el.setCssProps({ opacity: '1' });
      if (corner > 0) {
        el.setAttribute('rx', String(corner));
        el.setAttribute('ry', String(corner));
      } else {
        el.removeAttribute('rx');
        el.removeAttribute('ry');
      }
    }
  });

  svg
    .querySelectorAll<SVGForeignObjectElement>('.edgeLabel foreignObject')
    .forEach((el) => {
      if (!el.hasAttribute(EDGE_LABEL_BASE_X)) {
        el.setAttribute(EDGE_LABEL_BASE_X, el.getAttribute('x') ?? '0');
        el.setAttribute(EDGE_LABEL_BASE_Y, el.getAttribute('y') ?? '0');
        el.setAttribute(EDGE_LABEL_BASE_W, el.getAttribute('width') ?? '0');
        el.setAttribute(EDGE_LABEL_BASE_H, el.getAttribute('height') ?? '0');
      }

      const bx = readNumericAttribute(el, EDGE_LABEL_BASE_X, 0);
      const by = readNumericAttribute(el, EDGE_LABEL_BASE_Y, 0);
      const bw = readNumericAttribute(el, EDGE_LABEL_BASE_W, 0);
      const bh = readNumericAttribute(el, EDGE_LABEL_BASE_H, 0);

      if (bw > 0 && bh > 0) {
        el.setAttribute('x', String(bx - padX));
        el.setAttribute('y', String(by - padY));
        el.setAttribute('width', String(bw + padX * 2));
        el.setAttribute('height', String(bh + padY * 2));
      }
    });

  svg.querySelectorAll<HTMLElement>(EDGE_LABEL_HTML_SELECTORS).forEach((el) => {
    el.setCssProps({
      color: theme.textColor,
      'background-color': theme.edgeLabelBg,
    });
  });

  svg
    .querySelectorAll<HTMLElement>('.edgeLabel foreignObject .labelBkg')
    .forEach((el) => {
      el.setCssProps({
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
        width: '100%',
        height: '100%',
        'border-radius': borderRadiusCss,
        'box-sizing': 'border-box',
      });
    });
};

const themeText = (svg: SVGSVGElement, theme: MermaidTheme): void => {
  svg.querySelectorAll<SVGTextElement>('text, tspan').forEach((el) => {
    stripFillFromInlineStyle(el);
    el.setCssProps({ fill: theme.textColor });
    el.setAttribute('fill', theme.textColor);
  });
  svg.querySelectorAll<HTMLElement>('foreignObject *').forEach((el) => {
    el.setCssProps({
      color: theme.textColor,
      background: 'transparent',
      'background-color': 'transparent',
    });
  });
};

/**
 * First `hsl(` hue inside `.commit0{…}` — Mermaid's lane baseline (often repeated for N=1,2).
 */
const captureGitGraphHueSeed = (styleCss: string): number | undefined => {
  const block = /\.commit0\s*\{([^}]*)\}/i.exec(styleCss);
  if (!block?.[1]) return undefined;
  const hsl = /\bhsl\(\s*([\d.]+)\s*,/i.exec(block[1]);
  if (!hsl?.[1]) return undefined;
  const h = Number.parseFloat(hsl[1]);
  return Number.isFinite(h) ? h : undefined;
};

/**
 * `#<svgId> .commitN`/`.arrowN`/`.labelN` rules often share one hue.
 * With `themeVariables`, Mermaid may emit resolved `hsl(H,S,L%)` (not `0%`) on first paint, so we
 * must rewrite every `hsl()` in these rules.
 * Chromatic mode: hues from `hueSeed + n × step`; monotone: theme-anchored hue with
 * low saturation and a wider lightness ladder. Idempotent thanks to `data-slick-git-hue-seed`.
 */
const GIT_GRAPH_BRANCH_RULE =
  /(#\w+\s+)?\.(commit|arrow|label)(\d+)\s*\{([^}]*)\}/gi;

/** Any comma-separated `hsl(H, S%, L%)` from Mermaid (including already-resolved lightness). */
const GIT_GRAPH_BRANCH_HSL =
  /\bhsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)/gi;

/** Golden-ratio conjugate — small micro-jitter layered on top of index-based ramp (monotone mode). */
const GOLDEN_RATIO_CONJUGATE = 0.6180339887498949;

const gitGraphMonotoneLightness = (
  laneIndex: number,
  baseLightness: number,
  coef: number,
): number => {
  const darkGeometry = baseLightness >= 42;

  const band = darkGeometry ? 34 + 34 * coef : 22 + 21 * coef;
  const lo = Math.max(darkGeometry ? 26 : 12, Math.round(baseLightness - band));
  const hi = Math.min(darkGeometry ? 88 : 58, Math.round(baseLightness + band));
  const range = hi - lo;
  if (range <= 1) {
    return Math.round((lo + hi) / 2);
  }

  /**
   * Lower cap ⇒ each branch index climbs the ramp faster (critical for dense git graphs).
   * Floor keeps coef=0 usable (avoid every lane pinning to u=1).
   */
  const indexCap = darkGeometry
    ? Math.max(7.5, 5 + 8.5 * coef)
    : Math.max(6, 5 + 11 * coef);
  const u = Math.min(1, laneIndex / indexCap);

  /** Use nearly the entire [lo,hi] slab so consecutive lanes aren’t neighbouring greys. */
  const margin = range * (darkGeometry ? 0.01 : 0.025);
  const linear = lo + margin + u * (range - 2 * margin);

  const frac = ((((laneIndex + 0.37) * GOLDEN_RATIO_CONJUGATE) % 1) + 1) % 1;
  const jitterCap = darkGeometry ? 0.065 : 0.09;
  const jitterMax = (darkGeometry ? 3 : 2.25) + (darkGeometry ? 8 : 5) * coef;
  const jitter = (frac - 0.5) * Math.min(jitterMax, range * jitterCap);

  let L = Math.round(linear + jitter);
  return Math.min(hi, Math.max(lo, L));
};

/** Subtle saturation ladder over the theme hue helps separate isoluminant greys without chromatic mode. */
const gitGraphMonotoneSaturation = (
  coef: number,
  laneIndex: number,
  darkGeometry: boolean,
): number => {
  const floor = darkGeometry ? 4 : 2;
  const ceil = darkGeometry ? 23 : 18;
  const base = floor + (darkGeometry ? 9 : 6) * coef;
  /** 5-step rib spread, scaled down when differentiation is low. */
  const rib =
    ((((laneIndex * 91) >>> 2) % 5) / 5) * (darkGeometry ? 7 : 4) * coef;
  const s = base + rib;
  return Math.min(ceil, Math.max(floor, s));
};

const remapGitGraphBranchPalette = (
  css: string,
  baseLightness: number,
  differentiationPercent: number,
  gitGraphContrastPercent: number,
  hueSeed: number,
  laneStyle: GitGraphLaneStyle,
  monotoneHueDegrees: number,
): string => {
  const contrastFactor = Math.min(
    1.5,
    Math.max(0.5, gitGraphContrastPercent / 100),
  );
  const coef = Math.min(
    1,
    Math.max(0, (differentiationPercent / 100) * contrastFactor),
  );
  // Mermaid often uses the SAME hue for every .commitN; L/S jitter alone stays invisible.
  const maxLtDelta = 5 + 12 * coef;
  const satSpread = 10 * coef;
  /** Extra degrees between branch indices 0→1→2… scaled by coef (hue is what humans read first). */
  const hueStepPerBranch = 26 + 50 * coef;
  const branchRule = new RegExp(GIT_GRAPH_BRANCH_RULE.source, 'gi');

  return css.replace(
    branchRule,
    (
      full,
      prefix: string | undefined,
      kind: string,
      branchIndex: string,
      body: string,
    ) => {
      const n = Number.parseInt(branchIndex, 10);
      if (!Number.isFinite(n)) return full;

      let L: number;
      let spun: number;
      let bumped: number;

      if (laneStyle === 'monotone') {
        const darkGeom = baseLightness >= 42;
        L = gitGraphMonotoneLightness(n, baseLightness, coef);
        bumped = gitGraphMonotoneSaturation(coef, n, darkGeom);
        spun = ((monotoneHueDegrees % 360) + 360) % 360;
      } else {
        const jitter = ((((n << 6) ^ (n * 173)) >>> 0) % 983) / 983;
        const ltDelta = (jitter - 0.5) * 2 * maxLtDelta;
        const ring = (((((n >>> 3) ^ (n * 91)) >>> 2) % 9) / 9) * satSpread;

        L = Math.round(Math.min(68, Math.max(38, baseLightness + ltDelta)));
        spun = (((hueSeed + n * hueStepPerBranch) % 360) + 360) % 360;
        /** Fixed baseline so re-applying the theme does not stack saturation bumps. */
        const baseSat = 27;
        const commitBump = kind === 'commit' ? 2 + 5 * coef : 0;
        bumped = Math.min(
          74,
          Math.max(
            26,
            baseSat + (4 + 6 * coef) + ring + commitBump + n * 2 * coef,
          ),
        );
      }

      const newBody = body.replace(
        new RegExp(GIT_GRAPH_BRANCH_HSL.source, GIT_GRAPH_BRANCH_HSL.flags),
        () => `hsl(${spun.toFixed(4)}, ${bumped.toFixed(4)}%, ${L}%)`,
      );

      return `${prefix ?? ''}.${kind}${branchIndex}{${newBody}}`;
    },
  );
};

/**
 * Mermaid injects an inline `<style>` element inside each SVG with hard-coded
 * default colors (e.g. `#ECECFF`, `#333333`). Replacing those literals in
 * place wins the cascade for any rule we don't selector-match, AND it forces
 * the browser to invalidate the SVG paint cache (mutating `<style>.textContent`
 * is treated as a stylesheet edit, which works around the `contain: paint`
 * caching that prevents external CSS from repainting).
 */
const rewriteInternalStyle = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
): void => {
  const neutralOverrideMarker = '/* slick-mermaid-neutral-overrides */';
  const svgScope = svg.id ? `#${svg.id}` : '';
  const gitGraphLightness = gitGraphGeometryLightnessPct(
    theme,
    settings.surfaceContrast,
  );
  const monotoneHueFromTheme = gitGraphMonotoneHueDegrees(theme);
  const branchChipBlock = `
${svgScope} rect.branchLabelBkg {
  fill: ${theme.nodeFill} !important;
  stroke: ${theme.nodeStroke} !important;
}`;
  const styleNodes = svg.querySelectorAll('style');
  const isGitGraph = svg.getAttribute('aria-roledescription') === 'gitGraph';

  styleNodes.forEach((node) => {
    const original = (node.textContent ?? '').split(neutralOverrideMarker)[0];

    let replaced = original
      .replace(/#ECECFF/gi, theme.nodeFill)
      .replace(/#9370DB/gi, theme.nodeStroke)
      .replace(/#ffffde/gi, theme.clusterFill)
      .replace(/#aaaa33/gi, theme.clusterStroke)
      .replace(/rgba\(232,\s*232,\s*232,?\s*[\d.]*\s*\)/gi, theme.edgeLabelBg)
      .replace(/#333333/gi, theme.edgeStroke)
      .replace(/#333(?![0-9a-f])/gi, theme.textColor)
      .replace(/#552222/gi, theme.edgeStroke);

    if (isGitGraph) {
      if (!svg.hasAttribute(GIT_GRAPH_HUE_SEED_ATTR)) {
        const seed = captureGitGraphHueSeed(original);
        svg.setAttribute(GIT_GRAPH_HUE_SEED_ATTR, String(seed ?? 221));
      }
      const hueSeedRaw = Number.parseFloat(
        svg.getAttribute(GIT_GRAPH_HUE_SEED_ATTR) ?? '221',
      );
      const hueSeed = Number.isFinite(hueSeedRaw) ? hueSeedRaw : 221;
      replaced = remapGitGraphBranchPalette(
        replaced,
        gitGraphLightness,
        settings.gitGraphBranchDifferentiation,
        settings.gitGraphContrast,
        hueSeed,
        settings.gitGraphLaneStyle,
        monotoneHueFromTheme,
      );
    }

    // Remaining hsl(..., 0%) (and non–git-graph fallbacks).
    replaced = replaced.replace(
      /hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*0%\s*\)/gi,
      (_m, hue: string, sat: string) =>
        `hsl(${hue}, ${sat}%, ${gitGraphLightness}%)`,
    );

    if (settings.neutralizeAuthorStyles) {
      replaced = replaced
        .replace(
          /fill:\s*#[0-9a-f]{3,8}\s*!important/gi,
          `fill:${theme.nodeFill}!important`,
        )
        .replace(
          /stroke:\s*#[0-9a-f]{3,8}\s*!important/gi,
          `stroke:${theme.nodeStroke}!important`,
        )
        .replace(
          /color:\s*#[0-9a-f]{3,8}\s*!important/gi,
          `color:${theme.textColor}!important`,
        );
    }

    if (!settings.neutralizeAuthorStyles) {
      node.textContent = `${replaced}${branchChipBlock}`;
      return;
    }

    node.textContent = `${replaced}
${neutralOverrideMarker}
${svgScope} .cluster rect,
${svgScope} .cluster polygon,
${svgScope} .cluster path {
  fill: ${theme.clusterFill} !important;
  stroke: ${theme.clusterStroke} !important;
}
${svgScope} .node rect,
${svgScope} .node circle,
${svgScope} .node ellipse,
${svgScope} .node polygon,
${svgScope} .node path,
${svgScope} .basic.label-container,
${svgScope} .label-container {
  fill: ${theme.nodeFill} !important;
  stroke: ${theme.nodeStroke} !important;
}
${svgScope} .label text,
${svgScope} .label tspan,
${svgScope} .cluster-label text,
${svgScope} .cluster-label tspan,
${svgScope} foreignObject,
${svgScope} foreignObject * {
  fill: ${theme.textColor} !important;
  color: ${theme.textColor} !important;
}
${branchChipBlock}
`;
  });
};

/**
 * Apply the theme by mutating DOM directly. NOTE: in Live Preview, Chromium
 * caches the painted SVG bitmap inside `contain: paint` ancestors, so these
 * mutations may not visually re-paint until the SVG is replaced or the page
 * is reloaded. The complementary path is hooking Mermaid itself to render
 * with our themeVariables (see src/mermaid-hook.ts), so newly created
 * diagrams come out themed without needing repaint tricks.
 */
export const applyTheme = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
): SVGSVGElement => {
  const contextualTheme = contextualizeTheme(
    theme,
    svg,
    settings.surfaceContrast,
  );
  themeShapes(svg, contextualTheme);
  setContainerRadius(svg, settings);
  themeClusters(svg, contextualTheme);
  themeErTables(svg, contextualTheme);
  themeEdges(svg, contextualTheme);
  themeText(svg, contextualTheme);
  themeEdgeLabels(svg, contextualTheme, settings);
  rewriteInternalStyle(svg, contextualTheme, settings);
  svg.setAttribute(THEMED_FLAG, 'true');
  return svg;
};

export const themeAllVisibleSvgs = (
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
): void => {
  document
    .querySelectorAll<SVGSVGElement>('.mermaid svg, .mermaid-preview svg')
    .forEach((svg) => applyTheme(svg, theme, settings));
};
