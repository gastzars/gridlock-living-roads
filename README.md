# GRIDLOCK — Living Roads

A self-contained traffic engineering game set inside procedural miniature worlds.

**[Play in your browser](https://gastzars.github.io/gridlock-living-roads/)**

Observe the bottleneck, reshape the network, and watch the queue respond. Every vehicle belongs to the traffic simulation; incoming demand continues waiting when a road cannot accept it.

## Playing

- **Observe:** tap a vehicle or road for its current state. Follow a vehicle to inspect its journey.
- **Engineer:** choose a tool, select its road or junction, inspect the preview and cost, then confirm. Structural edits wait for occupied lanes to clear safely.
- **Analyse:** inspect real traffic overlays, simulated-time history and the measurements before and after your last road edit.
- **Campaign:** solve increasingly constrained districts to unlock the next level and more tools.
- **Sandbox, Challenge, Endless and Observation:** experiment freely, compare seeded runs, respond to growing demand, or watch the world.

Mouse: drag to orbit, Shift/right-drag to pan, wheel to zoom. Touch controls support dragging, two-finger panning/rotation and pinch zoom. The interface has touch-sized camera and time buttons. Space pauses; 1–5 selects time speed; Ctrl/Cmd-Z undoes; Escape cancels construction.

English and Thai can be selected in Settings. Progress and layouts are stored on the current device. Export a layout before clearing browser storage. The prototype contains no real advertising service or account requirement.

## Rendering

Native WebGPU is preferred. The game falls back to native WebGL2 when an adapter/device is unavailable and preserves the shared simulation. You can choose a backend manually in Settings. Lower graphics detail, shadow quality and resolution are available for slower devices.

`index.html` includes all JavaScript, CSS, shaders, procedural geometry and procedural audio. It does not load runtime packages, external textures, models, fonts or sounds.

## Building and testing

Use a current Node.js release:

```sh
npm install
npm test
npm run build
npm run serve
```

Open `http://localhost:8765`. WebGPU needs a secure context such as HTTPS or localhost. The only package is the build-time minifier, esbuild; the deployed game has no package dependency.

`node build.mjs --debug` produces the readable self-contained version. The normal build produces the minified document and refreshes `reports/bundle-sizes.json`. Compressed sizes are computed locally and are separate from the hosting server's actual transfer encoding.

GitHub Pages serves the repository root on `main`; `.nojekyll` keeps this a plain static deployment.

## Verification and scope

The original specification is preserved in [docs/SPEC.md](docs/SPEC.md). Architecture and level authoring are explained in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/LEVEL_DESIGN.md](docs/LEVEL_DESIGN.md).

See [reports/verification.md](reports/verification.md) for executed traffic/gameplay checks and explicit limitations. Browser observations, performance measurements, recordings and the independent visual review are stored under `reports/`.

Physical Android/iOS validation and the specified Windows/RTX benchmark require those devices; desktop responsive viewport checks do not certify physical mobile compatibility. A published playable build is not, by itself, a claim that every specification gate has passed.
