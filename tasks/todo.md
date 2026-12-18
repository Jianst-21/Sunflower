# Sunflower Implementation Checklist (`tasks/todo.md`)

Source plan: [plan.md](./plan.md)
Source specs: [PRD.md](../PRD.md), [DESIGN.md](../DESIGN.md), [SPEC.md](../SPEC.md)

## Phase 1: Foundation & Botanical Catalog

- [ ] **Task 1: Project Scaffolding, Design Tokens & Static Assets**
  - **Description:** Set up Vite, React 19, strict TypeScript, ESLint, Vitest, CSS tokens (`DESIGN.md`), neutral Open Graph tags, `og-preview.png` (`1200x630`), and minimalist SVG Sunflower favicon (`#E5A93C` on `#0B0C0E`).
  - **Acceptance:**
    - `npm run typecheck`, `npm run lint`, and `npm run build` succeed cleanly.
    - `tokens.css` and `global.css` match `DESIGN.md` colors, typography, `overflow-x: clip`, `:focus-visible`, and `prefers-reduced-motion`.
  - **Verification:** `npm install; npm run typecheck; npm run lint; npm run build`
  - **Dependencies:** None
  - **Files:** `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `public/favicon.svg`, `public/og-preview.png`, `vercel.json`, `src/styles/tokens.css`, `src/styles/global.css`, `src/main.tsx`, `src/App.tsx`
  - **Scope:** Medium (config & scaffold)

- [ ] **Task 2: Core Math & Mobile Device Tiering**
  - **Description:** Implement deterministic 3D math utilities (`GOLDEN_ANGLE`, `clamp`, `smoothstep`, `mix`, `lerp`, `quatFromUnitVectors`) and mobile/desktop quality tier detection (`high`/`medium`/`low`, DPR cap `<= 1.5` on mobile, `stepDownTier`).
  - **Acceptance:**
    - `smoothstep` handles equal edges without returning `NaN`.
    - Mobile viewport (`375px`, `dpr: 3`) caps `dprCap <= 1.5`; low memory selects `low` tier (`dprCap: 1`).
  - **Verification:** `npx vitest run src/core/`
  - **Dependencies:** Task 1
  - **Files:** `src/core/math.ts`, `src/core/device-tier.ts`, `src/core/math.test.ts`, `src/core/device-tier.test.ts`
  - **Scope:** Small (4 files)

- [ ] **Task 3: Flower Types, Word Packs & Curated Color Palettes**
  - **Description:** Define `FlowerId`, `BotanicalPart`, `WordPackId`, `PetalFontStyle`, curated word packs (`botanical`, `multilingual-love`, `warm-wishes`, `custom`), custom word sanitization, and 2-3 botanical color palettes per flower species.
  - **Acceptance:**
    - `multilingual-love` contains 30+ distinct phrases; `custom` falls back to curated flower words when empty/whitespace.
    - Every flower species has 2-3 palettes with clean fallback for unknown palette IDs.
  - **Verification:** `npx vitest run src/flowers/word-packs.test.ts`
  - **Dependencies:** Task 2
  - **Files:** `src/flowers/types.ts`, `src/flowers/word-packs.ts`, `src/flowers/palettes.ts`, `src/flowers/word-packs.test.ts`
  - **Scope:** Small (4 files)

- [ ] **Task 4A: Procedural Flower Geometries (Sunflower, Rose, Tulip)**
  - **Description:** Build 3D surface word-instance generators for Sunflower (Fibonacci core + layered petals), Rose (spiraled cup petals), and Tulip (goblet petals).
  - **Acceptance:**
    - Generated point counts stay within `1..budget` across `low`, `medium`, and `high` tier budgets.
    - All positions are finite, orientations are unit quaternions, and RGB channels stay in `0..255`.
  - **Verification:** `npx vitest run src/flowers/flowers-part1.test.ts`
  - **Dependencies:** Task 3
  - **Files:** `src/flowers/sunflower.ts`, `src/flowers/rose.ts`, `src/flowers/tulip.ts`, `src/flowers/flowers-part1.test.ts`
  - **Scope:** Small (4 files)

- [ ] **Task 4B: Procedural Flower Geometries (Lily, Bouquet) & Registry**
  - **Description:** Build Lily (6 recurved tepals + stamens) and Bouquet (multi-flower + pleated paper wrap + hovering butterfly), plus unified `FLOWER_REGISTRY`.
  - **Acceptance:**
    - All 5 presets satisfy geometry invariants; `bouquet` includes `'wrap'` and `'butterfly'` parts.
    - Unknown flower IDs resolve safely to `sunflower`.
  - **Verification:** `npx vitest run src/flowers/flowers.test.ts`
  - **Dependencies:** Task 4A
  - **Files:** `src/flowers/lily.ts`, `src/flowers/bouquet.ts`, `src/flowers/registry.ts`, `src/flowers/flowers.test.ts`
  - **Scope:** Small (4 files)

### Checkpoint 1: Foundation & Catalog
- [ ] Run `npm run typecheck; npm run lint; npm test` and verify 100% pass before Phase 2.

---

## Phase 2: WebGL Engine, Mobile Optimization & Share State

- [ ] **Task 5: Word Texture Atlas & GLSL Shaders**
  - **Description:** Implement single-canvas `buildWordAtlas(words, fontStyle)` (`Poetic Serif` and `Code Mono`) with UV rectangle packing, plus GLSL vertex/fragment shaders for 4-phase GPU convergence, wind sway, reduced-motion, and soft single-pass luminous blending.
  - **Acceptance:**
    - All UV rects lie within `[0, 1]` without overlap; empty input produces a valid fallback slot.
    - No `UnrealBloomPass` or multi-pass post-processing added.
  - **Verification:** `npx vitest run src/engine/word-atlas.test.ts`
  - **Dependencies:** Task 4B
  - **Files:** `src/engine/word-atlas.ts`, `src/engine/shaders.ts`, `src/engine/word-atlas.test.ts`
  - **Scope:** Small (3 files)

- [ ] **Task 6: Damped Camera Rig & 4-Phase Auto-Tour**
  - **Description:** Implement spherical damped camera rig with pitch/distance clamping, `Auto-Tour` keyframes across `bud` -> `stem` -> `bloom` -> `quote`, instant manual override on pointer/wheel input, and `isSettled()` convergence detection.
  - **Acceptance:**
    - Camera pitch and distance stay clamped; manual drag disables auto-tour smoothly without snapping.
    - `isSettled()` becomes `true` when velocities decay to zero.
  - **Verification:** `npx vitest run src/engine/camera-rig.test.ts`
  - **Dependencies:** Task 2
  - **Files:** `src/engine/camera-rig.ts`, `src/engine/camera-rig.test.ts`
  - **Scope:** Small (2 files)

- [ ] **Task 7: Three.js FlowerScene Lifecycle & PNG Snapshot Export**
  - **Description:** Implement imperative `FlowerScene` managing 1 `InstancedMesh` + optional dust `Points`, `visibilitychange` + idle pause, 45-frame FPS tier downgrade, `.dispose()` cleanup, WebGL context-lost handling, and `exportFlowerSnapshot` with in-app WebView fallback.
  - **Acceptance:**
    - Switching flowers or unmounting calls `.dispose()` on geometry, material, and texture.
    - Blocked `<a download>` returns `{ dataUrl, downloadTriggered: false }` cleanly.
  - **Verification:** `npx vitest run src/engine/flower-scene.test.ts src/engine/snapshot.test.ts`
  - **Dependencies:** Task 5, Task 6
  - **Files:** `src/engine/flower-scene.ts`, `src/engine/snapshot.ts`, `src/engine/flower-scene.test.ts`, `src/engine/snapshot.test.ts`
  - **Scope:** Small (4 files)

### Checkpoint 2: WebGL Engine
- [ ] Run `npm run typecheck; npm run lint; npm test; npm run build` and verify clean engine build.

- [ ] **Task 8: URL Share State Serialization & Validation**
  - **Description:** Implement `SharePayloadV1` Base64URL encoding/decoding under `?d=...` with UTF-8 safety, field length limits, `showCode: false` default, `petalFont: 'serif'` default, and malformed URL recovery.
  - **Acceptance:**
    - UTF-8 round-trip preserves all fields; overlong inputs truncate cleanly.
    - Malformed `?d=` strings return `{ ok: false, error, state: DEFAULT_SHARE_STATE }` without throwing.
  - **Verification:** `npx vitest run src/state/share-url.test.ts`
  - **Dependencies:** Task 3
  - **Files:** `src/state/share-url.ts`, `src/state/share-url.test.ts`
  - **Scope:** Small (2 files)

---

## Phase 3: Studio & Viewer UI, Accessibility & Live Verification

- [ ] **Task 9: Canvas Stage, Toolbar, Phase Bar & Code Ticker Components**
  - **Description:** Build `FlowerCanvas`, `CanvasToolbar` (`Play/Pause`, `Replay`, `Auto-Tour`, `Zoom +/-`, `Reset View`, `Preview Recipient`), `PhaseBar` (`bud`, `stem`, `bloom`, `quote`), and optional `CodeTicker` (hidden when `showCode` is `false`).
  - **Acceptance:**
    - Every control is a native `<button>` with accessible labels, keyboard support, and visible `:focus-visible` indicator.
    - `CodeTicker` renders nothing when `showCode` is `false`.
  - **Verification:** `npx vitest run src/components/CanvasControls.test.tsx`
  - **Dependencies:** Task 7
  - **Files:** `src/components/FlowerCanvas.tsx`, `src/components/CanvasToolbar.tsx`, `src/components/PhaseBar.tsx`, `src/components/CodeTicker.tsx`, `src/components/CanvasStage.module.css`, `src/components/CanvasControls.test.tsx`
  - **Scope:** Medium (6 files; CSS module + 4 focused stage controls + 1 test)

- [ ] **Task 10: Studio Panel, Viewer Overlay, Snapshot Modal & App Integration**
  - **Description:** Build `StudioPanel` (desktop sidebar / mobile 3-tab drawer `Flower`, `Text`, `Share`), `ViewerOverlay` (Phase 4 quote reveal + `Create Your Own`), `SnapshotModal` (`"Press and hold image to save"`), `ErrorBanner`, and `App.tsx` orchestration.
  - **Acceptance:**
    - Studio and Viewer modes route accurately from URL `?d=...` with zero XSS risk (text nodes only).
    - Empty greeting fields suppress the Viewer quote overlay; malformed URLs show `ErrorBanner` + reset button.
    - `SnapshotModal` closes on `Escape` and manual clipboard fallback appears when clipboard API rejects.
  - **Verification:** `npm run typecheck; npm run lint; npm test; npm run build`
  - **Dependencies:** Task 8, Task 9
  - **Files:** `src/components/StudioPanel.tsx`, `src/components/ViewerOverlay.tsx`, `src/components/SnapshotModal.tsx`, `src/components/ErrorBanner.tsx`, `src/components/StudioPanel.module.css`, `src/App.module.css`, `src/App.tsx`, `src/App.test.tsx`
  - **Scope:** Medium (split cleanly into sub-steps for Studio/Viewer/Modal)

### Checkpoint 3: Final Verification Gate
- [ ] Run `npm run typecheck; npm run lint; npm test; npm run build` after all edits.
- [ ] Verify live `npm run preview` in browser across `320px`, `768px`, `1024px`, and `1440px` (WebGL 5 flowers, 4-phase bloom, zero console errors, zero horizontal overflow, `>= 44px` tap targets, keyboard navigation, `prefers-reduced-motion`, PNG export).
- [ ] Confirm all `antislop`, `impeccable`, `hallmark`, and `verification-before-completion` gates pass before delivery.
