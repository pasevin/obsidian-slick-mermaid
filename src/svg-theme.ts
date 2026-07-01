import {
  MermaidTheme,
  contrastingTextForFill,
  gitGraphGeometryLightnessPct,
  resolveChartPaletteBaseHue,
  resolveDiagramTheme,
  isLightCanvas,
  themeFingerprint,
} from './theme';
import type { GitGraphLaneStyle, SlickMermaidSettings } from './settings';
import {
  type ChartPaletteParams,
  type ChartPaletteRole,
  paletteColorAtIndex,
  resolvePaletteCoef,
} from './chart-palette';

const THEMED_FLAG = 'data-slick-themed';
/** Last resolved palette applied to this SVG — used to reset git/chart hue seeds on mode switch. */
const THEME_FINGERPRINT_ATTR = 'data-slick-theme-fingerprint';
/** Mermaid's base hue from `.commit0` before we rewrite; keeps branch colors stable across re-themes. */
const GIT_GRAPH_HUE_SEED_ATTR = 'data-slick-git-hue-seed';
/** Captured once per SVG for chromatic indexed charts (pie, journey). */
const CHART_HUE_SEED_ATTR = 'data-slick-chart-hue-seed';
const ORIGINAL_RX_ATTR = 'data-slick-original-rx';
const ORIGINAL_RY_ATTR = 'data-slick-original-ry';
const ORIGINAL_PATH_D_ATTR = 'data-slick-original-path-d';
const ER_ENTITY_CLIP_ATTR = 'data-slick-er-clip-id';

const SVG_NS = 'http://www.w3.org/2000/svg';

const SHAPE_SELECTORS = [
  '.node rect',
  '.node circle',
  '.node ellipse',
  '.node polygon',
  '.node path',
  '.basic.label-container',
  '.label-container',
].join(',');

const SEQUENCE_SURFACE_SELECTORS = [
  'rect.actor',
  'rect.labelBox',
  'rect.note',
  'rect.activation0',
  'rect.activation1',
  'rect.activation2',
].join(',');

const SEQUENCE_LINE_SELECTORS = [
  'line.actor-line',
  'line.messageLine0',
  'line.messageLine1',
].join(',');

const STATE_LINE_SELECTORS = ['g.stateGroup line', 'line.note-edge'].join(',');

const CLUSTER_SELECTORS = [
  '.cluster rect',
  '.cluster polygon',
  '.cluster path',
].join(',');

const EDGE_PATH_SELECTORS = [
  '.edgePath .path',
  '.flowchart-link',
  '.edgePaths path.relation',
  'path.relation',
  'path.transition',
].join(',');

const MARKER_SHAPE_SELECTORS = [
  '.marker',
  '.marker.cross',
  '.arrowMarkerPath',
  '.arrowheadPath',
].join(',');

/** Class / state diagrams put fill+stroke on `<marker>` itself, not child paths. */
const MARKER_DEF_SELECTORS = 'defs marker, marker';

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

const ER_RELATIONSHIP_LABEL_BOX_SELECTORS = ['.er.relationshipLabelBox'].join(
  ',',
);

const ER_RELATIONSHIP_LINE_SELECTORS = [
  '.er.relationshipLine',
  'path.relationshipLine',
].join(',');

const RECT_RADIUS_SELECTORS = [
  '.node rect',
  '.cluster rect',
  '.er.entityBox',
  'g.classGroup rect',
  'rect.actor',
  'rect.labelBox',
  'rect.note',
].join(',');

const ER_ATTRIBUTE_CELL_SELECTORS = [
  '.er.attributeBoxOdd',
  '.er.attributeBoxEven',
].join(',');

/** Class / state boxes drawn as paths inside Mermaid's label-container groups. */
const LABEL_CONTAINER_RADIUS_SELECTORS = [
  '.node g.basic.label-container',
  '.node g.label-container',
].join(',');

