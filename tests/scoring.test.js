const assert = require('assert');
const S = require('../scoring.js');
let n = 0;
function eq(a, b, msg) { assert.deepStrictEqual(a, b, msg); n++; }
function ok(v, msg) { assert.ok(v, msg); n++; }

function singles(draw, a, b, firstServer = 0) {
  return S.createMatch({ mode: 'singles', draw, firstServer,
    players: [{ name: 'A', ...a }, { name: 'B', ...b }] });
}
function doubles(draw, ta, tb, firstServer = 0) {
  return S.createMatch({ mode: 'doubles', draw, firstServer,
    teams: [{ name: 'A', type: ta }, { name: 'B', type: tb }] });
}
const M = { female: false, age56: false }, F = { female: true, age56: false },
      F56 = { female: true, age56: true }, M56 = { female: false, age56: true };
function winGame(m, side) { // 赢一局（最多6分）
  const g = m.games[side];
  for (let i = 0; i < 8 && m.games[side] === g && !m.finished; i++) S.scorePoint(m, side);
}
function winGames(m, seq) { seq.forEach(s => winGame(m, s)); }

// 格式
eq(S.formatFor('singles', '4'), { target: 6, tiebreakAt: 6, winBy2: true, limitMin: 40, label: '单打4签 · 6局 · 6:6抢七 · 限时40分钟' });
eq(S.formatFor('singles', '8').tiebreakAt, 3);
eq(S.formatFor('doubles', '4').tiebreakAt, 5);
eq(S.formatFor('doubles', '6').target, 4);

// 让分点计算与封顶
eq(S.handicapPoints({ mode: 'singles', players: [M, F56] }), [0, 2]);
eq(S.handicapPoints({ mode: 'doubles', teams: [{ type: '女双' }, { type: '混双' }] }), [2, 1]);
eq(S.handicapInfo([0, 2]), { diff: -2, weaker: 1, stronger: 0 });
eq(S.handicapInfo([2, 2]).diff, 0);

// diff0 常规局：一区、0:0、发球区交替
let m = singles('8', M, M);
eq(m.points, [0, 0]); eq(S.currentCourt(m), '一区');
S.scorePoint(m, 0); eq(S.currentCourt(m), '二区');
S.scorePoint(m, 1); eq(S.currentCourt(m), '一区');
eq(m.points.map(S.pointLabel), ['15', '15']);

// 无占先 40:40 决胜分
m = singles('8', M, M);
[0,0,0,1,1,1].forEach(s => S.scorePoint(m, s));
eq(m.points.map(S.pointLabel), ['40', '40']);
eq(S.pointStakes(m, 0), '局点');
S.scorePoint(m, 1); eq(m.games, [0, 1]); eq(m.points, [0, 0]); eq(S.currentServer(m), 1);

// diff1：只在点多方(B女)发球局让分
m = singles('8', M, F, 0); // A先发：不让分
eq(m.points, [0, 0]); eq(S.currentCourt(m), '一区');
winGame(m, 0); // B发球局：A -15、二区
eq(m.points, [-1, 0]); eq(S.currentCourt(m), '二区');
eq(m.points.map(S.pointLabel), ['-15', '0']);
S.scorePoint(m, 0); eq(m.points, [0, 0]); eq(S.currentCourt(m), '一区');
// A从-15需连赢5分才赢局（-15→0→15→30→40→局）
m = singles('8', M, F, 1);
[0,0,0,0].forEach(s => S.scorePoint(m, s));
eq(m.points.map(S.pointLabel), ['40', '0']); eq(m.games, [0, 0]);
S.scorePoint(m, 0); eq(m.games, [1, 0]);

// diff2：每局让分
m = singles('8', M, F56, 0);
eq(m.points, [-1, 0]); eq(S.currentCourt(m), '二区');
winGame(m, 1); eq(m.points, [-1, 0]); eq(S.currentCourt(m), '二区');

// 双打类型让分：男双vs混双 diff1；男双vs女双 diff2
m = doubles('8', '男双', '混双', 1); eq(m.points, [-1, 0]);
m = doubles('8', '男双', '女双', 0); eq(m.points, [-1, 0]);
m = doubles('8', '混双', '女双', 0); eq(m.points, [0, 0]); // 混双先发不让

