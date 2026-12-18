# Spec: Sunflower Digital Botanical Code Studio (V1)

Status: Approved Direction (Ready for Planning)
Companion Docs: [PRD.md](./PRD.md), [DESIGN.md](./DESIGN.md), [AGENTS.md](./AGENTS.md)

## 1. Objective

Build an interactive static web application using React, TypeScript, and Three.js that renders procedural 3D flowers composed of thousands of word/phrase instances animated smoothly in WebGL. Users can switch across 5 flower species, enter optional greeting text and custom petal words, view a 4-phase bloom choreography (`bud` -> `stem` -> `bloom` -> `quote`), share configurations via self-contained URLs, and export PNG snapshots, while staying fast and battery-friendly on mobile devices.

### Capability Map (V1 Modules)

| Module ID | Responsibility | Depends On |
|---|---|---|
| `core-math` | 3D vectors, quaternions/rotations, easing, `smoothstep`, `mix`, `GOLDEN_ANGLE`, device capability tiering | None |
| `flower-catalog` | Procedural 3D point/tangent/normal generators (`Sunflower`, `Rose`, `Lily`, `Tulip`, `Bouquet`), default tokens, code snippets | `core-math` |
| `webgl-engine` | Word Texture Atlas generator, `THREE.InstancedMesh` builder, custom GLSL vertex/fragment shaders, 4-phase timeline, damped camera & auto-tour, mobile LOD/DPR cap, resource disposal, PNG capture | `core-math`, `flower-catalog` |
| `share-state` | UTF-8 safe Base64URL serialization/deserialization of share payloads with schema validation and safe fallback | `flower-catalog` |
| `studio-ui` | React UI in English (`StudioPanel`, `ViewerOverlay`, `CanvasToolbar`, `PhaseBar`, `CodeTicker`, mobile tabbed drawer, error/empty/loading states) | `webgl-engine`, `share-state` |

Build order: `core-math` -> `flower-catalog` -> `webgl-engine` + `share-state` -> `studio-ui`.

## 2. Tech Stack

