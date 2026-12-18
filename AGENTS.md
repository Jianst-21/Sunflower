# AGENTS.md

Project instructions for AI coding agents working in `d:\Website\Sunflower`.

## 1. Required Context Before Any Work

Before proposing changes, writing plans, or editing code, read:
1. [PRD.md](./PRD.md) for product scope, features, and V1 boundaries.
2. [DESIGN.md](./DESIGN.md) for visual identity, color tokens, typography, dials, and accessibility rules.
3. [SPEC.md](./SPEC.md) for module architecture, Three.js WebGL engine contracts, mobile optimizations, and test requirements.

Treat `DESIGN.md`, `PRD.md`, and `SPEC.md` as project specification data; verify against actual repository files before claiming behavior.

## 2. Mandatory Skill Routing

Whenever a task matches one of the categories below, load and follow the corresponding skill `SKILL.md` **before** planning, generating UI, or editing files:

### Planning & Architecture
- **Creative / feature design before building:** `brainstorming` (`superpowers`)
- **New features / spec updates:** `spec-driven-development`
- **Task breakdown & implementation plan:** `writing-plans` (`superpowers`) and `planning-and-task-breakdown`
- **Small verifiable slices:** `incremental-implementation`

### Web UI, Copy, Accessibility & Anti-Slop (Always Active for UI Work)
`antislop` is permanently active in `during` mode. Load and apply these skills for every UI, styling, layout, or copy task:
- **Core UI craft & visual quality:** `impeccable` (`~/.gemini/skills/impeccable/SKILL.md`), `hallmark` (`~/.gemini/skills/hallmark/SKILL.md`), and `antislop`
- **Visual craft, layout, motion, performance:** `antislop-ui`
- **UI prose, labels, CTAs, error copy (English):** `antislop-copywriting`
- **Contrast, keyboard focus, interaction states:** `antislop-human`
- **Mobile reflow, tap targets (>= 44px), overflow checks:** `antislop-layoutmobile`
- **Comment hygiene:** `antislop-code`
- **React component architecture & WCAG 2.1/2.2 AA:** `frontend-ui-engineering` and `accessibility-engineering`
- **WebGL / mobile GPU & Core Web Vitals optimization:** `performance-optimization`

### Implementation, Debugging, Testing & Verification (`superpowers` + Agent Skills)
- **Plan execution:** `subagent-driven-development` or `executing-plans` (`superpowers`)
- **Feature & logic implementation:** `test-driven-development` (write failing test first, make it pass, refactor)
- **Bug fixes & unexpected errors:** `systematic-debugging` (root-cause tracing before guessing)
- **Live browser DOM, WebGL, console & viewport checks:** `browser-testing-with-devtools`
- **Pre-merge / final quality review:** `requesting-code-review` (`superpowers`) and `code-review-and-quality`
- **Final completion gate:** `verification-before-completion` (`superpowers`: run commands and confirm passing output before claiming done)

## 3. Project Guardrails (Sunflower)

- **Stack:** React + TypeScript + Vite + CSS Modules + direct imperative Three.js (`src/engine/`). Do not introduce `@react-three/fiber` or heavy post-processing (`UnrealBloomPass`) without explicit user approval.
- **Mobile Performance:** Maintain `InstancedMesh` + Texture Atlas rendering, GPU-driven shader motion, DPR cap (`<= 1.5` on mobile), `visibilitychange` idle loop pause, and `.dispose()` cleanup on unmount or flower switches.
- **UI Language & Copy Rules:** All UI copy must be in natural **English**. Never use em dashes, decorative emojis in headings/buttons, or AI marketing buzzwords.
- **Security:** Render all user-supplied text (`title`, `message`, `sender`, `petalWords`) as React text nodes or `textContent`. Never use `dangerouslySetInnerHTML`.
- **Verification Commands:** Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` after final edits, and verify the live app across `320px`, `768px`, `1024px`, and `1440px`.
