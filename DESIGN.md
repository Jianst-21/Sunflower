# DESIGN: Sunflower Digital Botanical Code Studio

This document defines the visual direction, color tokens, typography, layout composition, motion choreography, and accessibility rules for `Sunflower`. Every design decision includes a written purpose so the interface stays intentional and free of generic AI templates.

## 1. Visual Identity

- **Direction:** *Nocturnal Botanical Press*: a deep charcoal 3D canvas paired with warm editorial serif typography for personal notes and crisp UI controls for studio customization.
- **Why Dark Canvas Only (V1):** Translucent, layered 3D word petals (warm yellow sunflower, rose pink, soft lily white, emerald stem) rely on additive/alpha contrast against a dark backdrop (`#0B0C0E`) to create delicate lace-like depth and luminous edges without blinding glare.
- **Functional Honesty:** Opens straight into the live WebGL botanical canvas rather than a marketing landing page with hero clichés, fake metrics, or decorative macOS window traffic lights.

## 2. Three Dials

| Dial | Setting | Application |
|---|---|---|
| **ENERGY** | 2 (Balanced) | Intimate and unhurried when viewing a bloom; clear and responsive when customizing in Studio Mode. |
| **RHYTHM** | 2 (Balanced) | Asymmetric split on desktop (~68% WebGL stage, ~32% Studio panel); stacked interactive canvas + compact tabs on mobile. |
| **MOTION** | 3 (Choreographed Canvas) / 1 (Calm UI) | Rich 4-phase 3D choreography inside the WebGL canvas (`bud` -> `stem` -> `bloom` -> `quote`), while UI panels stay calm with brief, subtle transitions. Full pause and reduced-motion controls are always available. |

## 3. Color Palette (2 Core Surfaces + 1 Accent)

| Token | Hex | Role | Purpose |
|---|---|---|---|
| `--bg-canvas` | `#0B0C0E` | Primary WebGL stage | Soft obsidian charcoal avoids harsh pure-black banding while keeping glowing petal words crisp. |
| `--bg-surface` | `#14161A` | Studio panel & cards | Separates interactive controls from the 3D scene cleanly without heavy drop shadows. |
| `--border-subtle` | `#262A33` | Panel & input borders | Defines interactive boundaries quietly without bright outlines. |
| `--text-primary` | `#F4F1EA` | Headings, quotes, labels | Warm ivory reads naturally like botanical print and maintains >14:1 contrast on `--bg-surface`. |
| `--text-muted` | `#A6A299` | Helper text & phase labels | Warm neutral gray keeps secondary labels above WCAG AA (>6:1 contrast). |
| `--accent-sunflower` | `#E5A93C` | Primary actions & active state | Derived directly from sunflower petals; used sparingly on active flower selection and `Copy Share Link` with `#0B0C0E` button text (>8:1 contrast). |
| `--status-error` | `#E06C65` | Validation & decode errors | High-contrast warm coral for malformed share URL alerts and character limit warnings. |

**Palette Restraint:**
- No purple-blue gradients, neon button glows, or decorative left-edge color stripes.
- Flower colors (crimson, pink, yellow, mint green) live exclusively inside the 3D WebGL scene so the UI never competes with the artwork.

## 4. Typography

| Role | Font Stack | Purpose |
|---|---|---|
| **Editorial & Greeting Quote** | `Fraunces` or `Newsreader`, fallback `Georgia, serif` | Gives recipient greetings and the Phase 4 quote fade-in the warmth of a personal letter. |
| **UI Controls** | `Plus Jakarta Sans`, fallback `system-ui, sans-serif` | Clean legibility for form inputs, tabs, and compact mobile controls at `13px`-`15px`. |
| **3D Word Atlas & Code Ticker** | `Fraunces` / `Georgia, serif` (default `Poetic Serif` for petals) and `IBM Plex Mono`, fallback `ui-monospace, monospace` (for `Code Mono` option & live code ticker) | Serif renders organic, expressive petal contours; monospace keeps optional code-style petals and the live code ticker aligned in crisp columns. |

**Typography Rules:**
- One `<h1>` per page, sequential heading hierarchy (`h1` -> `h2` -> `h3`).
- No decorative emoji in headings, buttons, or badges.
- No uppercase wide-tracked eyebrow labels above headlines.

## 5. Layout Composition

