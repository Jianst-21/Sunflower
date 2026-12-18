import {
  GOLDEN_ANGLE,
  clamp,
  mix,
  normalizeVec3,
  quatFromUnitVectors,
  smoothstep,
  type Vec3,
} from '../core/math';
import {
  createRng,
  cross,
  mixRgb,
  quatFromFrame,
  sampleCloudPos,
} from './geometry-helpers';
import type {
  FlowerDefinition,
  FlowerPalette,
  WordInstanceSpec,
} from './types';

interface BloomBasis {
  origin: Vec3;
  right: Vec3;
  up: Vec3;
  axis: Vec3;
  scale: number;
}

interface MiniBloomSpec {
  kind: 'sunflower' | 'rose' | 'lily';
  origin: Vec3;
  aim: Vec3;
  scale: number;
  innerColor: readonly [number, number, number];
  outerColor: readonly [number, number, number];
  centerColor: readonly [number, number, number];
}

function makeBasis(origin: Vec3, aim: Vec3, scale: number): BloomBasis {
  const axis = normalizeVec3(aim);
  const upHint: Vec3 = Math.abs(axis[1]) > 0.92 ? [0, 0, -1] : [0, 1, 0];
  const right = normalizeVec3(cross(upHint, axis));
  const up = normalizeVec3(cross(axis, right));
  return { origin, right, up, axis, scale };
}

function toWorld(basis: BloomBasis, lx: number, ly: number, lz: number): Vec3 {
  const s = basis.scale;
  return [
    basis.origin[0] + (lx * basis.right[0] + ly * basis.up[0] + lz * basis.axis[0]) * s,
    basis.origin[1] + (lx * basis.right[1] + ly * basis.up[1] + lz * basis.axis[1]) * s,
    basis.origin[2] + (lx * basis.right[2] + ly * basis.up[2] + lz * basis.axis[2]) * s,
  ];
}

function dirToWorld(basis: BloomBasis, lx: number, ly: number, lz: number): Vec3 {
  return normalizeVec3([
    lx * basis.right[0] + ly * basis.up[0] + lz * basis.axis[0],
    lx * basis.right[1] + ly * basis.up[1] + lz * basis.axis[1],
    lx * basis.right[2] + ly * basis.up[2] + lz * basis.axis[2],
  ]);
}

function allocateBouquetBudgets(
  budget: number,
): [number, number, number, number, number, number] {
  if (budget <= 0) {
    return [0, 0, 0, 0, 0, 0];
  }
  if (budget < 6) {
    return [
      budget >= 3 ? 1 : 0,
      1,
      budget >= 4 ? 1 : 0,
      budget >= 6 ? 1 : 0,
      budget >= 2 ? 1 : 0,
      budget >= 5 ? 1 : 0,
    ];
  }
  const c = Math.max(1, Math.floor(budget * 0.09));
  const s = Math.max(1, Math.floor(budget * 0.06));
  const l = Math.max(1, Math.floor(budget * 0.09));
  const w = Math.max(1, Math.floor(budget * 0.24));
  const b = Math.max(1, Math.floor(budget * 0.07));
  const p = Math.max(1, budget - c - s - l - w - b);
  return [c, p, s, l, w, b];
}

