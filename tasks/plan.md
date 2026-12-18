# Sunflower Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Also follow [AGENTS.md](../AGENTS.md) skill routing before every UI, engine, or test task.

**Goal:** Build an interactive static web application (`Sunflower`) in English that renders 5 procedural 3D word-mapped flowers in WebGL with smooth 4-phase choreography, optional greeting text, mobile GPU optimization, URL sharing, and PNG snapshot export.

**Architecture:** React 19 + TypeScript + Vite + CSS Modules manage Studio/Viewer UI state, URL serialization (`?d=...`), and accessibility, while an isolated imperative Three.js engine (`src/engine/`) renders each flower in 1 `InstancedMesh` draw call using a dynamic `CanvasTexture` word atlas and GPU vertex/fragment shaders. Mobile responsiveness and battery health are enforced through device tiering (`high`/`medium`/`low`), DPR capping (`<= 1.5` on mobile), `visibilitychange` loop pausing, and strict WebGL `.dispose()` cleanup.

**Tech Stack:** React 19+, TypeScript 5+ (strict), Vite 6+, Three.js (imperative), CSS Modules + CSS Custom Properties, Vitest + React Testing Library + jsdom, ESLint.

**Specs:** [PRD.md](../PRD.md), [DESIGN.md](../DESIGN.md), [SPEC.md](../SPEC.md), [AGENTS.md](../AGENTS.md)

## Global Constraints

- **UI Language & Copy:** All UI labels, buttons, empty/error states, and helper text must be in natural English (`antislop-copywriting`). Zero em dashes (`U+2014`), zero decorative emojis, zero AI buzzwords.
- **Visual Tokens & Dose Caps:** Dark canvas `#0B0C0E`, surface `#14161A`, border `#262A33`, text `#F4F1EA` / `#A6A299`, single accent `#E5A93C`, error `#E06C65`. Glassmorphism on at most 1-2 floating elements; zero CSS glow on buttons; `overflow-x: clip` on `html, body`.
- **Three.js Boundary:** Direct imperative Three.js inside `src/engine/` only. Do not install `@react-three/fiber`, `drei`, or `UnrealBloomPass`.
- **Mobile Optimization:** `InstancedMesh` + Texture Atlas (1 draw call), GPU-driven shader motion, DPR cap (`<= 1.5` on mobile, `<= 2` on desktop), dynamic FPS tier step-down (`> 42ms` over 45 frames), `visibilitychange` pause, and `.dispose()` on unmount/flower switch.
- **Security & Accessibility:** Render all user strings as React text nodes or `textContent` (no `dangerouslySetInnerHTML`). Native semantic controls, `>= 44px` tap targets on mobile, `:focus-visible` ring (`2px solid #E5A93C`), `Play/Pause` button, and `prefers-reduced-motion: reduce` support.

## Review Focus

- Corrupted or tampered `?d=` share URLs (truncated Base64, invalid JSON, unknown flower/pack IDs, or `<script>` payloads in `message`/`petalWords`): must recover safely with a non-blocking banner, `Load Default Sunflower` action, and strict text-node rendering.
- Empty or whitespace-only greeting fields and cleared custom petal words: must suppress the Viewer quote overlay completely and fall back to the flower's curated word pack without blank atlas cells.
- Mobile in-app WebViews (`WhatsApp` / `Instagram`) blocking `<a download>` or `navigator.clipboard.writeText`: must open `SnapshotModal` (`"Press and hold image to save"`) or reveal a selectable URL copy input without unhandled rejections.
- Rapid flower switching and transient `0x0` canvas dimensions during mobile layout shifts: must `.dispose()` old WebGL buffers cleanly and guard projection/DPR math against `NaN` or division by zero.
- `prefers-reduced-motion: reduce` and backgrounded browser tabs (`visibilitychange`): must jump to crisp full bloom without continuous sway and halt `requestAnimationFrame` when hidden or settled while paused.

---

## File Structure Overview

