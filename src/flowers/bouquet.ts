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
  sampleSurfacePatch,
} from './geometry-helpers';
import type {
  FlowerDefinition,
  FlowerPalette,
  InstanceBloomStyle,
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
  const s = Math.max(1, Math.floor(budget * 0.12));
  const l = Math.max(1, Math.floor(budget * 0.08));
  const w = Math.max(1, Math.floor(budget * 0.22));
  const b = Math.max(1, Math.floor(budget * 0.06));
  const p = Math.max(1, budget - c - s - l - w - b);
  return [c, p, s, l, w, b];
}

function bloomKinematics(
  basis: BloomBasis,
  bloomStyle: InstanceBloomStyle,
): Pick<WordInstanceSpec, 'bloomPivot' | 'bloomAxis' | 'bloomScale' | 'bloomStyle'> {
  return {
    bloomPivot: basis.origin,
    bloomAxis: basis.axis,
    bloomScale: basis.scale,
    bloomStyle,
  };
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
  const kin = bloomKinematics(basis, 'radial');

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
      color: mixRgb(spec.centerColor, spec.innerColor, 0.28 * t, mix(0.9, 1.08, rng())),
      bloomDelay: mix(0.02, 0.22, t),
      swayWeight: mix(0.32, 0.48, t),
      scale: mix(0.78, 1.02, t),
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  const rays = 20;
  let remaining = petalCount;
  for (let pIdx = 0; pIdx < rays && remaining > 0; pIdx++) {
    const ring = pIdx < 10 ? 0 : 1;
    const count =
      pIdx === rays - 1
        ? remaining
        : Math.min(remaining, Math.max(1, Math.round(remaining / (rays - pIdx))));
    remaining -= count;
    const theta =
      ((pIdx % 10) / 10) * Math.PI * 2 +
      (ring === 1 ? Math.PI / 10 : 0) +
      (rng() - 0.5) * 0.04;
    const petalLen = ring === 0 ? 0.52 : 0.62;
    const baseR = ring === 0 ? 0.32 : 0.35;

    sampleSurfacePatch({
      count,
      aspect: 2.0,
      interiorRatio: 0.84,
      widthAtV: (v) => 0.36 + 0.86 * Math.sin(Math.pow(v, 0.72) * Math.PI),
      rng,
      emit: (u, v) => {
        const widthShape = Math.sin(Math.pow(clamp(v, 0.01, 0.99), 0.72) * Math.PI);
        const r = baseR + v * petalLen;
        const lat = u * 0.115 * widthShape;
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
          color: mixRgb(
            spec.innerColor,
            spec.outerColor,
            clamp(0.15 * ring + 0.8 * v, 0, 1),
            mix(0.92, 1.08, v),
          ),
          bloomDelay: ring === 0 ? mix(0.42, 0.76, v) : mix(0.54, 0.94, v),
          swayWeight: mix(0.4, 0.94, v),
          scale: mix(0.88, 1.38, v),
          tokenIndexHint: nextToken(),
          ...kin,
        });
      },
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
  const kin = bloomKinematics(basis, 'fold');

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
      color: mixRgb(spec.centerColor, spec.innerColor, 0.42 * t, mix(0.88, 1.08, t)),
      bloomDelay: mix(0.02, 0.22, t),
      swayWeight: mix(0.3, 0.45, t),
      scale: mix(0.76, 0.98, t),
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  const totalPetals = 18;
  let remaining = petalCount;
  for (let k = 0; k < totalPetals && remaining > 0; k++) {
    const p = k / (totalPetals - 1);
    const count =
      k === totalPetals - 1
        ? remaining
        : Math.min(
            remaining,
            Math.max(1, Math.round((remaining / (totalPetals - k)) * mix(0.82, 1.16, p))),
          );
    remaining -= count;
    const theta = k * GOLDEN_ANGLE;
    const lean = mix(0.18, 1.05, p);

    sampleSurfacePatch({
      count,
      aspect: 0.95,
      interiorRatio: 0.82,
      rimStyle: 'cup-lip',
      widthAtV: (v) => 0.45 + 0.75 * Math.sin(Math.pow(v, 0.6) * Math.PI * 0.9),
      rng,
      emit: (u, v) => {
        const phi =
          theta + u * mix(0.52, 0.72, p) * Math.sin(v * Math.PI * 0.85 + 0.2);
        const r =
          mix(0.12, 0.36, p) +
          v * mix(0.3, 0.54, p) * Math.sin(lean) +
          0.08 * Math.sin(v * Math.PI);
        const lz = mix(0.02, -0.06, p) + v * mix(0.3, 0.46, p) * Math.cos(lean);
        const normal = dirToWorld(basis, Math.cos(phi), Math.sin(phi), 0.38);
        const tangent = dirToWorld(basis, -Math.sin(phi), Math.cos(phi), 0.1);
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: toWorld(basis, r * Math.cos(phi), r * Math.sin(phi), lz),
          orient: quatFromFrame(tangent, normal),
          part: 'petal',
          color: mixRgb(
            spec.innerColor,
            spec.outerColor,
            clamp(0.6 * p + 0.4 * v, 0, 1),
            mix(0.9, 1.08, 0.5 * p + 0.5 * v),
          ),
          bloomDelay: mix(0.42, 0.95, 0.6 * p + 0.4 * v),
          swayWeight: mix(0.34, 0.95, 0.4 * p + 0.6 * v),
          scale: mix(0.86, 1.4, 0.5 * p + 0.5 * v),
          tokenIndexHint: nextToken(),
          ...kin,
        });
      },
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
  const kin = bloomKinematics(basis, 'enclosed');

  for (let i = 0; i < centerCount; i++) {
    const s = i % 6;
    const v = clamp(
      (Math.floor(i / 6) + 0.5) / Math.max(1, Math.ceil(centerCount / 6)),
      0.04,
      0.99,
    );
    const phi = s * (Math.PI / 3) + Math.PI / 6;
    const r = mix(0.03, 0.24, Math.pow(v, 0.85));
    const lz = mix(0.06, 0.54, v);
    const normal = dirToWorld(basis, Math.cos(phi), Math.sin(phi), 0.35);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, Math.cos(phi) * r, Math.sin(phi) * r, lz),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(
        spec.centerColor,
        spec.outerColor,
        0.25 * smoothstep(0.75, 1, v),
        mix(0.9, 1.1, v),
      ),
      bloomDelay: mix(0.03, 0.22, v),
      swayWeight: mix(0.32, 0.56, v),
      scale: mix(0.76, 0.98, v),
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  const totalTepals = 6;
  let remaining = petalCount;
  for (let idx = 0; idx < totalTepals && remaining > 0; idx++) {
    const whorl = idx < 3 ? 0 : 1;
    const count =
      idx === totalTepals - 1
        ? remaining
        : Math.min(remaining, Math.max(1, Math.round(remaining / (totalTepals - idx))));
    remaining -= count;
    const baseAngle = whorl * (Math.PI / 3) + (idx % 3) * ((Math.PI * 2) / 3);
    const flare = whorl === 0 ? 0.94 : 1.05;

    sampleSurfacePatch({
      count,
      aspect: 1.85,
      interiorRatio: 0.84,
      widthAtV: (v) => 0.36 + 0.88 * Math.sin(Math.pow(v, 0.72) * Math.PI),
      rng,
      emit: (u, v) => {
        const widthShape = Math.sin(Math.pow(clamp(v, 0.01, 0.99), 0.72) * Math.PI);
        const r = 0.07 + 0.86 * Math.pow(v, 1.02) * flare;
        const lat = u * 0.23 * widthShape;
        const lz =
          0.52 * Math.sin(v * Math.PI * 0.58) -
          0.28 * Math.pow(smoothstep(0.52, 1, v), 1.8);
        const lx = Math.cos(baseAngle) * r - Math.sin(baseAngle) * lat;
        const ly = Math.sin(baseAngle) * r + Math.cos(baseAngle) * lat;
        const normal = dirToWorld(
          basis,
          Math.cos(baseAngle) * 0.35,
          Math.sin(baseAngle) * 0.35,
          0.92,
        );
        const tangent = dirToWorld(basis, Math.cos(baseAngle), Math.sin(baseAngle), 0.15);
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: toWorld(basis, lx, ly, lz),
          orient: quatFromFrame(tangent, normal),
          part: 'petal',
          color: mixRgb(
            spec.innerColor,
            spec.outerColor,
            clamp(0.14 * whorl + 0.82 * v, 0, 1),
            mix(0.92, 1.08, v),
          ),
          bloomDelay: whorl === 0 ? mix(0.42, 0.76, v) : mix(0.54, 0.96, v),
          swayWeight: mix(0.38, 0.98, v),
          scale: mix(0.86, 1.38, v),
          tokenIndexHint: nextToken(),
          ...kin,
        });
      },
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

  // Five full botanical stems: bundled visibly below the wrap, cinched at waist, curving up to each bloom calyx
  const waistY = -1.3;
  for (let i = 0; i < stemBudget; i++) {
    const stemIdx = i % blooms.length;
    const bloom = blooms[stemIdx];
    const perStemIdx = Math.floor(i / blooms.length);
    const perStemTotal = Math.max(1, Math.ceil((stemBudget - stemIdx) / blooms.length));
    const t = perStemTotal === 1 ? 0 : perStemIdx / (perStemTotal - 1);

    const aimNorm = normalizeVec3(bloom.aim);
    const calyxAnchor: Vec3 = [
      bloom.origin[0] - aimNorm[0] * 0.09,
      bloom.origin[1] - aimNorm[1] * 0.09,
      bloom.origin[2] - aimNorm[2] * 0.09,
    ];
    const basePhi = Math.atan2(calyxAnchor[2], calyxAnchor[0]);
    const waistPos: Vec3 = [
      Math.cos(basePhi) * 0.055,
      waistY,
      Math.sin(basePhi) * 0.055,
    ];
    const cutBasePos: Vec3 = [
      Math.cos(basePhi + 0.35) * 0.145,
      -2.52,
      Math.sin(basePhi + 0.35) * 0.145,
    ];

    let cx: number;
    let cy: number;
    let cz: number;
    let stemDir: Vec3;
    if (t <= 0.44) {
      const sLow = t / 0.44;
      cx = mix(cutBasePos[0], waistPos[0], sLow);
      cy = mix(cutBasePos[1], waistPos[1], sLow);
      cz = mix(cutBasePos[2], waistPos[2], sLow);
      stemDir = normalizeVec3([
        waistPos[0] - cutBasePos[0],
        waistPos[1] - cutBasePos[1],
        waistPos[2] - cutBasePos[2],
      ]);
    } else {
      const sHigh = (t - 0.44) / 0.56;
      const easeOut = Math.pow(sHigh, 1.15);
      cx = mix(waistPos[0], calyxAnchor[0], easeOut);
      cy = mix(waistPos[1], calyxAnchor[1], sHigh);
      cz = mix(waistPos[2], calyxAnchor[2], easeOut);
      stemDir = normalizeVec3([
        calyxAnchor[0] - waistPos[0],
        calyxAnchor[1] - waistPos[1],
        calyxAnchor[2] - waistPos[2],
      ]);
    }

    const ringPhi = i * GOLDEN_ANGLE;
    const tubeRadius =
      mix(0.038, 0.03, t) + 0.045 * Math.pow(smoothstep(0.88, 1.0, t), 1.5);
    const nx = Math.cos(ringPhi);
    const nz = Math.sin(ringPhi);
    const normal = normalizeVec3([nx, 0.08, nz]);
    const tangent = normalizeVec3([
      stemDir[0] * 0.65 - nz * 0.35,
      stemDir[1] * 0.85,
      stemDir[2] * 0.65 + nx * 0.35,
    ]);
    const shade = mix(0.82, 1.06, 0.45 * t + 0.55 * rng());

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [cx + nx * tubeRadius, cy, cz + nz * tubeRadius],
      orient: quatFromFrame(tangent, normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.leaf, 0.28 * t, shade),
      bloomDelay: mix(0.22, 0.44, t),
      swayWeight: i === 0 ? 0 : smoothstep(0.0, 1.0, t) * 0.28,
      scale: mix(0.84, 1.08, t),
      tokenIndexHint: nextToken(),
    });
  }

  // Accent leaves tucked around the upper collar rim beneath the mini-blooms
  const leafAngles = [0.22, 1.48, 2.75, 4.02, 5.26];
  let remainingLeaves = leafBudget;
  for (let li = 0; li < leafAngles.length && remainingLeaves > 0; li++) {
    const count =
      li === leafAngles.length - 1
        ? remainingLeaves
        : Math.min(
            remainingLeaves,
            Math.max(1, Math.round(remainingLeaves / (leafAngles.length - li))),
          );
    remainingLeaves -= count;
    const az = leafAngles[li];

    sampleSurfacePatch({
      count,
      aspect: 1.5,
      interiorRatio: 0.84,
      widthAtV: (v) => 0.4 + 0.85 * Math.sin(Math.pow(v, 0.65) * Math.PI),
      rng,
      emit: (u, v) => {
        const widthShape = Math.sin(Math.pow(clamp(v, 0.01, 0.99), 0.65) * Math.PI);
        const r = 0.64 + v * 0.54;
        const lat = u * 0.2 * widthShape;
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
          color: mixRgb(
            palette.stem,
            palette.leaf,
            clamp(0.32 + 0.68 * v, 0, 1),
            mix(0.86, 1.08, v),
          ),
          bloomDelay: mix(0.28, 0.46, v),
          swayWeight: mix(0.24, 0.76, v),
          scale: mix(0.88, 1.2, v),
          tokenIndexHint: nextToken(),
        });
      },
    });
  }

  // Pleated conical wrapping paper with cinched ribbon waist (y strictly in [-1.88, 0.29])
  for (let i = 0; i < wrapBudget; i++) {
    const v = wrapBudget === 1 ? 0.5 : clamp((i + 0.5) / wrapBudget + (rng() - 0.5) * 0.01, 0, 1);
    const phi = i * GOLDEN_ANGLE;
    const waistV = 0.28;
    const isRibbon = Math.abs(v - waistV) < 0.045;
    const lowerT = smoothstep(waistV, 0.0, v);
    const upperT = smoothstep(waistV, 1.0, v);
    const baseR = v < waistV ? mix(0.17, 0.28, lowerT) : mix(0.17, 0.86, Math.pow(upperT, 0.92));
    const pleat =
      (0.068 * Math.sin(phi * 9) + 0.036 * Math.cos(phi * 5)) *
      (0.32 + 0.68 * Math.abs(v - waistV) / 0.72);
    const r = baseR + pleat;
    const backLift = 0.1 * upperT * Math.max(0, -Math.sin(phi));
    const y = clamp(mix(-1.86, 0.18, v) + backLift, -1.92, 0.29);
    const normal = normalizeVec3([Math.cos(phi), -0.22, Math.sin(phi)]);
    const tangent: Vec3 = [-Math.sin(phi), 0.12, Math.cos(phi)];
    const color = isRibbon
      ? mixRgb(wrapColor, palette.petalInner, 0.42, 1.1)
      : mixRgb(wrapColor, [248, 236, 226], 0.3 * upperT + 0.16 * Math.sin(phi * 9), mix(0.88, 1.1, v));

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [Math.cos(phi) * r, y, Math.sin(phi) * r],
      orient: quatFromFrame(tangent, normal),
      part: 'wrap',
      color,
      bloomDelay: mix(0.24, 0.46, v),
      swayWeight: mix(0.02, 0.26, upperT),
      scale: isRibbon ? 1.04 : mix(1.04, 1.44, upperT),
      tokenIndexHint: nextToken(),
    });
  }

  // Hovering morpho butterfly positioned above the upper-left bouquet rim
  const bfBasis = makeBasis([-1.02, 1.24, 0.56], [0.22, 0.76, 0.61], 1.0);
  const bfFrame = {
    bloomPivot: bfBasis.origin,
    bloomAxis: bfBasis.axis,
    bloomScale: bfBasis.scale,
  };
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
      color: mixRgb(butterflyColor, [28, 42, 62], 0.65, 0.94),
      bloomDelay: mix(0.86, 0.95, t),
      swayWeight: 0.95,
      scale: 0.78,
      tokenIndexHint: nextToken(),
      ...bfFrame,
    });
  }

  const dihedral = 0.62;
  const wingPanels = [
    { side: -1, isFore: true },
    { side: 1, isFore: true },
    { side: -1, isFore: false },
    { side: 1, isFore: false },
  ] as const;
  let remainingWings = wingBudget;
  for (let wi = 0; wi < wingPanels.length && remainingWings > 0; wi++) {
    const { side, isFore } = wingPanels[wi];
    const weight = isFore ? 1.25 : 0.75;
    const count =
      wi === wingPanels.length - 1
        ? remainingWings
        : Math.min(
            remainingWings,
            Math.max(1, Math.round((remainingWings / (wingPanels.length - wi)) * weight)),
          );
    remainingWings -= count;

    sampleSurfacePatch({
      count,
      aspect: 1.15,
      interiorRatio: 0.85,
      widthAtV: (v) => 0.4 + 0.8 * Math.sin(v * Math.PI * 0.9),
      rng,
      emit: (u, v) => {
        const angle = isFore
          ? mix(-0.14, 0.9, (u + 1) * 0.5)
          : mix(-1.0, -0.18, (u + 1) * 0.5);
        const reach =
          (isFore ? 0.38 : 0.27) *
            Math.pow(Math.sin(clamp(v, 0.05, 0.98) * Math.PI * 0.82), 0.7) +
          0.04;
        const lx = side * reach * Math.cos(angle) * Math.cos(dihedral);
        const ly = reach * Math.sin(angle) + (isFore ? 0.06 : -0.05);
        const lz = reach * Math.cos(angle) * Math.sin(dihedral);
        const edgeMix = clamp(v * 0.9, 0, 1);
        const wingColor =
          edgeMix > 0.84
            ? mixRgb(butterflyColor, [20, 38, 66], 0.68, 0.96)
            : mixRgb(
                butterflyColor,
                [212, 240, 255],
                0.38 * (1 - edgeMix),
                mix(0.96, 1.12, 1 - edgeMix),
              );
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
          scale: mix(0.86, 1.12, isFore ? 0.72 : 0.45),
          tokenIndexHint: nextToken(),
          ...bfFrame,
        });
      },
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
    'for (const bloom of blooms) emitBundledStem(bloom, -2.52, -1.3);',
    'const r = waistR(v) + 0.072 * sin(phi * 9) + 0.038 * cos(phi * 5);',
    'emitPaperCone(r * cos(phi), mix(-1.86, 0.18, v), r * sin(phi));',
    'emitMorphoButterfly([-1.02, 1.24, 0.56], 0.62);',
  ],
  generatePoints: generateBouquetPoints,
};
