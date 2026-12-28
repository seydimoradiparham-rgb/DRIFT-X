# DRIFT-X

A neon-night 3D drift-driving game for the browser, built with React, TypeScript and Three.js.

## Features

- Procedural 3D city circuit with neon edge lighting
- Rear-wheel-drive-inspired arcade handling and handbrake drifting
- Live drift score, combo multiplier and drift-angle telemetry
- Tire smoke and fading tire marks
- Rechargeable nitro boost
- Chase camera with speed-sensitive field of view
- Off-track grip and speed penalties
- Personal-best score saved locally in the browser
- Engine audio with a mute control
- Keyboard and touch-screen driving controls
- Mobile-friendly rendering settings

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | W / Up Arrow | GAS |
| Reverse / brake | S / Down Arrow | — |
| Steer | A / D or Arrow Keys | Left / Right |
| Handbrake drift | Space | DRIFT |
| Nitro boost | Hold Shift while accelerating | NOS |
| Reverse / brake | S / Down Arrow | REV |
| Reset car | R | RESET button |
| Pause / resume | UI button | UI button |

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

## Notes

The current driving model is an arcade prototype, not a full vehicle simulation. Personal-best data is stored in the browser's local storage and is not synced between devices.