- Config & Public Assets: `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `public/favicon.svg`, `public/og-preview.png`, `vercel.json`
- Styles: `src/styles/tokens.css`, `src/styles/global.css`
- Core: `src/core/math.ts`, `src/core/device-tier.ts`
- Flowers: `src/flowers/types.ts`, `src/flowers/word-packs.ts`, `src/flowers/palettes.ts`, `src/flowers/sunflower.ts`, `src/flowers/rose.ts`, `src/flowers/tulip.ts`, `src/flowers/lily.ts`, `src/flowers/bouquet.ts`, `src/flowers/registry.ts`
- WebGL Engine: `src/engine/word-atlas.ts`, `src/engine/shaders.ts`, `src/engine/camera-rig.ts`, `src/engine/flower-scene.ts`, `src/engine/snapshot.ts`
- State: `src/state/share-url.ts`
- UI Components: `src/components/FlowerCanvas.tsx`, `src/components/CanvasToolbar.tsx`, `src/components/PhaseBar.tsx`, `src/components/CodeTicker.tsx`, `src/components/StudioPanel.tsx`, `src/components/ViewerOverlay.tsx`, `src/components/SnapshotModal.tsx`, `src/components/ErrorBanner.tsx`, `src/App.tsx`, `src/main.tsx`

---

### Task 1: Project Scaffolding, Design Tokens & Static Assets

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`
- Create: `public/favicon.svg`, `public/og-preview.png`, `vercel.json`
- Create: `src/styles/tokens.css`, `src/styles/global.css`, `src/main.tsx`, `src/App.tsx`

**Interfaces:**
- Produces: npm scripts (`dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `test:coverage`), CSS custom properties from `DESIGN.md`, and smoke-testable React mount.

- [ ] **Step 1: Initialize `package.json`, `tsconfig.json`, `vite.config.ts`, and `eslint.config.js`**
  - Pin runtime deps (`react`, `react-dom`, `three`) and dev deps (`@types/react`, `@types/react-dom`, `@types/three`, `@vitejs/plugin-react`, `typescript`, `vite`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `eslint`).
  - Configure strict TypeScript (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`) and Vitest (`environment: 'jsdom'`).
- [ ] **Step 2: Create `index.html`, `public/favicon.svg`, `public/og-preview.png` (`1200x630`), and `vercel.json`**
  - Include `<html lang="en">`, accessible `<title>Sunflower | Digital Botanical Code Studio</title>`, viewport meta without `user-scalable=no`, Google Fonts links (`Fraunces`, `Plus Jakarta Sans`, `IBM Plex Mono`), neutral Open Graph tags pointing to `/og-preview.png`, and minimalist `#E5A93C` on `#0B0C0E` geometric Sunflower SVG favicon.
- [ ] **Step 3: Create `src/styles/tokens.css`, `src/styles/global.css`, and minimal `src/App.tsx` + `src/main.tsx`**
  - Implement exact hex tokens from `DESIGN.md`, `overflow-x: clip` on `html, body`, `cursor: pointer` on enabled interactive elements, `:focus-visible` indicator (`2px solid var(--accent-sunflower)`), and `@media (prefers-reduced-motion: reduce)` base rules.
- [ ] **Step 4: Install dependencies and verify baseline toolchain**
  - Run: `npm install; npm run typecheck; npm run lint; npm run build`
  - Expected: Clean install, 0 TypeScript errors, 0 ESLint errors, `dist/` produced.

---

### Task 2: Core Math & Mobile Device Tiering

**Files:**
- Create: `src/core/math.ts`, `src/core/device-tier.ts`
- Test: `src/core/math.test.ts`, `src/core/device-tier.test.ts`

**Interfaces:**
- Produces:
  - `GOLDEN_ANGLE: number`, `clamp(value, min, max): number`, `smoothstep(edge0, edge1, x): number`, `mix(a, b, t): number`, `lerp(a, b, t): number`, `easeOutCubic(t): number`
  - `type Vec3 = readonly [number, number, number]`, `type Quat = readonly [number, number, number, number]`
  - `quatFromUnitVectors(from: Vec3, to: Vec3): Quat`
  - `type QualityTier = 'high' | 'medium' | 'low'`
  - `interface TierConfig { tier: QualityTier; maxInstances: number; dustCount: number; dprCap: number; quadScale: number; atlasSize: number }`
  - `detectDeviceTier(hints?: { width?: number; dpr?: number; memoryGb?: number; cores?: number }): TierConfig`
  - `stepDownTier(current: QualityTier, rawDpr?: number): TierConfig | null`