function emitMiniSunflower(
  instances: WordInstanceSpec[],
  spec: MiniBloomSpec,
  centerCount: number,
  petalCount: number,
  rng: () => number,
  nextToken: () => number,
): void {
  const basis = makeBasis(spec.origin, spec.aim, spec.scale);
  for (let i = 0; i < centerCount; i++) {
    const t = (i + 0.5) / centerCount;
    const r = 0.34 * Math.sqrt(t);
    const theta = i * GOLDEN_ANGLE;
    const domeZ = 0.1 * (1 - t * t);
    const normal = dirToWorld(basis, Math.cos(theta) * 0.32, Math.sin(theta) * 0.32, 1);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, r * Math.cos(theta), r * Math.sin(theta), domeZ),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(spec.centerColor, spec.innerColor, 0.28 * t, mix(0.88, 1.08, rng())),
      bloomDelay: mix(0.02, 0.22, t),
      swayWeight: mix(0.32, 0.48, t),
      scale: mix(0.56, 0.72, t),
      tokenIndexHint: nextToken(),
    });
  }

  const rays = 20;
  for (let i = 0; i < petalCount; i++) {
    const pIdx = i % rays;
    const ring = pIdx < 10 ? 0 : 1;
    const theta =
      (pIdx / 10) * Math.PI * 2 + (ring === 1 ? Math.PI / 10 : 0) + (rng() - 0.5) * 0.04;
    const v = clamp(rng(), 0.08, 0.99);
    const u = (rng() * 2 - 1) * Math.sin(Math.pow(v, 0.72) * Math.PI);
    const r = (ring === 0 ? 0.32 : 0.35) + v * (ring === 0 ? 0.52 : 0.62);
    const lat = u * 0.11;
    const lx = Math.cos(theta) * r - Math.sin(theta) * lat;
    const ly = Math.sin(theta) * r + Math.cos(theta) * lat;
    const lz = 0.06 * Math.sin(v * Math.PI) - 0.14 * v * v;
    const normal = dirToWorld(basis, Math.cos(theta) * 0.2, Math.sin(theta) * 0.2, 1);
    const tangent = dirToWorld(basis, Math.cos(theta), Math.sin(theta), -0.15);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, lx, ly, lz),
      orient: quatFromFrame(tangent, normal),
      part: 'petal',
      color: mixRgb(spec.innerColor, spec.outerColor, clamp(0.15 * ring + 0.8 * v, 0, 1), mix(0.9, 1.06, v)),
      bloomDelay: ring === 0 ? mix(0.42, 0.76, v) : mix(0.54, 0.94, v),
      swayWeight: mix(0.4, 0.94, v),
      scale: mix(0.62, 1.08, v),
      tokenIndexHint: nextToken(),
    });
  }
}

function emitMiniRose(
  instances: WordInstanceSpec[],
  spec: MiniBloomSpec,
  centerCount: number,
  petalCount: number,
  rng: () => number,
  nextToken: () => number,
): void {
  const basis = makeBasis(spec.origin, spec.aim, spec.scale);
  for (let i = 0; i < centerCount; i++) {
    const t = (i + 0.5) / centerCount;
    const phi = i * GOLDEN_ANGLE;
    const r = mix(0.03, 0.16, t);
    const lz = mix(0.18, 0.05, t) + 0.06 * Math.sin(t * Math.PI * 3);
    const normal = dirToWorld(basis, Math.cos(phi) * 0.45, Math.sin(phi) * 0.45, 0.85);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, r * Math.cos(phi), r * Math.sin(phi), lz),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(spec.centerColor, spec.innerColor, 0.42 * t, mix(0.86, 1.06, t)),
      bloomDelay: mix(0.02, 0.22, t),
      swayWeight: mix(0.3, 0.45, t),
      scale: mix(0.54, 0.68, t),
      tokenIndexHint: nextToken(),
    });
  }

  const totalPetals = 18;
  for (let i = 0; i < petalCount; i++) {
    const k = i % totalPetals;
    const p = k / (totalPetals - 1);
    const v = clamp(rng(), 0.08, 0.99);
    const u = rng() * 2 - 1;
    const phi = k * GOLDEN_ANGLE + u * mix(0.52, 0.72, p) * Math.sin(v * Math.PI * 0.85 + 0.2);
    const lean = mix(0.18, 1.05, p);
    const r = mix(0.12, 0.36, p) + v * mix(0.3, 0.54, p) * Math.sin(lean) + 0.08 * Math.sin(v * Math.PI);
    const lz = mix(0.02, -0.06, p) + v * mix(0.3, 0.46, p) * Math.cos(lean);
    const normal = dirToWorld(basis, Math.cos(phi), Math.sin(phi), 0.38);
    const tangent = dirToWorld(basis, -Math.sin(phi), Math.cos(phi), 0.1);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, r * Math.cos(phi), r * Math.sin(phi), lz),
      orient: quatFromFrame(tangent, normal),
      part: 'petal',
      color: mixRgb(spec.innerColor, spec.outerColor, clamp(0.6 * p + 0.4 * v, 0, 1), mix(0.88, 1.07, 0.5 * p + 0.5 * v)),
      bloomDelay: mix(0.42, 0.95, 0.6 * p + 0.4 * v),
      swayWeight: mix(0.34, 0.95, 0.4 * p + 0.6 * v),
      scale: mix(0.6, 1.12, 0.5 * p + 0.5 * v),
      tokenIndexHint: nextToken(),
    });
  }
}

