// English is written in the code; this file holds the Chinese. L('Hello {name}', { name }) fills the blanks.
// Server messages arrive in English and are matched against the same list.
const ZH = {
  // home
  'Chip Table': '筹码桌', 'Play with friends, with or without real cards. The chips live on your phones.': '和朋友一起玩，有没有扑克牌都行，筹码都在手机里。',
  'Start a table': '开一桌', 'Join a table': '加入牌桌', 'Table code': '牌桌代码', 'Your name': '你的名字', 'Your character': '选择角色',
  'Starting stack': '起始筹码', 'Ante': '前注', 'Small blind': '小盲', 'Big blind': '大盲', 'Players can rebuy themselves': '玩家可以自行补码',
  'Take a seat': '入座', 'Open the table': '开桌', 'Just show the table': '仅显示牌桌', 'Good for a TV or laptop everyone can see.': '适合投到电视或电脑上，大家一起看。',
  'Already playing? Tap your seat': '已经在玩了？点你的座位', 'Enter the 4-letter table code': '请输入 4 位牌桌代码', "{name}'s table": '{name}的牌桌',
  Fox: '狐狸', Panda: '熊猫', Frog: '青蛙', Shark: '鲨鱼', Cat: '猫', Bear: '熊', Rabbit: '兔子', Robot: '机器人', Alien: '外星人', Tiger: '老虎',
  // connection
  "Can't reach the table. Check the Wi-Fi": '连不上牌桌，请检查 Wi-Fi', 'That table is no longer open': '这张牌桌已经关闭', 'You left the table': '你已离开牌桌', 'Reconnecting to the table…': '正在重新连接牌桌…',
  // table
  Someone: '某人', 'Pre-flop': '翻牌前', Flop: '翻牌', Turn: '转牌', River: '河牌', Showdown: '摊牌', 'Game over': '牌局结束', 'Waiting to start': '等待开始',
  'Hand {n}': '第 {n} 手', 'Hand {n} done': '第 {n} 手结束', 'Blinds {sb}/{bb}': '盲注 {sb}/{bb}', 'Ante {n}': '前注 {n}', 'Table code {code}': '牌桌代码 {code}',
  SB: '小盲', BB: '大盲', D: '庄', Dealer: '庄家', Disconnected: '已断线', 'Sitting out': '暂离', Fold: '弃牌', Check: '过牌', Call: '跟注', Bet: '下注', Raise: '加注', 'All in': '全下',
  'Main {n}': '主池 {n}', 'Side {i} {n}': '边池{i} {n}', 'Your actions': '你的操作',
  // tray
  Undo: '撤销', 'Say something': '说句话', 'See final results': '查看最终结果', 'Resume game': '继续牌局', 'Showdown. The players are choosing the winner.': '摊牌中，玩家正在选出赢家。',
  'Main pot': '主池', 'Side pot {i}': '边池{i}', 'Who won': '谁赢了', 'Tap the winner': '点选赢家', 'Split the pot': '平分底池', 'Push it to {name}': '底池归{name}', 'Push the pots': '分配底池',
  'Everyone will see this': '所有人都会看到', 'Tap two or more to split': '选两人以上即可平分', 'Join this table': '加入这张牌桌', '{n} last hand': '上一手 {n}', 'Your stack': '你的筹码',
  'Deal me in': '重新加入', 'Add a buy-in': '加一手', 'Tap again to add': '再点一次确认', 'One for everyone': '每人加一手', 'Add chips': '加筹码', 'During a hand, the chips arrive when it ends.': '牌局进行中加的筹码，这一手结束后到账。', '{n} after this hand': '这手结束后 {n}', '{name}: {n} after this hand': '{name}：这手结束后 {n}', 'Invite players': '邀请玩家', 'Deal next hand': '发下一手', 'Deal first hand': '开始第一手', 'Needs two players with chips': '至少要两位有筹码的玩家',
  'Waiting for {name}': '等待{name}', "You're in from the next hand": '下一手开始加入', 'You folded': '你已弃牌', "You're all in": '你已全下', Nudge: '催一下', 'Act for': '代为操作',
  "{name}'s chips. You're acting for them": '{name}的筹码，由你代为操作', '{n} to call': '需跟注 {n}', 'Your turn': '轮到你了', Less: '减少', More: '增加', 'Raise to': '加注到', 'Add {n}': '加 {n}', Amount: '金额',
  Min: '最小', '½ pot': '½ 底池', Pot: '底池', Back: '返回', '{a} to {b}': '{a} 至 {b}', 'Raise to {n}': '加注到 {n}', 'Bet {n}': '下注 {n}',
  'Sound on. iPhones also need the ring switch on': '声音已开。iPhone 还需关闭静音模式', 'Sound off': '声音已关', Sound: '声音', 'Table and seats': '牌桌与座位',
  // hands
  'High card': '高牌', Pair: '一对', 'Two pair': '两对', Trips: '三条', Straight: '顺子', Flush: '同花', 'Full house': '葫芦', Quads: '四条', 'Straight flush': '同花顺', 'Royal flush': '皇家同花顺',
  // sayings
  'Nice hand!': '好牌！', 'Bluff!': '你在诈唬！', 'Hmm…': '嗯……', 'So lucky!': '运气真好！', 'Pay me!': '给钱给钱！', 'Respect.': '佩服。', 'Ouch!': '好痛！', 'Show it!': '亮牌！',
  // sheets
  'QR code to join': '扫码加入', 'Bring players in': '邀请入座', 'Final results': '最终结果', Results: '战绩', Table: '牌桌', Close: '关闭', Language: '语言',
  'Scan with the phone camera while on the same Wi-Fi, or open the address and enter code {code}.': '连接同一 Wi-Fi，用手机相机扫码；或打开上面的网址，输入代码 {code}。',
  'Someone without a phone?': '有人没带手机？', 'Their name': '玩家名字', 'Add them. You tap their bets': '添加玩家，由你代为下注', Added: '已添加', '(left)': '（已离开）',
  '{stack} chips from {buyin} bought. Won {w} of {h} hands': '买入 {buyin}，现有 {stack}。{h} 手赢 {w} 手', ', biggest pot {n}': '，最大赢池 {n}',
  'Settling up': '结算', 'If you stopped now': '如果现在结束', '{a} owes {b} {n} chips': '{a}欠{b} {n} 筹码', 'Everyone is even.': '大家不输不赢。', 'Hands played': '牌局记录', 'The first hand will show up here.': '第一手结束后会显示在这里。', 'Finish the game': '结束牌局',
  'Sit out next hand': '下一手暂离', 'Leave table': '离开牌桌', 'Tap again to leave': '再点一次离开', 'The host is away. Take over': '房主不在，由我接管', 'Seats, clockwise': '座位（顺时针）', 'Match this order to where people are sitting.': '请按大家实际的座位顺序排列。',
  Host: '房主', 'No phone': '无手机', Playing: '游戏中', Up: '上移', Down: '下移', Chips: '筹码', Remove: '移除', 'Sure?': '确定？',
  'Chips to add': '增加的筹码', 'Adds to their stack and buy-in. Use a minus to take chips back.': '会同时计入筹码和买入。输入负数可收回筹码。', 'Give to {name}': '发给{name}',
  'Blinds and buy-in': '盲注与买入', Save: '保存', Saved: '已保存', 'Blind changes start with the next hand.': '盲注从下一手开始生效。',
  // moments
  'All in!': '全下！', '{name} pushes {n}': '{name}推出 {n}', 'Deal three cards': '发三张公共牌', 'Deal one card': '发一张公共牌', 'Show your hands': '请亮牌',
  'Deal all five cards, then show your hands': '发完五张公共牌，然后亮牌', 'Deal the turn and river, then show your hands': '发转牌和河牌，然后亮牌', 'Deal the river, then show your hands': '发河牌，然后亮牌',
  'Split pot': '平分底池', 'You win!': '你赢了！', '{name} wins': '{name}赢了', '{name} takes {n}': '{name}赢得 {n}', Busted: '出局', '{name} is out of chips': '{name}的筹码输光了',
  '{name} bought {n}': '{name}买入 {n}', '{name} gave back {n}': '{name}退回 {n}', '{name} sat down': '{name}入座了', '{name} is back': '{name}回来了', '{name} left': '{name}离开了', '{name} is the host now': '{name}成为房主',
  'The host undid the last move': '房主撤销了上一步', 'Blinds are {sb}/{bb}': '盲注为 {sb}/{bb}', '{name}: your turn!': '{name}：轮到你了！', 'Wake up!': '醒醒！',
  'All even': '不分胜负', '{names} tie': '{names}并列第一', '{name} wins the night': '{name}是今晚赢家', 'Up {n} chips': '赢了 {n} 筹码', 'Nobody owes anybody': '互不相欠',
  // money, board and online cards
  Points: '点数', Money: '金额', Currency: '货币', 'Points and money': '点数与金额', 'Just for fun between friends. Leave the money empty to show points only.': '仅供朋友间娱乐。金额留空则只显示点数。', 'Show amounts as': '显示方式',
  '{a} owes {b} {n}': '{a}欠{b} {n}', 'Up {n}': '赢了 {n}',
  'We have real cards': '有扑克牌', 'Real cards': '真实扑克牌', 'Deal cards online': '线上发牌', 'Who deals': '发牌方式', 'Changes start with the next hand.': '从下一手开始生效。',
  'No cards needed. The app deals and compares hands, and only you see yours.': '不需要扑克牌。由应用发牌和比牌，手牌只有自己能看到。', 'You deal. The app tracks the chips, and anyone can enter the cards on the table.': '你们自己发牌，应用记录筹码，任何人都可以录入公共牌。',
  'The app deals from the next hand': '下一手开始线上发牌', 'Real cards from the next hand': '下一手开始用真实扑克牌',
  'Cards on the table': '公共牌', 'Tap to enter the cards': '点牌位录入公共牌', 'You can enter cards once the flop is dealt.': '翻牌发出后即可录入。', 'All set. Tap a card to take it back.': '已录完。点一下牌可以撤回。', 'Tap a number, then a suit. Everyone sees it at once.': '先点数字，再点花色，所有人会立刻看到。', 'Remove {n}': '移除 {n}',
  'Show my cards': '亮牌', 'Show my cards to me': '查看手牌', 'Hide my cards': '盖住手牌', 'Cards face up': '亮牌', 'Look at these!': '看我的牌！',
  // server messages
  'The money value must be from 0 to 1,000,000': '金额必须在 0 到 1,000,000 之间', 'Everyone needs their own phone when the app deals': '线上发牌时每位玩家都需要自己的手机', 'You can show your cards after the hand': '这一手结束后才能亮牌', 'The app deals the cards in this game': '本局由应用发牌', 'Unknown card': '无法识别这张牌',
  'That card is already on the table': '这张牌已经在桌上了', 'All the cards for this round are in': '这一轮的公共牌已经录完', 'That seat holds cards. Wait until this hand is over': '该座位还有手牌，请等这一手结束',
  '{what} must be a whole number from {a} to {b}': '{what}必须是 {a} 到 {b} 之间的整数', 'Enter a name': '请输入名字', 'The big blind must be at least the small blind': '大盲不能小于小盲', 'The table is full (10 seats)': '牌桌已满（10 个座位）',
  '{name} is already at the table. Add an initial': '已经有人叫{name}了，请换个名字', 'Nothing to undo': '没有可撤销的操作', 'The game is finished. The host can resume it': '牌局已结束，房主可以继续', 'Finish this hand first': '请先打完这一手', 'Two players with chips are needed': '至少需要两位有筹码的玩家',
  "It isn't that player's turn": '还没轮到这位玩家', 'There is a bet to call': '前面有人下注，不能过牌', 'There is nothing to call': '没有需要跟的注', "You can't raise here": '现在不能加注', 'Choose from {a} to {b}': '请选择 {a} 到 {b}', 'Unknown action': '未知操作',
  'There is no pot to award': '现在没有底池可分配', 'Pick a winner for every pot': '请为每个底池选出赢家', "That player isn't in this pot": '该玩家不在这个底池中', 'No such player': '找不到该玩家', 'Wait until this hand is over': '请等这一手结束', 'Enter a whole number of chips': '请输入整数筹码',
  '{name} only has {n}': '{name}只有 {n}', '{name} is still in this hand. Fold or finish it first': '{name}还在这一手中，请先弃牌或打完', 'Change seats between hands': '请在两手之间调整座位',
  'Too many tables on this server': '服务器上的牌桌太多了', 'No table with that code': '找不到这个代码的牌桌', 'No such seat': '找不到该座位', '{name} is connected on another phone': '{name}正在另一部手机上', 'You are not seated at this table': '你不在这张牌桌上', 'Only the host can do that': '只有房主可以这样做',
  'The table just moved on. Look again': '牌局刚有变化，请再看一下', 'Only the host can act for someone else': '只有房主可以代替别人操作', 'Rebuys are off for this game': '本局不允许补码', 'Change the dealer between hands': '请在两手之间更换庄家',
  'That player is not in the next hand': '该玩家不参加下一手', 'The host is still here': '房主还在', 'Nobody is up': '现在没有轮到任何人', 'Bad request': '请求无效', 'Something went wrong on the table server': '牌桌服务器出错了', 'Not found': '找不到页面',
};