- [ ] **Step 1: Write failing tests in `src/core/math.test.ts` and `src/core/device-tier.test.ts`**
  - Test `clamp`, `smoothstep` (including equal edges guard returning `0` instead of `NaN`), `quatFromUnitVectors` (orthogonal, parallel, and anti-parallel unit vectors produce unit quaternions).
  - Test `detectDeviceTier`: mobile viewport (`375px`, `dpr: 3`) caps `dprCap <= 1.5` and picks `medium` (`maxInstances: 6000`); low-memory (`2GB`) picks `low` (`maxInstances: 3000`, `dprCap: 1`); desktop (`1440px`) picks `high` (`maxInstances: 14000`, `dprCap <= 2`).
  - Test `stepDownTier`: `'high' -> 'medium' -> 'low' -> null`.
- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/core/`
  - Expected: FAIL with module not found.
- [ ] **Step 3: Implement `src/core/math.ts` and `src/core/device-tier.ts`**
- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run src/core/`
  - Expected: PASS (all assertions green).

---

### Task 3: Flower Types, Word Packs & Curated Color Palettes

**Files:**
- Create: `src/flowers/types.ts`, `src/flowers/word-packs.ts`, `src/flowers/palettes.ts`
- Test: `src/flowers/word-packs.test.ts`

**Interfaces:**
- Consumes: `Vec3`, `Quat` from `src/core/math.ts`
- Produces:
  - `type FlowerId = 'sunflower' | 'rose' | 'lily' | 'tulip' | 'bouquet'`
  - `type BotanicalPart = 'center' | 'petal' | 'stem' | 'leaf' | 'wrap' | 'butterfly'`
  - `type WordPackId = 'botanical' | 'multilingual-love' | 'warm-wishes' | 'custom'`
  - `type PetalFontStyle = 'serif' | 'mono'`
  - `interface WordInstanceSpec { startPos: Vec3; targetPos: Vec3; orient: Quat; part: BotanicalPart; color: readonly [number, number, number]; bloomDelay: number; swayWeight: number; scale: number; tokenIndexHint: number }`
  - `interface FlowerPalette { id: string; label: string; center: Vec3; petalInner: Vec3; petalOuter: Vec3; stem: Vec3; leaf: Vec3; wrap?: Vec3; butterfly?: Vec3 }`
  - `interface FlowerDefinition { id: FlowerId; name: string; subtitle: string; defaultTokens: Record<BotanicalPart, string[]>; codeLines: string[]; generatePoints: (budget: number, palette: FlowerPalette) => WordInstanceSpec[] }`
  - `sanitizeCustomWords(words?: string[]): string[]` (max 5 words, trimmed, non-empty, max 24 chars each)
  - `resolvePartWords(flower: FlowerDefinition, part: BotanicalPart, pack: WordPackId, customWords?: string[]): string[]`
  - `getPalettesForFlower(flowerId: FlowerId): FlowerPalette[]`, `resolvePalette(flowerId: FlowerId, paletteId?: string): FlowerPalette`

- [ ] **Step 1: Write failing tests in `src/flowers/word-packs.test.ts`**
  - Verify `multilingual-love` has >= 30 distinct non-empty phrases, `warm-wishes` has >= 10 phrases.
  - Verify `resolvePartWords` uses custom words for `'petal'` when `pack === 'custom'`, and falls back to `flower.defaultTokens.petal` when `customWords` is empty or whitespace-only.
  - Verify `sanitizeCustomWords` caps at 5 items and 24 chars.
  - Verify every `FlowerId` has 2-3 palettes and `resolvePalette` falls back cleanly to the first palette when given an unknown ID.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/flowers/word-packs.test.ts`
- [ ] **Step 3: Implement `src/flowers/types.ts`, `src/flowers/word-packs.ts`, and `src/flowers/palettes.ts`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/flowers/word-packs.test.ts`