function emitMiniLily(
  instances: WordInstanceSpec[],
  spec: MiniBloomSpec,
  centerCount: number,
  petalCount: number,
  rng: () => number,
  nextToken: () => number,
): void {
  const basis = makeBasis(spec.origin, spec.aim, spec.scale);
  for (let i = 0; i < centerCount; i++) {
    const s = i % 6;
    const v = clamp(rng(), 0.08, 0.99);
    const phi = s * (Math.PI / 3) + Math.PI / 6;
    const r = mix(0.03, 0.24, Math.pow(v, 0.85));
    const lz = mix(0.06, 0.54, v);
    const normal = dirToWorld(basis, Math.cos(phi), Math.sin(phi), 0.35);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, Math.cos(phi) * r, Math.sin(phi) * r, lz),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(spec.centerColor, spec.outerColor, 0.25 * smoothstep(0.75, 1, v), mix(0.88, 1.1, v)),
      bloomDelay: mix(0.03, 0.22, v),
      swayWeight: mix(0.32, 0.56, v),
      scale: mix(0.54, 0.72, v),
      tokenIndexHint: nextToken(),
    });
  }

  for (let i = 0; i < petalCount; i++) {
    const idx = i % 6;
    const whorl = idx < 3 ? 0 : 1;
    const baseAngle = whorl * (Math.PI / 3) + (idx % 3) * ((Math.PI * 2) / 3);
    const v = clamp(rng(), 0.05, 0.99);
    const widthShape = Math.sin(Math.pow(v, 0.72) * Math.PI);
    const u = (rng() * 2 - 1) * widthShape;
    const r = 0.07 + 0.86 * Math.pow(v, 1.02) * (whorl === 0 ? 0.94 : 1.05);
    const lat = u * 0.22;
    const lz = 0.52 * Math.sin(v * Math.PI * 0.58) - 0.28 * Math.pow(smoothstep(0.52, 1, v), 1.8);
    const lx = Math.cos(baseAngle) * r - Math.sin(baseAngle) * lat;
    const ly = Math.sin(baseAngle) * r + Math.cos(baseAngle) * lat;
    const normal = dirToWorld(basis, Math.cos(baseAngle) * 0.35, Math.sin(baseAngle) * 0.35, 0.92);
    const tangent = dirToWorld(basis, Math.cos(baseAngle), Math.sin(baseAngle), 0.15);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, lx, ly, lz),
      orient: quatFromFrame(tangent, normal),
      part: 'petal',
      color: mixRgb(spec.innerColor, spec.outerColor, clamp(0.14 * whorl + 0.82 * v, 0, 1), mix(0.9, 1.08, v)),
      bloomDelay: whorl === 0 ? mix(0.42, 0.76, v) : mix(0.54, 0.96, v),
      swayWeight: mix(0.38, 0.98, v),
      scale: mix(0.62, 1.12, v),
      tokenIndexHint: nextToken(),
    });
  }
}

