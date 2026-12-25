# Redline

English | [简体中文](README.zh-CN.md)

A realistic-looking local street racer. One computer shows every player's view in split screen, and each phone is a steering wheel. Weave through traffic, shake off the police and get past their roadblocks. Up to 8 cars, with computer drivers filling empty seats. The in-game text is Chinese.

## Start
1. Double-click `Start Redline.command`, or run `npm install` and then `node server.js`, and open http://localhost:4900 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install dependencies.
2. Put the phones on the same Wi-Fi and scan the QR code.
3. The phone will warn about the certificate. That is expected: tilt sensors only work over HTTPS, and a local server can only use a certificate it made itself. On iPhone choose Show Details → visit this website; on Android choose Advanced → Proceed.
4. Enter a name, tap 上车 (Join), allow motion access, then pick a colour and a car. The first phone to join can start the match.

A recent computer is recommended; the game was developed on an M3 Pro.

## Controls
| Action | Phone | Keyboard 1 | Keyboard 2 |
| --- | --- | --- | --- |
| Steer | Hold the phone sideways and turn it like a wheel | A / D | ← / → |
| Gas | Hold 油门 with the right thumb | W | ↑ |
| Nitro | Slide the right thumb up | Left Shift | Right Shift |
| Brake, reverse | Hold 刹车 with the left thumb | S | ↓ |
| Handbrake drift | Slide the left thumb up | Space | / |

Phones without tilt sensors switch to touch steering. Drifts, near misses, driving against traffic and wrecking police cars all refill nitro. Tucking in behind another car gives a slipstream boost.

There are three cars: 均衡 (balanced), 极速 (highest top speed, tricky in corners) and 操控 (quick off the line and in corners, slower on straights).

## Police
Police cars chase, ram and push you into walls, and set up roadblocks and spike strips ahead. The arrest bar fills while you are slow next to a police car or keep getting rammed; when it is full you are held for 3 seconds. Wrecking a police car gives a lot of nitro. The lobby setting is off, normal or crazy.

## Tracks and scoring
Five tracks: a rainy downtown at night, a sunset coast road, a misty forest, a red-rock canyon and a harbour at dusk. A track that comes up again in the same match is mirrored.

A match is 1, 3, 5 or 8 rounds of 1–3 laps. Each round pays 15, 12, 10, 8, 6, 4, 3, 2 points by position, plus 2 each for the highest speed, the most drifting and the most police cars wrecked. The last round can count double.

## Leaving early
- Players: 菜单 → 退出比赛 on the phone. The screen splits again for whoever is left, and you can rejoin for the next round.
- Host: the 暂停 / 结束 button on the computer, or Esc, to resume, restart the round, end now with standings from the finished rounds, or remove a player. The first phone to join can also end the match.

## Graphics
Switch 画质 (graphics) in the lobby or the pause menu. 精致 (Fine) uses a higher resolution and adds ambient occlusion; use 流畅 (Smooth) if the computer struggles. Resolution also adjusts itself to protect the frame rate. Alt+F shows the frame rate.

## Development
`public/js/sim/` holds the tracks, physics, computer drivers and police and runs without graphics; `public/js/host/` is the computer screen; `public/js/pad.js` is the phone; `server.js` serves the pages and relays input. Run `npm test` for the tests and `node test/fake-phones.mjs 5` to simulate five phones.

## Credits
- The sports car is adapted from "Car Concept" by Eric Chadwick (Darmstadt Graphics Group GmbH, 2024), based on a public-domain model by Unity Fan, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was simplified, merged and repainted for this game.
- Skies, ground and rock textures, trees, shrubs, stones and concrete barriers are from [Poly Haven](https://polyhaven.com) (CC0), compressed and simplified.
- Buildings, traffic, signs, the harbour and all sounds are generated in code. Shop names on the signs are made up.