const isSvgElement = (el: Element): el is SVGElement =>
  el.instanceOf(SVGElement);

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
    el.setCssProps({ strokeWidth: width });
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

const parseAxisAlignedRectPath = (
  d: string,
): { x: number; y: number; w: number; h: number } | null => {
  const normalized = d.trim().replace(/,/g, ' ');
  const match =
    /^M\s*(-?[\d.]+)\s+(-?[\d.]+)\s+L\s*(-?[\d.]+)\s+(-?[\d.]+)\s+L\s*(-?[\d.]+)\s+(-?[\d.]+)\s+L\s*(-?[\d.]+)\s+(-?[\d.]+)/i.exec(
      normalized,
    );
  if (!match) return null;

  const coords = match.slice(1, 9).map(Number);
  const xs = [coords[0], coords[2], coords[4], coords[6]];
  const ys = [coords[1], coords[3], coords[5], coords[7]];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const w = Math.max(...xs) - x;
  const h = Math.max(...ys) - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
};

const buildRoundedRectPathD = (
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): string => {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const right = x + w;
  const bottom = y + h;
  if (r === 0) {
    return `M ${x} ${y} L ${right} ${y} L ${right} ${bottom} L ${x} ${bottom} Z`;
  }

  return [
    `M ${x + r},${y}`,
    `H ${right - r}`,
    `A ${r},${r} 0 0 1 ${right},${y + r}`,
    `V ${bottom - r}`,
    `A ${r},${r} 0 0 1 ${right - r},${bottom}`,
    `H ${x + r}`,
    `A ${r},${r} 0 0 1 ${x},${bottom - r}`,
    `V ${y + r}`,
    `A ${r},${r} 0 0 1 ${x + r},${y}`,
    'Z',
  ].join(' ');
};

const rememberOriginalPathD = (path: SVGPathElement): void => {
  if (!path.hasAttribute(ORIGINAL_PATH_D_ATTR)) {
    path.setAttribute(ORIGINAL_PATH_D_ATTR, path.getAttribute('d') ?? '');
  }
};

const resolveLabelContainerRect = (
  group: SVGGElement,
): { x: number; y: number; w: number; h: number } | null => {
  const paths = group.querySelectorAll(':scope > path');
  for (const path of Array.from(paths)) {
    const parsed = parseAxisAlignedRectPath(path.getAttribute('d') ?? '');
    if (parsed) return parsed;
  }

  const first = paths[0];
  if (first.instanceOf(SVGPathElement)) {
    const bbox = first.getBBox();
    if (bbox.width > 0 && bbox.height > 0) {
      return { x: bbox.x, y: bbox.y, w: bbox.width, h: bbox.height };
    }
  }

  return null;
};

const setLabelContainerRadius = (
  group: SVGGElement,
  settings: SlickMermaidSettings,
): void => {
  const paths = Array.from(
    group.querySelectorAll<SVGPathElement>(':scope > path'),
  );
  if (paths.length === 0) return;

  paths.forEach(rememberOriginalPathD);

  if (!settings.nodeRadiusEnabled) {
    paths.forEach((path) => {
      const original = path.getAttribute(ORIGINAL_PATH_D_ATTR);
      if (original !== null) path.setAttribute('d', original);
    });
    return;
  }

  const rect = resolveLabelContainerRect(group);
  if (!rect) return;

  const rounded = buildRoundedRectPathD(
    rect.x,
    rect.y,
    rect.w,
    rect.h,
    settings.nodeRadius,
  );
  paths.forEach((path) => path.setAttribute('d', rounded));
};

/** ER attribute rows/columns stay square — only the outer entity box is rounded. */
const setErAttributeCellRadius = (
  svg: SVGSVGElement,
  settings: SlickMermaidSettings,
): void => {
  svg
    .querySelectorAll<SVGElement>(ER_ATTRIBUTE_CELL_SELECTORS)
    .forEach((el) => {
      if (!el.instanceOf(SVGRectElement)) return;

      rememberOriginalRadius(el);

      if (!settings.nodeRadiusEnabled) {
        restoreRadiusAttribute(el, ORIGINAL_RX_ATTR, 'rx');
        restoreRadiusAttribute(el, ORIGINAL_RY_ATTR, 'ry');
        return;
      }

      el.setAttribute('rx', '0');
      el.setAttribute('ry', '0');
    });
};

