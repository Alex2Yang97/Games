# World Tycoon

English | [简体中文](README.zh-CN.md)

A property-trading board game for 2–8 players on the same Wi-Fi. Everyone plays on their own phone or browser, in English or Chinese.

## Start
1. Double-click `Start World Tycoon.command`, or run `node server.js` in this folder. It needs Node 18 or newer and nothing else.
2. Open a game. Friends scan the QR code or type the 4-letter code. Fill empty seats with robots.
3. If macOS asks about incoming connections, choose Allow. Keep the computer awake and the window open while you play.

## Rules
- **Basics:** buy cities, collect rent, build on full colour sets, mortgage, bid in auctions, trade, and stay out of jail. The last player who is not bankrupt wins.
- **Items:** remote dice, roadblocks, free stays, wrecking balls, banana skins and festivals. Use one per turn. You get them by passing Start, visiting your own property or stopping at Free Parking.
- **World events:** every third round, news changes rents or prices, or hands out gifts.
- **Flights:** on your own airport, pay $50 to fly to another one.
- **House rules:** the host sets the starting cash and a round limit, and can switch items, events, auctions and the jackpot on or off. With a round limit, the richest player wins.

## Good to know
- **Leaving:** Exit, at the top right, lets you leave for now or give up. The host can also end the game for everyone, ranked by total worth.
- **Lost connection:** if it is a disconnected player's turn, a robot takes over after 45 seconds and hands back when they return. On a new phone, enter the code and tap your name.
- **Saving:** games are kept in `data/games.json` and survive a restart.
- **Codes:** anyone with the code can take an offline player's seat, so share it only with friends.

## Code
| File | What it does |
| --- | --- |
| `engine.js` | Rules |
| `bot.js` | Robots |
| `server.js` | Network and saving |
| `public/board.js` | Board, cards, items and events |
| `public/map.js` | World map and landmarks |
| `public/i18n.js` | Text in both languages |
| `public/app.js` | Interface |

`npm test` runs the checks.
