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

Phones without tilt sensors switch to touch steering. 转向辅助 (steering assist) is on by default: it gently keeps the car pointed along the road to damp weaving, and lets go during drifts. Experienced drivers can turn it off on their own phone's waiting page to corner slightly faster. Drifts, near misses, driving against traffic and wrecking police cars all refill nitro. Tucking in behind another car gives a slipstream boost.

- Normal cornering: lift off the gas, then brake, for the most grip. Braking force comes from tyre grip: 100 km/h to a stop takes about 26 m, longer in the wet, and brakes work less well mid-corner, so finish braking before you turn in. Tapping the brake while still on the gas kicks the tail out.
- Launch: holding the gas during the countdown raises the revs. Be in the green part of the rev counter when the race starts for a faster launch; too many revs spin the tyres.
- Corner signs: 150, 100 and 50 are the metres left before the corner, and red arrow boards stand on the outside of it. The guide line on the road turns red when you should brake. In the lobby it can be off, shown only when you need to brake, or always on.
- Linked drifts: while drifting on the throttle, snap the steering all the way to the other side and hold it. The tail swings across and the drift carries on the other way. Each switch raises the drift score by a quarter (up to double) and adds a little nitro. To just end a drift, counter-steer and straighten up.
- Traction limits acceleration too: in puddles, on the shoulder and over crests the spare power spins the wheels instead. All-wheel drive loses the least, rear-drive cars the most.
- Low-speed stunts: hold gas and brake at a standstill for a burnout, then steer to spin around the front wheels; gas plus handbrake makes a wider circle. Below 50 km/h, full lock plus handbrake turns the car around. After a crash, reverse up to speed, steer hard and tap the handbrake: the nose swings round to the front and you can drive off.
- Downforce and braking differ by car. The low, winged grip and hyper cars hold on in fast corners and stop shorter; the muscle car and the off-roader are fine in slow corners but need an earlier lift and earlier braking at speed.
- Each wheel has its own suspension. Braking dips the nose and loads the front tyres, and flooring it spins the rear ones. On the shoulder only the wheels that are off the road lose grip, and the car pulls to that side. Hills cost speed on the way up and give it back on the way down; the car goes light over a crest and presses into a dip. Stability control lets you brake hard while turning without spinning, and stays out of the way when you drift.
- Puddles downtown, on the alpine road and in the harbor are real water, always in the same places. Above roughly 45 km/h they lift the tyres: hit one with the wheels on one side and the car pulls that way, hit one mid-corner and it runs wide. The proper racing line through tight corners stays clear of them, and the rally car copes best.
- Cones, barrels, drums, crates, bins and marker posts on the shoulder can be knocked flying and barely slow you down. Time attack leaves them out.
- Hard hits crumple the body where it was struck: noses fold, sides cave in, roofs flatten and wheels are knocked out of line. Bumpers, bonnets, doors, mirrors and wings can come off. Heavy damage also changes how the car drives: a smashed nose loses power and steams, and a bent side pulls the car that way. Light knocks don't count, and the worst damage costs about a second a lap. The 车损 (damage) setting in the lobby can make it cosmetic only; motorcycles and time attack are unaffected. A car that wrecks comes back repaired.
- Paint and glass show the street and the cars around you, including their lights.
- The steel guardrails on the open roads bend when hit and soak up part of the impact, and the dents stay until the race ends. The concrete walls downtown and in the harbor do not give; they only pick up scrape marks.
- Ramming the side of another car's tail makes it swing out: the harder the hit and the lighter the car, the wider it goes. Countersteer and you can catch it within a second or two. It works on police cars too.
- Brush a barrier at a shallow angle and you slide along it. Hit it head-on, or hit another car hard enough, and your car rolls; about 2.5 seconds later it is back on the track. Rolling a rival earns nitro.
- Steering is equally precise at any speed: half a turn uses half the grip, so a small movement at top speed stays small.
- Traffic drives like people do: it slows for bends, signals before changing lanes when it is held up, dips its nose under braking, and pulls over for sirens. Come at it the wrong way and it flashes, honks, brakes hard and moves aside; it never moves toward you while you are next to it. A light touch only nudges it, and it steers back into its lane.
- Traffic can be knocked spinning or flipped, and one crash can set off the next. Anything between the camera and your own car fades out so the road stays visible.

## Vehicles
| In game | What it is like |
| --- | --- |
| 均衡跑车 (balanced) | Even at everything, easiest to start with |
| 极速跑车 (top speed) | Fastest on straights, tricky in corners |
| 操控跑车 (handling) | Quick off the line and in corners, slower on straights |
| 肌肉车 (muscle car) | Rear-wheel drive: full throttle steps the tail out, drifts earn nitro faster |
| 拉力车 (rally car) | Four-wheel drive: keeps its grip on wet roads and road shoulders, easiest to hold in a drift |
| 越野车 (off-roader) | Heaviest and toughest, hits police cars hardest, loses no grip on the road shoulder, recovers faster from flat tyres |
| 街头摩托 (street bike) | Launches very hard and is narrow enough to thread between cars, but falls easily |
| 巡航摩托 (cruiser) | Steadier than the street bike, lower top speed |
| V12 超跑 (V12 supercar) | Fast and stable, but fragile, and earns nitro slowly |

The tracks have short crests, and at speed all four wheels leave the ground. You cannot steer in the air; throttle lifts the nose and braking drops it, so straighten up before take-off. A long drift slowly costs speed, which the nitro it earns pays back.

