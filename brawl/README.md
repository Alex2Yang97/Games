# Party Brawl

English | [简体中文](README.zh-CN.md)

A local platform fighter for up to 8 players on one screen. The computer shows the fight and each phone is a gamepad. Knock everyone off the stage to win; computer fighters fill empty seats.

## Start
1. Double-click `Start Brawl.command`, or run `npm install` and then `node server.js`, and open http://localhost:4500 in Chrome or Edge. You need Node 18 or newer. The first start needs internet to install dependencies.
2. Put the phones on the same Wi-Fi, scan the QR code and enter a name.
3. Pick a fighter and tap Pick this one to try them out on stage right away. The first phone to join can start the match.

The game is in English and Chinese and follows the browser's language. Switch at the top right of the computer screen, or on the phone's join page and menu. Each device keeps its own choice.

## Rules
Damage is a percentage: the higher it is, the further you fly when hit. Leaving the screen costs a life, and the last fighter standing wins. If time runs out, lives left and then damage decide.

## Controls
| Action | Phone | Keyboard |
| --- | --- | --- |
| Move | Drag anywhere on the left half | WASD / arrows |
| Attack | Tap for a three-hit combo, hold to charge a heavy hit; add up or down for other moves | J |
| Jump | Double jump; hold down to drop through thin platforms | Space |
| Skills | Two, each with a cooldown | K / L |
| Ultimate | Charges as you deal and take damage | I |
| Guard | Hold to shield, push sideways to roll, press in the air to dash | U |

Raising the shield just before a hit is a perfect guard: it stuns melee attackers and reflects projectiles.

## Fighters and stages
| Fighter | Style | Skills | Ultimate |
| --- | --- | --- | --- |
| Blaze, fire swordsman | All-rounder | Fire Crescent, Rising Flame | Dragon Dance |
| Frost, ice mage | Control | Ice Shards, Frost Nova | Absolute Zero |
| Shade, lightning ninja | Agile | Shuriken, Blink Slash | Thousand Bolts |
| Golem, ancient statue | Heavy | Rock Throw, Ground Pound | Cataclysm |
| Mecha, mech gunner | Ranged | Missiles, Jet Boost | Orbital Beam |
| Dumpling, kung fu panda | Close range | Bamboo Rush, Judo Throw | Hundred Paws |
| Gale, wind archer | Ranged | Piercing Shot, Whirlwind | Arrow Storm |
| Raven, soul reaper | Trickster | Shadow Chain, Soul Spin | Black Hole |

Stages: Sky Temple, Lava Forge (its platforms move), Neon Roof and Shrine.

## Development
`public/js/sim/` holds the rules, fighters and computer opponents and runs without graphics; `public/js/host/` is the computer screen; `public/js/pad.js` is the phone; `server.js` serves the pages and relays input. Text is written in Chinese in the code, with its English in `public/js/i18n.js`; a test fails if any is missing. Run `npm test` for the tests, `node test/balance.mjs 200` for win rates between computer fighters, and `node test/fake-phones.mjs 3` to simulate phones. Alt+F shows the frame rate.
