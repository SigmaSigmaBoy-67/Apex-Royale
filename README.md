# Apex Royale 3D

A solo third-person battle royale against 32 bots, with Build and Zero Build modes.

## Play

Extract the archive and open `play.html` in a desktop browser with WebGL 2. Select a mode, choose **Play match**, and click the game to capture the mouse. If the browser denies pointer lock on local files, hold the right mouse button to look around.

Build mode has harvesting, structures and edits. Zero Build gives everyone a 50-point overshield that recharges after five seconds without combat damage. Storm and fall damage subtract health directly. Both modes use the same island, loot, deployment flight, glider, and shrinking storm.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Walk and steer |
| Shift + forward | Sprint. At exhaustion, keep walking. Release Shift and press it again after recovery. |
| Ctrl | Slide while sprinting, otherwise toggle crouch |
| Space | Jump, drop from the transport, or control the glider |
| Mouse / right click | Look / aim |
| Left click / R | Fire or use / reload |
| E | Pick up loot or open a container |
| F / 1–5 | Equip pickaxe / inventory slot |
| Q / Z X C V T / G | Toggle build / select piece / edit (Build mode) |
| M / B / P | Map / emotes / pause |

## Develop

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
npm test
npm run lint
npm run build
```

The game runs entirely in the browser. The developer build uses Vite and Three.js.