---

### Task 4A: Procedural Flower Geometries (Sunflower, Rose, Tulip)

**Files:**
- Create: `src/flowers/sunflower.ts`, `src/flowers/rose.ts`, `src/flowers/tulip.ts`
- Test: `src/flowers/flowers-part1.test.ts`

**Interfaces:**
- Consumes: `GOLDEN_ANGLE`, `mix`, `smoothstep`, `quatFromUnitVectors` (`src/core/math.ts`); `FlowerDefinition`, `FlowerPalette`, `WordInstanceSpec` (`src/flowers/types.ts`)
- Produces: `sunflowerDefinition`, `roseDefinition`, `tulipDefinition`

- [ ] **Step 1: Write failing geometry tests in `src/flowers/flowers-part1.test.ts`**
  - For each of `sunflower`, `rose`, `tulip` with budgets `3000`, `6000`, `14000`:
    - Assert generated count is `> 0` and `<= budget`.
    - Assert all coordinates (`startPos`, `targetPos`) are finite, quaternions are unit length (`+-0.01`), `bloomDelay` is in `[0, 1]`, and RGB channels are in `[0, 255]`.
    - Assert `sunflower` contains `'center'`, `'petal'`, `'stem'`, `'leaf'` parts.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/flowers/flowers-part1.test.ts`
- [ ] **Step 3: Implement procedural 3D surface generators in `sunflower.ts`, `rose.ts`, and `tulip.ts`**
  - `sunflower`: Fibonacci golden-angle seed spiral core + multi-ring ray petals curving outward + tapered stem + broad leaves.
  - `rose`: phyllotaxis spiral cup-shaped petals opening gradually from inner bud to outer curled petals + stem + leaves.
  - `tulip`: 6 overlapping cupped petals forming a clean goblet silhouette + upright stem + sheathing leaves.
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/flowers/flowers-part1.test.ts`

---

### Task 4B: Procedural Flower Geometries (Lily, Bouquet) & Catalog Registry

**Files:**
- Create: `src/flowers/lily.ts`, `src/flowers/bouquet.ts`, `src/flowers/registry.ts`
- Test: `src/flowers/flowers.test.ts`

**Interfaces:**
- Consumes: `sunflowerDefinition`, `roseDefinition`, `tulipDefinition`, `resolvePalette`
- Produces: `lilyDefinition`, `bouquetDefinition`, `FLOWER_REGISTRY`, `getFlowerDefinition(id: string): FlowerDefinition`, `LIST_FLOWERS: readonly FlowerDefinition[]`

- [ ] **Step 1: Write failing tests in `src/flowers/flowers.test.ts`**
  - Verify all 5 flowers in `FLOWER_REGISTRY` satisfy finite geometry, unit quaternion, RGB `[0..255]`, and `<= budget` invariants.
  - Verify `bouquet` includes `'wrap'` and `'butterfly'` parts in addition to flowers.
  - Verify `getFlowerDefinition('unknown')` falls back to `sunflowerDefinition`.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/flowers/flowers.test.ts`
- [ ] **Step 3: Implement `lily.ts`, `bouquet.ts`, and `registry.ts`**
  - `lily`: 6 elongated recurved tepals + central stamen filaments + slender lance leaves.
  - `bouquet`: arranged cluster of sunflower + rose blooms inside conical pleated wrapping paper (`'wrap'`) and a sculpted hovering butterfly (`'butterfly'`).
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/flowers/flowers.test.ts`

### Checkpoint 1: Core & Botanical Catalog
- [ ] Run: `npm run typecheck; npm run lint; npm test`
- [ ] Confirm all math, tiering, word pack, palette, and 5 flower geometry tests pass.

---

### Task 5: Word Texture Atlas & GLSL Shaders

**Files:**
- Create: `src/engine/word-atlas.ts`, `src/engine/shaders.ts`
- Test: `src/engine/word-atlas.test.ts`

