# Browser Flight Simulator

A browser-based flight-simulation prototype with a fixed-step 6DOF flight model, keyboard controls, a Three.js chase camera, and a canvas HUD. It includes an F-22-style fly-by-wire preset and a heavier B-52-style preset.

## Requirements

- [Bun](https://bun.sh/) 1.1 or later
- A modern browser with WebGL support

## Run

Vite provides the development server and production bundler. Use the Bun scripts for the usual workflow:

```sh
bun install
bun run dev
bun run build
bun run preview
```

For direct Vite usage (after `bun install`), run `bunx vite --host 127.0.0.1` for development, `bunx vite build` to build, or `bunx vite preview --host 127.0.0.1` to serve the production output in `dist/`. Open the local URL printed by Vite.

## Controls

- **W / S** or **Up / Down**: pitch
- **A / D** or **Left / Right**: roll
- **Q / E**: yaw
- **Shift / Ctrl**: increase / decrease throttle
- **B**: toggle afterburner (F-22 preset)
- **R**: reset the selected aircraft

Use the aircraft selector to switch between presets. This is an early prototype: its aerodynamic and aircraft models are deliberately approximate and are not intended for real-world flight training.
