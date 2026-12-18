# PRD: Sunflower Digital Botanical Code Studio (V1)

Status: Approved Direction (Ready for Planning)
Target Platform: Web (Desktop & Mobile Browser, Static Web App)
UI Language: English
Workspace: `d:\Website\Sunflower`

## 1. Product Summary

Sunflower is an interactive static web application for creating and sharing fluid 3D botanical animations made entirely from living words and phrases. Inspired by WebGL generative floral art, thousands of text instances converge through 3D space, bloom into layered petals with smooth shading and camera movement, and reveal an optional personal greeting at the end. Users can switch between multiple flower species, customize the words forming the petals, write an optional greeting card message, and share the result as a self-contained URL without accounts or a backend server.

The app provides two seamless modes in one experience:
1. **Studio Mode (Creator):** Select a flower preset, customize text or message fields, preview the 4-phase cinematic animation, adjust camera angles, and generate a shareable link or PNG snapshot.
2. **Viewer Mode (Recipient):** Opens directly when someone visits a shared link, hiding editor controls so the full 3D flower animation and optional greeting message take center stage.

## 2. Problem and Goals

### Problem
- Procedural code-flower animations shared on social media are fixed videos: viewers cannot choose a different flower, insert their own words or greeting message, or orbit around the 3D bloom on their own device.
- Naive 2D grid ASCII animations look stiff and flat; achieving fluid 3D depth requires true 3D text mapping, smooth camera choreography, and careful GPU optimization so mobile devices run smoothly without lag or battery drain.

### V1 Goals
- Deliver smooth, 60 FPS target 3D word-mapped floral animations in modern desktop and mobile browsers, using WebGL instancing and adaptive mobile quality tiers.
- Support 5 distinct procedural 3D botanical presets (4 individual flowers plus 1 bouquet preset).
- Support optional greeting text, customizable petal word tokens, and an optional live code ticker.
- Enable instant link sharing via URL parameters and high-resolution PNG snapshot export.

## 3. Target Users

1. **Digital Gift Senders:** People sending a personalized, interactive floral note to a friend, partner, or family member via messaging apps.
2. **Creative Coding Enthusiasts:** Visitors exploring how procedural 3D coordinates, shaders, and text atlases form organic shapes in real time.

## 4. Confirmed Decisions & Assumptions

1. **UI Stack:** React + TypeScript + Vite + CSS Modules, integrating Three.js directly via an imperative engine module (no `@react-three/fiber` overhead).
2. **Language:** All web UI labels, buttons, empty/error states, and default snippets are in **English**. User-entered greeting messages and petal words support Unicode/Latin characters.
3. **Theme:** Locked to a **dark nocturnal canvas** (`#0B0C0E`) in V1 so glowing, translucent 3D word layers stand out clearly.
4. **Architecture:** 100% client-side static web app with no backend, database, login, or copyrighted background audio in V1.

## 5. Core Features (V1 Scope)

### 5.1 Flower Catalog & Color Palettes (Procedural 3D Geometries)
Each preset has distinct 3D surface geometry, 2 to 3 curated botanical color palettes, default word tokens, and matching code snippets:
1. **Sunflower (Default):** Golden-angle spiral seed core, layered petals, stem, and broad leaves. Palettes: `Classic Gold`, `Sunset Amber`, `Warm Ivory`.
2. **Rose:** Tightly spiraled layered petals curving outward, green stem, and leaves. Palettes: `Blush Rose`, `Deep Crimson`, `Moonlight White`.
3. **Lily:** Six elongated curved petals with central stamens and slender foliage. Palettes: `Soft Pearl`, `Stargazer Pink`, `Golden Apricot`.
4. **Tulip:** Sculpted cup-shaped petals on an upright stem with wrapping leaves. Palettes: `Coral Spring`, `Velvet Plum`, `Buttercream`.
5. **Bouquet Preset:** Multi-flower arrangement combining sunflower and rose accents, wrapped in textured word-paper (`"paper"`) with an optional hovering butterfly accent (`"morpho"`, `"fly"`). Palettes: `Warm Garden`, `Rose & Sky`.

### 5.2 Fluid 4-Phase Animation Choreography
To avoid stiff motion, each flower plays through a continuous, GPU-accelerated sequence (with manual replay, pause/play, and camera takeover at any time):
1. **Phase 1 (`bud`):** Thousands of text phrases start dispersed in 3D space with soft background dust specks and smoothly converge inward to form the central bud/core.
2. **Phase 2 (`stem`):** Stem and leaves assemble upward along curved 3D paths.
3. **Phase 3 (`bloom`):** Petals unfurl layer by layer while an optional cinematic camera sweeps from a close-up petal pass to a low stem angle, then settles into a smooth damped orbit. Users can drag/pinch to take manual control at any moment.
4. **Phase 4 (`quote`):** Once settled in full bloom, the optional greeting quote fades in gracefully beneath or beside the flower.