**Interfaces:**
- Consumes: `PetalFontStyle` (`src/flowers/types.ts`)
- Produces:
  - `interface UvRect { u: number; v: number; w: number; h: number }`
  - `interface WordAtlasData { canvas: HTMLCanvasElement; rects: Map<string, UvRect>; size: number; dispose: () => void }`
  - `buildWordAtlas(words: string[], fontStyle: PetalFontStyle, atlasSize?: number): WordAtlasData`
  - `createBotanicalShaderMaterial(texture: THREE.Texture, reducedMotion: boolean): THREE.ShaderMaterial`

- [ ] **Step 1: Write failing tests in `src/engine/word-atlas.test.ts`**
  - Mock minimal 2D canvas context in jsdom and assert:
    - All UV rects lie strictly inside `[0, 1]` with positive width/height and no overlapping slots.
    - Handles duplicate input words cleanly and handles empty list by packing at least 1 fallback token (`"bloom"`).
    - Font family switches between serif (`Fraunces, Georgia, serif`) and monospace (`"IBM Plex Mono", monospace`).
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/engine/word-atlas.test.ts`
- [ ] **Step 3: Implement `src/engine/word-atlas.ts` and `src/engine/shaders.ts`**
  - Vertex shader: interpolates `aStartPos -> aTargetPos` across `uPhaseProgress` (`bud` 0.0-0.25, `stem` 0.25-0.45, `bloom` 0.45-0.85), applies `aOrient` quaternion rotation to quad vertices, adds sinusoidal sway scaled by `swayWeight` and `(1.0 - uReducedMotion)`.
  - Fragment shader: samples atlas alpha, tints by `aColor` with soft luminous core highlight and edge feathering (no multi-pass post-processing).
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/engine/word-atlas.test.ts`

---

### Task 6: Damped Camera Rig & 4-Phase Auto-Tour

**Files:**
- Create: `src/engine/camera-rig.ts`
- Test: `src/engine/camera-rig.test.ts`

**Interfaces:**
- Consumes: `clamp`, `lerp`, `smoothstep` (`src/core/math.ts`)
- Produces:
  - `type AnimationPhase = 'bud' | 'stem' | 'bloom' | 'quote'`
  - `getPhaseFromProgress(progress: number): AnimationPhase`
  - `class CameraRig` with `orbitBy(dyaw, dpitch)`, `zoomBy(delta)`, `setAutoTour(enabled)`, `reset()`, `update(dt, progress, camera)`, `isSettled(): boolean`, `getState()`

- [ ] **Step 1: Write failing tests in `src/engine/camera-rig.test.ts`**
  - Test `getPhaseFromProgress`: `0.1 -> 'bud'`, `0.3 -> 'stem'`, `0.6 -> 'bloom'`, `0.9 -> 'quote'`.
  - Test pitch and distance clamping so camera cannot invert upside-down or clip inside flower.
  - Test `orbitBy` / `zoomBy` disables `autoTour` immediately so manual user drag takes priority without snapping back.
  - Test `isSettled()` returns `true` after sufficient `update()` ticks with no input.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/engine/camera-rig.test.ts`
- [ ] **Step 3: Implement `src/engine/camera-rig.ts`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/engine/camera-rig.test.ts`

---

### Task 7: Three.js FlowerScene Lifecycle & PNG Snapshot Export

**Files:**
- Create: `src/engine/flower-scene.ts`, `src/engine/snapshot.ts`
- Test: `src/engine/flower-scene.test.ts`, `src/engine/snapshot.test.ts`

**Interfaces:**
- Consumes: `detectDeviceTier`, `stepDownTier` (`src/core/device-tier.ts`), `FlowerDefinition`, `FlowerPalette`, `WordPackId`, `PetalFontStyle`, `buildWordAtlas`, `createBotanicalShaderMaterial`, `CameraRig`
- Produces:
  - `interface SceneConfig { flowerId: FlowerId; paletteId?: string; wordPack: WordPackId; customWords?: string[]; petalFont: PetalFontStyle; reducedMotion: boolean }`
  - `class FlowerScene` with `updateConfig(config)`, `setPlaying(playing)`, `replay()`, `seekPhase(phase)`, `setAutoTour(enabled)`, `zoomIn()`, `zoomOut()`, `resetView()`, `captureCanvasDataUrl()`, `dispose()`, and callbacks `onPhaseChange`, `onTierChange`, `onContextError`
  - `interface SnapshotQuote { title?: string; message?: string; sender?: string }`
  - `exportFlowerSnapshot(canvasDataUrl: string, quote: SnapshotQuote): Promise<{ dataUrl: string; downloadTriggered: boolean }>`

