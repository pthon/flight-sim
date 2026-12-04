---
name: guidelines
description: General code architecture guidelines.
argument-hint: Write code.
---

# AGENTS.md

## Architectural Principles

1. **Functional Core, Imperative Shell**
   - **Pure Core (`sim.ts`, `combat.ts`, `flightControls.ts`, `aircraftCompatibility.ts`, `resupply.ts`, `mission.ts`):** Must contain zero imports from `three`, `document`, `window`, Web Audio, or WebRTC. All physics, ballistics, target locking, wave progression, and collision math must operate on plain data structures (`Float64Array`, readonly interfaces, plain vectors) and accept deterministic dependencies (`dt`, `rng: () => number`, `groundHeight: (x, z) => number`).
   - **Imperative Shell (`main.ts`, `renderer.ts`, `hud.ts`, `input.ts`, `maps.ts`, `*Audio.ts`, `net/lanChannel.ts`):** Owns `requestAnimationFrame`, DOM queries, event listeners, Three.js scene graph mutation, WebGL resources, audio nodes, and network channels. Never put game rules, damage thresholds, or physics clamping inside DOM event handlers or renderer methods.

2. **Parse, Don't Validate**
   - Untrusted inputs (`HTMLInputElement.value`, `HTMLSelectElement.value`, `URLSearchParams`, `localStorage`, JSON payloads, WebRTC messages, keyboard/mouse/touch events) must be parsed once at the shell boundary into narrow, valid domain types before entering the simulation core.
   - Never use `as SomeDomainType` type assertions on external or DOM data.
   - Guard all parsed numeric inputs with `Number.isFinite(n)` and explicit range bounds so `NaN` or `Infinity` can never enter physics or combat integrators.

3. **Exhaustive Type Modeling**
   - Model state machines, commands, events, and results as **discriminated unions** using a `kind` or `type` string literal tag rather than TypeScript `enum` keywords or loose boolean flag combinations.
   - Enforce compile-time exhaustiveness on every `switch` over a discriminated union using a `never` helper (`assertNever(x)`).
   - Avoid parallel boolean flags that represent mutually exclusive states (e.g., unify pending action flags and bitmasks into a single per-tick `StepInput` value).

---

## Codebase-Specific Rules & Guardrails

### Simulation & Fixed Timestep (`120 Hz`)
- Keep physics and combat stepping locked to `fixedDt = 1 / 120` with clamped frame delta (`rawDt <= 0.1` s)[cite: 5].
- **Zero per-frame heap churn in hot paths:** Do not allocate throwaway objects, closures, or temporary arrays inside `120 Hz` step loops or `requestAnimationFrame` render paths. Reuse pre-allocated vectors/buffers in the shell.
- Keep `SIMULATION_FEATURES` in `features.ts` immutable (`Readonly`). Live session toggles (enemies enabled, cheat flags, crazy mode) belong in explicit simulation/mission state, not mutated config objects[cite: 2, 5].

### Three.js, Maps & Collision (`renderer.ts`, `maps.ts`)
- Collision and terrain queries (`groundHeight`, `isWater`, `hitsBuilding`) must remain decoupled from rendering meshes and shader uniforms (`Water`, `InstancedMesh`)[cite: 6].
- Any async asset or preset load (`setAircraftPreset`, `setMapPreset`, WebRTC signaling) must use a monotonic `generation` counter so stale promises cannot overwrite newer user selections[cite: 5].
- Dispose Three.js geometries, materials, and textures whenever clearing or rebuilding map geometry[cite: 6].

### DOM, Input & Browser Lifecycle (`index.html`, `input.ts`, `hud.ts`)
- Resolve DOM elements once during shell initialization—never call `document.getElementById` or `querySelector` inside `frame()`.
- Scope `event.preventDefault()` tightly to the game canvas or specific flight-control shortcuts; do not suppress default browser behavior globally across `document`[cite: 5].
- Keep all `window` `keydown`/`keyup`/`blur` listeners centralized in `input.ts` rather than split across `input.ts` and `main.ts`[cite: 4, 5].
- `hud.ts` is strictly read-only visualization of simulation snapshots and combat frames; it must never mutate simulation or combat state[cite: 3].

---

## Refactoring Workflow for Agents

When asked to add a feature or refactor an existing module:
1. **Identify the boundary first:** State which data structures belong in the Functional Core vs. Imperative Shell before editing code.
2. **Extract before expanding:** If touching `main.ts` or `CombatSystem` to add new behavior, first extract the relevant pure logic into standalone typed functions rather than adding more state fields or event listeners to `main.ts`[cite: 5, 7].
3. **Add unit tests for core changes:** Every pure function added or extracted in the core must have deterministic unit tests (using seeded RNG and explicit `dt` steps) without requiring a DOM or WebGL environment.
4. **Verify strict type safety:** Ensure `tsc --noEmit` passes with zero `any`, zero unsafe casts on parsed input, and exhaustive `switch` checks.