function generateBouquetPoints(
  budget: number,
  palette: FlowerPalette,
): WordInstanceSpec[] {
  if (!Number.isFinite(budget) || budget <= 0) {
    return [];
  }

  const targetBudget = Math.floor(budget);
  const [centerBudget, petalBudget, stemBudget, leafBudget, wrapBudget, butterflyBudget] =
    allocateBouquetBudgets(targetBudget);
  const rng = createRng(0xb007e11a);
  const instances: WordInstanceSpec[] = [];
  let tokenIdx = 0;
  const nextToken = (): number => tokenIdx++;

  const wrapColor = palette.wrap ?? [214, 152, 168];
  const butterflyColor = palette.butterfly ?? [92, 178, 255];

  // Five blooms balanced across the upper dome: 2 sunflowers, 2 roses, 1 lily crown
  const blooms: readonly MiniBloomSpec[] = [
    {
      kind: 'sunflower',
      origin: [0.46, 0.72, 0.36],
      aim: [0.34, 0.76, 0.55],
      scale: 0.62,
      innerColor: palette.petalInner,
      outerColor: palette.petalOuter,
      centerColor: palette.center,
    },
    {
      kind: 'sunflower',
      origin: [-0.46, 0.88, -0.2],
      aim: [-0.34, 0.86, 0.38],
      scale: 0.54,
      innerColor: mixRgb(palette.petalInner, [238, 172, 48], 0.35),
      outerColor: mixRgb(palette.petalOuter, [255, 224, 112], 0.35),
      centerColor: palette.center,
    },
    {
      kind: 'rose',
      origin: [-0.42, 0.62, 0.42],
      aim: [-0.36, 0.74, 0.56],
      scale: 0.6,
      innerColor: mixRgb(palette.petalInner, [218, 86, 122], 0.55),
      outerColor: mixRgb(palette.petalOuter, [252, 192, 208], 0.55),
      centerColor: mixRgb(palette.center, [164, 42, 72], 0.55),
    },
    {
      kind: 'rose',
      origin: [0.44, 0.9, -0.22],
      aim: [0.36, 0.84, 0.4],
      scale: 0.54,
      innerColor: mixRgb(palette.petalInner, [224, 114, 134], 0.48),
      outerColor: mixRgb(palette.petalOuter, [252, 204, 214], 0.48),
      centerColor: mixRgb(palette.center, [176, 62, 86], 0.48),
    },
    {
      kind: 'lily',
      origin: [0.0, 1.08, 0.08],
      aim: [0.0, 0.94, 0.34],
      scale: 0.56,
      innerColor: mixRgb(palette.petalInner, [242, 224, 216], 0.55),
      outerColor: mixRgb(palette.petalOuter, [254, 248, 242], 0.68),
      centerColor: mixRgb(palette.center, [224, 168, 62], 0.52),
    },
  ];

  let remCenter = centerBudget;
  let remPetal = petalBudget;
  for (let i = 0; i < blooms.length; i++) {
    const cCount =
      i === blooms.length - 1
        ? remCenter
        : Math.min(remCenter, Math.floor(remCenter / (blooms.length - i)));
    const pCount =
      i === blooms.length - 1
        ? remPetal
        : Math.min(remPetal, Math.floor(remPetal / (blooms.length - i)));
    remCenter -= cCount;
    remPetal -= pCount;
    if (cCount <= 0 && pCount <= 0) {
      continue;
    }
    const spec = blooms[i];
    if (spec.kind === 'sunflower') {
      emitMiniSunflower(instances, spec, cCount, pCount, rng, nextToken);
    } else if (spec.kind === 'rose') {
      emitMiniRose(instances, spec, cCount, pCount, rng, nextToken);
    } else {
      emitMiniLily(instances, spec, cCount, pCount, rng, nextToken);
    }
  }

  // Bundled short stems peeking below the cinched waist of the wrapping paper
  for (let i = 0; i < stemBudget; i++) {
    const stemIdx = i % 5;
    const t = stemBudget === 1 ? 0 : (i / Math.max(1, stemBudget - 1));
    const basePhi = (stemIdx / 5) * Math.PI * 2 + 0.3;
    const spread = mix(0.2, 0.06, t);
    const y = mix(-2.34, -1.42, t);
    const x = Math.cos(basePhi) * spread;
    const z = Math.sin(basePhi) * spread;
    const normal = normalizeVec3([Math.cos(basePhi), 0.08, Math.sin(basePhi)]);
    const tangent: Vec3 = [-Math.sin(basePhi), 0.55, Math.cos(basePhi)];

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [x, y, z],
      orient: quatFromFrame(tangent, normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.leaf, 0.25 * t, mix(0.84, 1.04, rng())),
      bloomDelay: mix(0.22, 0.41, t),
      swayWeight: i === 0 ? 0 : smoothstep(0.0, 1.0, t) * 0.24,
      scale: mix(0.56, 0.72, t),
      tokenIndexHint: nextToken(),
    });
  }

  // Accent leaves tucked around the upper collar rim beneath the mini-blooms
  const leafAngles = [0.22, 1.48, 2.75, 4.02, 5.26];
  for (let i = 0; i < leafBudget; i++) {
    const li = i % leafAngles.length;
    const az = leafAngles[li] + (rng() - 0.5) * 0.14;
    const v = clamp(rng(), 0.08, 0.99);
    const u = (rng() * 2 - 1) * Math.sin(Math.pow(v, 0.65) * Math.PI);
    const r = 0.66 + v * 0.56;
    const lat = u * 0.19;
    const x = Math.cos(az) * r - Math.sin(az) * lat;
    const z = Math.sin(az) * r + Math.cos(az) * lat;
    const y = 0.24 + 0.34 * Math.sin(v * Math.PI * 0.7) - 0.16 * v * v;
    const normal = normalizeVec3([Math.cos(az) * 0.4, 0.85, Math.sin(az) * 0.4]);
    const tangent: Vec3 = [Math.cos(az), 0.2, Math.sin(az)];

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [x, y, z],
      orient: quatFromFrame(tangent, normal),
      part: 'leaf',
      color: mixRgb(palette.stem, palette.leaf, clamp(0.32 + 0.68 * v, 0, 1), mix(0.84, 1.08, v)),
      bloomDelay: mix(0.28, 0.46, v),
      swayWeight: mix(0.24, 0.76, v),
      scale: mix(0.62, 0.86, v),
      tokenIndexHint: nextToken(),
    });
  }

  // Pleated conical wrapping paper with cinched ribbon waist (y strictly in [-2.3, 0.3])
  for (let i = 0; i < wrapBudget; i++) {
    const v = wrapBudget === 1 ? 0.5 : clamp((i + 0.5) / wrapBudget + (rng() - 0.5) * 0.015, 0, 1);
    const phi = i * GOLDEN_ANGLE;
    const waistV = 0.32;
    const isRibbon = Math.abs(v - waistV) < 0.036;
    const lowerT = smoothstep(waistV, 0.0, v);
    const upperT = smoothstep(waistV, 1.0, v);
    const baseR = v < waistV ? mix(0.2, 0.46, lowerT) : mix(0.2, 0.98, Math.pow(upperT, 0.92));
    const pleat =
      (0.08 * Math.sin(phi * 9) + 0.042 * Math.cos(phi * 5)) *
      (0.35 + 0.65 * Math.abs(v - waistV) / 0.68);
    const r = baseR + pleat;
    const backLift = 0.1 * upperT * Math.max(0, -Math.sin(phi));
    const y = clamp(mix(-2.28, 0.18, v) + backLift, -2.3, 0.29);
    const normal = normalizeVec3([Math.cos(phi), -0.22, Math.sin(phi)]);
    const tangent: Vec3 = [-Math.sin(phi), 0.12, Math.cos(phi)];
    const color = isRibbon
      ? mixRgb(wrapColor, palette.petalInner, 0.42, 1.06)
      : mixRgb(wrapColor, [246, 232, 222], 0.28 * upperT + 0.16 * Math.sin(phi * 9), mix(0.84, 1.06, v));

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [Math.cos(phi) * r, y, Math.sin(phi) * r],
      orient: quatFromFrame(tangent, normal),
      part: 'wrap',
      color,
      bloomDelay: mix(0.24, 0.46, v),
      swayWeight: mix(0.02, 0.26, upperT),
      scale: isRibbon ? 0.72 : mix(0.68, 0.94, upperT),
      tokenIndexHint: nextToken(),
    });
  }

  // Hovering morpho butterfly positioned above the upper-left bouquet rim
  const bfBasis = makeBasis([-1.02, 1.24, 0.56], [0.22, 0.76, 0.61], 1.0);
  const bodyBudget = butterflyBudget <= 2 ? 0 : Math.max(1, Math.floor(butterflyBudget * 0.12));
  const wingBudget = Math.max(0, butterflyBudget - bodyBudget);

  for (let i = 0; i < bodyBudget; i++) {
    const t = bodyBudget === 1 ? 0.5 : i / (bodyBudget - 1);
    const ly = mix(-0.18, 0.18, t);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(bfBasis, 0, ly, 0),
      orient: quatFromUnitVectors([0, 0, 1], bfBasis.axis),
      part: 'butterfly',
      color: mixRgb(butterflyColor, [28, 42, 62], 0.65, 0.92),
      bloomDelay: mix(0.86, 0.95, t),
      swayWeight: 0.95,
      scale: 0.56,
      tokenIndexHint: nextToken(),
    });
  }

  const dihedral = 0.62;
  for (let i = 0; i < wingBudget; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const isFore = i % 4 < 2;
    const u = clamp(rng(), 0.08, 1.0);
    const angle = isFore ? mix(-0.15, 0.92, rng()) : mix(-1.02, -0.18, rng());
    const reach = (isFore ? 0.36 : 0.25) * Math.pow(Math.sin(clamp(u, 0.05, 0.98) * Math.PI * 0.82), 0.7) + 0.05;
    const lx = side * reach * Math.cos(angle) * Math.cos(dihedral);
    const ly = reach * Math.sin(angle) + (isFore ? 0.06 : -0.05);
    const lz = reach * Math.cos(angle) * Math.sin(dihedral);
    const edgeMix = clamp(u * 0.9, 0, 1);
    const wingColor =
      edgeMix > 0.84
        ? mixRgb(butterflyColor, [20, 38, 66], 0.68, 0.95)
        : mixRgb(butterflyColor, [212, 240, 255], 0.38 * (1 - edgeMix), mix(0.95, 1.12, 1 - edgeMix));
    const normal = dirToWorld(bfBasis, -side * Math.sin(dihedral), 0, Math.cos(dihedral));
    const tangent = dirToWorld(bfBasis, side * Math.cos(dihedral), 0.2, Math.sin(dihedral));

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(bfBasis, lx, ly, lz),
      orient: quatFromFrame(tangent, normal),
      part: 'butterfly',
      color: wingColor,
      bloomDelay: mix(0.86, 0.97, edgeMix),
      swayWeight: mix(0.93, 0.97, edgeMix),
      scale: mix(0.58, 0.76, isFore ? 0.7 : 0.4),
      tokenIndexHint: nextToken(),
    });
  }

  return instances.slice(0, targetBudget);
}