const ensureSvgDefs = (svg: SVGSVGElement): SVGDefsElement => {
  const existing = svg.querySelector('defs');
  if (existing && existing.instanceOf(SVGDefsElement)) return existing;

  const defs = activeDocument.createElementNS(SVG_NS, 'defs');
  svg.insertBefore(defs, svg.firstChild);
  return defs;
};

const removeErEntityClip = (svg: SVGSVGElement, group: SVGGElement): void => {
  const clipId = group.getAttribute(ER_ENTITY_CLIP_ATTR);
  group.removeAttribute('clip-path');
  if (!clipId) return;

  const defs = svg.querySelector('defs');
  defs?.querySelector(`#${clipId}`)?.remove();
  group.removeAttribute(ER_ENTITY_CLIP_ATTR);
};

/** Attribute cells paint over the entity rect — clip the group to its rounded bounds. */
const applyErEntityClipPaths = (
  svg: SVGSVGElement,
  settings: SlickMermaidSettings,
): void => {
  const svgPrefix = svg.id ? `${svg.id}-` : '';

  svg
    .querySelectorAll<SVGRectElement>('rect.er.entityBox')
    .forEach((entityBox) => {
      const parent = entityBox.parentElement;
      if (!parent || !parent.instanceOf(SVGGElement)) return;
      const group = parent;

      if (!settings.nodeRadiusEnabled) {
        removeErEntityClip(svg, group);
        return;
      }

      const x = readNumericAttribute(entityBox, 'x', 0);
      const y = readNumericAttribute(entityBox, 'y', 0);
      const width = readNumericAttribute(entityBox, 'width', 0);
      const height = readNumericAttribute(entityBox, 'height', 0);
      if (width <= 0 || height <= 0) return;

      const radius = Math.min(settings.nodeRadius, width / 2, height / 2);
      const clipId = `${svgPrefix}er-clip-${group.id}`.replace(
        /[^a-zA-Z0-9_-]/g,
        '_',
      );
      const priorClipId = group.getAttribute(ER_ENTITY_CLIP_ATTR);
      const defs = ensureSvgDefs(svg);

      if (priorClipId && priorClipId !== clipId) {
        defs.querySelector(`#${priorClipId}`)?.remove();
      }

      let clipPath = defs.querySelector<SVGClipPathElement>(`#${clipId}`);
      if (!clipPath) {
        clipPath = activeDocument.createElementNS(SVG_NS, 'clipPath');
        clipPath.id = clipId;
        clipPath.appendChild(activeDocument.createElementNS(SVG_NS, 'rect'));
        defs.appendChild(clipPath);
      }

      const clipRect = clipPath.querySelector('rect');
      if (clipRect) {
        clipRect.setAttribute('x', String(x));
        clipRect.setAttribute('y', String(y));
        clipRect.setAttribute('width', String(width));
        clipRect.setAttribute('height', String(height));
        clipRect.setAttribute('rx', String(radius));
        clipRect.setAttribute('ry', String(radius));
      }

      group.setAttribute('clip-path', `url(#${clipId})`);
      group.setAttribute(ER_ENTITY_CLIP_ATTR, clipId);
    });
};

