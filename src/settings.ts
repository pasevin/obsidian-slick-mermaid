import { App, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { parseAnyCssColor } from './theme';

export type ExpandButtonVisibility = 'on-hover' | 'always';

/** Chromatic = distinct hues; monotone = grayscale from adaptive lightness. */
export type GitGraphLaneStyle = 'chromatic' | 'monotone';

export interface SlickMermaidSettings {
  nodeRadiusEnabled: boolean;
  nodeRadius: number;
  /** 50 = subtler differentiation, 100 = default, 150 = stronger */
  surfaceContrast: number;
  /**
   * How strong branch colors differ (0–100%); see slider copy in settings.
   * Works with {@link gitGraphContrast} as a finer gain.
   */
  gitGraphBranchDifferentiation: number;
  /**
   * Scales branch separation on top of differentiation (50–150%, default 100).
   * Matches the surface-contrast range so the control feels familiar.
   */
  gitGraphContrast: number;
  /** Hue-based lanes vs minimalist shaded grays. */
  gitGraphLaneStyle: GitGraphLaneStyle;
  /** When true, {@link chartPaletteBaseColor} anchors chart hues instead of the theme background. */
  chartPaletteUseCustomBaseColor: boolean;
  /** Base color for indexed charts (git, pie, journey) when custom base is enabled. */
  chartPaletteBaseColor: string;
  /** Tint flowchart / sequence / ER surfaces with the chart base hue. */
  chartPaletteTintSurfaces: boolean;
  edgeLabelPadding: number;
  edgeLabelCornerRadius: number;
  expandButtonVisibility: ExpandButtonVisibility;
  inlineDoubleClickOpensFullscreen: boolean;
  compatNormalizeFlowchartLabels: boolean;
  compatNormalizeEscapedNewlines: boolean;
  /** When true, append strong !important overrides (default Slick look). */
  neutralizeAuthorStyles: boolean;
}

export interface SlickMermaidSettingsController {
  getSettings(): SlickMermaidSettings;
  updateSettings(settings: Partial<SlickMermaidSettings>): Promise<void>;
  resetSettingsToDefaults(): Promise<void>;
}

export const NODE_RADIUS_MIN = 0;
export const NODE_RADIUS_MAX = 40;
export const NODE_RADIUS_STEP = 1;

export const SURFACE_CONTRAST_MIN = 50;
export const SURFACE_CONTRAST_MAX = 150;
export const SURFACE_CONTRAST_STEP = 5;

/** 0 = minimal spread; 100 = strongest hue/lightness/saturation variation between lanes. */
export const GIT_GRAPH_BRANCH_DIFF_MIN = 0;
export const GIT_GRAPH_BRANCH_DIFF_MAX = 100;
export const GIT_GRAPH_BRANCH_DIFF_STEP = 5;

/** Extra gain on branch spread (50–150%, default 100). */
export const GIT_GRAPH_CONTRAST_MIN = 50;
export const GIT_GRAPH_CONTRAST_MAX = 150;
export const GIT_GRAPH_CONTRAST_STEP = 5;

/** Shown in the color picker when custom base color is enabled. */
export const DEFAULT_CHART_PALETTE_BASE_COLOR = '#5B8DEF';

export const EDGE_LABEL_PADDING_MIN = 0;
export const EDGE_LABEL_PADDING_MAX = 16;
export const EDGE_LABEL_PADDING_STEP = 1;

export const EDGE_LABEL_RADIUS_MIN = 0;
export const EDGE_LABEL_RADIUS_MAX = 16;
export const EDGE_LABEL_RADIUS_STEP = 1;

export const DEFAULT_SETTINGS: SlickMermaidSettings = {
  nodeRadiusEnabled: true,
  nodeRadius: 8,
  surfaceContrast: 100,
  gitGraphBranchDifferentiation: 65,
  gitGraphContrast: 100,
  gitGraphLaneStyle: 'monotone',
  chartPaletteUseCustomBaseColor: false,
  chartPaletteBaseColor: DEFAULT_CHART_PALETTE_BASE_COLOR,
  chartPaletteTintSurfaces: true,
  edgeLabelPadding: 8,
  edgeLabelCornerRadius: 6,
  expandButtonVisibility: 'on-hover',
  inlineDoubleClickOpensFullscreen: true,
  compatNormalizeFlowchartLabels: true,
  compatNormalizeEscapedNewlines: true,
  neutralizeAuthorStyles: true,
};

const normalizeNodeRadius = (value: unknown): number => {
  const radius = Number(value);
  if (!Number.isFinite(radius)) return DEFAULT_SETTINGS.nodeRadius;
  return Math.min(
    NODE_RADIUS_MAX,
    Math.max(NODE_RADIUS_MIN, Math.round(radius)),
  );
};

const normalizeInt = (
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const normalizeExpandVisibility = (value: unknown): ExpandButtonVisibility => {
  switch (value) {
    case 'always':
      return 'always';
    case 'on-hover':
      return 'on-hover';
    default:
      return DEFAULT_SETTINGS.expandButtonVisibility;
  }
};

const rgbToHex = (r: number, g: number, b: number): string => {
  const channel = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
};

const normalizeChartPaletteBaseColor = (value: unknown): string => {
  if (typeof value !== 'string' || !value.trim()) {
    return DEFAULT_SETTINGS.chartPaletteBaseColor;
  }
  const rgb = parseAnyCssColor(value.trim());
  if (!rgb) return DEFAULT_SETTINGS.chartPaletteBaseColor;
  return rgbToHex(rgb.r, rgb.g, rgb.b);
};

const normalizeGitGraphLaneStyle = (value: unknown): GitGraphLaneStyle => {
  switch (value) {
    case 'monotone':
      return 'monotone';
    case 'chromatic':
      return 'chromatic';
    default:
      return DEFAULT_SETTINGS.gitGraphLaneStyle;
  }
};

export const normalizeSettings = (
  value:
    | (Partial<SlickMermaidSettings> & { nodeRadiusStyle?: string })
    | null
    | undefined,
): SlickMermaidSettings => {
  const legacyEnabled =
    value?.nodeRadiusStyle !== undefined
      ? value.nodeRadiusStyle !== 'off'
      : DEFAULT_SETTINGS.nodeRadiusEnabled;

  return {
    nodeRadiusEnabled:
      typeof value?.nodeRadiusEnabled === 'boolean'
        ? value.nodeRadiusEnabled
        : legacyEnabled,
    nodeRadius: normalizeNodeRadius(value?.nodeRadius),
    surfaceContrast: normalizeInt(
      value?.surfaceContrast,
      DEFAULT_SETTINGS.surfaceContrast,
      SURFACE_CONTRAST_MIN,
      SURFACE_CONTRAST_MAX,
    ),
    gitGraphBranchDifferentiation: normalizeInt(
      value?.gitGraphBranchDifferentiation,
      DEFAULT_SETTINGS.gitGraphBranchDifferentiation,
      GIT_GRAPH_BRANCH_DIFF_MIN,
      GIT_GRAPH_BRANCH_DIFF_MAX,
    ),
    gitGraphContrast: normalizeInt(
      value?.gitGraphContrast,
      DEFAULT_SETTINGS.gitGraphContrast,
      GIT_GRAPH_CONTRAST_MIN,
      GIT_GRAPH_CONTRAST_MAX,
    ),
    gitGraphLaneStyle: normalizeGitGraphLaneStyle(value?.gitGraphLaneStyle),
    chartPaletteUseCustomBaseColor:
      typeof value?.chartPaletteUseCustomBaseColor === 'boolean'
        ? value.chartPaletteUseCustomBaseColor
        : DEFAULT_SETTINGS.chartPaletteUseCustomBaseColor,
    chartPaletteBaseColor: normalizeChartPaletteBaseColor(
      value?.chartPaletteBaseColor,
    ),
    chartPaletteTintSurfaces:
      typeof value?.chartPaletteTintSurfaces === 'boolean'
        ? value.chartPaletteTintSurfaces
        : DEFAULT_SETTINGS.chartPaletteTintSurfaces,
    edgeLabelPadding: normalizeInt(
      value?.edgeLabelPadding,
      DEFAULT_SETTINGS.edgeLabelPadding,
      EDGE_LABEL_PADDING_MIN,
      EDGE_LABEL_PADDING_MAX,
    ),
    edgeLabelCornerRadius: normalizeInt(
      value?.edgeLabelCornerRadius,
      DEFAULT_SETTINGS.edgeLabelCornerRadius,
      EDGE_LABEL_RADIUS_MIN,
      EDGE_LABEL_RADIUS_MAX,
    ),
    expandButtonVisibility: normalizeExpandVisibility(
      value?.expandButtonVisibility,
    ),
    inlineDoubleClickOpensFullscreen:
      typeof value?.inlineDoubleClickOpensFullscreen === 'boolean'
        ? value.inlineDoubleClickOpensFullscreen
        : DEFAULT_SETTINGS.inlineDoubleClickOpensFullscreen,
    compatNormalizeFlowchartLabels:
      typeof value?.compatNormalizeFlowchartLabels === 'boolean'
        ? value.compatNormalizeFlowchartLabels
        : DEFAULT_SETTINGS.compatNormalizeFlowchartLabels,
    compatNormalizeEscapedNewlines:
      typeof value?.compatNormalizeEscapedNewlines === 'boolean'
        ? value.compatNormalizeEscapedNewlines
        : DEFAULT_SETTINGS.compatNormalizeEscapedNewlines,
    neutralizeAuthorStyles:
      typeof value?.neutralizeAuthorStyles === 'boolean'
        ? value.neutralizeAuthorStyles
        : DEFAULT_SETTINGS.neutralizeAuthorStyles,
  };
};

const addSliderWithValue = (
  setting: Setting,
  value: number,
  limits: { min: number; max: number; step: number },
  format: (n: number) => string,
  onChange: (value: number) => Promise<void>,
): void => {
  setting.addSlider((slider) => {
    slider
      .setLimits(limits.min, limits.max, limits.step)
      .setValue(value)
      .setDynamicTooltip()
      .onChange(async (nextValue) => {
        valueEl.setText(format(nextValue));
        await onChange(nextValue);
      });
  });

  const valueEl = setting.controlEl.createSpan({ text: format(value) });
  valueEl.addClass('setting-item-description');
};

const addSectionHeading = (containerEl: HTMLElement, name: string): void => {
  new Setting(containerEl).setName(name).setHeading();
};

const addCollapsibleSection = (
  containerEl: HTMLElement,
  summary: string,
  description: string,
  open: boolean,
  render: (body: HTMLElement) => void,
): void => {
  const details = containerEl.createEl('details', {
    cls: 'slick-mermaid-settings-details',
  });
  if (open) details.open = true;
  details.createEl('summary', {
    text: summary,
    cls: 'slick-mermaid-settings-summary',
  });
  const body = details.createDiv({
    cls: 'slick-mermaid-settings-details-body',
  });
  if (description) {
    body.createEl('p', {
      cls: 'setting-item-description slick-mermaid-settings-details-intro',
      text: description,
    });
  }
  render(body);
};

export class SlickMermaidSettingTab extends PluginSettingTab {
  private readonly controller: SlickMermaidSettingsController;

  constructor(
    app: App,
    plugin: Plugin,
    controller: SlickMermaidSettingsController,
  ) {
    super(app, plugin);
    this.controller = controller;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    const settings = this.controller.getSettings();

    addSliderWithValue(
      new Setting(containerEl)
        .setName('Background separation')
        .setDesc(
          'How much diagram boxes stand out from the note behind them. Turn down to blend in; turn up for stronger contrast.',
        ),
      settings.surfaceContrast,
      {
        min: SURFACE_CONTRAST_MIN,
        max: SURFACE_CONTRAST_MAX,
        step: SURFACE_CONTRAST_STEP,
      },
      (v) => `${v}%`,
      (surfaceContrast) => this.controller.updateSettings({ surfaceContrast }),
    );

    new Setting(containerEl)
      .setName('Match box colors to charts')
      .setDesc(
        'Flowcharts and similar diagrams pick up the same color tone as pie charts and git graphs. Lines and text stay neutral so labels stay readable.',
      )
      .addToggle((toggle) => {
        toggle
          .setValue(settings.chartPaletteTintSurfaces)
          .onChange(async (value) => {
            await this.controller.updateSettings({
              chartPaletteTintSurfaces: value,
            });
          });
      });

    addSectionHeading(containerEl, 'Shapes');

    new Setting(containerEl)
      .setName('Rounded corners')
      .setDesc(
        'Softens sharp corners on flowchart nodes, class diagrams, sequence participants, and ER entity boxes. ER inner cells stay square.',
      )
      .addToggle((toggle) => {
        toggle.setValue(settings.nodeRadiusEnabled).onChange(async (value) => {
          await this.controller.updateSettings({ nodeRadiusEnabled: value });
          this.display();
        });
      });

    if (settings.nodeRadiusEnabled) {
      addSliderWithValue(
        new Setting(containerEl)
          .setName('Corner roundness')
          .setDesc(
            'How round the corners are. Higher values look more pill-shaped.',
          ),
        settings.nodeRadius,
        { min: NODE_RADIUS_MIN, max: NODE_RADIUS_MAX, step: NODE_RADIUS_STEP },
        (v) => `${v}px`,
        (nodeRadius) => this.controller.updateSettings({ nodeRadius }),
      );
    }

    addSectionHeading(containerEl, 'Chart & diagram colors');

    new Setting(containerEl)
      .setName('Multi-part chart style')
      .setDesc(
        'Applies to git graphs, pie charts, journey maps, and similar diagrams with several colored parts. Shades keeps one color family; Rainbow gives each part its own hue.',
      )
      .addDropdown((dropdown) => {
        dropdown
          .addOption('monotone', 'Shades (one color family)')
          .addOption('chromatic', 'Rainbow (different hues)')
          .setValue(settings.gitGraphLaneStyle)
          .onChange(async (value) => {
            await this.controller.updateSettings({
              gitGraphLaneStyle: normalizeGitGraphLaneStyle(value),
            });
          });
      });

    new Setting(containerEl)
      .setName('Choose your own base color')
      .setDesc(
        'When off, colors follow your note background. When on, you pick the color that sets the tone for charts and tinted diagram boxes.',
      )
      .addToggle((toggle) => {
        toggle
          .setValue(settings.chartPaletteUseCustomBaseColor)
          .onChange(async (value) => {
            await this.controller.updateSettings({
              chartPaletteUseCustomBaseColor: value,
            });
            this.display();
          });
      });

    if (settings.chartPaletteUseCustomBaseColor) {
      new Setting(containerEl)
        .setName('Base color')
        .setDesc(
          'Charts and tinted boxes build from this color—lighter and darker versions of the same hue.',
        )
        .addColorPicker((picker) => {
          picker
            .setValue(settings.chartPaletteBaseColor)
            .onChange(async (value) => {
              await this.controller.updateSettings({
                chartPaletteBaseColor: normalizeChartPaletteBaseColor(value),
              });
            });
        });
    }

    addSliderWithValue(
      new Setting(containerEl)
        .setName('Color separation between parts')
        .setDesc(
          'On charts with several sections (branches, slices, steps), how different each color looks from the next. Low = similar; high = easy to tell apart.',
        ),
      settings.gitGraphBranchDifferentiation,
      {
        min: GIT_GRAPH_BRANCH_DIFF_MIN,
        max: GIT_GRAPH_BRANCH_DIFF_MAX,
        step: GIT_GRAPH_BRANCH_DIFF_STEP,
      },
      (v) => `${v}%`,
      (gitGraphBranchDifferentiation) =>
        this.controller.updateSettings({ gitGraphBranchDifferentiation }),
    );

    addSliderWithValue(
      new Setting(containerEl)
        .setName('Separation strength')
        .setDesc(
          'Fine-tunes the slider above. 100% is the default. Lower blends colors together; higher pushes them further apart.',
        ),
      settings.gitGraphContrast,
      {
        min: GIT_GRAPH_CONTRAST_MIN,
        max: GIT_GRAPH_CONTRAST_MAX,
        step: GIT_GRAPH_CONTRAST_STEP,
      },
      (v) => `${v}%`,
      (gitGraphContrast) =>
        this.controller.updateSettings({ gitGraphContrast }),
    );

    addSectionHeading(containerEl, 'Connector labels');

    addSliderWithValue(
      new Setting(containerEl)
        .setName('Label padding')
        .setDesc(
          'Extra space around text on arrows between boxes—like margin inside the label background.',
        ),
      settings.edgeLabelPadding,
      {
        min: EDGE_LABEL_PADDING_MIN,
        max: EDGE_LABEL_PADDING_MAX,
        step: EDGE_LABEL_PADDING_STEP,
      },
      (v) => `${v}px`,
      (edgeLabelPadding) =>
        this.controller.updateSettings({ edgeLabelPadding }),
    );

    addSliderWithValue(
      new Setting(containerEl)
        .setName('Label corner roundness')
        .setDesc(
          'How rounded the small background behind text on connectors is.',
        ),
      settings.edgeLabelCornerRadius,
      {
        min: EDGE_LABEL_RADIUS_MIN,
        max: EDGE_LABEL_RADIUS_MAX,
        step: EDGE_LABEL_RADIUS_STEP,
      },
      (v) => `${v}px`,
      (edgeLabelCornerRadius) =>
        this.controller.updateSettings({ edgeLabelCornerRadius }),
    );

    addSectionHeading(containerEl, 'Viewing diagrams');

    new Setting(containerEl)
      .setName('Full-screen button')
      .setDesc(
        'Controls when the enlarge button appears on diagrams embedded in your notes.',
      )
      .addDropdown((dropdown) => {
        dropdown
          .addOption('on-hover', 'On hover or focus')
          .addOption('always', 'Always visible')
          .setValue(settings.expandButtonVisibility)
          .onChange(async (value) => {
            const expandButtonVisibility: ExpandButtonVisibility = (() => {
              switch (value) {
                case 'always':
                  return 'always';
                case 'on-hover':
                  return 'on-hover';
                default:
                  return DEFAULT_SETTINGS.expandButtonVisibility;
              }
            })();
            await this.controller.updateSettings({ expandButtonVisibility });
          });
      });

    new Setting(containerEl)
      .setName('Double-click to enlarge')
      .setDesc(
        'Double-click a diagram in your note to open a larger view—without using the button.',
      )
      .addToggle((toggle) => {
        toggle
          .setValue(settings.inlineDoubleClickOpensFullscreen)
          .onChange(async (value) => {
            await this.controller.updateSettings({
              inlineDoubleClickOpensFullscreen: value,
            });
          });
      });

    addCollapsibleSection(
      containerEl,
      'Troubleshooting & advanced',
      'Options for diagram syntax quirks and when you want Mermaid source colors to win over the theme.',
      false,
      (body) => {
        new Setting(body)
          .setName('Fix labels with parentheses')
          .setDesc(
            'Some flowchart labels with (parentheses) fail in Obsidian. Turn this on to auto-fix them so the diagram renders.',
          )
          .addToggle((toggle) => {
            toggle
              .setValue(settings.compatNormalizeFlowchartLabels)
              .onChange(async (value) => {
                await this.controller.updateSettings({
                  compatNormalizeFlowchartLabels: value,
                });
              });
          });

        new Setting(body)
          .setName('Multi-line labels')
          .setDesc(
            'Treats \\n in label text as a line break so you can stack text inside a box.',
          )
          .addToggle((toggle) => {
            toggle
              .setValue(settings.compatNormalizeEscapedNewlines)
              .onChange(async (value) => {
                await this.controller.updateSettings({
                  compatNormalizeEscapedNewlines: value,
                });
              });
          });

        new Setting(body)
          .setName('Use colors from diagram code')
          .setDesc(
            'When off (default), diagrams follow your Obsidian theme. When on, custom colors written in the Mermaid block are kept—even if they clash with the theme.',
          )
          .addToggle((toggle) => {
            toggle
              .setValue(!settings.neutralizeAuthorStyles)
              .onChange(async (value) => {
                await this.controller.updateSettings({
                  neutralizeAuthorStyles: !value,
                });
              });
          });
      },
    );

    new Setting(containerEl)
      .setName('Reset everything')
      .setDesc('Restore all options above to their original defaults.')
      .addButton((button) => {
        button
          .setButtonText('Reset')
          .setWarning()
          .onClick(async () => {
            await this.controller.resetSettingsToDefaults();
            this.display();
          });
      });
  }
}