- **Build Tool & Dev Server:** Vite 6+
- **UI Framework:** React 19+ with TypeScript 5+ (strict mode)
- **3D Engine:** `three` (imperative Three.js managed in `src/engine/` outside React's render cycle; no `@react-three/fiber` or `drei` to minimize bundle weight and reconciliation overhead on mobile)
- **Styling:** CSS Modules + CSS Custom Properties (`src/styles/tokens.css`)
- **Testing:** Vitest + React Testing Library + jsdom (unit & UI integration tests), plus headless browser verification across `320px`, `768px`, `1024px`, and `1440px`
- **Lint & Typecheck:** ESLint + `tsc --noEmit`

## 3. Commands

```bash
# Start local development server
npm run dev

# Run TypeScript type checking
npm run typecheck

# Run ESLint
npm run lint

# Run unit and component tests
npm test

# Run tests with coverage report
npm run test:coverage

# Build production static bundle into dist/
npm run build

# Preview production bundle locally
npm run preview
```

## 4. Project Structure

```text
d:\Website\Sunflower\
├── AGENTS.md                   # Project agent rules & required skills routing
├── PRD.md                      # Product requirements (V1 scope & V2 backlog)
├── DESIGN.md                   # Visual direction, palette, typography, dials
├── SPEC.md                     # Technical specification & architecture
├── index.html                  # Entry HTML, viewport meta, Open Graph tags, favicon, fonts
├── public/
│   ├── favicon.svg             # Minimalist SVG Sunflower icon (#E5A93C on #0B0C0E)
│   └── og-preview.png          # Static neutral Open Graph preview card for chat links
├── vercel.json                 # Static SPA headers/caching configuration (if needed)
├── package.json                # Dependencies and npm scripts
├── tsconfig.json               # Strict TypeScript config
├── vite.config.ts              # Vite + Vitest config
├── src/
│   ├── main.tsx                # React root bootstrap
│   ├── App.tsx                 # Studio vs Viewer orchestration & URL state init
│   ├── styles/
│   │   ├── tokens.css          # Color, font, spacing, radius CSS variables
│   │   └── global.css          # Base reset, focus rings, reduced-motion rules
│   ├── core/
│   │   ├── math.ts             # clamp, smoothstep, mix, GOLDEN_ANGLE, easing
│   │   ├── device-tier.ts      # Mobile/desktop tiering, DPR cap, adaptive FPS guard
│   │   └── math.test.ts
│   ├── flowers/
│   │   ├── types.ts            # FlowerId, PaletteId, BotanicalPart, WordInstanceSpec, FlowerDefinition
│   │   ├── word-packs.ts       # WordPackId ('botanical' | 'multilingual-love' | 'warm-wishes' | 'custom')
│   │   ├── palettes.ts         # 2-3 curated botanical color palettes per flower species
│   │   ├── registry.ts         # Flower catalog lookup & metadata
│   │   ├── sunflower.ts        # Sunflower procedural geometry
│   │   ├── rose.ts             # Rose procedural geometry
│   │   ├── lily.ts             # Lily procedural geometry
│   │   ├── tulip.ts            # Tulip procedural geometry
│   │   ├── bouquet.ts          # Multi-flower Bouquet + paper wrap + butterfly
│   │   └── flowers.test.ts
│   ├── engine/
│   │   ├── word-atlas.ts       # Offscreen 2D Canvas -> WebGL Texture Atlas + UV lookup
│   │   ├── shaders.ts          # GPU vertex & fragment GLSL (particle convergence, sway, glow)
│   │   ├── camera-rig.ts       # Smooth damped orbit, zoom clamp, and 4-phase auto-tour
│   │   ├── flower-scene.ts     # Three.js Scene/Renderer lifecycle, InstancedMesh, dispose()
│   │   ├── snapshot.ts         # Clean PNG export compositing WebGL canvas + optional quote
│   │   ├── word-atlas.test.ts
│   │   └── camera-rig.test.ts
│   ├── state/
│   │   ├── share-url.ts        # Encode/decode SharePayloadV1 + validation & fallback
│   │   └── share-url.test.ts
│   └── components/
│       ├── FlowerCanvas.tsx    # Mounts FlowerScene onto <canvas>, handles resize & WebGL fallback
│       ├── StudioPanel.tsx     # Species, palette, word pack, font style, text inputs, share/export
│       ├── ViewerOverlay.tsx   # Phase 4 quote fade-in & "Create Your Own" button
│       ├── CanvasToolbar.tsx   # Play/Pause, Replay, Auto-Tour, Zoom +/-, Reset, Preview
│       ├── PhaseBar.tsx        # Interactive 4-phase progress indicator (bud/stem/bloom/quote)
│       ├── CodeTicker.tsx      # Optional progressive code strip (off by default)
│       ├── SnapshotModal.tsx   # In-app browser PNG preview modal ("Press and hold to save")
│       └── ErrorBanner.tsx     # Accessible error/fallback alerts (URL decode, WebGL, clipboard)
└── tasks/                      # Created after approval (plan.md & todo.md)
```

## 5. Architecture & Mobile Optimization Details

### 5.1 GPU-Instanced Word Atlas Rendering (`src/engine/word-atlas.ts`, `src/engine/shaders.ts`)
1. **Single Texture Atlas:** When a flower, word pack, petal typography style (`Poetic Serif` or `Code Mono`), or custom petal words change, `buildWordAtlas(words, fontStyle)` draws all unique phrases onto one offscreen `<canvas>` grid (power-of-two friendly, e.g., `1024x1024` or `2048x1024` depending on device tier) and uploads a single `THREE.CanvasTexture` with mipmaps enabled (`anisotropy` capped at `4`).
2. **Instanced Geometry:** All flower words (petals, center, stem, leaves, paper wrap, butterfly) are stored in **one `THREE.InstancedMesh`** (plus one lightweight `THREE.Points` object for subtle background dust specks).
   - Per-instance attributes (`InstancedBufferAttribute`):
     - `aStartPos (vec3)`: dispersed initial 3D cloud position for Phase 1 (`bud`) convergence.
     - `aTargetPos (vec3)`: sculpted 3D surface position on the petal/stem/leaf.
     - `aOrient (vec4)`: quaternion aligning each word quad tangent to the petal/leaf curvature.
     - `aUvRect (vec4)`: `(uOffset, vOffset, uScale, vScale)` pointing into the word texture atlas.
     - `aColor (vec3)`: base botanical RGB color.
     - `aMeta (vec4)`: `(partType, bloomDelay, swayWeight, scale)`.
3. **GPU-Driven Animation (Zero Per-Frame CPU Loops):**
   - The vertex shader computes particle convergence (`smoothstep`), petal unfurl interpolation, and gentle sinusoidal wind sway using uniforms `uTime`, `uPhaseProgress`, and `uReducedMotion`.
   - The fragment shader samples the word atlas, applies soft translucent edge feathering and emissive highlight without requiring an expensive multi-pass `UnrealBloomPass` post-processor.

### 5.2 Mobile Performance & Battery Safeguards (`src/core/device-tier.ts`)
- **Quality Tiers:**
  - `high` (Desktop / capable GPU): up to `14,000` word instances, `240` dust specks, `dpr = Math.min(window.devicePixelRatio, 2)`.
  - `medium` (Standard Mobile): up to `6,000` word instances (quad scale increased `1.35x` so blooms stay dense and lush), `80` dust specks, `dpr = Math.min(window.devicePixelRatio, 1.5)`.
  - `low` (Low-memory mobile or dynamic FPS fallback): up to `3,000` word instances (quad scale `1.65x`), `0` dust specks, `dpr = 1`.
- **Dynamic FPS Downgrade:** If rolling average frame time exceeds `42ms` (`< 24 FPS`) over 45 consecutive frames during active playback, the scene steps down one quality tier automatically.
- **Idle & Background Pause:**
  - `document.visibilitychange` pauses `requestAnimationFrame` immediately when the tab is backgrounded.
  - When animation is paused and damped camera velocity reaches zero, the render loop stops requesting frames until the user drags, resizes, or resumes playback.
- **Strict Memory Cleanup:** Switching flower species calls `.dispose()` on the previous `InstancedBufferGeometry`, `ShaderMaterial`, and `CanvasTexture` before allocating the next preset.

### 5.3 4-Phase Choreography & Camera Rig (`src/engine/camera-rig.ts`)
- **Phases (default ~16s total cycle, interactive replay or jumpable):**
  1. `bud` (0.00 - 0.25): Particles swarm inward to form the core/bud.
  2. `stem` (0.25 - 0.45): Stem and foliage assemble smoothly.
  3. `bloom` (0.45 - 0.85): Petals unfurl layer by layer; optional `Auto-Tour` camera glides from close petal fly-through to low stem angle and pulls back smoothly.
  4. `quote` (0.85 - 1.00): Camera settles centered on the full flower; gentle idle sway continues and the optional greeting quote fades in.
- **Manual Override:** Any pointer/touch drag or wheel/pinch gesture smoothly hands control to the user (`Auto-Tour` yields cleanly without snapping) using exponential damping (`lerp`).

### 5.4 URL Share State (`src/state/share-url.ts`)

```typescript
export type WordPackId = 'botanical' | 'multilingual-love' | 'warm-wishes' | 'custom';
export type PetalFontStyle = 'serif' | 'mono';

export interface SharePayloadV1 {
  v: 1;
  flower: FlowerId;
  palette?: string;      // curated palette id for the flower
  wordPack: WordPackId;
  petalFont: PetalFontStyle; // default 'serif'
  title?: string;        // max 60 chars
  message?: string;      // max 280 chars
  sender?: string;       // max 40 chars
  petalWords?: string[]; // max 5 words, max 24 chars each (used when wordPack === 'custom')
  showCode: boolean;     // default false
}
```

- Encoded into UTF-8 safe Base64URL under `?d=...`.
- Invalid/corrupt payloads return `{ ok: false, error: string, fallback: DEFAULT_STATE }` so the UI shows a non-blocking banner with a `Load Default Sunflower` action.
- All user strings render exclusively as React text children or `textContent` (zero `dangerouslySetInnerHTML`).

## 6. Code Style

```typescript
// Pure math and procedural helpers stay deterministic and framework-agnostic
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
```

- `kebab-case.ts` for core/engine/flower modules, `PascalCase.tsx` for React components.
- Keep components under ~200 lines; keep Three.js lifecycle strictly encapsulated inside `src/engine/flower-scene.ts`.

## 7. Testing Strategy

- **Unit Tests (Vitest):**
  - `math.test.ts` & `device-tier.test.ts`: math boundaries, DPR cap (`<= 1.5` on mobile), and tier selection.
  - `flowers.test.ts`: every species (`sunflower`, `rose`, `lily`, `tulip`, `bouquet`) generates valid finite positions, unit-length quaternions, valid RGB `[0..255]`, and respects instance budget caps.
  - `word-atlas.test.ts`: UV rectangle packing stays within `[0, 1]` bounds with no overlap and handles custom petal word overrides (including empty input fallback).
  - `camera-rig.test.ts`: damped orbit clamping, auto-tour yield on manual drag, and reset behavior.
  - `share-url.test.ts`: UTF-8 round-trip, max-length truncation, XSS payload neutrality, and malformed URL error recovery.
- **Browser & Responsive Verification:**
  - Verify live WebGL rendering, zero console errors, keyboard navigation (`Tab`, `Enter`, `Space`, `Escape`), `Play/Pause`, `prefers-reduced-motion`, PNG export, and layout integrity at `320px`, `768px`, `1024px`, and `1440px`.

## 8. Boundaries

- **Always:**
  - Follow [AGENTS.md](./AGENTS.md) skill routing before modifying UI, engine, or copy.
  - Run `npm run typecheck`, `npm run lint`, and `npm test` before marking tasks complete.
  - Dispose WebGL textures, geometries, and materials on unmount or flower switch.
- **Ask First:**
  - Adding third-party runtime dependencies beyond `react`, `react-dom`, and `three` (plus dev tools `vite`, `typescript`, `vitest`, `eslint`).
  - Adding any backend/database or analytics scripts.
- **Never:**
  - Use `@react-three/fiber` or multi-pass `UnrealBloomPass` post-processing without explicit approval.
  - Use `dangerouslySetInnerHTML`, `@ts-ignore`, or skip failing tests.
  - Add decorative emojis or em dashes (`U+2014`) in UI copy.

## 9. Success Criteria

1. `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` pass cleanly.
2. All 5 flower presets render fluid 4-phase GPU-instanced 3D word animations with smooth damped camera control and clean `dispose()` switching.
3. Mobile device tier limits instance counts and caps DPR (`<= 1.5`), pauses when hidden, and maintains responsive layout with zero horizontal overflow at `320px`–`1440px`.
4. Share links reconstruct flower choice, optional greeting text, custom petal words, and code ticker toggle accurately in Viewer Mode.
5. All UI text is natural English, WCAG 2.2 AA accessible, and passes `antislop` checks.

## 10. Out of Scope (Deferred to V2)

- Backend short-URL service, accounts, and public gallery.
- MP4/WebM video recording export.
- Light paper theme toggle.
- Background music or audio synthesis.