// 4局制 3:3 抢七，diff0 发球顺序 1,2,2…
m = singles('8', M, M, 0);
winGames(m, [0,1,0,1,0,1]);
eq(m.games, [3, 3]); ok(m.inTiebreak); eq(m.tbPoints, [0, 0]);
eq(S.currentCourt(m), '一区');
const servers = [];
for (let i = 0; i < 7; i++) { servers.push(S.currentServer(m)); S.scorePoint(m, i % 2); }
eq(servers, [0, 1, 1, 0, 0, 1, 1]); // 首发A发1球后交替2球（第7局后轮到A先发抢七）
m = singles('8', M, M, 0); winGames(m, [0,1,0,1,0,1]);
for (let i = 0; i < 7; i++) S.scorePoint(m, 0);
ok(m.finished); eq(m.games, [4, 3]); eq(m.winner, 0);

// 抢七 diff1：点多方先发→-1二区连发两次；让分方先发→0:0一区
// 构造：B女(diff1)，A先发整场，3:3时抢七先发为A（让分方）→不让分
m = singles('8', M, F, 0); winGames(m, [0,1,0,1,0,1]);
ok(m.inTiebreak); eq(m.tbPoints, [0, 0]); eq(S.currentCourt(m), '一区'); eq(m.tbFirstServeCount, 1);
// B先发整场，3:3抢七先发B（点多方）→A -1、二区、B连发两次
m = singles('8', M, F, 1); winGames(m, [0,1,0,1,0,1]);
eq(m.tbPoints, [-1, 0]); eq(S.currentCourt(m), '二区'); eq(m.tbFirstServeCount, 2);
const tbServers = [], tbCourts = [];
for (let i = 0; i < 6; i++) { tbServers.push(S.currentServer(m)); tbCourts.push(S.currentCourt(m)); S.scorePoint(m, i % 2); }
eq(tbServers, [1, 1, 0, 0, 1, 1]);
eq(tbCourts, ['二区', '一区', '二区', '一区', '二区', '一区']);

// 抢七 diff2：不管谁先发都-1二区连发两次
m = singles('8', M, F56, 0); winGames(m, [0,1,0,1,0,1]);
eq(m.tbPoints, [-1, 0]); eq(S.currentCourt(m), '二区'); eq(m.tbFirstServeCount, 2);
eq(S.currentServer(m), 0); S.scorePoint(m, 1); eq(S.currentServer(m), 0); // A连发两球

// 单打4签 6局：6:4胜、6:5不结束、7:5胜、6:6抢七7:6
m = singles('4', M, M); winGames(m, [0,1,0,1,0,1,0,1,0,0]);
ok(m.finished); eq(m.games, [6, 4]);
m = singles('4', M, M); winGames(m, [0,1,0,1,0,1,0,1,0,1,0]);
eq(m.games, [6, 5]); ok(!m.finished);
winGame(m, 0); ok(m.finished); eq(m.games, [7, 5]);
m = singles('4', M, M); winGames(m, [0,1,0,1,0,1,0,1,0,1,0,1]);
eq(m.games, [6, 6]); ok(m.inTiebreak);
for (let i = 0; i < 6; i++) { S.scorePoint(m, 0); S.scorePoint(m, 1); }
eq(m.tbPoints, [6, 6]); ok(!m.finished);
S.scorePoint(m, 0); ok(!m.finished); // 7:6抢七未结束
S.scorePoint(m, 0); ok(m.finished); eq(m.games, [7, 6]);

// 双打4签 5:5抢七→6:5
m = doubles('4', '男双', '男双'); winGames(m, [0,1,0,1,0,1,0,1,0,1]);
eq(m.games, [5, 5]); ok(m.inTiebreak);
for (let i = 0; i < 7; i++) S.scorePoint(m, 1);
ok(m.finished); eq(m.games, [5, 6]);

// 迟到罚局/判负
m = S.createMatch({ mode: 'singles', draw: '8', firstServer: 0, players: [{ name: 'A', ...M }, { name: 'B', ...M }],
  latePenalty: { type: 'game', awardTo: 0, note: '迟到' } });
eq(m.games, [1, 0]);
m = S.createMatch({ mode: 'singles', draw: '8', firstServer: 0, players: [{ name: 'A', ...M }, { name: 'B', ...M }],
  latePenalty: { type: 'forfeit', awardTo: 1, note: '迟到15分钟' } });
ok(m.finished); eq(m.winner, 1);

// 赛点提示
m = singles('8', M, M); winGames(m, [0,0,0]);
[0,0,0].forEach(s => S.scorePoint(m, s));
eq(S.pointStakes(m, 0), '赛点');

console.log('All ' + n + ' assertions passed.');
