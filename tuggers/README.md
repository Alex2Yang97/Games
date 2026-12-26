# Star Tuggers

English | [简体中文](README.zh-CN.md)

A space-mining scramble for up to 8 players on one screen. Everyone flies a small tug, drills through rock in any direction, tows ore home on a tether, and steals from the others. The computer shows the mine and each phone is a gamepad; bots fill empty seats. The game is in English and Chinese.

## Start
1. Double-click `Start Tuggers.command`, or run `npm install` and then `node server.js`, and open http://localhost:4700 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install one dependency.
2. Put the phones on the same Wi-Fi, scan the QR code and enter a name. No phone? Add up to two keyboard players in the lobby.
3. Try your tug in the lobby. Start from the computer, or from the first phone that joined.

If macOS asks whether Node may accept incoming connections, choose Allow.

## Controls
| Action | Phone | Keyboard 1 | Keyboard 2 |
| --- | --- | --- | --- |
| Fly and drill | Drag on the left half | WASD | Arrows |
| Tether; press again to let go | Tether | Space | Enter |
| Boost | Boost | Left Shift | Right Shift |

Esc pauses.

## How to steal
- You can drill through all rock; the dark, studded kind is slower. Everyone can use the tunnels you leave.
- Heavier ore is slower to tow, and faster with several tugs. Rivals on the same ore are in a tug-of-war; after 5 seconds the tethers snap.
- Boost into rivals to stun them, or across a tether to cut it. Hitting a rival with your tether also makes them let go.
- Ore keeps sliding when you let go, so you can fling it into a dock.

| Ore | Value | Notes |
| --- | --- | --- |
| Glowsand | 1 | Light |
| Prism | 3 | |
| Bubblestone | 4 | Nearly weightless |
| Emberheart | 7 | Heavy |
| Comet | 15 | Crosses the mine once |
| Star core | 20 | Very heavy; tow it together |
| Mystery geode | 1–12 | Revealed at the dock |
| Thunderfruit | 0 | Explodes 4 seconds after you grab it; costs the dock it lands in up to 6 points |

## Modes
- **Solo haul:** one dock each; the highest value when time runs out wins.
- **Red vs Blue:** one dock per team; the higher total wins.
- **Crew shift:** everyone together, 80 seconds per quota, 5 stages. Grubs come to eat the ore; ram them to stop them.

Meteor showers, comets and blackouts happen at random; you can turn them off in the lobby. In the first two modes, ore counts double for the last 30 seconds.

A phone that drops out is driven by a bot until it reconnects. Players who join mid-round play from the next one.

## Development
- `public/js/sim/`: rules, mine generation, the ore table and bots; runs without graphics.
- `public/js/host/`: the computer screen. All art and sound is generated in code; there are no image or audio files.
- `public/js/pad.js` is the phone, `public/js/i18n.js` the translations, `server.js` serves the pages and relays input.
- `npm test` runs the tests, `node test/balance.mjs` shows win rates between bots, `node test/fake-phones.mjs 3` simulates phones.
