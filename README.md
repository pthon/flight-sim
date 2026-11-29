# Browser Flight Simulator

A browser-based flight-simulation prototype with a fixed-step 6DOF flight model, keyboard controls, a Three.js chase camera, and a canvas HUD. It includes an F-22-style fly-by-wire preset and a heavier B-52-style preset.

## Requirements

- [Bun](https://bun.sh/) 1.1 or later
- A modern browser with WebGL support

## Run

```sh
bun install
bun run dev
```

Open the local URL printed by Vite. To create and locally preview a production build:

```sh
bun run build
bun run preview
```

## Controls

- **W / S** or **Up / Down**: pitch
- **A / D** or **Left / Right**: roll
- **Q / E**: yaw
- **Shift / Ctrl**: increase / decrease throttle
- **B**: toggle afterburner (F-22 preset)
- **R**: reset the selected aircraft

Use the aircraft selector to switch between presets. This is an early prototype: its aerodynamic and aircraft models are deliberately approximate and are not intended for real-world flight training.
