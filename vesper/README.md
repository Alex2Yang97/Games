# Vesper Bay

English | [简体中文](README.zh-CN.md)

A single-player open-world game set on two original islands in an 8 × 4 km world, joined by a bridge: cities, a port, suburbs, farmland, beaches, a mountain, a volcano, red desert, marsh and a race circuit, with no loading screens between them. Walk, drive, ride a motorbike, fly a helicopter or seaplane, take a boat or dive anywhere, follow the story, or just cause trouble and outrun the police.

Ten years ago the lighthouse went dark, a ferry was lost, and everyone blamed the keeper. You are his son, home for Lantern Night to find out who put the light out.

## Start
Double-click `Start Vesper Bay.command`, or run `npm install` once and then `node server.js`, and open http://localhost:4800 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install dependencies; after that the game runs offline.

The game is in English and Chinese and follows the browser's language. Switch in Settings.

Story dialogue is spoken with your computer's own offline voices, so no text is sent online and the quality depends on the voices installed. If there is no suitable voice you only get subtitles. You can turn off Voice acting in Settings.

## What to do
- **Story:** ten missions with cutscenes, marked `!` on the map. If you fail one, press E to go back to the last checkpoint. In a cutscene, Space moves to the next line and F skips it.
- **Favours:** ten people across the two islands need help, marked `?` on the map. Tail a car and photograph who it meets, dive to a wreck for a ship's bell, deliver a cake by parachute, collect rocks at a volcano, win a last lap, and more. Some appear only as the story moves on.
- **Races:** six races, one of them on the new island's race circuit. Drive to a flag marker to enter.
- **Taxi:** get into a yellow cab and press T to take fares.
- **Lanterns:** 25 are hidden across the two islands, each with a note from your father.
- **Lighting the city:** pay for lamp oil in seven districts. The lanterns come on street by street, and you collect money there every day.
- **Driving:** near misses, drifts, jumps and wrong-way driving build a chain that pays out, unless you crash. They also refill the nitro you get from mission 3.
- **Garages:** repair, paint and upgrade a car, or make it yours so that it waits outside your home. After mission 5, Chai pays for the cars on his list.
- **On the street:** 13 speed traps, seven drift zones, and people who need help.
- **Police:** crimes raise your wanted level to at most five stars, bringing patrol cars, roadblocks and a helicopter. Stay out of sight until the stars clear, or get a respray at a paint shop while nobody is watching.
- **Shops you can enter:** more than 100 corner shops, noodle bars, cafés, bars, clothes shops and barbers have a door you can walk through. Buy things, change clothes, get a haircut, or pull a gun and empty the till. Windows and shelves break when you shoot or crash into them.
- **Homes you can enter:** more than 500 houses have a living room, kitchen, bedroom, study and bathroom, and the people in them cook, watch TV and sleep at the right hours. Knock, and someone may ask you in. Crouch at a locked door and press E to pick the lock and search the drawers, but if you wake anyone they call the police. Ten more houses are for sale, and you can rest and save in the ones you buy.
- **Towers:** 64 tall buildings have a lobby you can enter and a lift to the roof. Walk at the wall and press Space to climb it, jump, then press Space again for your parachute. Each new rooftop pays a bonus.
- **Air and sea:** seaplanes wait at the old airfield, the pier and the lighthouse. Jump from a height and press Space for your parachute; landing in a pink ring pays. Under water there are fish, five wrecks and 27 chests, so watch your air.
- **Fishing:** face the sea from the shore, press E to cast, and press it again when the float is pulled under.
- **Phone:** press P. People on Bayline talk about what you just did, and more followers bring ad money. You can also have a car delivered, buy shops that earn money, or open the camera, which has blur and filters.
- **People:** say hello, pet a dog, or rob someone. The police only hear about it if somebody saw you, and you can still stop the call before it ends.
- **Cash truck:** when a dark green van is around, try ramming its doors open.
- **Places:** buy weapons at a gun shop, eat at the noodle bar or visit the hospital to heal, and sleep at home to save. The game also saves after every mission.

## Controls
| Action | Keyboard and mouse | Gamepad (Xbox layout) |
| --- | --- | --- |
| Move / steer | WASD | Left stick |
| Look | Mouse | Right stick |
| Run | Shift | Press left stick |
| Jump, climb, open parachute, surface | Space | X |
| Crouch, dive | C | B (in water only) |
| Aim / fire | Right / left mouse button | LT / RT |
| Switch weapon, reload | Wheel or 1–5, R | LB / RB, B |
| Get in or out | F | Y |
| Interact | E | D-pad right |
| Gas / brake | W / S | RT / LT |
| Handbrake | Space | A |
| Nitro | Shift | LB |
| Helicopter or plane up / down | Space / Shift | RT / LT |
| Change camera, radio | V, Q | View, D-pad down |
| Phone | P | D-pad down (on foot) |
| Map, pause | M, Esc | D-pad up, Menu |

Click the map to set a destination. The full list is under Controls in the menu.

## If it does not run smoothly
The game lowers its resolution by itself when the graphics card falls behind. You can also pick Balanced or Fast graphics in Settings, or reduce traffic. On a high-refresh display, set the frame rate limit to Match display for the lowest input delay.

## Development
`npm test` checks every road surface, all vehicles, the 3D models, the police, saving, both languages and the server, tries the street activities, interiors, lifts, walking animation, flying, diving and the phone, and has a bot play the whole story and all ten favours. To play only some missions, run `ONLY=s4,s5 node --test test/missions.test.js`. Buildings, terrain and sounds are generated in code while the game loads. `public/js/sim` is the simulation and runs without a browser, `public/js/render` draws it, and `public/js/game` holds input, camera, sound and menus.

Models are built with Blender from Python scripts under `tools/`, with three levels of detail each. Animals, part of the furniture, the small car, pickup, van, tram, old motorcycle, boats and aircraft are original. The Comet, Adagio, Swallow GT, Rhino, taxi, patrol car and Wasp are adapted from models under CC BY 4.0, and people from Microsoft's Rocketbox avatars (MIT); ground and wall textures, whole trees, grass, wild flowers, and scanned objects such as benches, hydrants, sofas and barrels come from Poly Haven. The rooms you see through windows are furnished with more of those scans and rendered to images with depth. The Poly Haven material is public domain (CC0); [CREDITS.md](CREDITS.md) lists everything, including the credits you must keep. The results are in `public/models` (132 MB), `public/cast` (334 MB, skins and clothes) and `public/textures` (61 MB), so you only need Blender to change them, and the game never downloads anything. To rebuild, use a Python 3.13 environment and put [astcenc](https://github.com/ARM-software/astc-encoder) on your `PATH`; the two `fetch` commands download the source material (about 1.6 GB, plus 5.5 GB for people and vehicles, stored as 1.5 GB) to `tools/.assets`:

```bash
pip install bpy==5.2.6 numpy pillow scipy
python tools/fetch.py
python tools/fetch_cast.py
python tools/bake.py all
python tools/surf.py
python tools/leaf.py
python tools/trees.py
python tools/rooms.py
```

You can also rebuild one group or one model, for example `python tools/bake.py auto adagio`. The groups are `cars`, `auto` (the adapted cars and motorcycle), `hero` (the Comet), `craft`, `ride`, `people`, `life`, `furn`, `props` and `scan` (the Poly Haven objects).
