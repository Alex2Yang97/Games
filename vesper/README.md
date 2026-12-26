# Vesper Bay

English | [简体中文](README.zh-CN.md)

A single-player open-world game set on an original 4 × 4 km island: a city, a port, suburbs, farmland, beaches and a mountain, with no loading screens between them. Walk, drive, fly or take a boat anywhere, follow the story, or just cause trouble and outrun the police.

Ten years ago the lighthouse went dark, a ferry was lost, and everyone blamed the keeper. You are his son, home for Lantern Night to find out who put the light out.

## Start
Double-click `Start Vesper Bay.command`, or run `npm install` once and then `node server.js`, and open http://localhost:4800 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install dependencies; after that the game runs offline.

The game is in English and Chinese and follows the browser's language. Switch in Settings.

## What to do
- **Story:** ten missions with cutscenes, marked `!` on the map. If you fail one, press E to go back to the last checkpoint. In a cutscene, Space moves to the next line and F skips it.
- **Races:** three street races. Drive to a flag marker to enter.
- **Taxi:** get into a yellow cab and press T to take fares.
- **Lanterns:** 15 are hidden around the island, each with a note from your father.
- **Lighting the city:** pay for lamp oil in five districts. The lanterns come on street by street, and you collect money there every day.
- **Driving:** near misses, drifts, jumps and wrong-way driving build a chain that pays out, unless you crash. They also refill the nitro you get from mission 3.
- **Garages:** repair, paint and upgrade a car, or make it yours so that it waits outside your home. After mission 5, Chai pays for the cars on his list.
- **On the street:** eight speed traps, four drift zones, and people who need help.
- **Police:** crimes raise your wanted level to at most five stars, bringing patrol cars, roadblocks and a helicopter. Stay out of sight until the stars clear, or get a respray at a paint shop while nobody is watching.
- **Places:** buy weapons at a gun shop, eat at the noodle bar or visit the hospital to heal, and sleep at home to save. The game also saves after every mission.

## Controls
| Action | Keyboard and mouse | Gamepad (Xbox layout) |
| --- | --- | --- |
| Move / steer | WASD | Left stick |
| Look | Mouse | Right stick |
| Run | Shift | Press left stick |
| Jump, climb | Space | X |
| Aim / fire | Right / left mouse button | LT / RT |
| Switch weapon, reload | Wheel or 1–5, R | LB / RB, B |
| Get in or out | F | Y |
| Interact | E | D-pad right |
| Gas / brake | W / S | RT / LT |
| Handbrake | Space | A |
| Nitro | Shift | LB |
| Helicopter up / down | Space / Shift | RT / LT |
| Change camera, radio | V, Q | View, D-pad down |
| Map, pause | M, Esc | D-pad up, Menu |

Click the map to set a destination. The full list is under Controls in the menu.

## If it does not run smoothly
The game lowers its resolution by itself when the graphics card falls behind. You can also pick Balanced or Fast graphics in Settings, or reduce traffic. On a high-refresh display, set the frame rate limit to Match display for the lowest input delay.

## Development
`npm test` checks every road surface, all vehicles, the 3D models, the police, saving, both languages and the server, tries the street activities, and has a bot play the whole story. To play only some missions, run `ONLY=s4,s5 node --test test/missions.test.js`. Textures, buildings, terrain, trees and sounds are generated in code while the game loads. `public/js/sim` is the simulation and runs without a browser, `public/js/render` draws it, and `public/js/game` holds input, camera, sound and menus.

Vehicles, people and street furniture are original models described in Python under `tools/` and built with Blender, with three levels of detail each. The results are in `public/models` (25 MB), so you only need Blender to change them. To rebuild, install Blender's Python module in a Python 3.13 environment and run the script:

```bash
pip install bpy==5.2.6 numpy
python tools/bake.py all
```

You can also rebuild one group or one model, for example `python tools/bake.py cars adagio`. The groups are `cars`, `craft`, `people` and `props`.
