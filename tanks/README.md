# Tank Battle

English | [简体中文](README.zh-CN.md)

Tank battles for up to 8 players on one screen. The computer shows the field and each phone is a gamepad; bots fill empty seats. The game is in English and Chinese, and you can change the art style at any time, even in the middle of a match.

## Start
1. Double-click `Start Tanks.command`, or run `npm install` and then `node server.js`, and open http://localhost:4600 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install one dependency.
2. Put the phones on the same Wi-Fi, scan the QR code and enter a name. No phone? Add up to two keyboard players in the lobby.
3. Try your tank in the lobby. Start from the computer, or from the first phone that joined.

If macOS asks whether Node may accept incoming connections, choose Allow.

## Art styles
| Style | Look |
| --- | --- |
| Retro pixels | 8-bit console on a CRT |
| Modern | Lighting, smoke, track marks and craters |
| Neon night | Glowing outlines and trails |
| Sketchbook | Wobbly ink and crayon on graph paper |

Switch in the lobby, with the Style button, with the T key, or from the menu on the first player's phone. Sound effects, music and the phone screens change too.

## Modes
- **Defend the base:** everyone together against waves of enemy tanks, for 6 stages. Each player has 5 lives and gains one per stage.
- **Free-for-all:** the most kills when time runs out wins.
- **Red vs Blue:** destroy the other base to win. If time runs out, base health and then kills decide.

## Controls
| Action | Phone | Keyboard 1 | Keyboard 2 |
| --- | --- | --- | --- |
| Move | Drag on the left half | WASD | Arrows |
| Fire (hold to repeat) | Fire | Space | Enter |
| Dash | Dash | Left Shift | Right Shift |

Esc pauses. Shells cancel each other out, brick walls break, steel only breaks at full firepower, bushes hide you and ice is slippery.

**Items:** firepower (three levels), extra armor, shield, turbo, freeze, airstrike, base repair and extra life. Airstrike and extra life only appear when defending the base.

A phone that drops out is driven by a bot until it reconnects. Players who join mid-match play from the next match.

## Development
- `public/js/sim/`: rules, maps and bots; runs without graphics. Maps are text drawings in `maps.js`.
- `public/js/host/`: the computer screen. Each art style is one `style-*.js` file. To add one, write a file with the same functions, then register it in `view.js`, in `STYLES` in `shared.js`, in `themes.css`, and in the sound tables in `audio.js`.
- `public/js/pad.js` is the phone, `public/js/i18n.js` the translations, `server.js` serves the pages and relays input.
- `npm test` runs the tests, `node test/balance.mjs` shows win rates between bots, `node test/fake-phones.mjs 3` simulates phones.