Motorbikes lean into corners, and hard leaning earns nitro the way drifting does. The street bike lifts its front wheel off the line, on nitro and over crests, and turns in less sharply while it is up; hard braking lifts the rear. The longer, lower cruiser stays planted. A heavy hit throws the rider off; after about two seconds the bike is back up and moving.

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

## Music
Five original electronic tracks, one per circuit. The music follows the race: it builds during the countdown, drops at the start, gets tenser when the police are after you and goes muffled when you pause. Set 音乐 (music) to 关 (off), 轻 (quiet), 标准 (normal) or 响 (loud) in the lobby or the pause menu. The 声音 (sound) button at the top right mutes everything.

## Graphics
Switch 画质 (graphics) in the lobby or the pause menu. 精致 (Fine) uses a higher resolution and adds ambient occlusion; use 流畅 (Smooth) if the computer struggles. Resolution also adjusts itself to protect the frame rate. Alt+F shows the frame rate.

## Development
`public/js/sim/` holds the tracks, physics, computer drivers and police and runs without graphics; `public/js/host/` is the computer screen; `public/js/pad.js` is the phone; `server.js` serves the pages and relays input. `tools/` builds the vehicle models: `node tools/bake.mjs` rebuilds the driver, riders and rally wheels, which are generated by script (add names such as `rally_w sport_r` for only those), and `node --max-old-space-size=12000 tools/import.mjs <name> <file.glb>` converts a downloaded one. Run `npm test` for the tests and `node test/fake-phones.mjs 5` to simulate five phones.

## Credits
- The balanced sports car is adapted from ["ZX-R"](https://sketchfab.com/3d-models/8367a42e1e064740bcd4d17b37149e55) by pablojcd, and the police car reuses its body with a light bar and push bar added; the top-speed car is adapted from ["Concept Car 039"](https://sketchfab.com/3d-models/f17b9d37e0e34f15b4c2e417a98f5ed6) and the grip car from ["Concept Car 040"](https://sketchfab.com/3d-models/9363e93183274ea1bad403ea6fe3ee79), both by unityfan777. All three are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Lettering was removed, exhausts, lamp internals, number plates, rear diffusers, a louvred rear window, a centre splitter and bonnet vents (ZX-R) and bumper grilles, front intakes, a front lip and bonnet vents (Concept Car 040) were added, and the models were simplified, split into parts and repainted for this game.
- The V12 supercar is adapted from ["Fictional supercar - V12 Goblin"](https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786) by ollitei, the off-roader from ["Baja"](https://sketchfab.com/3d-models/eb080dfeddfd45558fb7fd09f476031a) by Leandro.Gomes, the muscle car from ["Muscle car n°1"](https://sketchfab.com/3d-models/28f4c220763242cf9cd41206f703953c) by jonathangeoffroy, the street bike from ["Three Cylinder Naked Street Bike"](https://sketchfab.com/3d-models/three-cylinder-naked-street-bike-0897a975845647919728095d117a6255) by Jamie Hamel-Smith, the cruiser from ["1990 Fatboy inspired Cruiser Motorcycle"](https://sketchfab.com/3d-models/a38557914e324e418a407071eaedf6ec) by alpha_0816, and in traffic the saloon from ["Gourami - Luxury Saloon"](https://sketchfab.com/3d-models/bf29aca039c447ab913608e3f6818875) by ministephen and the truck from ["Truck WIP"](https://sketchfab.com/3d-models/33e925207e134652bd8c2465e5c16957) by kryik1023, all licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They were simplified, split into materials and repainted for this game, a driver was added to the off-roader, the muscle car's body was resculpted and given a splitter, side skirts, vents and a diffuser, and the truck was lengthened; logos, lettering and licence plates were removed.
- Skies, ground and rock textures, trees, shrubs, stones and concrete barriers are from [Poly Haven](https://polyhaven.com) (CC0), compressed and simplified. The coast and alpine skies are Kloppenheim 06 (Pure Sky) and Mud Road (Pure Sky). The shop interiors in the downtown track are crops of eight Poly Haven indoor panoramas (Comfy Cafe, Warm Bar, Warm Restaurant Night, Cowboy Town Saloon, Witsand Woolshop, Cinema Lobby, Gear Store, Billiard Hall). The trees (Fir Tree 01, Pine Tree 01, Jacaranda Tree, Island Tree 02, Tree Small 02) are baked by `tools/trees.mjs` into a cloud of leaf cards for close up and eight photos for the distance.
- The rally car is adapted from ["Generic Group B Hatchback"](https://sketchfab.com/3d-models/d78bdfc34e024ac7926853f9ae863190) by DanielZhabotinsky; in traffic, the van is adapted from ["Roadjack Wagon"](https://sketchfab.com/3d-models/2b734bf738dc405998c2074953965cc6) by Bexxie and the estate from ["SHC MC Free Promotion Car"](https://sketchfab.com/3d-models/cfaabdec76a74b68a48ba5657b6d9aee) by denniswoo1993. All three are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Badges and lettering were removed, and the models were simplified, split into parts and repainted for this game.
- The off-roader's driver, both riders and the rally car's wheels are original designs made by the scripts in `tools/`.
- Buildings, signs, the harbour, all sound effects and the music are generated in code. Shop names on the signs are made up.
