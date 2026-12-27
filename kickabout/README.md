# Kickabout

English | [简体中文](README.zh-CN.md)

Cage football for up to 8 players on one screen. The computer or TV shows the whole pitch and each phone is a gamepad; bots fill empty spots. The game is in English and Chinese.

## Start
1. Double-click `Start Kickabout.command`, or run `npm install` and then `node server.js`, and open http://localhost:5050 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install dependencies.
2. Put the phones on the same Wi-Fi, scan the QR code and enter a name. No phone? Add up to two keyboard players in the lobby.
3. Warm up in the lobby. Start from the computer, or from the first phone that joined.

If macOS asks whether Node may accept incoming connections, choose Allow.

## Controls
You always control the same player; bots keep goal. The phone buttons change with possession.

| Action | Phone | Keyboard 1 | Keyboard 2 |
| --- | --- | --- | --- |
| Move and aim | Drag on the left half | WASD | Arrows |
| Shoot: hold for power, release | Shoot | J or Space | Enter |
| Pass: tap for a ground pass, hold longer to loft it | Pass | K | / |
| Teammate has the ball: call for it | Call | K | / |
| Rival has the ball: tackle, slide | Tackle, Slide | K, J | /, Enter |
| Sprint, uses stamina | Sprint | Left Shift | Right Shift |

Past the white mark on the power bar, shots fly high. Slide your finger on Shoot to curve the ball that way; pull back to chip, push forward to keep it low. Hold Shoot as a high ball arrives to volley or head it. After a goal the three buttons are celebrations. Esc pauses.

## On the pitch
- Boards surround the pitch, so the ball never goes out. Use them for one-twos.
- Dribbling is a series of real touches. When you sprint, the ball rolls further ahead and is easier to steal.
- Tackles are quick and safe. Slides reach further, but touching the player first is a foul: you get up later and cannot slide for 6 seconds.
- At a full sprint you need about two metres to stop, and more in the rain. Let go of sprint before a sharp turn; at a jog you can turn almost on the spot.
- Run into a rival at full speed to knock them off balance. Shoulder to shoulder, a player with stamina left stumbles but keeps the ball; a tired one loses it.
- In the rain, sharp turns at speed make you slip. Slow down first.
- Bot teammates favour whoever calls. If a person has the ball, their phone vibrates (not on iPhone).

| Pitch | What changes |
| --- | --- |
| Park grass | Standard |
| Rainy night | The ball skids and players struggle to stop |
| City rooftop | High bounce, long roll |
| Beach | Almost no bounce and rolling balls die quickly, so loft your passes |

## Modes
- **Red vs Blue:** 2–5 per team, more if more people join. A draw goes to golden goal, with both keepers off.
- **Own goal each:** 3–8 players, each with a goal in their own color. Score for +1, concede for −1.
- **Co-op cup:** everyone on one team against four computer sides that get stronger. Lose and you can retry the match, against a slightly weaker side each time. With three or more of you, two extra computer players join each side and the rivals ease off as you grow in number. From six of you, they also field fewer players.

People who scan mid-match take over a bot. A phone that drops out is played by a bot until it reconnects.

## Development
- `public/js/sim/`: ball physics, rules, keepers and bots; runs without graphics at 120 steps per second. Bounce, roll and skid on grass and in rain are tuned to published FIFA and FA pitch standards, and drag and curve to wind-tunnel studies; the tests check these ranges. Knee bend, thigh lift, ground contact and body bounce while running are likewise checked against published running studies.
- `public/js/host/`: the computer screen, with three.js. `motion.js` works out running, kicking, sliding and falling live from foot placement, along with facial expressions and gaze. Running styles come from motion capture of six real people (`strides.js`), and each player uses one of them. Getting up after a fall, springing up after a slide and the backflip use recorded human motion too (`takes.js`). After a goal the camera cuts to the scorer. `post.js` handles lighting effects. Sound is synthesized in code.
- If frames are missed, resolution drops first. If that does not help, the picture is simplified: half the crowd, and no grass blades, ambient occlusion or replay depth of field.
- `tools/player.py` (needs numpy and Node) generates the player models; run `node tools/hair.mjs` after it to grow the close-up hair from the scalp as thousands of thin strand cards, and `node tools/crowd.mjs` for the crowd, which reuses the players' bodies and scanned heads at a few hundred triangles each. How the crowd sits, claps, jumps and groans is in `public/js/host/fans.js`. The results are in `public/models/`, so you normally never need either. `python3 -I tools/strides.py <FBX folder>` extracts the running styles again from motion capture files, and `tools/takes.py` does the same for getting up, springing up and the backflip. Those files are not included here.
- `public/js/pad.js` is the phone, `public/js/i18n.js` the translations, `server.js` serves the pages and relays input.
- `npm test` runs the tests for ball physics, rules, motion (no sliding feet or snapping joints), translations and networking, `node test/balance.mjs` shows scores and pacing between bots, `node test/fake-phones.mjs 3` simulates phones.

Sky and concrete textures are from [Poly Haven](https://polyhaven.com) (CC0).

The running and backflip data was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217. It was extracted from an [FBX conversion](https://huggingface.co/datasets/gbionics/cmu-fbx). You may use, modify and redistribute this data, including in commercial products, but you may not sell the data itself, even in converted form.

Getting up from the ground and springing up after a slide are adapted from the [Open Motion Project](https://accad.osu.edu/research/motion-lab/mocap-system-and-data) by ACCAD, The Ohio State University, licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Changes: three clips were trimmed, two of them joined, and all were fitted to the game's skeleton and sped up.

The players' faces are made from five body scans in [HSRD-100](https://huggingface.co/datasets/digitalrealitylab/HSRD-100) by Digital Reality Lab, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The dataset states that the people scanned gave informed consent. Changes made: the scans were aligned and warped to a common head, and each player's face shape and skin mixes two or more people, so no player is meant to look like any one of them. The ears come from one scan. The result is in `tools/faces.npz` and `public/assets/faces.webp`; the scans themselves are not included.

Head proportions were also checked against [3D measurements of 100 young adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC6714104/) (CC BY 4.0).