export const bouquetDefinition: FlowerDefinition = {
  id: 'bouquet',
  name: 'Bouquet',
  subtitle: 'Five wrapped blooms in pleated paper with a hovering butterfly',
  defaultTokens: {
    center: ['seed', 'bud', 'heart'],
    petal: ['rose', 'sunflower', 'lily', 'bloom', 'petal'],
    stem: ['stem', 'bouquet'],
    leaf: ['leaf', 'garden'],
    wrap: ['paper', 'ribbon', 'wrap'],
    butterfly: ['morpho', 'fly', 'wing'],
  },
  codeLines: [
    'const blooms = [',
    '  { kind: "sunflower", pos: [0.46, 0.72, 0.36], scale: 0.62 },',
    '  { kind: "sunflower", pos: [-0.46, 0.88, -0.2], scale: 0.54 },',
    '  { kind: "rose", pos: [-0.42, 0.62, 0.42], scale: 0.6 },',
    '  { kind: "rose", pos: [0.44, 0.9, -0.22], scale: 0.54 },',
    '  { kind: "lily", pos: [0, 1.08, 0.08], scale: 0.56 },',
    '];',
    'for (const bloom of blooms) emitMiniBloom(bloom);',
    'const r = waistR(v) + 0.08 * sin(phi * 9) + 0.042 * cos(phi * 5);',
    'emitPaperCone(r * cos(phi), mix(-2.28, 0.18, v), r * sin(phi));',
    'emitMorphoButterfly([-1.02, 1.24, 0.56], 0.62);',
  ],
  generatePoints: generateBouquetPoints,
};
