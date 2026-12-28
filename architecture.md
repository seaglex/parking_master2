# Parking Master architecture

## 1. Runtime boundary

The application is split into a deterministic simulator and a browser viewer.

```text
YAML / action
    │
    ▼
src/core (pure TypeScript)
  vehicle → geometry → collision → parking → simulator
    │ state + events                         ▲
    ▼                                        │ replay actions
src/game (fixed clock, session, replay)      │
    │
    ▼
src/view (Three.js) + src/ui
```

`src/core` must not import Three.js, DOM APIs or Node.js APIs. It can run in a
browser, Node tests or a future RL adapter. Angles are degrees in YAML and UI,
and radians inside the simulator. Distances are metres.

## 2. Simulation clock and control

- Simulation frequency: 60 Hz. Rendering uses `requestAnimationFrame` and is
  independent of the simulation frequency.
- Longitudinal control: hold forward / reverse to drive at a fixed low speed;
  releasing the key or touch button immediately selects stop. Space and window
  blur also stop the vehicle.
- Steering wheel range: ±540°. A keyboard or touch press changes it by 90°;
  the on-screen slider permits finer adjustment.
- Vehicle state contains rear-axle pose, heading, signed speed, steering-wheel
  angle, derived inner/outer wheel angles and travelled distance.
- Vehicle motion uses an exact constant-curvature arc for each fixed step. The
  steering calibration and integrator live in `src/core/vehicle.ts`.

## 3. Geometry and collision response

The car collision geometry comes from `vehicle_sedan.yaml`:

- counterclockwise body polygon;
- two mirror rectangles;
- four rolling-direction wheel rectangles.

Walls and parked cars are blocking obstacles. Curbs produce wheel contact
warnings; their effective contact length is reduced for low curbs using the
wheel's circular side profile. A curb higher than the configured ground
clearance can also collide with the body.

A candidate pose is integrated first. If it collides, the displacement is
projected onto obstacle tangents and retried without adding rotation. If the
projected pose is still blocked, the previous pose is kept. There is no bounce,
impulse or game interruption. This is a deliberate low-speed approximation,
not a rigid-body physics engine.

Collision detection uses convex polygon SAT with contact normals. Substeps are
not needed at the fixed low speed, but movement is tested as a whole candidate
pose so rendering frame rate cannot affect the result.

## 4. Scene and parking

`src/core/scene.ts` parses and validates the parking-lot configuration and
creates slot transforms. Slot numbers increase along the arrangement axis as
specified in `docs/scene-config.md`. Parked cars occupy configured slot indices.

The player can select any empty slot as the target. Parking succeeds when the
body polygon is completely contained by the target slot polygon. As documented,
heading and zero speed are not additional success conditions.

Front/rear/left/right clearances are calculated in target-slot coordinates.
Negative values mean that part of the body is outside. All four values are
shown; the entry edge is identified by the slot heading.

## 5. Viewer

Three.js is Y-up. Scene coordinates map as `(x, y, z) → (x, z, y)`; a positive
world heading therefore maps to a negative Three.js Y rotation.

The viewer contains independent modules for:

- environment geometry, textures and slot markings;
- the player/parked vehicle models and wheel animation;
- orthographic/perspective cameras and overview/follow modes;
- HUD, touch controls, collision messages and replay controls.

Visual bevels and shadows never alter collision geometry.

## 6. Replay and public API

A replay stores the scene identity, target, initial simulator state and one
action per simulation tick. Playback resets the simulator and reapplies those
actions, so no video or render frames are recorded.

The `Simulator` class exposes `reset`, `step`, `getState` and derived parking
information. The browser also exposes a small debug/API object for automation
and future headless integration. Rewards are intentionally not defined.

## 7. Validation

- Node tests cover steering, motion, polygon geometry, collision response,
  parking containment, scene layout and replay determinism.
- A production build verifies browser bundling and asset copying.
- Playwright drives the actual page, exercises steering, gears, target
  selection, cameras, parking and replay, and captures screenshots for visual
  inspection.
