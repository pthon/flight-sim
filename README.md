# 🛦 Last Wingman Standing - Flight Simulator 💥

**[▶️ Play now](https://pthon.github.io/flight-sim/)** 

Launch off an aircraft carrier in an F-35, defend your ship and attack an opposing carrier, or take on waves of hostile fighters. All while enjoying some good old generated soundtracks.

![](./Screenshot_for_readme.png)

---

A browser-based flight-simulation prototype with a fixed-step 6DOF flight model, keyboard controls, a Three.js chase camera, and a canvas HUD. It includes F-35C (default), F-22, B-52, B-2, and SR-71 aircraft presets.

Each session starts at a random hour from 0 to 23. The scene clock advances at the configured timerate (default: two in-game hours per real minute), and time and lighting refresh every 0.3 seconds by default. Set the current hour, timerate, and scene update interval (minimum 0.01 seconds) in the Graphics menu. Choose an ocean, island, Manhattan-inspired city, moon, or aircraft-carrier map. The carrier map is the default, and environments can be switched while flying. A 2,500 m runway is available on the ocean, island, city, and moon maps; the carrier map loads the Gerald R. Ford model, which travels at 30 knots in a steady right turn approximately 10 km in diameter. Ground starts are limited to launch sites supported by the selected aircraft. The F-35C supports carrier starts; the F-22 temporarily allows them, and other aircraft are runway-only. Airborne starts can use any map. Set `SIMULATION_FEATURES.enforceLaunchCompatibility` in `src/features.ts` to enable or bypass launch restrictions. Terrain, buildings, and water can be struck; lunar gravity and atmosphere still use the Earth flight model.

Stars fade into the sky as the sun sets and disappear again toward sunrise, including on the moon map.

Near Mach 1, a soft condensation collar appears around the aircraft; hard turns above 3.5 G produce wing vapor and trails that linger in world space. The Graphics menu's **Vapor effects** toggle is on by default and controls both effects. These are stylized effects, scaled down with altitude using an approximate density factor; humidity is not simulated. They are hidden on the moon map.

The Graphics menu offers 100%, 75%, and 50% render resolution, plus toggles for antialiasing and water reflections. Lower resolution or disabling these effects can improve performance; the HUD stays at full resolution. Changes apply during flight. Turning off reflections keeps animated water but removes the extra reflection render. The explosion switch chooses between the default realistic particle animation and the original arcade animation for enemy explosions and player crashes. Enemy explosion lighting is off by default to avoid shader-compilation stalls; turn it on to restore illumination of nearby objects. The optional FPS counter is off by default and displays the rendered frame rate in the upper-right corner, averaged over one second; it shows `--` while paused or waiting for a sample.

Typed flight and visual specifications live in [`src/aircraft/`](./src/aircraft/); GLB assets remain in [`public/models/`](./public/models/) and [`public/sidewinder/`](./public/sidewinder/). Specifications are bundled with the application, while an aircraft GLB loads only when selected and the carrier GLB only when the carrier map is selected. Combat aircraft and missile models, including the LRASM, load at startup. Loaded models are reused for later selections in the same session.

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

## LAN multiplayer

Two players can fly together without a signaling server. Open the static site on each device (GitHub Pages or a LAN-accessible static server) and choose the same map. In **Multiplayer**:

1. The host selects **Create offer** and copies the output to the joiner.
2. The joiner pastes it into the input, selects **Create answer**, and sends the output back.
3. The host pastes the answer and selects **Accept answer**. Use **Disconnect** to end the session.

Exchange the complete text over a trusted channel: it contains network connection details. The link uses direct WebRTC host candidates with no STUN or external signaling service. Browsers and networks must permit peer-to-peer connections; guest Wi-Fi or client isolation may block them. HTTPS or localhost is recommended, and HTTP LAN support varies by browser. For local testing, `bunx vite --host 0.0.0.0` exposes the development server to your network.

Aircraft position, orientation and throttle are shared at up to 30 Hz, with smooth remote rendering. Different aircraft are supported; a map mismatch hides the remote aircraft until both players select the same map. Time of day, enemies, weapons, damage, and missions remain independent and are not synchronized. Ground starts may overlap, so coordinate takeoffs.

## GitHub Pages

The GitHub Actions workflow deploys the site to GitHub Pages on pushes to `main` and can also be run manually. In the repository's **Settings → Pages**, set the build and deployment source to **GitHub Actions**. The build automatically uses the repository path for project Pages sites.

## Controls

- **Help: H**: show or hide the categorized controls guide; it automatically collapses after five seconds. Press **H** or click the button to toggle it.
- **Settings**: click the burger menu to open aircraft, start mode, time, map, enemy toggle, play again, view, sound, and audio mix controls.
- **W / S** or **Up / Down**: inverted-Y pitch control
- **A / D** or **Left / Right**: roll
- **Q / E** or **Page Up / Page Down**: yaw
- **Shift / Ctrl**: increase throttle / deploy airbrakes. The throttle bar shows SPD BRK below zero, IDLE at zero, MIL through the 80% detent, and A/B above it on equipped aircraft. MIL percentage is relative to the detent; A/B percentage is the overall throttle setting.
- On equipped aircraft, afterburner engages automatically above 80% throttle and burns fuel at a greatly increased rate.
- **T / F / G**: cycle target, fire a missile at a locked target, and deploy a flare charge (F-22 and F-35C). Each charge releases five glowing flares below the aircraft, one every 0.5 seconds, leaving smoke trails; multiple charges are queued. Flares inherit aircraft velocity and fall under gravity after release. In the F-22 and F-35C, hold left mouse to fire the gun, right-click to fire a missile, and middle-click to deploy flares. Other aircraft retain left-click missile fire.
- **Mobile landscape**: use the left thumbstick for pitch and roll, and the throttle slider (negative values deploy airbrakes; values above 80% engage afterburner on equipped aircraft). **TGT** cycles targets; **FIRE** launches a missile, **FL** deploys a flare charge, and holding **GUN** fires the gun on equipped aircraft. The sound button mutes or restores audio; other controls are in Settings. Rotate to landscape to play.
- During flight, Ctrl+A/D/E/F/G/H/M/P/Q/R/S/T/W are suppressed as browser shortcuts so their flight controls still work with Ctrl held. Other shortcuts remain available, as do shortcuts in editable fields; browsers may reserve some combinations. Leaving or refreshing during an active flight prompts for confirmation when supported by the browser. Context menus, dragging, selection, and mouse-wheel scrolling are suppressed on the flight canvas during desktop play.
- **Hold R**: look behind the aircraft; release to return to the selected view.
- **P**: pause or resume the simulation; audio continues while paused.
- **Hold Space and move the mouse**: orbit the camera freely around the aircraft, starting from the current view and including over and under it. Release Space to return to the selected rear or front view. Flight controls remain active during free view. Near the ground, the camera remains above the surface.
- **Mouse wheel**: zoom the camera in or out, from 50% to 400%. Zoom snaps to the default 100% when crossing it; scroll again to continue past it. The zoom level appears in the upper-right corner whenever it differs from 100%.
- **M** or **Mouse control** in Settings toggles mouse pitch/roll control and locks the pointer. Move the mouse to steer; faster movement gives more input. Press Escape to release the pointer and disable mouse control. The help panel shows when mouse control is enabled. Mouse input is normalized and combined with keyboard controls; it does not control yaw. Left clicks do not toggle mouse control.

Use **View: Rear / Front** to switch the chase camera side. **Sound: On / Off** enables or disables all audio. **Radio: On / Off** independently controls the mission voice cues and background radio chatter, and is enabled by default. Radio chatter starts five seconds after the startup voice cues finish, then pauses for 20 seconds between plays. The F-22 and F-35C share a continuous engine sound; the F-22 plays a startup cue before the loop. A throttle reduction plays one engine power-down cue at 70% of its previous level; after reducing throttle to 10% or lower, increasing it restarts the engine sound. Audio playback starts on the first user interaction when required by browser autoplay policies. **Audio assets and playback settings** are centralized in the sound registry and audio manager. The **Mix** slider sets the balance from sound-only at 0, evenly split at 5, to music-only at 10; it defaults to 6. The tracks in `public/soundtracks/` play sequentially in an endless loop.

The Graphics menu's **Camera alignment** offers **Aircraft** (default), which follows the aircraft through turns and rolls; **Horizon level**, the legacy world-up, smoothly following camera; and two **Flight path** modes, which smoothly follow the direction of travel so aircraft attitude changes remain visible. Flight path can stay horizon level or roll with the aircraft. At very low speeds, both Flight path modes follow aircraft orientation instead. Near the ground the camera stays above the surface in all modes.

On supported browsers, system and hardware media controls can play, pause, or skip soundtrack tracks. They do not override the Sound setting.

Use the aircraft selector to switch between presets. This is an early prototype: its aerodynamic and aircraft models are deliberately approximate and are not intended for real-world flight training.

Runway and terrain landings are safe with descent speed at or below 5 m/s, pitch within 20°, and bank within 15°. Harder or more tilted touchdowns, water impacts, and building strikes cause a crash and explosion. The aircraft stops after a crash; click or tap the crash screen, use **Play again**, or press **Enter** to fly again. Collision detection approximates the aircraft with a ground clearance and a building collision radius.

The Mission menu's **Mission** selector offers **Carrier vs Carrier** (default) and the original **Wave Defense**. Carrier vs Carrier uses the carrier map and F-35C anti-ship loadout. An enemy carrier starts approximately 25 km ahead; its red square on the radar stays at the edge when out of range. Destroy it with two LRASM hits before enemy fighters hit your carrier twice. Fighters can attack your ship within 6 km; shoot them down to protect it. The HUD shows both carriers' health and warns when missiles are aimed at the friendly carrier. In Wave Defense, the existing five-wave objective and free choice of aircraft and map remain available.

The **Enemies: On / Off** setting controls enemy encounters; turning enemies off immediately removes active enemies and missiles, including attacks on the friendly carrier. The Mission menu has independent **Your missile guidance** and **Enemy missile guidance** settings (80–100%, default 95% and 85%). These specify the maximum chance of retaining guidance against a qualifying evasive turn, not the chance of hitting: seeker view, missile turning limits, range, flight time and flares can still cause a miss, even at 100%. For each side, continuous tracking raises retention from 70/95 of the selected maximum at acquisition to the maximum after 3.6 seconds. The HUD shows the player's current guidance retention; missiles retain their launch-time settings. The separately selectable **Always Hit Cheat** defaults off and guarantees player air-to-air missile impacts when enabled.

**Crazy Mode**, off by default, restarts the encounter with endless waves of slower, one-hit enemies. They still fire missiles, but their missiles cannot damage the player or friendly carrier. Enabling it refills fuel and equipped ammunition and keeps them from depleting; aircraft without a weapon do not gain one. Turning it off restarts the normal encounter and resumes consumption. The Enemies setting still controls whether enemies appear.

The HUD shows a heading-up radar with enemy aircraft, a blue dot for the carrier, and target-lock progress, plus brackets around all enemies and an acquisition/locked cue for the selected target. The carrier dot stays at the radar edge to indicate its direction when out of range. Both fighters carry six internal AIM-120s and six flare charges; the F-22 also carries two internal Sidewinders. Acquire a target within the forward 30° seeker cone and 18 km, then press **F** to fire. When Sidewinders are equipped, either fighter automatically selects one within 8 km, or within 18 km when the AIM-120s are exhausted; otherwise it fires an AIM-120. The HUD shows total missiles and remaining AIM-9s. Bay deployment takes 0.6 seconds before ignition. The Sidewinder is an approximate modern AIM-9X with an 18 km travel limit, 850 m/s maximum speed and a simplified 170 m/s² acceleration; actual performance depends on launch conditions. The supplied [AIM-9B model by Tesseract](https://skfb.ly/ossLK), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), is a visual stand-in for the AIM-9X. Sources: [Sidewinder variants and motor](https://www.designation-systems.net/dusrm/m-9.html) and [AIM-9 specifications](https://en.wikipedia.org/wiki/AIM-9_Sidewinder). Five waves bring one, two, three, four, and five enemy aircraft. The first three use randomized approach angles within a 40° forward cone plus formation offsets; the last two approach from randomized directions around the player. When a consumable reaches 25% or less, the next wave waits for a successful reload; existing enemies remain active. After reloading, the next wave waits for a one-second reloaded banner and a three-second pause, as well as for existing enemies to be defeated. Mission tuning is grouped in `src/mission.ts`. Enemy fighters can launch guided missiles; the radar, **MISSILE INCOMING** banner, and warning tone indicate an active threat. Lock acquisition, missile launches, flares, near misses, and enemy hits each have distinct sound cues, and enemy hits trigger an explosion animation. The near-miss cue warns when an incoming missile is predicted to pass within 250 m in about one second. A missile hit damages the player, and three hits cause a crash. Aircraft without a missile loadout still face enemy fighters but cannot lock or fire weapons.

Fuel starts full. Aircraft configurations define approximate empty mass, fuel capacity and burn rates, and missile/flare masses. Fuel burn, released stores, and fired gun rounds reduce aircraft mass, changing translational acceleration, stall speed, G-load, and approximate rotational inertia. F-35 rounds add the modeled 0.223 kg projectile mass; F-22 cartridges add 0.260 kg each. When fuel, missiles, flares, or gun ammunition are at or below 25%, the HUD shows resupply requirements. Depart the starting point, then make an airborne pass over the runway or carrier at no more than the current stall speed, 5–250 m AGL, and within 250 m horizontally. A successful pass refills fuel and ammunition.

The F-22 and F-35C Mission menus offer **Stealth air-to-air** (the default internal stores described above) and **Beast mode**. Beast mode adds four external AIM-120s to either aircraft and two external Sidewinders to the F-35C. Changing loadout restarts the flight. External AIM-120s fire before internal AIM-120s, and all stores reappear on resupply. The F-35C uses the available F-35A model as a visual stand-in; its mass, fuel capacity and wing area are approximate F-35C values, while other flight characteristics remain simplified. [F-35 variant specifications](https://en.wikipedia.org/wiki/Lockheed_Martin_F-35_Lightning_II#Differences_among_variants).

The F-35C also has an **Anti-ship** loadout: two underwing AGM-158C LRASMs, two external Sidewinders, and six internal AIM-120s. In Carrier vs Carrier, fly within 15 km of the enemy carrier and place it in the forward lock cone; use **T** to cycle between ship and aircraft targets and **F** to fire. Selecting the carrier fires an LRASM; selecting aircraft uses the usual air-to-air weapons. LRASMs are replenished by resupply. Their depletion requests resupply but does not by itself pause the next fighter wave in this mission. The loadout can also be selected in Wave Defense, which has no ship target.

LRASM mass is modeled as 1,250 kg each, length as 4.26 m, and cruise speed as 310 m/s, based on the estimates in [AGM-158C LRASM](https://en.wikipedia.org/wiki/AGM-158C_LRASM). The 15 km **launch** limit and two-hit carrier health are arcade choices, not real-world specifications; the cited article estimates a much longer operational range. Guidance and external-store drag are simplified, and this loadout's external pylons use the same gameplay drag and radar signature as Beast mode. The supplied [LRASM model by samadsamadi](https://skfb.ly/pLz9F) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

For gameplay, enemy fighters detect and pursue the F-22 and F-35C within 8 km in stealth loadout or 12 km in beast mode. The beast signature remains after external missiles are fired because the pylons remain. Enemies can track a detected aircraft in their forward cone and fire after acquiring a lock; their initial firing cooldown is 3 seconds, followed by 7 seconds between shots. **ENEMY TRACKING** appears beneath the radar while an enemy is tracking the player. These ranges are arcade tuning, not measured radar performance; the player's 18 km lock range and missile guidance are unchanged. Other aircraft retain their previous enemy detection and firing behavior.

Beast mode also adds approximate parasitic drag: each pylon contributes 0.025 m² of drag area and each mounted missile adds 0.04 m². Drag force scales with air density and speed squared. Missile drag disappears when fired and returns on resupply; the pylons remain until the loadout is changed. These are gameplay estimates, not measured aerodynamic data; pylon mass is not modeled.

The F-35C retains the previous 181-round, 3,300-round-per-minute GAU-22/A gun as an arcade approximation; the real F-35C has no internal gun and uses an optional external pod. The F-22's M61A2 carries 480 rounds and fires 6,000 rounds per minute. Both use the same simplified projectile and F-35 gun sound; the simulated muzzle velocity is 970 m/s. The bottom HUD shows remaining rounds beside the missile count. In rear view, the camera follows the gun direction with the crosshair centered, except in either Flight path alignment; in Flight path, free or front view the crosshair follows the projected direction and disappears when it is outside the camera view. A yellow **GUN LEAD** circle appears for a locked target when an intercept is calculated and on screen: steer the crosshair onto it to aim. The prediction assumes the target maintains its current velocity and accounts for projectile drop and drag; turns can invalidate it. The model inherits aircraft velocity and approximates gravity, altitude-dependent air density and drag, with visible tracers and five-hit arcade enemy damage. The Mission menu's gun hit radius sets the distance from an enemy's center within which a round hits, from 7 to 250 m (default 18 m for the F-22, 25 m for the F-35C). Overrides are remembered separately for each aircraft. Drag, dispersion, gun alignment and target damage are simplified, not validated real-world ballistics. Gun ammunition is replenished at resupply. Sources: [General Dynamics](https://www.gd-ots.com/armaments/aircraft-guns-gun-systems/gau22a/), [GAU-12/GAU-22 overview](https://en.wikipedia.org/wiki/GAU-12_Equalizer), and [M61 Vulcan](https://en.wikipedia.org/wiki/M61_Vulcan).

The HUD flashes a red **STALL** warning and the alarm sounds continuously when the aircraft exceeds its critical angle of attack. Aircraft physics configurations may optionally specify `stallAoADeg`, `clMax`, and `aspectRatio`; otherwise approximate defaults are used.

Choose a **Start** mode and press **Reset** to start in that configuration. **Ground takeoff** is the default (zero speed and throttle), **FL100** starts at 10,000 ft with half the configured maximum Mach and 80% throttle, and **FL350** starts at 30,000 ft with 95% of the configured maximum Mach and 100% throttle. Airborne start speeds are raised when necessary to reach 1.25 times the estimated stall speed. Switching aircraft also applies the selected start mode. The game prevents ground-start combinations that the aircraft does not support.
