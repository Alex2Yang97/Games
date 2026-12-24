# Chip Table

English | [简体中文](README.zh-CN.md)

Texas Hold'em with friends, on everyone's phone. Use it as chips for a real deck, or let the app deal when nobody has cards. For fun between friends; it handles no payments.

## Play
1. Double-click `Start Chip Table.command` (or run `node server.js`). It needs Node 18 or newer and nothing else.
2. Open a table in the browser that appears, then tap the QR icon. Friends on the same Wi-Fi scan it. No app or account.
3. If macOS asks whether Node may accept incoming connections, choose Allow.
4. In the Table menu, put seats in the order people are sitting, clockwise. Deal.

Leave the computer awake with the window open. Games are saved in `data/tables.json`, so a restart picks up where you left off.

## Two ways to play
- **We have real cards:** you deal, the app tracks chips, bets and side pots. Tap the card spaces to enter the board (number, then suit) and every screen shows it. At showdown, tap the winner.
- **Deal cards online:** the app shuffles and deals, each phone sees only its own cards, and winners and split pots are worked out for you. Everyone needs a phone. The host can switch between the two in the Table menu, from the next hand.

## Points and money
Set a rate such as 200 points = $20 when you open a table, or later in the Table menu. Each phone then shows points, money or both; tap the button at the top left of the table to change. Results list both. All sums are kept in points, so money is rounded to the cent.

## Good to know
- English and Simplified Chinese. Each phone follows its own language and can switch on the start screen or in the Table menu, so mixed tables work.
- With real cards, tap several winners to split a pot. The host can undo up to 40 steps. Online hands can't be undone, because cards have been seen.
- In an online game the deck is stored in `data/tables.json` until the hand ends, so whoever runs the computer could look. Play with people you trust.
- With real cards, a player with no phone can be added from the invite screen; the host taps their bets. A player with a new or dead phone rejoins by tapping their name.
- For a TV or laptop: Join a table, enter the code, then "Just show the table".
- iPhones mute web sound when the ring switch is off. Phones may dim on their own; set Auto-Lock longer for the night.

## Not on the same Wi-Fi?
Run the folder on any host with Node (`PORT` and `DATA_FILE` are configurable). Use one instance with a persistent disk. Anyone with a table code can take an empty or disconnected seat, so share codes only with your players.

## Code
`engine.js` rules, `public/cards.js` hand ranking, `server.js` network and saving, `public/` the phone app, `public/i18n.js` the Chinese text. `npm test` runs the checks.
