import {
  MermaidTheme,
  contrastingTextForFill,
  gitGraphGeometryLightnessPct,
  resolveChartPaletteBaseHue,
  resolveDiagramTheme,
  isLightCanvas,
} from './theme';
import type { GitGraphLaneStyle, SlickMermaidSettings } from './settings';
import {
  type ChartPaletteParams,
  type ChartPaletteRole,
  hueSeedFromFill,
  paletteColorAtIndex,
  resolvePaletteCoef,
} from './chart-palette';

const THEMED_FLAG = 'data-slick-themed';
/** Mermaid's base hue from `.commit0` before we rewrite; keeps branch colors stable across re-themes. */
const GIT_GRAPH_HUE_SEED_ATTR = 'data-slick-git-hue-seed';
/** Captured once per SVG for chromatic indexed charts (pie, journey). */
const CHART_HUE_SEED_ATTR = 'data-slick-chart-hue-seed';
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
  const hsl = /\bhsl\(\s*(-?[\d.]+)\s*,/i.exec(block[1]);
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
  /\bhsl\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%\s*\)/gi;

const readElementFill = (el: Element): string | null => {
  const inline = el.getAttribute('fill');
  if (inline && inline !== 'none' && inline !== 'transparent') {
    return inline;
  }
  const computed = getComputedStyle(el).fill;
  if (
    computed &&
    computed !== 'none' &&
    computed !== 'transparent' &&
    computed !== 'rgba(0, 0, 0, 0)'
  ) {
    return computed;
  }
  return null;
};

const setContrastTextFill = (
  el: SVGTextElement,
  background: string | null,
  theme: MermaidTheme,
  options?: { areaFill?: boolean },
): void => {
  if (!background) return;
  const color = contrastingTextForFill(background, theme, options);
  stripFillFromInlineStyle(el);
  el.setCssProps({ fill: color });
  el.setAttribute('fill', color);
};

const setThemeTextFill = (el: SVGTextElement, color: string): void => {
  stripFillFromInlineStyle(el);
  el.setCssProps({ fill: color });
  el.setAttribute('fill', color);
};

const themePieContrastText = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
): void => {
  const slices = svg.querySelectorAll('path.pieCircle');
  svg.querySelectorAll<SVGTextElement>('text.slice').forEach((el, index) => {
    const slice = slices[index];
    setContrastTextFill(el, slice ? readElementFill(slice) : null, theme, {
      areaFill: true,
    });
  });
};

const themeGitGraphContrastText = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
): void => {
  // Commit IDs render beside dots on the canvas, not atop the dot fill.
  svg.querySelectorAll<SVGTextElement>('text.commit-label').forEach((el) => {
    setThemeTextFill(el, theme.textColor);
  });

  svg
    .querySelectorAll<SVGTextElement>(
      '.branchLabel text, [class*="branch-label"] text',
    )
    .forEach((el) => {
      setContrastTextFill(el, theme.nodeFill, theme);
    });
};

const themeJourneyContrastText = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
): void => {
  const taskRects = svg.querySelectorAll('rect.task');
  svg.querySelectorAll<SVGTextElement>('text.task').forEach((el, index) => {
    const rect = taskRects[index];
    setContrastTextFill(el, rect ? readElementFill(rect) : null, theme, {
      areaFill: true,
    });
  });

  svg.querySelectorAll<SVGTextElement>('text.journey-section').forEach((el) => {
    const cls = el.getAttribute('class') ?? '';
    const match = /section-type-(\d+)/.exec(cls);
    if (!match?.[1]) return;
    const rect = svg.querySelector(
      `rect.journey-section.section-type-${match[1]}`,
    );
    setContrastTextFill(el, rect ? readElementFill(rect) : null, theme);
  });
};

const themeIndexedChartContrastText = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
): void => {
  const role = svg.getAttribute('aria-roledescription');
  if (role === 'pie') themePieContrastText(svg, theme);
  if (role === 'gitGraph') themeGitGraphContrastText(svg, theme);
  if (role === 'journey') themeJourneyContrastText(svg, theme);
};

const buildChartPaletteParams = (
  theme: MermaidTheme,
  baseLightness: number,
  hueSeed: number,
  monotoneHueDegrees: number,
  settings: SlickMermaidSettings,
  role: ChartPaletteRole,
): ChartPaletteParams => ({
  baseLightness,
  differentiationPercent: settings.gitGraphBranchDifferentiation,
  contrastPercent: settings.gitGraphContrast,
  laneStyle: settings.gitGraphLaneStyle,
  hueSeed,
  monotoneHueDegrees,
  lightCanvas: isLightCanvas(theme),
  role,
});

const ensureChartHueSeed = (
  svg: SVGSVGElement,
  capture: () => number | undefined,
  fallback: number,
): number => {
  if (svg.hasAttribute(CHART_HUE_SEED_ATTR)) {
    const stored = Number.parseFloat(
      svg.getAttribute(CHART_HUE_SEED_ATTR) ?? '',
    );
    if (Number.isFinite(stored)) return stored;
  }
  const seed = capture() ?? fallback;
  svg.setAttribute(CHART_HUE_SEED_ATTR, String(seed));
  return seed;
};

const themePieChartColors = (
  svg: SVGSVGElement,
  params: ChartPaletteParams,
): void => {
  svg
    .querySelectorAll<SVGPathElement>('path.pieCircle')
    .forEach((path, index) => {
      const color = paletteColorAtIndex(index, params);
      setSvgFill(path, color);
      if (isSvgElement(path)) {
        path.setCssProps({ opacity: '1' });
      }
    });

  svg.querySelectorAll<SVGGElement>('g.legend').forEach((legend, index) => {
    const swatch = legend.querySelector('rect');
    if (!swatch) return;
    const color = paletteColorAtIndex(index, params);
    setSvgFill(swatch, color);
    setSvgStroke(swatch, color);
  });
};

