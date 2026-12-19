# Sunflower

Sunflower is a client-side 3D botanical studio for generating and sharing animated flowers made from words and phrases. Thousands of instanced text quads assemble in WebGL, grow along a four-stage bloom sequence, and reveal an optional personal greeting at the end.

Every configuration is encoded into a self-contained share link (`?d=...`), so recipients open the bloom directly in a clean Viewer Mode without accounts or a backend server.

## Features

- **Five procedural 3D botanical presets with curated palettes:**
  - **Sunflower:** Classic Gold, Sunset Amber, Warm Ivory
  - **Rose:** Blush Rose, Deep Crimson, Moonlight White
  - **Lily:** Soft Pearl, Stargazer Pink, Golden Apricot
  - **Tulip:** Coral Spring, Velvet Plum, Buttercream
  - **Bouquet:** Warm Garden, Rose & Sky (multi-flower arrangement with word-textured paper wrap and hovering butterfly)
- **Four-stage bloom choreography:** Plays continuously through `Stem`, `Bud`, `Bloom`, and `Quote`, with clickable phase navigation, play/pause, replay, auto-tour camera, zoom, and view reset. Manual drag, scroll, or pinch gestures take over the camera once unlocked.
- **Customizable petal words and typography:** Choose from `Botanical Default`, `Multilingual Love`, `Warm Wishes`, or up to 5 custom words (max 24 characters each), rendered in either `Poetic Serif` or `Code Mono`.
- **Optional greeting card and live code ticker:** Add an optional title (max 60 chars), message (max 280 chars), and signature (max 40 chars) that fade in during the `Quote` phase. An optional live code strip (off by default) reveals procedural lines in sync with bloom progress.
- **Studio Mode and Viewer Mode:** Creators customize and preview the recipient view in place, then copy a UTF-8 Base64URL share link (with a manual-copy fallback if clipboard access is blocked). Recipients can orbit the flower, save a PNG snapshot, or click `Create Your Own` to open Studio Mode.
- **PNG snapshot export:** Composites the current 3D WebGL frame with any greeting text into a downloadable PNG, falling back to an inline press-and-hold preview modal inside mobile in-app browsers.

## Architecture and Mobile Performance

- **Direct Three.js engine (`src/engine/`):** Runs Three.js imperatively outside React's render loop (no `@react-three/fiber` or multi-pass post-processing).
- **Single-draw instanced word rendering:** Bakes active phrases into a single offscreen canvas texture atlas (`word-atlas.ts`) and renders all botanical parts in one `THREE.InstancedMesh` driven by custom GLSL vertex and fragment shaders (`shaders.ts`).
- **Adaptive quality tiers (`src/core/device-tier.ts`):**
  - `high`: up to 14,000 word instances, 240 dust specks, DPR capped at 2.0, 2048px atlas
  - `medium` (mobile / coarse pointer): up to 6,000 word instances, 80 dust specks, DPR capped at 1.5, 1024px atlas
  - `low` (low-memory / low-core devices or FPS fallback): up to 3,000 word instances, 0 dust specks, DPR 1.0, 1024px atlas
- **Battery and memory hygiene:** Pauses the render loop when the browser tab is hidden (`visibilitychange`), stops rendering when paused and idle, and calls `.dispose()` on geometries, materials, and textures when switching flowers or unmounting.
- **Accessibility and safety:** Supports keyboard navigation (`Tab`, `Enter`, `Space`, `Escape`), respects `prefers-reduced-motion: reduce`, maintains 44px minimum touch targets on mobile/tablet, and renders all user-supplied text strictly as React text nodes (never `dangerouslySetInnerHTML`).

## Tech Stack

- React 19 and TypeScript 5 (strict mode)
- Vite 6
- Three.js (`three`)
- CSS Modules with CSS custom properties
- Vitest, React Testing Library, jsdom, and ESLint

## Getting Started

### Prerequisites

- Node.js 20 or newer
- npm

### Installation and Local Development

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (by default `http://localhost:5173`).

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Build the static production bundle into `dist/` |
| `npm run preview` | Preview the built production bundle locally |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across the repository |
| `npm test` | Run unit and component tests with Vitest |
| `npm run test:coverage` | Run tests and generate a coverage report |

## Project Structure

```text
.
├── index.html                  # Document shell, fonts, favicon, and Open Graph tags
├── vercel.json                 # Static SPA rewrites and asset cache headers
├── public/
│   ├── favicon.svg             # Minimalist SVG sunflower icon
│   └── og-preview.png          # Neutral social preview card
└── src/
    ├── App.tsx                 # Studio vs Viewer orchestration and URL state
    ├── core/                   # Math helpers and adaptive device tiering
    ├── flowers/                # Procedural 3D species, palettes, and word packs
    ├── engine/                 # Word texture atlas, shaders, camera rig, Three.js scene, PNG snapshot
    ├── state/                  # Share URL encoding, decoding, and validation
    ├── components/             # Canvas controls, Studio panel, Viewer overlay, modals, banners
    └── styles/                 # Design tokens and base global styles
```

## Deployment

Sunflower builds to a static site in `dist/` with zero server dependencies. It includes a `vercel.json` configuration for static asset caching and SPA routing:

```bash
npm run build
```

Deploy the `dist/` output to Vercel or any static hosting provider.