const setContainerRadius = (
  svg: SVGSVGElement,
  settings: SlickMermaidSettings,
): void => {
  svg.querySelectorAll<SVGElement>(RECT_RADIUS_SELECTORS).forEach((el) => {
    if (!el.instanceOf(SVGRectElement)) return;

    rememberOriginalRadius(el);

    if (!settings.nodeRadiusEnabled) {
      restoreRadiusAttribute(el, ORIGINAL_RX_ATTR, 'rx');
      restoreRadiusAttribute(el, ORIGINAL_RY_ATTR, 'ry');
      return;
    }

    el.setAttribute('rx', String(settings.nodeRadius));
    el.setAttribute('ry', String(settings.nodeRadius));
  });

  svg
    .querySelectorAll<SVGGElement>(LABEL_CONTAINER_RADIUS_SELECTORS)
    .forEach((group) => {
      setLabelContainerRadius(group, settings);
    });

  setErAttributeCellRadius(svg, settings);
  applyErEntityClipPaths(svg, settings);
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

const themeErTables = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
): void => {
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

  svg.querySelectorAll(ER_RELATIONSHIP_LABEL_BOX_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.edgeLabelBg);
    if (isSvgElement(el)) {
      el.setCssProps({ opacity: '1' });
      const corner = settings.edgeLabelCornerRadius;
      if (corner > 0 && el.instanceOf(SVGRectElement)) {
        const radius = Math.min(corner, 6);
        el.setAttribute('rx', String(radius));
        el.setAttribute('ry', String(radius));
      }
    }
  });

  svg.querySelectorAll(ER_RELATIONSHIP_LINE_SELECTORS).forEach((el) => {
    if (!isSvgElement(el)) return;
    clearInlineStyle(el);
    el.setCssProps({ stroke: theme.edgeStroke, fill: 'none' });
    el.setAttribute('stroke', theme.edgeStroke);
    el.setAttribute('fill', 'none');
  });
};

/** Sequence actors ship with inline #eaeaea fills that beat stylesheet rules. */
const themeSequenceDiagram = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
): void => {
  if (svg.getAttribute('aria-roledescription') !== 'sequence') return;

  svg.querySelectorAll(SEQUENCE_SURFACE_SELECTORS).forEach((el) => {
    setSvgFill(el, theme.nodeFill);
    setSvgStroke(el, theme.nodeStroke, '1');
  });

  svg.querySelectorAll(SEQUENCE_LINE_SELECTORS).forEach((el) => {
    if (!isSvgElement(el)) return;
    clearInlineStyle(el);
    const stroke = el.classList.contains('actor-line')
      ? theme.edgeStroke
      : theme.textColor;
    el.setCssProps({ stroke, fill: 'none' });
    el.setAttribute('stroke', stroke);
    el.setAttribute('fill', 'none');
  });
};

/** State dividers and connectors are not in generic edge selectors. */
const themeStateDiagram = (svg: SVGSVGElement, theme: MermaidTheme): void => {
  if (svg.getAttribute('aria-roledescription') !== 'stateDiagram') return;

  svg
    .querySelectorAll('g.stateGroup rect, .statediagram-cluster rect')
    .forEach((el) => {
      setSvgFill(el, theme.nodeFill);
      setSvgStroke(el, theme.nodeStroke, '1');
    });

  svg.querySelectorAll(STATE_LINE_SELECTORS).forEach((el) => {
    if (!isSvgElement(el)) return;
    clearInlineStyle(el);
    el.setCssProps({ stroke: theme.edgeStroke, fill: 'none' });
    el.setAttribute('stroke', theme.edgeStroke);
    el.setAttribute('fill', 'none');
  });
};

const markerFillForClasses = (
  classList: DOMTokenList,
  theme: MermaidTheme,
): string => {
  if (
    classList.contains('aggregation') ||
    classList.contains('extension') ||
    classList.contains('lollipop')
  ) {
    return 'none';
  }
  return theme.edgeStroke;
};

