export type RenderMode = 'letters' | 'hybrid' | 'petals';

export type PalettePreset = 'scarlet' | 'rubyGold' | 'velvetNoir' | 'blushRose';

export interface RoseStats {
  letterCount: number;
  petalCount: number;
  floatingPetalCount: number;
}

export interface PaletteConfig {
  id: PalettePreset;
  label: string;
  swatch: string;
  letterDeep: string;
  letterMid: string;
  letterBright: string;
  letterHighlight: string;
  letterGlow: string;
  petalDeep: string;
  petalBright: string;
  stemDeep: string;
  stemBright: string;
  bgInner: string;
  bgOuter: string;
}

export const PALETTE_PRESETS: Record<PalettePreset, PaletteConfig> = {
  scarlet: {
    id: 'scarlet',
    label: 'Scarlet',
    swatch: '#e11d48',
    letterDeep: '#7f061b',
    letterMid: '#e11d48',
    letterBright: '#ff3b5c',
    letterHighlight: '#ffd6de',
    letterGlow: '#ff5c7c',
    petalDeep: '#4f0412',
    petalBright: '#d91638',
    stemDeep: '#133a27',
    stemBright: '#34835b',
    bgInner: '#2b0612',
    bgOuter: '#050104',
  },
  rubyGold: {
    id: 'rubyGold',
    label: 'Ruby Gold',
    swatch: '#be123c',
    letterDeep: '#6b071c',
    letterMid: '#c81038',
    letterBright: '#ff2e55',
    letterHighlight: '#fde68a',
    letterGlow: '#f59e0b',
    petalDeep: '#450412',
    petalBright: '#b91135',
    stemDeep: '#163523',
    stemBright: '#3e7a4b',
    bgInner: '#26080c',
    bgOuter: '#050203',
  },
  velvetNoir: {
    id: 'velvetNoir',
    label: 'Velvet Noir',
    swatch: '#9f1239',
    letterDeep: '#420312',
    letterMid: '#a4133c',
    letterBright: '#ef233c',
    letterHighlight: '#ffe4e8',
    letterGlow: '#fb7185',
    petalDeep: '#24020a',
    petalBright: '#880d2d',
    stemDeep: '#0d281d',
    stemBright: '#29634a',
    bgInner: '#1b030c',
    bgOuter: '#030103',
  },
  blushRose: {
    id: 'blushRose',
    label: 'Blush Rose',
    swatch: '#fb7185',
    letterDeep: '#9d174d',
    letterMid: '#f43f5e',
    letterBright: '#ff758f',
    letterHighlight: '#ffffff',
    letterGlow: '#fda4af',
    petalDeep: '#70122e',
    petalBright: '#fb6f92',
    stemDeep: '#1b4332',
    stemBright: '#40916c',
    bgInner: '#300b19',
    bgOuter: '#070205',
  },
};
