# Lamborghini 3D Studio Showcase (`turbotweak`)

An interactive 3D automotive web experience built with **React**, **Vite**, **Three.js**, **Tailwind CSS**, and **Lenis** smooth scrolling. It loads `lambo.glb` once inside a shared WebGL stage and drives four scroll-synced 3D sections alongside editorial storytelling, interactive customization, and an exploded teardown inspector.

## Key Features

- **Single-Load Shared 3D Engine:** Loads `lambo.glb` once and renders all 3D sections through a single `WebGLRenderer` using scissor/viewport clipping for lower GPU memory usage and smoother performance.
- **Hero 3D Studio:**
  - 360° scroll-orbit camera with 6 keyframe angles, smooth damping, draggable scrubber, and auto-tour playback.
  - Live customization for body paint (`Red`, `Green`, `Yellow`), finish (`Gloss` / `Satin`), headlights (`White`, `Red`, `Blue`), hydraulic scissor doors, rear wing, front splitter, and lowered stance.
- **Editorial Trail Section:** 18-card orbital and cursor-driven square photography trail powered by GSAP.
- **Wind Tunnel & Redline Dyno Story:** Monochrome wind-tunnel aerodynamics transitioning into a crimson dyno view with an animated RPM tachometer, waveform bars, and interactive `Hold to Rev V12` control.
- **Scroll Typography Showcase:** Full-screen scroll-triggered word-by-word reveal section.
- **Exploded Disassembly & Part Inspector:**
  - Scroll-synced teardown opening scissor doors, bonnet, V12 engine deck, wing, exhaust, cabin windows, optics, and split 4-layer wheel stacks (caliper, rotor, tire, rim) with CAD guide lines.
  - Clickable 3D leader-line pins and bottom sub-assembly cards open a sliding `PartDetailsPanel` showing material, tensile strength, assembly weight, build process, warranty, estimated cost, and 2×2 specs.
- **Infinite Tunnel Footer:** Looping instanced-mesh dark tunnel with spinning wheels, live reflections, playback controls, and closing studio navigation.
- **Smooth Scrolling & Animations:** Lenis smooth scrolling paired with `Anton` typography and reusable scroll reveal effects (`mask`, `clip`, `split`, `scramble`).

## Tech Stack

- **Frontend:** React 19, Vite 6
- **3D Graphics:** Three.js (`^0.175.0`, `GLTFLoader`)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Motion & Scroll:** Lenis (`^1.3.32`), GSAP (runtime loaded)

## Project Structure

```text
├── lambo.glb                          # Root 3D car model (served at /lambo.glb)
├── index.html
├── vite.config.js
└── src/
    ├── App.jsx                        # Main layout, hero UI, modals, Lenis setup
    ├── main.jsx                       # React entry point
    ├── styles.css                     # Global styles, Anton font, reveal keyframes
    ├── context/
    │   └── SharedCarContext.jsx       # Shared slot registry for the single 3D stage
    ├── data/
    │   ├── partsCatalog.js            # Disassembly part specs, materials & pricing
    │   └── studioContent.js           # Camera keyframes, paint/light options & modals
    └── components/
        ├── SharedCarStage.jsx         # Single WebGLRenderer & GLB instance for all sections
        ├── EditorialTrailSection.jsx  # Square image orbital/cursor trail
        ├── StoryPagesSection.jsx      # Wind tunnel & redline dyno scenes
        ├── TextScrollPages.jsx        # Scroll-triggered typography reveal
        ├── DisassemblyPage.jsx        # Exploded car teardown & interactive pins
        ├── PartDetailsPanel.jsx       # Sliding component specification drawer
        ├── TunnelFooter.jsx           # Infinite tunnel footer experience
        └── RevealText.jsx             # Reusable text reveal animation component
```

## Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

> **Note:** Keep `lambo.glb` at the project root. `vite.config.js` serves it directly at `/lambo.glb` during development and copies it to `dist/lambo.glb` on build.

## Developer Details

- **Developer:** Vijay Singh Dobal
- **Email:** [vijaydobal23@gmail.com](mailto:vijaydobal23@gmail.com)
- **GitHub:** [github.com/vijaydobal23-bca](https://github.com/vijaydobal23-bca)
- **Repository:** [github.com/vijaydobal23-bca/car](https://github.com/vijaydobal23-bca/car).