/** Mermaid class diagrams bake #a0a9b9 onto `<marker>` — beats non-!important CSS. */
const themeMarkerDefs = (svg: SVGSVGElement, theme: MermaidTheme): void => {
  svg.querySelectorAll(MARKER_SHAPE_SELECTORS).forEach((el) => {
    if (el.tagName.toLowerCase() === 'marker') return;
    setSvgFill(el, theme.edgeStroke);
    setSvgStroke(el, theme.edgeStroke);
  });

  svg.querySelectorAll(MARKER_DEF_SELECTORS).forEach((el) => {
    if (!isSvgElement(el)) return;

    const fill = markerFillForClasses(el.classList, theme);
    const stroke = theme.edgeStroke;

    clearInlineStyle(el);
    el.setAttribute('fill', fill);
    el.setAttribute('stroke', stroke);
    el.setCssProps({ fill, stroke });

    el.querySelectorAll('path, circle, polygon, line, polyline').forEach(
      (shape) => {
        if (!isSvgElement(shape)) return;
        clearInlineStyle(shape);
        shape.setAttribute('fill', fill);
        shape.setAttribute('stroke', stroke);
        shape.setCssProps({ fill, stroke });
      },
    );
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
      backgroundColor: theme.edgeLabelBg,
    });
  });

  svg
    .querySelectorAll<HTMLElement>('.edgeLabel foreignObject .labelBkg')
    .forEach((el) => {
      el.setCssProps({
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        borderRadius: borderRadiusCss,
        boxSizing: 'border-box',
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
      backgroundColor: 'transparent',
    });
  });
};

