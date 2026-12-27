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
| Change camera (near, far, bonnet) | Tap 视角 | C | . |
| Look back | Hold 回看 | Q | , |

Phones without tilt sensors switch to touch steering. Drifts, near misses, driving against traffic and wrecking police cars all refill nitro. Tucking in behind another car gives a slipstream boost.

- Normal cornering: lift off the gas, then brake, for the most grip. Tapping the brake while still on the gas kicks the tail out.
- Launch: holding the gas during the countdown raises the revs. Be in the green part of the rev counter when the race starts for a faster launch; too many revs spin the tyres.
- Corner signs: 150, 100 and 50 are the metres left before the corner, and red arrow boards stand on the outside of it. The guide line on the road turns red when you should brake. In the lobby it can be off, shown only when you need to brake, or always on.
- The shoulder has less grip. Dents and scratches are only cosmetic.
- Brush a barrier at a shallow angle and you slide along it. Hit it head-on, or hit another car hard enough, and your car rolls; about 2.5 seconds later it is back on the track. Rolling a rival earns nitro.
- Traffic can be knocked spinning or flipped, and one crash can set off the next. Anything between the camera and your own car fades out so the road stays visible.

## Vehicles
| In game | What it is like |
| --- | --- |
| 均衡跑车 (balanced) | Even at everything, easiest to start with |
| 极速跑车 (top speed) | Fastest on straights, tricky in corners |
| 操控跑车 (handling) | Quick off the line and in corners, slower on straights |
| 肌肉车 (muscle car) | Hard launch, loose tail, drifts earn nitro faster |
| 拉力车 (rally car) | Keeps its grip on wet roads, easiest to hold in a drift |
| 越野车 (off-roader) | Heaviest and toughest, hits police cars hardest, recovers faster from flat tyres |
| 超级摩托 (superbike) | Launches very hard and is narrow enough to thread between cars, but falls easily |
| 巡航摩托 (cruiser) | Steadier than the superbike, lower top speed |

Motorbikes lean into corners, and hard leaning earns nitro the way drifting does. A heavy hit throws the rider off; after about two seconds the bike is back up and moving.

## Time attack
Set 玩法 to 计时赛 in the lobby: no police, no traffic, cars pass through each other, and the ranking goes by fastest lap. A see-through ghost car replays the track record, then your own best lap once you have set one. A green minus next to the lap time means you are ahead of it.

Lap records and their driving lines are kept in the computer's browser. Both modes can set a record, and mirrored tracks have their own.

## Police
Police cars chase, ram and push you into walls, and set up roadblocks and spike strips ahead. The arrest bar fills while you are slow next to a police car or keep getting rammed; when it is full you are held for 3 seconds. Wrecking a police car gives a lot of nitro. The lobby setting is off, normal or crazy.

## Tracks and scoring
Five tracks: a rainy downtown at night, a sunset coast road, a misty forest, a red-rock canyon and a harbour at dusk. A track that comes up again in the same match is mirrored.

A match is 1, 3, 5 or 8 rounds of 1–3 laps. Each round pays 15, 12, 10, 8, 6, 4, 3, 2 points by position, plus 2 each for the fastest lap, the highest speed, the most drifting and the most police cars wrecked (time attack only pays for speed and drifting). The last round can count double. Turn off 落后追赶 in the lobby to stop cars that are behind from getting extra speed.

## Leaving early
- Players: 菜单 → 退出比赛 on the phone. The screen splits again for whoever is left, and you can rejoin for the next round.
- Host: the 暂停 / 结束 button on the computer, or Esc, to resume, restart the round, end now with standings from the finished rounds, or remove a player. The first phone to join can also end the match.

## Graphics
Switch 画质 (graphics) in the lobby or the pause menu. 精致 (Fine) uses a higher resolution and adds ambient occlusion; use 流畅 (Smooth) if the computer struggles. Resolution also adjusts itself to protect the frame rate. Alt+F shows the frame rate.

## Development
`public/js/sim/` holds the tracks, physics, computer drivers and police and runs without graphics; `public/js/host/` is the computer screen; `public/js/pad.js` is the phone; `server.js` serves the pages and relays input. `tools/` builds the vehicle models: `node tools/bake.mjs` rebuilds all of them, or add names such as `sport cruiser`. Run `npm test` for the tests and `node test/fake-phones.mjs 5` to simulate five phones.

## Credits
- The three sports cars are adapted from "Car Concept" by Eric Chadwick (Darmstadt Graphics Group GmbH, 2024), based on a public-domain model by Unity Fan, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The model was simplified, merged and repainted for this game.
- Skies, ground and rock textures, trees, shrubs, stones and concrete barriers are from [Poly Haven](https://polyhaven.com) (CC0), compressed and simplified.
- The muscle car, rally car, off-roader, both motorbikes and their riders, and the saloon, SUV, van and truck in traffic are original designs made by the scripts in `tools/`.
- Buildings, signs, the harbour and all sounds are generated in code. Shop names on the signs are made up.