### 5.3 Text & Message Customization (All Optional)
1. **Greeting Message (Viewer Quote & Card):**
   - `Title` (optional, max 60 chars).
   - `Message` (optional, max 280 chars).
   - `From / To` signature (optional, max 40 chars).
   - When all three fields are empty, no greeting card or quote overlay is rendered.
2. **Petal Word Packs & Custom Words:**
   - **Word Pack Presets** (stored by short ID in URL so rich phrase lists never bloat share links):
     - `Botanical Default`: curated words matching the chosen flower.
     - `Multilingual Love`: curated phrases of affection across languages (inspired by multi-language floral art).
     - `Warm Wishes`: uplifting everyday notes (`"stay bright"`, `"thank you"`, `"thinking of you"`).
     - `Custom Words`: 1 to 5 user-entered words or short phrases (max 24 chars each).
   - **Petal Typography Style:** Toggle between `Poetic Serif` (default, organic editorial feel) and `Code Mono` (technical code aesthetic).
3. **Live Code Ticker (Optional Toggle, Off by Default):**
   - Defaults to **off** (`showCode: false`) so Viewer Mode opens cleanly on the 3D flower and greeting message, especially on smaller phone screens.
   - Creators can toggle `Show Live Code` on in Studio Mode to display progressive procedural coordinate/shader lines synced to the 4 animation phases (preserved in the share link).

### 5.4 Interactive Controls & Mobile Optimization
- **Camera Controls:** Smooth damped drag-to-orbit, scroll/pinch zoom (with safe bounds so the flower never flips upside down), Zoom `+/-` buttons, and `Reset View`.
- **Playback & Accessibility Controls:** `Play / Pause` toggle, `Replay Bloom` button, `Auto-Tour` toggle, and automatic respect for `prefers-reduced-motion: reduce`.
- **Mobile Performance Safeguards:** Adaptive instance count by device tier, `devicePixelRatio` capped at `1.5` on mobile, single-pass shader glow (no heavy multi-pass post-processing), automatic animation pause when the browser tab is hidden, and full WebGL resource disposal on flower switch.

### 5.5 Share, Export & Deployment Polish (Vercel)
- **Copy Share Link:** Encodes the full configuration into a UTF-8 safe URL parameter (`?d=...`) pointing directly to **Viewer Mode**, with a manual-copy fallback if clipboard access is blocked.
- **Preview as Recipient:** Lets the creator toggle Viewer Mode in-place before copying the link.
- **Download PNG with In-App Browser Fallback:** Captures a clean high-resolution snapshot of the current 3D flower canvas (including the greeting text if present). If direct file download is blocked inside mobile in-app browsers (WhatsApp, Instagram, TikTok WebViews), opens an inline image preview modal instructing the user to press and hold to save.
- **Neutral Chat Link Preview & Brand Icon:** Deployed statically on Vercel with a minimalist Sunflower SVG favicon (`#E5A93C` on `#0B0C0E`) and neutral Open Graph preview metadata so shared chat cards look polished without spoiling personal greeting text before opening.

## 6. User Flows

### Flow A: Creator Building a Flower
1. User lands on the root URL -> **Studio Mode** opens with **Sunflower** running its fluid particle convergence and bloom animation.
2. User picks another flower (e.g., Rose, Lily, Tulip, or Bouquet) -> previous WebGL buffers dispose cleanly and the new flower blooms in place.
3. (Optional) User opens the Text section to write a greeting message, override petal words, or toggle the code ticker.
4. User drags/zooms or clicks **Preview Recipient** to verify the final framing.
5. User clicks **Copy Share Link** (receives clear copied confirmation or manual-copy fallback) or **Download PNG**.

### Flow B: Recipient Opening a Shared Link
1. Recipient opens the shared URL containing `?d=...`.
2. App enters **Viewer Mode**: Studio controls stay hidden, the flower plays its 4-phase bloom sequence, and the greeting message fades in cleanly if provided.
3. Recipient can orbit/zoom the 3D flower, pause/replay the animation, download a PNG, or click **Create Your Own** to switch to Studio Mode.

## 7. Out of Scope (Deferred to V2)

- Backend short-URL service, user accounts, and public community gallery.
- In-browser MP4/WebM video recording and export.
- Freeform mathematical formula / custom shader editor for end users.
- Background music or audio synthesis.
- Light paper theme toggle (V1 stays focused on the dark nocturnal canvas).

## 8. V1 Success Criteria

1. All 5 presets (`sunflower`, `rose`, `lily`, `tulip`, `bouquet`) render true 3D curved text surfaces with GPU instancing and smooth phase transitions without console errors.
2. Mobile devices maintain smooth interaction via adaptive instance tiering, `devicePixelRatio` capping, and zero horizontal overflow from `320px` to `1440px`.
3. Greeting text, custom petal words, and code ticker state round-trip accurately through share URLs; malformed URLs degrade safely with a clear error banner and a reset button.
4. All interactive controls work via mouse, touch, and keyboard (`Tab`, `Enter`, `Space`, `Escape`), with `Play/Pause` and `prefers-reduced-motion` support.