- [ ] **Step 1: Write failing tests in `src/engine/flower-scene.test.ts` and `src/engine/snapshot.test.ts`**
  - Test `exportFlowerSnapshot` draws image onto offscreen export canvas, appends quote lines only when non-empty, and detects blocked `<a download>` (e.g., iOS/in-app WebView simulation returning `downloadTriggered: false` with valid `dataUrl`).
  - Test `FlowerScene` reduced-motion mode sets progress directly to `1.0`, pauses loop when `document.hidden` is `true`, and calls `.dispose()` on geometry, material, and texture when switching flowers or unmounting.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/engine/flower-scene.test.ts src/engine/snapshot.test.ts`
- [ ] **Step 3: Implement `src/engine/flower-scene.ts` and `src/engine/snapshot.ts`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/engine/flower-scene.test.ts src/engine/snapshot.test.ts`

### Checkpoint 2: WebGL Engine & Mobile Optimization
- [ ] Run: `npm run typecheck; npm run lint; npm test; npm run build`
- [ ] Confirm WebGL engine modules compile cleanly, dispose resources, and pass unit tests.

---

### Task 8: URL Share State Serialization & Validation

**Files:**
- Create: `src/state/share-url.ts`
- Test: `src/state/share-url.test.ts`

**Interfaces:**
- Consumes: `FlowerId`, `WordPackId`, `PetalFontStyle`, `FLOWER_REGISTRY`, `sanitizeCustomWords`, `resolvePalette`
- Produces:
  - `interface SharePayloadV1 { v: 1; flower: FlowerId; palette?: string; wordPack: WordPackId; petalFont: PetalFontStyle; title?: string; message?: string; sender?: string; petalWords?: string[]; showCode: boolean }`
  - `DEFAULT_SHARE_STATE: SharePayloadV1` (`flower: 'sunflower'`, `wordPack: 'botanical'`, `petalFont: 'serif'`, `showCode: false`)
  - `encodeSharePayload(state: SharePayloadV1): string`
  - `buildShareUrl(baseUrl: string, state: SharePayloadV1): string`
  - `decodeShareUrl(search: string): { mode: 'studio' | 'viewer'; ok: boolean; error?: string; state: SharePayloadV1 }`

- [ ] **Step 1: Write failing tests in `src/state/share-url.test.ts`**
  - Test empty `?` search returns `{ mode: 'studio', ok: true, state: DEFAULT_SHARE_STATE }` (`showCode: false`, `petalFont: 'serif'`).
  - Test full UTF-8 round-trip (accented/international characters, quote text, custom words, `showCode: true`).
  - Test truncation limits (`title <= 60`, `message <= 280`, `sender <= 40`, `petalWords <= 5 x 24`).
  - Test corrupted `?d=%%%bad%%%` or invalid JSON returns `{ mode: 'studio', ok: false, error: <non-empty>, state: DEFAULT_SHARE_STATE }`.
  - Test XSS strings (`<img src=x onerror=alert(1)>`) remain plain untouched strings in `state` (never stripped corruptively unless over length, rendered safely via React text nodes).
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/state/share-url.test.ts`
- [ ] **Step 3: Implement `src/state/share-url.ts`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/state/share-url.test.ts`

---

### Task 9: Canvas Stage, Toolbar, Phase Bar & Code Ticker Components

**Files:**
- Create: `src/components/FlowerCanvas.tsx`, `src/components/CanvasToolbar.tsx`, `src/components/PhaseBar.tsx`, `src/components/CodeTicker.tsx`
- Create: `src/components/CanvasStage.module.css`
- Test: `src/components/CanvasControls.test.tsx`

