<div align="center">

<!-- Suggested screenshot: 1920x1080 capture from the South Pier at 23:12 winter aurora night (click "✦ 极光午夜"), framing the moored rowboat, lit brass hurricane lantern, aurora curtains over the north ridge, and the warm cabin window across the lake. -->
<img src="docs/screenshots/hero.png" alt="Glacier Valley viewed from the south timber pier across the glacial lake toward the north-shore cabin and snow peaks" width="100%" />

# Glacier Valley

A procedural alpine lake and glacier valley running in the browser on Three.js and WebGL 2, built entirely in code with zero external assets.

[Live demo](https://ahzhe9341.github.io/Glacier-Valley/) · [How it works](#whats-inside) · [中文](./README.zh-CN.md)

<p>
  <img src="https://img.shields.io/badge/Three.js-0.168-1f2937?style=flat-square" alt="Three.js 0.168" />
  <img src="https://img.shields.io/badge/WebGL-2.0-1f2937?style=flat-square" alt="WebGL 2.0" />
  <img src="https://img.shields.io/badge/Vite-5.4-1f2937?style=flat-square" alt="Vite 5.4" />
  <img src="https://img.shields.io/badge/License-MIT-1f2937?style=flat-square" alt="MIT License" />
</p>

</div>

---

You start at 07:24 on a weathered timber pier jutting out over an alpine glacial lake. Thin morning mist drifts across the water while ridge shadows slide down granite slopes and a northwest meltwater stream tumbles into the bay. Step into the moored wooden rowboat, cast off the line, and row toward the north-shore log refuge where chimney smoke rises into the valley wind. Shift the clock to midnight in winter and five-layer aurora curtains unfold behind the clouds, reflecting alongside the pier lantern and the cabin windows.

The entire simulation is about 7,450 lines of ES2022 JavaScript across 18 modules, plus 517 lines of CSS and 158 lines of HTML. Its sole runtime dependency is `three`. Every mesh, PBR canvas texture, GLSL shader, and spatial audio source is synthesized at runtime, with no external models, images, audio files, or browser storage.

## Scenes

<table>
  <tr>
    <td width="50%">
      <!-- Suggested screenshot: South Pier deck in morning sunlight showing the carved trail sign, brass hurricane lantern, and moored rowboat. -->
      <img src="docs/screenshots/pier-rowboat.png" alt="South timber pier, carved elevation sign, brass lantern, and moored rowboat" width="100%" />
      <p><strong>Pier & Rowboat.</strong> Walk the batched south pier, board the clinker-plank rowboat with <code>F</code>, and row across the lake with articulated oars and trailing wake ripples.</p>
    </td>
    <td width="50%">
      <!-- Suggested screenshot: North-shore timber cabin at dusk with lit six-pane windows and rising chimney smoke reflected in the lake. -->
      <img src="docs/screenshots/nordic-cabin.png" alt="North-shore Nordic timber cabin with warm windows and drifting chimney smoke" width="100%" />
      <p><strong>North-Shore Refuge.</strong> Across the lake stands a saddle-notched log cabin on a stone plinth, complete with snow-reactive roof eaves, GPU chimney smoke, and a spatial hearth fire.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <!-- Suggested screenshot: Clear winter night showing green-to-violet aurora curtains over the north peak, moonlight trail, and shoreline rim ice. -->
      <img src="docs/screenshots/aurora-winter.png" alt="Nordic aurora borealis over snow peaks with winter shoreline rim ice" width="100%" />
      <p><strong>Aurora & Three Seasons.</strong> Interpolate smoothly between summer, autumn larch gold, and winter rim ice, or jump to clear midnight for northern aurora curtains behind live cloud silhouettes.</p>
    </td>
    <td width="50%">
      <!-- Suggested screenshot: Photo mode viewfinder with 2.39:1 letterbox, shallow depth of field focused on the lantern, and distant mountains softened. -->
      <img src="docs/screenshots/photo-mode.png" alt="Photo mode viewfinder with depth of field and 2.39:1 letterbox framing" width="100%" />
      <p><strong>Photo Mode & Postcards.</strong> Press <code>P</code> to freeze time, tune focal length, exposure, depth of field, and 2.39:1 framing, then export a clean PNG or copy a stateless shareable URL.</p>
    </td>
  </tr>
</table>

## What's inside

**Asynchronous terrain and baked Contact AO.** A Web Worker generates the 440 × 440 m alpine heightfield (256 × 256 grid), glacial stream gully, 920 near-LOD spruces, 1,900 far cross-card impostors, 540 boulders, 6,400 grass tufts, and 16 fallen logs before handing buffers back to the main thread. The worker also bakes a shared 512 × 512 `RGBA16F` DataTexture encoding elevation, stream wetness, terrain slope, and ground Contact AO under every tree, rock, log, pier abutment, and cabin footprint.

**Terrain shading and long-range self-shadowing.** Cliff faces sample procedural triplanar granite to avoid UV stretching on steep walls. Beyond the 2048 × 2048 PCF shadow map around the camera, the fragment shader marches a heightmap ray up to 14 steps against the elevation texture for valley-wide ridge shadows, combines it with synchronized FBM cloud shadows, and adds view-dependent snow crystal glints in clear winter sun.

**Planar reflections, ripples, and winter rim ice.** The glacial lake renders a half-resolution mirrored pass with oblique near-plane clipping so underwater beds never leak into reflections. Fragment shading pairs Beer-Lambert depth absorption and shallow caustics with a 20-slot interactive ripple ring buffer driven by clicks, wading, oar blades, boat wakes, raindrops, stream inflow, and four swimming waterfowl, plus translucent shoreline ice shelves in winter.

**Procedural sky, aurora, and zero-rebuild seasons.** A single sky dome computes Rayleigh and Mie scattering, starfields, a projected FBM cloud deck, and five-shell ionospheric aurora curtains (557.7 nm emerald to 630 nm violet) rendered behind the clouds for realistic occlusion. Switching between summer, autumn, and winter interpolates GPU uniforms over roughly two seconds without rebuilding any geometry.

**HRTF 3D spatial soundscape.** All audio runs on raw Web Audio API nodes without sample files. The listener tracks camera position and orientation every frame, spatializing the nearest stream spline segment, lakeside and boat-hull waves, speed-of-sound delayed storm thunder (~338 m/s), daytime overhead eagle cries with canyon echo, and the cabin hearth fire. Diving below water level smoothly clamps the master filter to 360 Hz.

**Single-pass HDR post-processing and frame governor.** The scene renders into a linear `HalfFloat` target with a depth attachment, then resolves in one full-screen pass handling optional photo-mode depth of field, 9-tap bloom above 1.08 luma, depth-occluded God Rays, underwater refraction, ACES Filmic tone mapping, vignette, film grain, and 2.39:1 letterbox bars. A 30-frame rolling governor scales pixel ratio and switches across low, medium, and high tiers (including alternate-frame water reflection on low tier) to hold steady pacing on integrated GPUs.

## Controls

| Input | Action |
| :--- | :--- |
| `W A S D` / Arrow keys | Walk on land, row and steer in boat mode, or fly in free-cam |
| `Shift` | Sprint, row faster, or boost fly speed |
| `Space` / `Q` `E` | Jump on land, or descend and ascend in fly mode (dive underwater) |
| Mouse drag / Click water | Look around / trigger expanding ripples on the lake surface |
| `F` | Board the moored rowboat near the pier, or dock and disembark |
| `V` | Toggle first-person walking and free-fly aerial camera |
| `P` / `Esc` | Enter or exit photo mode (FOV, EV, DoF, focus distance, 2.39:1, PNG export) |
| `M` | Mute or unmute procedural Web Audio |
| `H` | Hide or restore all HUD elements |
| Touch (`<= 820 px` or coarse pointer) | Collapses panel automatically; left virtual joystick moves or rows, right drag looks |

## Run it

Requires Node.js 18 or newer.

```bash
npm install
npm run dev       # Local Vite dev server
npm run verify    # Run static quality gate (scripts/check.mjs) and production build
npm run preview   # Serve the built dist/ bundle locally
```

Static checks in `scripts/check.mjs` run with zero dependencies before every build. They verify V8 ES module syntax, relative imports and worker URLs, non-negative GLSL `pow()` bases, shader uniform bindings, DOM ID references against `index.html`, accessible viewport meta rules, absence of `localStorage`/`sessionStorage`, and hot-path allocation hygiene. Pushing to `main` deploys `dist/` to GitHub Pages via GitHub Actions.

### Postcard URL parameters

Clicking **Copy postcard link** encodes the exact view into query parameters without using browser storage. Opening a link restores the camera, atmosphere, and photo settings immediately.

| Parameter | Meaning | Example |
| :--- | :--- | :--- |
| `x`, `y`, `z` | World camera coordinates in meters | `x=14.00&y=2.65&z=46.50` |
| `yaw`, `pitch` | Camera orientation in radians | `yaw=0.120&pitch=-0.040` |
| `m` | Camera mode (`walk`, `fly`, `boat`) | `m=boat` |
| `t` | Time of day in hours (`0`–`24`) | `t=23.20` |
| `w` | Weather preset (`clear`, `mist`, `rain`, `storm`, `snow`) | `w=clear` |
| `s` | Season preset (`summer`, `autumn`, `winter`) | `s=winter` |
| `au` | Set `0` to disable aurora curtains | `au=0` |
| `fov`, `ev` | Camera FOV in degrees (`22`–`85`) and exposure EV (`-1.5`–`1.5`) | `fov=38&ev=0.3` |
| `dof`, `fd`, `lb` | Photo DoF strength (`0`–`1`), focus distance in meters, `1` for 2.39:1 bars | `dof=0.45&fd=18&lb=1` |

## Performance

Production bundle sizes from `npm run build` (Vite 5.4.21):

| Artifact | Uncompressed | Gzip |
| :--- | ---: | ---: |
| `dist/index.html` | 6.34 kB | 2.17 kB |
| `dist/assets/index-*.css` | 8.07 kB | 2.40 kB |
| `dist/assets/terrainWorker-*.js` | 6.87 kB | — |
| `dist/assets/index-*.js` | 161.13 kB | 54.26 kB |
| `dist/assets/three-*.js` | 519.37 kB | 132.67 kB |

Runtime frame-time measurements across hardware tiers:

| Hardware & Resolution | Tier | Avg FPS | p95 Frame Time | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `[TODO: add iGPU benchmark, e.g. Intel Iris Xe 1080p]` | Low / Auto | `[TODO]` | `[TODO]` | Alternate-frame reflection, 6 shadow steps |
| `[TODO: add desktop/Apple Silicon benchmark]` | High | `[TODO]` | `[TODO]` | 0.45x reflection, 14 shadow steps, 18 ray steps |

## Project layout

```text
.
├── index.html                  # Viewport canvas, control panel, photo bar, touch HUD
├── vite.config.js              # Relative base path, ES worker output, Three.js vendor chunk
├── scripts/
│   └── check.mjs               # Zero-dependency static gate (syntax, GLSL pow, uniforms, DOM)
├── src/
│   ├── config.js               # World bounds, pier/cabin specs, weather/season/quality presets
│   ├── main.js                 # Boot pipeline, URL postcard hydration, main loop, context recovery
│   ├── core/
│   │   ├── governor.js         # 30-frame rolling FPS governor and auto quality tier switcher
│   │   ├── postProcess.js      # Single-pass HDR DoF, bloom, God Rays, underwater, ACES, letterbox
│   │   └── textures.js         # 12 offscreen Canvas PBR textures (boughs, wood, cabin logs, sign)
│   ├── env/
│   │   ├── audio.js            # Pure Web Audio HRTF 3D spatial soundscape and procedural SFX
│   │   ├── skyAndLight.js      # Rayleigh/Mie sky, stars, FBM clouds, 5-layer aurora, shadow light
│   │   └── weather.js          # GPU rain/snow particles, lightning bursts, delayed thunder queue
│   ├── world/
│   │   ├── terrainMath.js      # Seeded noise, glacial lake basin, stream carving, AO splatting
│   │   ├── terrainWorker.js    # Web Worker wrapper transferring typed arrays off main thread
│   │   ├── terrain.js          # Triplanar granite, heightmap self-shadowing, snow glint, boulders
│   │   ├── water.js            # Half-res planar reflection, 20 ripples, moonlight, winter rim ice
│   │   ├── stream.js           # Downhill meltwater ribbon mesh and closest-point audio query
│   │   ├── foliage.js          # Near/far LOD spruce forests, grass, eagles, waterfowl, fireflies
│   │   ├── landmarks.js        # Batched pier, rowboat with oars, lantern, trail sign, Nordic cabin
│   │   ├── mist.js             # Cylindrical billboard morning mist drifting over the lake
│   │   └── tour.js             # First-person walking, rowing, free-fly, auto-tour, touch joystick
│   └── ui/
│       ├── controls.js         # Panel bindings, hotkeys, photo controls, touch input, share toast
│       └── styles.css          # Translucent HUD layout, photo grid, responsive mobile rules
├── CONSTRAINTS.md              # Integrated GPU budgets, code-first rules, and quality redlines
└── SLICES.md                   # Slice-by-slice engineering ledger (Slice 1 through Slice 6)
```

## Documentation & License

| Document | Topic |
| :--- | :--- |
| [`CONSTRAINTS.md`](./CONSTRAINTS.md) | Hardware performance redlines, draw-call batching, GLSL safety, and zero-storage rules |
| [`SLICES.md`](./SLICES.md) | Incremental delivery log covering Slice 1 (baseline) through Slice 6 (cabin, touch, wildlife) |

Built with [Three.js](https://threejs.org/) (MIT) and [Vite](https://vitejs.dev/) (MIT) on browser-native WebGL 2 and Web Audio APIs. No third-party 3D models, image assets, or audio recordings are used.

Released under the [MIT License](./package.json).
