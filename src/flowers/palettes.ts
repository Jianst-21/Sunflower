import type { FlowerId, FlowerPalette } from './types';

const PALETTE_CATALOG: Record<FlowerId, readonly FlowerPalette[]> = {
  sunflower: [
    {
      id: 'classic-gold',
      label: 'Classic Gold',
      center: [92, 52, 24],
      petalInner: [229, 148, 32],
      petalOuter: [255, 214, 78],
      stem: [74, 128, 66],
      leaf: [96, 154, 78],
    },
    {
      id: 'sunset-amber',
      label: 'Sunset Amber',
      center: [76, 34, 24],
      petalInner: [214, 84, 38],
      petalOuter: [252, 184, 72],
      stem: [68, 114, 64],
      leaf: [92, 140, 74],
    },
    {
      id: 'warm-ivory',
      label: 'Warm Ivory',
      center: [112, 74, 42],
      petalInner: [228, 198, 134],
      petalOuter: [250, 242, 218],
      stem: [82, 126, 78],
      leaf: [106, 150, 96],
    },
  ],
  rose: [
    {
      id: 'blush-rose',
      label: 'Blush Rose',
      center: [196, 78, 102],
      petalInner: [224, 108, 134],
      petalOuter: [250, 188, 202],
      stem: [64, 118, 72],
      leaf: [84, 144, 88],
    },
    {
      id: 'deep-crimson',
      label: 'Deep Crimson',
      center: [118, 18, 34],
      petalInner: [178, 28, 52],
      petalOuter: [232, 74, 92],
      stem: [56, 106, 62],
      leaf: [74, 130, 78],
    },
    {
      id: 'moonlight-white',
      label: 'Moonlight White',
      center: [222, 196, 152],
      petalInner: [234, 224, 210],
      petalOuter: [250, 248, 244],
      stem: [72, 116, 82],
      leaf: [94, 138, 98],
    },
  ],
  lily: [
    {
      id: 'soft-pearl',
      label: 'Soft Pearl',
      center: [224, 174, 68],
      petalInner: [236, 224, 208],
      petalOuter: [252, 248, 242],
      stem: [74, 128, 78],
      leaf: [94, 152, 92],
    },
    {
      id: 'stargazer-pink',
      label: 'Stargazer Pink',
      center: [216, 166, 62],
      petalInner: [212, 58, 118],
      petalOuter: [250, 196, 218],
      stem: [68, 122, 74],
      leaf: [88, 146, 88],
    },
    {
      id: 'golden-apricot',
      label: 'Golden Apricot',
      center: [188, 92, 42],
      petalInner: [234, 126, 66],
      petalOuter: [254, 212, 156],
      stem: [76, 124, 70],
      leaf: [98, 148, 86],
    },
  ],
  tulip: [
    {
      id: 'coral-spring',
      label: 'Coral Spring',
      center: [234, 192, 74],
      petalInner: [228, 88, 78],
      petalOuter: [252, 154, 124],
      stem: [74, 134, 78],
      leaf: [94, 158, 96],
    },
    {
      id: 'velvet-plum',
      label: 'Velvet Plum',
      center: [212, 174, 92],
      petalInner: [128, 44, 98],
      petalOuter: [206, 112, 168],
      stem: [66, 118, 78],
      leaf: [86, 142, 94],
    },
    {
      id: 'buttercream',
      label: 'Buttercream',
      center: [226, 168, 54],
      petalInner: [242, 206, 112],
      petalOuter: [252, 240, 198],
      stem: [78, 132, 76],
      leaf: [102, 156, 94],
    },
  ],
  bouquet: [
    {
      id: 'warm-garden',
      label: 'Warm Garden',
      center: [98, 58, 28],
      petalInner: [229, 152, 46],
      petalOuter: [254, 214, 108],
      stem: [72, 126, 70],
      leaf: [94, 152, 86],
      wrap: [214, 186, 146],
      butterfly: [112, 196, 244],
    },
    {
      id: 'rose-sky',
      label: 'Rose & Sky',
      center: [188, 74, 98],
      petalInner: [226, 114, 142],
      petalOuter: [250, 196, 212],
      stem: [68, 120, 76],
      leaf: [90, 146, 92],
      wrap: [228, 218, 202],
      butterfly: [136, 212, 250],
    },
  ],
};

export function getPalettesForFlower(flowerId: FlowerId): readonly FlowerPalette[] {
  return PALETTE_CATALOG[flowerId];
}

export function resolvePalette(flowerId: FlowerId, paletteId?: string): FlowerPalette {
  const palettes = PALETTE_CATALOG[flowerId];
  if (!paletteId) {
    return palettes[0];
  }
  return palettes.find((palette) => palette.id === paletteId) ?? palettes[0];
}