**Interfaces:**
- Consumes: `FlowerScene`, `AnimationPhase`, `SceneConfig`
- Produces:
  - `FlowerCanvas`: mounts WebGL canvas, handles ResizeObserver + pointer/touch drag + wheel/pinch zoom, exposes imperative handle for snapshot/playback.
  - `CanvasToolbar`: `Play/Pause`, `Replay`, `Auto-Tour`, `Zoom in`, `Zoom out`, `Reset view`, `Preview Recipient` (`<button>` with `aria-label`, `aria-pressed`).
  - `PhaseBar`: 4 clickable phase steps (`bud`, `stem`, `bloom`, `quote`) + elapsed timer.
  - `CodeTicker`: renders `codeLines` progressively only when `showCode` is `true` (default `false`).

- [ ] **Step 1: Write failing tests in `src/components/CanvasControls.test.tsx`**
  - Verify `CanvasToolbar` renders native buttons with accessible names, toggles `aria-pressed` on `Play/Pause` and `Auto-Tour`, and meets keyboard activation.
  - Verify `PhaseBar` allows jumping to `'bud'`, `'stem'`, `'bloom'`, `'quote'`.
  - Verify `CodeTicker` renders nothing when `visible={false}` and renders progressive code lines when `visible={true}`.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/components/CanvasControls.test.tsx`
- [ ] **Step 3: Implement components and `CanvasStage.module.css`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/components/CanvasControls.test.tsx`

---

### Task 10: Studio Panel, Viewer Overlay, Snapshot Modal & App Integration

**Files:**
- Create: `src/components/StudioPanel.tsx`, `src/components/ViewerOverlay.tsx`, `src/components/SnapshotModal.tsx`, `src/components/ErrorBanner.tsx`
- Create: `src/components/StudioPanel.module.css`, `src/App.module.css`
- Modify: `src/App.tsx`
- Test: `src/App.test.tsx`

**Interfaces:**
- Consumes: `FLOWER_REGISTRY`, `getPalettesForFlower`, `encodeSharePayload`, `buildShareUrl`, `decodeShareUrl`, `exportFlowerSnapshot`, Task 9 stage components
- Produces: Complete Studio Mode (desktop split + mobile 3-tab drawer `Flower`, `Text`, `Share`) and Viewer Mode (Phase 4 quote reveal, `Create Your Own`, `SnapshotModal` fallback, `ErrorBanner`).

- [ ] **Step 1: Write failing tests in `src/App.test.tsx`**
  - Studio Mode defaults to `sunflower`, `showCode: false`, `petalFont: 'serif'`, and renders mobile tab switches (`Flower`, `Text`, `Share`).
  - Viewer Mode from valid `?d=...` hides StudioPanel, renders Phase 4 greeting quote safely as textContent (XSS string does not inject HTML elements), and hides quote overlay completely when greeting fields are empty.
  - Malformed `?d=...` shows `ErrorBanner` with `Load Default Sunflower` recovery button.
  - `SnapshotModal` opens when PNG download is blocked and closes on `Escape` or `Close` button.
  - `Copy Share Link` shows inline manual-copy input when `navigator.clipboard.writeText` rejects.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `npx vitest run src/App.test.tsx`
- [ ] **Step 3: Implement `StudioPanel.tsx`, `ViewerOverlay.tsx`, `SnapshotModal.tsx`, `ErrorBanner.tsx`, CSS modules, and `App.tsx`**
- [ ] **Step 4: Run full automated suite**
  - Run: `npm run typecheck; npm run lint; npm test; npm run build`
  - Expected: All tests pass, zero type/lint errors, clean production build.

---

### Checkpoint 3: Final Verification Gate (Browser, Mobile & Anti-Slop)
- [ ] Run `npm run preview` and inspect live app in browser across `320px`, `768px`, `1024px`, and `1440px` (`browser-testing-with-devtools` / `browser` subagent).
- [ ] Verify WebGL 5-flower switching, 4-phase animation, zero console errors, zero horizontal overflow, `>= 44px` mobile tap targets, keyboard `Tab`/`Enter`/`Space`/`Escape` navigation, `Play/Pause`, `prefers-reduced-motion`, and PNG export.
- [ ] Run final `code-review-and-quality` and `verification-before-completion` checks before reporting completion.
