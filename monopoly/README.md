# 环球大富翁 / World Tycoon

2–8 人在同一 Wi-Fi 下用手机或浏览器一起玩，每台设备可单独选择中文或英文。
For 2–8 players on the same Wi-Fi, each on their own phone or browser, each in Chinese or English.

## 开始 / Start
1. 双击 `Start World Tycoon.command`，或在此文件夹运行 `node server.js`（需要 Node 18+，无其他依赖）。
   Double-click `Start World Tycoon.command`, or run `node server.js` here (Node 18+, nothing else).
2. 创建房间，朋友扫码或输入 4 位代码加入；人不够可以添加机器人。
   Open a game; friends scan the QR code or type the 4-letter code. Fill empty seats with robots.
3. 如果 macOS 询问是否允许传入连接，请选“允许”。游戏期间保持电脑唤醒、窗口打开。
   If macOS asks about incoming connections, choose Allow. Keep the computer awake and the window open.

## 说明 / Good to know
- 规则：买地、收租、集齐同色建房、抵押、拍卖、交易、监狱、破产。房主可设置初始资金、回合上限、拍卖和奖池。
  Rules: buying, rent, building on full colour sets, mortgages, auctions, trades, jail and bankruptcy. The host sets starting cash, a round limit, auctions and the jackpot.
- 道具：遥控骰子、路障、免租券、拆迁锤、香蕉皮、城市庆典。每回合可用一件。
  Items: remote dice, roadblocks, free stays, wrecking balls, banana skins and festivals. One per turn.
- 世界事件每三回合发生一次；停在自己的机场可付费飞往另一座机场。道具和事件可在房间规则里关闭。
  A world event happens every third round, and your own airport can fly you to another. Items and events can be switched off in the house rules.
- 点右上角“退出”可以暂时离开、认输，房主还可以结束整局并按总资产排名。
  Exit, at the top right, lets you leave for now or give up; the host can also end the game, ranked by total worth.
- 轮到掉线的人时，45 秒后由机器人代打，重新连接后恢复。换手机时输入代码再点自己的名字。
  If it is a disconnected player's turn, a robot takes over after 45 seconds and hands back when they return. On a new phone, enter the code and tap your name.
- 对局自动保存在 `data/games.json`，重启后可继续。知道房间代码的人可以接管离线玩家的座位，请只告诉朋友。
  Games are saved in `data/games.json` and survive a restart. Anyone with the code can take an offline player's seat, so share it only with friends.

## 代码 / Code
`engine.js` 规则 rules · `bot.js` 机器人 robots · `server.js` 联机与保存 network and saving · `public/board.js` 棋盘和卡片 board and cards · `public/i18n.js` 双语文本 phrases · `public/app.js` 界面 interface. `public/map.js` 世界地图和地标 world map and landmarks. `npm test` 运行测试 runs the checks.
