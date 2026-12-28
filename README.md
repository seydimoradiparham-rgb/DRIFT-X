# DRIFT-X

[![Build](https://github.com/seydimoradiparham-rgb/DRIFT-X/actions/workflows/build.yml/badge.svg)](https://github.com/seydimoradiparham-rgb/DRIFT-X/actions/workflows/build.yml)

A neon-night 3D drift-driving game for the browser, built with React, TypeScript and Three.js.

## Features

- Procedural 3D city circuit with neon edge lighting
- Rear-wheel-drive-inspired arcade handling and handbrake drifting
- Live drift score, combo multiplier and drift-angle telemetry
- Neon start/finish gate, lap counter, live lap timer, previous-lap result, session clock and locally saved best lap
- Tire smoke and fading tire marks
- Rechargeable nitro boost
- Chase camera with speed-sensitive field of view
- Off-track grip and speed penalties
- Personal-best score saved locally in the browser
- Engine audio with a mute control
- Keyboard and touch-screen driving controls, including P / Escape pause shortcuts
- Clear fallback message when WebGL cannot initialize
- Persistent graphics quality presets: Performance and Quality (desktop)
- Mobile-friendly rendering settings with conservative defaults
- Compact devices use a reduced decorative point-light count to ease GPU lighting work
- Three.js game module is loaded on demand to keep the initial interface bundle lighter

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | W / Up Arrow | GAS |
| Steer | A / D or Arrow Keys | Left / Right |
| Handbrake drift | Space | DRIFT |
| Nitro boost | Hold Shift while accelerating | NOS |
| Reverse / brake | S / Down Arrow | REV |
| Reset car | R | RESET button |
| Pause / resume | P / Escape | UI button |

## Development

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Create a production build:

```bash
npm run build
```

## Compatibility and notes

- Use a recent desktop or mobile browser with WebGL enabled.
- The first start gesture enables the synthesized engine audio; use SOUND ON/OFF to control it.
- The game uses an arcade driving model, not a full vehicle simulation.
- Personal-best data is stored locally in the browser and is not synced between devices.
- On smaller devices, rendering quality is reduced automatically to keep controls responsive.
- The game pauses when its browser tab is hidden or the browser window loses focus; press P or Escape, or use the resume button, to continue.
- Invalid or unavailable local best-score values are ignored safely.
