# Drift Grand Prix

English | [简体中文](README.zh-CN.md)

A local party racing game. One computer shows every player's view in split screen, and each phone is a steering wheel: tilt to steer, two pedals for gas and brake. Up to 8 cars, with computer drivers filling empty seats. The in-game text is Chinese.

## Start
1. Double-click `Start Racing.command`, or run `npm install` and then `node server.js`, and open http://localhost:4400 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install dependencies.
2. Put the phones on the same Wi-Fi and scan the QR code.
3. The phone will warn about the certificate. That is expected: tilt sensors only work over HTTPS, and a local server can only use a certificate it made itself. On iPhone choose Show Details → visit this website; on Android choose Advanced → Proceed.
4. Enter a name, tap 上车 (Join) and allow motion access. The first phone to join can start the match.

## Controls
| Action | Phone |
| --- | --- |
| Steer | Hold the phone sideways and turn it like a wheel |
| Gas / brake | Right / left pedal; keep braking after a stop to reverse |
| Drift | Hold gas and tap brake in a corner; release for a boost. The further the car turns while sliding, the longer the boost (blue, orange, pink) |
| Slipstream | Sit right behind a car; when the arc fills you get a slingshot |
| Use item | Tap the item card in the middle |

No phone? Add keyboard players in the lobby (WASD + E, or arrows + right Shift). Items are nitro, bomb, oil, shield, rocket and EMP. A dropped oil slick or a shield stops an incoming rocket.

## Driving
- Lift or brake before a corner and the nose turns in harder; boosting makes the car push wide.
- Under your name: lap time, then the live gap to your own best lap. Green is faster.
- Above your position: the gap to the car ahead, or your lead. The arrow at the bottom is a car close behind, in its own colour, and a red alarm means a rocket is coming.
- The computer keeps a lap record for each track in this browser, with mirrored tracks separate.
- Computer drivers follow a calculated racing line, brake for corners, drift and use your slipstream. Lower levels are less precise and have a lower top speed; the hardest level at most matches yours.

## Tracks and scoring
Twelve short tracks: Paris, Sedona, Grand Canyon, Brooklyn Bridge, Manhattan, New Orleans, Highway 1, San Diego, plus a beach, a sunset canyon, a snowy pass and a neon city. The eight real places all cross themselves, either at a level crossing with cross traffic or over a bridge.

A match is 2, 4, 6 or 8 rounds of 3, 5 or 8 laps. Each round pays 12, 9, 7, 5, 4, 3, 2, 1 points by position, plus 1 for the fastest lap, and the last round can count double.

## Leaving early
- Players: 菜单 → 退出比赛 on the phone. The screen splits again for whoever is left, and you can rejoin for the next round.
- Host: the 暂停 / 结束 button on the computer, or Esc, to resume, restart the round, end now with standings from the finished rounds, or remove a player. The first phone to join can also end the match.

## Graphics
Switch 画质 (graphics) in the lobby or the pause menu; it applies at once.
- 流畅 (Smooth, default): reflections, clear-coat paint, road grain and simple car shadows on every track, plus light glow on the night tracks (Manhattan, New Orleans, neon city). Contact shadows and street lighting are computed once while a track loads; plants sway in the wind and the sea has shallows and surf.
- 精致 (Fine): adds real-time shadows from cars and moving obstacles. It falls back to Smooth by itself if the graphics card cannot keep up.

Resolution also drops automatically to protect the frame rate. Alt+F shows the frame rate.

## Development
`public/js/sim/` holds the tracks, physics and items and runs without graphics; `public/js/host/` is the computer screen; `public/js/pad.js` is the phone; `server.js` serves the pages and relays input. Run `npm test` for the tests and `node test/fake-phones.mjs 4` to simulate four phones.

The engine sound uses the synthesizer from [mrdoob/Starter-Kit-Racing](https://github.com/mrdoob/Starter-Kit-Racing) (MIT), kept unmodified with its licence in `public/js/vendor/engine-worklet.js`.
