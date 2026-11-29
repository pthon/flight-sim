# Browser Flight Simulator

A browser-based flight-simulation prototype with a fixed-step 6DOF flight model, keyboard controls, a Three.js chase camera, and a canvas HUD. It includes F-22, B-52, and B-2 aircraft presets.

The scene uses a sunlit atmospheric sky with animated clouds and a procedurally waved, reflective ocean surface.

Aircraft models and their matching JSON flight/visual configuration live together in [`public/models/`](./public/models/). Vite serves these files from `/models/`; the app loads each GLB and configuration when it starts.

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
bun test
```

For direct Vite usage (after `bun install`), run `bunx vite --host 127.0.0.1` for development, `bunx vite build` to build, or `bunx vite preview --host 127.0.0.1` to serve the production output in `dist/`. Open the local URL printed by Vite.

## Controls

- **W / S**, **Up / Down**, or **Page Up / Page Down**: pitch
- **A / D** or **Left / Right**: roll
- **Q / E**: yaw
- **Shift / Ctrl**: increase / decrease throttle
- **B**: toggle afterburner (F-22 preset)
- **R**: reset the selected aircraft

Use **View: Rear / Front** to switch the chase camera side. **Sound: On** plays the F-22 startup clip followed by looping idle audio; sound starts only after clicking the button to satisfy browser audio policies.

Use the aircraft selector to switch between presets. This is an early prototype: its aerodynamic and aircraft models are deliberately approximate and are not intended for real-world flight training.