const recolorIndexedClassElements = (
  svg: SVGSVGElement,
  selector: string,
  indexPattern: RegExp,
  params: ChartPaletteParams,
): void => {
  svg.querySelectorAll(selector).forEach((el) => {
    const cls = el.getAttribute('class') ?? '';
    const match = indexPattern.exec(cls);
    if (!match?.[1]) return;
    const index = Number.parseInt(match[1], 10);
    if (!Number.isFinite(index)) return;
    const color = paletteColorAtIndex(index, params);
    setSvgFill(el, color);
    if (el instanceof SVGRectElement || el instanceof SVGCircleElement) {
      setSvgStroke(el, color);
    }
  });
};

const themeJourneyChartColors = (
  svg: SVGSVGElement,
  params: ChartPaletteParams,
): void => {
  recolorIndexedClassElements(svg, 'rect.task', /task-type-(\d+)/, params);
  recolorIndexedClassElements(
    svg,
    'circle[class*="actor-"]',
    /actor-(\d+)/,
    params,
  );
};

const themeIndexedChartColors = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
  baseLightness: number,
  monotoneHueDegrees: number,
): void => {
  const role = svg.getAttribute('aria-roledescription');
  if (role !== 'pie' && role !== 'journey') return;

  const hueSeed = settings.chartPaletteUseCustomBaseColor
    ? monotoneHueDegrees
    : ensureChartHueSeed(
        svg,
        () => {
          const firstSlice =
            svg.querySelector<SVGPathElement>('path.pieCircle');
          if (firstSlice) {
            return hueSeedFromFill(firstSlice.getAttribute('fill'));
          }
          const firstSection = svg.querySelector<SVGRectElement>(
            'rect.journey-section',
          );
          return hueSeedFromFill(firstSection?.getAttribute('fill'));
        },
        monotoneHueDegrees,
      );

  const params = buildChartPaletteParams(
    theme,
    baseLightness,
    hueSeed,
    monotoneHueDegrees,
    settings,
    role === 'pie' || role === 'journey' ? 'area' : 'geometry',
  );

  if (role === 'pie') themePieChartColors(svg, params);
  if (role === 'journey') themeJourneyChartColors(svg, params);
};

const remapGitGraphBranchPalette = (
  css: string,
  theme: MermaidTheme,
  baseLightness: number,
  differentiationPercent: number,
  gitGraphContrastPercent: number,
  hueSeed: number,
  laneStyle: GitGraphLaneStyle,
  monotoneHueDegrees: number,
): string => {
  const coef = resolvePaletteCoef(
    differentiationPercent,
    gitGraphContrastPercent,
  );
  const params: ChartPaletteParams = {
    baseLightness,
    differentiationPercent,
    contrastPercent: gitGraphContrastPercent,
    laneStyle,
    hueSeed,
    monotoneHueDegrees,
    lightCanvas: isLightCanvas(theme),
    role: 'geometry',
  };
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

      const color = paletteColorAtIndex(
        n,
        params,
        kind === 'commit' ? { saturationCommitBump: 2 + 5 * coef } : undefined,
      );

      const newBody = body.replace(
        new RegExp(GIT_GRAPH_BRANCH_HSL.source, GIT_GRAPH_BRANCH_HSL.flags),
        () => color,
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
  const paletteBaseHue = resolveChartPaletteBaseHue(theme, settings);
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
      let hueSeed: number;
      if (settings.chartPaletteUseCustomBaseColor) {
        hueSeed = paletteBaseHue;
      } else {
        if (!svg.hasAttribute(GIT_GRAPH_HUE_SEED_ATTR)) {
          const seed = captureGitGraphHueSeed(original);
          svg.setAttribute(GIT_GRAPH_HUE_SEED_ATTR, String(seed ?? 221));
        }
        const hueSeedRaw = Number.parseFloat(
          svg.getAttribute(GIT_GRAPH_HUE_SEED_ATTR) ?? '221',
        );
        hueSeed = Number.isFinite(hueSeedRaw) ? hueSeedRaw : 221;
      }
      replaced = remapGitGraphBranchPalette(
        replaced,
        theme,
        gitGraphLightness,
        settings.gitGraphBranchDifferentiation,
        settings.gitGraphContrast,
        hueSeed,
        settings.gitGraphLaneStyle,
        paletteBaseHue,
      );
    }

    // Remaining hsl(..., 0%) (and non–git-graph fallbacks).
    replaced = replaced.replace(
      /hsl\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)%\s*,\s*0%\s*\)/gi,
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
  const contextualTheme = resolveDiagramTheme(theme, settings, svg);
  const paletteBaseHue = resolveChartPaletteBaseHue(contextualTheme, settings);
  themeShapes(svg, contextualTheme);
  setContainerRadius(svg, settings);
  themeClusters(svg, contextualTheme);
  themeErTables(svg, contextualTheme);
  themeEdges(svg, contextualTheme);
  themeText(svg, contextualTheme);
  themeEdgeLabels(svg, contextualTheme, settings);
  rewriteInternalStyle(svg, contextualTheme, settings);
  themeIndexedChartColors(
    svg,
    contextualTheme,
    settings,
    gitGraphGeometryLightnessPct(contextualTheme, settings.surfaceContrast),
    paletteBaseHue,
  );
  themeIndexedChartContrastText(svg, contextualTheme);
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