/**
 * `#<svgId> .commitN`/`.arrowN`/`.labelN` rules often share one hue.
 * With `themeVariables`, Mermaid may emit resolved `hsl(H,S,L%)` (not `0%`) on first paint, so we
 * must rewrite every `hsl()` in these rules.
 * Chromatic mode: hues from `hueSeed + n × step`; monotone: theme-anchored hue with
 * low saturation and a wider lightness ladder. `hueSeed` is always the note palette hue.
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

/** Git graph label chips are styled in CSS only — stamp fills so mode switches repaint. */
const themeGitGraphLabelBackgrounds = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
): void => {
  if (svg.getAttribute('aria-roledescription') !== 'gitGraph') return;

  const corner = settings.edgeLabelCornerRadius;

  svg
    .querySelectorAll('rect.commit-label-bkg, rect.tag-label-bkg')
    .forEach((el) => {
      setSvgFill(el, theme.edgeLabelBg);
      if (isSvgElement(el)) {
        el.setCssProps({ opacity: '0.5' });
        if (corner > 0 && el.instanceOf(SVGRectElement)) {
          const radius = Math.min(corner, 6);
          el.setAttribute('rx', String(radius));
          el.setAttribute('ry', String(radius));
        }
      }
    });

  svg.querySelectorAll('rect.branchLabelBkg').forEach((el) => {
    setSvgFill(el, theme.nodeFill);
    setSvgStroke(el, theme.nodeStroke, '1');
    if (isSvgElement(el)) {
      el.setCssProps({ opacity: '1' });
      if (corner > 0 && el.instanceOf(SVGRectElement)) {
        const radius = Math.min(corner, 6);
        el.setAttribute('rx', String(radius));
        el.setAttribute('ry', String(radius));
      }
    }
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
      '.branchLabel text, [class*="branch-label"] text, .branch-label text',
    )
    .forEach((el) => {
      setThemeTextFill(el, theme.textColor);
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
    setContrastTextFill(el, rect ? readElementFill(rect) : null, theme, {
      areaFill: true,
    });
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

const themePieChartColors = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  params: ChartPaletteParams,
): void => {
  svg
    .querySelectorAll<SVGPathElement>('path.pieCircle')
    .forEach((path, index) => {
      const color = paletteColorAtIndex(index, params);
      setSvgFill(path, color);
      setSvgStroke(path, theme.nodeStroke, '1');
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
    if (el.instanceOf(SVGRectElement) || el.instanceOf(SVGCircleElement)) {
      setSvgStroke(el, color);
    }
  });
};

const themeJourneyChartColors = (
  svg: SVGSVGElement,
  theme: MermaidTheme,
  params: ChartPaletteParams,
): void => {
  recolorIndexedClassElements(svg, 'rect.task', /task-type-(\d+)/, params);
  recolorIndexedClassElements(
    svg,
    'rect.journey-section',
    /section-type-(\d+)/,
    params,
  );
  svg.querySelectorAll('rect.journey-section').forEach((el) => {
    setSvgStroke(el, theme.clusterStroke, '1');
  });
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

  // Anchor pie/journey lanes to the note palette — never Mermaid's first-paint hue.
  const hueSeed = monotoneHueDegrees;
  svg.setAttribute(CHART_HUE_SEED_ATTR, String(hueSeed));

  const params = buildChartPaletteParams(
    theme,
    baseLightness,
    hueSeed,
    monotoneHueDegrees,
    settings,
    role === 'pie' || role === 'journey' ? 'area' : 'geometry',
  );

  if (role === 'pie') themePieChartColors(svg, theme, params);
  if (role === 'journey') themeJourneyChartColors(svg, theme, params);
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
  paletteBaseHue: number,
  paletteChanged: boolean,
): void => {
  const neutralOverrideMarker = '/* slick-mermaid-neutral-overrides */';
  const svgScope = svg.id ? `#${svg.id}` : '';
  const gitGraphLightness = gitGraphGeometryLightnessPct(
    theme,
    settings.surfaceContrast,
  );
  const isGitGraph = svg.getAttribute('aria-roledescription') === 'gitGraph';
  const isJourney = svg.getAttribute('aria-roledescription') === 'journey';
  const gitGraphOverrideBlock = isGitGraph
    ? `
${svgScope} rect.branchLabelBkg {
  fill: ${theme.nodeFill} !important;
  stroke: ${theme.nodeStroke} !important;
  opacity: 1 !important;
}
${svgScope} rect.commit-label-bkg {
  fill: ${theme.edgeLabelBg} !important;
  opacity: 0.5 !important;
}
${svgScope} rect.tag-label-bkg {
  fill: ${theme.edgeLabelBg} !important;
  stroke: ${theme.nodeStroke} !important;
}
${svgScope} .commit-label,
${svgScope} .tag-label {
  fill: ${theme.textColor} !important;
}
${svgScope} .branchLabel text,
${svgScope} [class*="branch-label"] text,
${svgScope} .branch-label text {
  fill: ${theme.textColor} !important;
}
`
    : '';
  const isSequence = svg.getAttribute('aria-roledescription') === 'sequence';
  const isClassDiagram = svg.getAttribute('aria-roledescription') === 'class';
  const isErDiagram = svg.getAttribute('aria-roledescription') === 'er';
  const erOverrideBlock = isErDiagram
    ? `
${svgScope} .entityBox,
${svgScope} .attributeBoxOdd {
  fill: ${theme.nodeFill} !important;
  stroke: ${theme.nodeStroke} !important;
}
${svgScope} .attributeBoxEven {
  fill: ${theme.clusterFill} !important;
  stroke: ${theme.nodeStroke} !important;
}
${svgScope} .relationshipLabelBox,
${svgScope} rect.relationshipLabelBox {
  fill: ${theme.edgeLabelBg} !important;
  background-color: ${theme.edgeLabelBg} !important;
  opacity: 1 !important;
}
${svgScope} .relationshipLabel,
${svgScope} .entityLabel,
${svgScope} .entityTitleText {
  fill: ${theme.textColor} !important;
}
${svgScope} .relationshipLine {
  stroke: ${theme.edgeStroke} !important;
}
`
    : '';
  const classMarkerOverrideBlock = isClassDiagram
    ? `
${svgScope} defs marker,
${svgScope} defs marker path {
  stroke: ${theme.edgeStroke} !important;
}
${svgScope} defs marker.aggregation,
${svgScope} defs marker.extension,
${svgScope} defs marker.lollipop,
${svgScope} defs marker.aggregation path,
${svgScope} defs marker.extension path,
${svgScope} defs marker.lollipop circle {
  fill: none !important;
}
${svgScope} defs marker.composition,
${svgScope} defs marker.dependency,
${svgScope} defs marker.composition path,
${svgScope} defs marker.dependency path {
  fill: ${theme.edgeStroke} !important;
  stroke: ${theme.edgeStroke} !important;
}
${svgScope} path.relation {
  stroke: ${theme.edgeStroke} !important;
}
`
    : '';
  const sequenceOverrideBlock = isSequence
    ? `
${svgScope} rect.actor,
${svgScope} rect.labelBox,
${svgScope} rect.note,
${svgScope} rect.activation0,
${svgScope} rect.activation1,
${svgScope} rect.activation2 {
  fill: ${theme.nodeFill} !important;
  stroke: ${theme.nodeStroke} !important;
}
${svgScope} line.actor-line {
  stroke: ${theme.edgeStroke} !important;
}
${svgScope} line.messageLine0,
${svgScope} line.messageLine1 {
  stroke: ${theme.textColor} !important;
}
${svgScope} text.messageText,
${svgScope} text.loopText,
${svgScope} text.noteText {
  fill: ${theme.textColor} !important;
}
`
    : '';
  const styleNodes = svg.querySelectorAll('style');

  styleNodes.forEach((node) => {
    const original = (node.textContent ?? '').split(neutralOverrideMarker)[0];

    let replaced = original
      .replace(/#ECECFF/gi, theme.nodeFill)
      .replace(/#eaeaea/gi, theme.nodeFill)
      .replace(/#9370DB/gi, theme.nodeStroke)
      .replace(/#666666/gi, theme.nodeStroke)
      .replace(/#666(?![0-9a-f])/gi, theme.nodeStroke)
      .replace(/#ffffde/gi, theme.clusterFill)
      .replace(/#aaaa33/gi, theme.clusterStroke)
      .replace(/rgba\(232,\s*232,\s*232,?\s*[\d.]*\s*\)/gi, theme.edgeLabelBg)
      .replace(/#333333/gi, theme.edgeStroke)
      .replace(/#333(?![0-9a-f])/gi, theme.textColor)
      .replace(/#552222/gi, theme.edgeStroke)
      .replace(/#a0a9b9/gi, theme.edgeStroke)
      .replace(/#dadada/gi, theme.textColor)
      .replace(/#b3b3b3/gi, theme.edgeStroke)
      .replace(/fill:\s*lightgrey\b/gi, `fill:${theme.textColor}`)
      .replace(/color:\s*lightgrey\b/gi, `color:${theme.textColor}`)
      .replace(/stroke:\s*black\b/gi, `stroke:${theme.nodeStroke}`)
      .replace(/stroke:\s*gray\b/gi, `stroke:${theme.edgeStroke}`)
      .replace(
        /\.relationshipLabelBox\s*\{[^}]*\}/gi,
        `.relationshipLabelBox{fill:${theme.edgeLabelBg};opacity:1;background-color:${theme.edgeLabelBg}}`,
      );

    if (isGitGraph) {
      replaced = replaced
        .replace(
          /\.commit-label-bkg\s*\{[^}]*\}/gi,
          `.commit-label-bkg{font-size:10px;fill:${theme.edgeLabelBg};opacity:0.5}`,
        )
        .replace(
          /\.tag-label-bkg\s*\{[^}]*\}/gi,
          `.tag-label-bkg{fill:${theme.edgeLabelBg};stroke:${theme.nodeStroke}}`,
        )
        .replace(
          /\.commit-merge\s*\{[^}]*\}/gi,
          `.commit-merge{stroke:${theme.nodeFill};fill:${theme.nodeFill}}`,
        )
        .replace(
          /\.commit-reverse\s*\{[^}]*\}/gi,
          `.commit-reverse{stroke:${theme.nodeFill};fill:${theme.nodeFill};stroke-width:3}`,
        )
        .replace(
          /\.commit-highlight-inner\s*\{[^}]*\}/gi,
          `.commit-highlight-inner{stroke:${theme.nodeFill};fill:${theme.nodeFill}}`,
        );

      // Always anchor git lanes to the note palette hue — Mermaid's first-paint
      // commit hue is often warm/yellow and must not become the stored seed.
      const hueSeed = paletteBaseHue;
      svg.setAttribute(GIT_GRAPH_HUE_SEED_ATTR, String(hueSeed));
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

    if (isJourney) {
      const journeyLightness = gitGraphGeometryLightnessPct(
        theme,
        settings.surfaceContrast,
      );
      const chartParams = buildChartPaletteParams(
        theme,
        journeyLightness,
        paletteBaseHue,
        paletteBaseHue,
        settings,
        'area',
      );
      // Mermaid journey section bands ship with fixed dark purples per section index.
      replaced = replaced
        .replace(/#191970/gi, paletteColorAtIndex(0, chartParams))
        .replace(/#8b008b/gi, paletteColorAtIndex(1, chartParams))
        .replace(/#000080/gi, paletteColorAtIndex(0, chartParams));
    }

    // Remaining hsl(..., 0%) (and non–git-graph fallbacks).
    replaced = replaced.replace(
      /hsl\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)%\s*,\s*0%\s*\)/gi,
      (_m, _hue: string, sat: string) =>
        `hsl(${isGitGraph ? paletteBaseHue : _hue}, ${sat}%, ${gitGraphLightness}%)`,
    );

    // Mermaid's built-in base hue (~218°) drifts warm vs Obsidian note surfaces.
    if (!isGitGraph) {
      replaced = replaced.replace(
        /hsl\(\s*218(?:\.\d+)?/gi,
        `hsl(${paletteBaseHue}`,
      );
    }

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
      node.textContent = replaced;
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
${gitGraphOverrideBlock}${erOverrideBlock}${classMarkerOverrideBlock}${sequenceOverrideBlock}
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
  const paletteBaseHue = resolveChartPaletteBaseHue(
    contextualTheme,
    settings,
    svg,
  );
  const fingerprint = themeFingerprint(contextualTheme);
  const priorFingerprint = svg.getAttribute(THEME_FINGERPRINT_ATTR);
  const paletteChanged = Boolean(
    priorFingerprint && priorFingerprint !== fingerprint,
  );
  if (paletteChanged) {
    svg.removeAttribute(GIT_GRAPH_HUE_SEED_ATTR);
    svg.removeAttribute(CHART_HUE_SEED_ATTR);
  }
  svg.setAttribute(THEME_FINGERPRINT_ATTR, fingerprint);

  themeShapes(svg, contextualTheme);
  setContainerRadius(svg, settings);
  themeClusters(svg, contextualTheme);
  themeErTables(svg, contextualTheme, settings);
  themeEdges(svg, contextualTheme);
  themeText(svg, contextualTheme);
  themeEdgeLabels(svg, contextualTheme, settings);
  rewriteInternalStyle(
    svg,
    contextualTheme,
    settings,
    paletteBaseHue,
    paletteChanged,
  );
  themeIndexedChartColors(
    svg,
    contextualTheme,
    settings,
    gitGraphGeometryLightnessPct(contextualTheme, settings.surfaceContrast),
    paletteBaseHue,
  );
  themeIndexedChartContrastText(svg, contextualTheme);
  themeSequenceDiagram(svg, contextualTheme);
  themeStateDiagram(svg, contextualTheme);
  themeMarkerDefs(svg, contextualTheme);
  themeGitGraphLabelBackgrounds(svg, contextualTheme, settings);
  svg.setAttribute(THEMED_FLAG, 'true');
  return svg;
};

export const themeAllVisibleSvgs = (
  theme: MermaidTheme,
  settings: SlickMermaidSettings,
): void => {
  activeDocument
    .querySelectorAll<SVGSVGElement>('.mermaid svg, .mermaid-preview svg')
    .forEach((svg) => applyTheme(svg, theme, settings));
};