### 5.1 Studio Mode on Desktop (`>= 1024px`)
- Full-viewport workspace (`100dvh`) with no awkward page scrolling:
  - **Main Stage (`1fr`):** Full-height Three.js WebGL canvas, compact bottom phase bar (`bud`, `stem`, `bloom`, `quote` with elapsed timer and clickable phase replay), floating camera toolbar (`Play/Pause`, `Zoom +`, `Zoom -`, `Reset View`, `Auto-Tour`, `Preview Recipient`), and optional collapsible live code ticker strip.
  - **Studio Panel (`380px`):** Structured into three clear sections:
    1. *Flower & Palette*: `Sunflower`, `Rose`, `Lily`, `Tulip`, `Bouquet`, plus 2-3 curated color palettes for the active flower.
    2. *Words & Message* (all optional): `Word Pack` (`Botanical Default`, `Multilingual Love`, `Warm Wishes`, `Custom Words`), `Petal Style` (`Poetic Serif` default / `Code Mono`), Greeting `Title`, `Message`, `From / To`, and `Show Live Code` toggle (off by default).
    3. *Share & Export*: Primary `Copy Share Link` button and secondary `Download PNG` button.

### 5.2 Studio Mode on Mobile (`320px` - `1023px`)
- **Top Half (`52dvh` - `56dvh`):** Live 3D WebGL canvas stays visible at the top with minimal overlay controls (`Play/Pause`, `Reset`) so users see every flower or text edit immediately.
- **Bottom Half:** Compact tabbed drawer (`Flower`, `Text`, `Share`) with internal scroll.
- Every button, tab, and selector meets at least `44px x 44px` touch target size. Zero horizontal overflow down to `320px`.

### 5.3 Viewer Mode (Shared Link Recipient)
- Full-viewport 3D canvas (`100dvh`).
- **Phase 4 Quote / Greeting Reveal:** If the sender included a greeting message, it fades in smoothly after the flower reaches bloom (`Phase 4`), positioned at the lower center (or bottom-left on wide screens) using a subtle translucent surface (`rgba(20, 22, 26, 0.72)` with `backdrop-filter: blur(12px)`). If no message was written, nothing overlays the flower.
- Minimal action bar: `Play / Pause`, `Replay`, `Download PNG`, and `Create Your Own`.

## 6. Surface & Effect Dose Caps

- **Glassmorphism:** Used on at most 1-2 floating canvas elements (`backdrop-filter: blur(12px)` on the compact control pill or recipient quote card) so the 3D petals remain visible underneath.
- **Border Radius:** Disciplined scale (`6px` inputs/buttons, `10px` species cards, `14px` panels/quote card). No uniform pill-everything styling.
- **Glow:** Zero CSS box-shadow glow on UI buttons. Luminous softness belongs strictly inside the WebGL petal shader.

## 7. Required UI States & Accessibility

### Mandatory States
1. **Loading State:** Visible status indicator while WebGL initializes and font atlases bake, plus feedback during PNG export generation.
2. **Empty State:** When custom petal words are cleared, helper text clarifies that the active flower's curated words are in use; when greeting fields are empty, preview indicates no quote overlay will appear.
3. **Error & Fallback States:**
   - WebGL unavailable / context lost: Clear message explaining why 3D rendering could not start with a reload/retry action.
   - Corrupted share URL (`?d=...`): Non-blocking alert banner explaining the link could not be read, paired with a `Load Default Sunflower` action.
   - Clipboard permission denied: Inline selectable URL input so users can copy manually.
   - In-App Browser PNG download fallback (WhatsApp / Instagram WebView): Accessible modal displaying the generated PNG with a clear `"Press and hold image to save"` prompt and an `Escape`-closable `Close` button.
4. **Brand Favicon & Social Preview:** Minimalist geometric Sunflower SVG favicon (`#E5A93C` petals on `#0B0C0E` background) and neutral Open Graph preview image for clean link sharing without leaking personal greeting text.

### Accessibility (WCAG 2.2 AA)
- Native interactive elements (`<button>`, `<input>`, `<textarea>`, `<label for>`) everywhere; no clickable `<div>` controls.
- Clear keyboard focus indicator (`2px solid #E5A93C`, `outline-offset: 2px`) across all tabs, buttons, and inputs.
- Descriptive `aria-label` on all icon-only controls (`Zoom in`, `Zoom out`, `Reset view`, `Pause animation`).
- `Play / Pause` control always reachable because animation runs longer than 5 seconds.
- `prefers-reduced-motion: reduce`: skips particle fly-in motion and continuous sway, landing directly on a crisp static full bloom while preserving manual orbit/zoom and explicit `Replay` if requested.