let lang = 'en';
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
const L = (en, v) => fill((lang === 'zh' && ZH[en]) || en, v);
const patterns = Object.keys(ZH).filter((k) => k.includes('{')).sort((a, b) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
  .map((k) => [k, new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>.+)') + '$')]);
function fromServer(msg) {
  if (lang !== 'zh' || ZH[msg]) return L(msg);
  for (const [k, re] of patterns) { const m = re.exec(msg); if (m) return L(k, { ...m.groups, ...(m.groups.what && { what: L(m.groups.what) }) }); }
  return msg;
}
const listNames = (a) => (lang === 'zh' ? a.join('、') : a.join(', ').replace(/, ([^,]*)$/, ' and $1'));
function setLang(l) {
  lang = l === 'zh' ? 'zh' : 'en';
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = L('Chip Table');
  if (lang === 'zh' && !document.getElementById('zhfont')) { // loads in the background; phone fonts are used until then, or if blocked
    const f = document.createElement('link');
    f.id = 'zhfont'; f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=ZCOOL+KuaiLe&display=swap';
    document.head.append(f);
  }
}
if (typeof document !== 'undefined') {
  let saved = null;
  try { saved = localStorage.getItem('lang'); } catch {}
  setLang(saved || (/^zh/i.test(navigator.language || '') ? 'zh' : 'en'));
}
if (typeof module !== 'undefined') module.exports = { ZH, L, fromServer, setLang, listNames };
