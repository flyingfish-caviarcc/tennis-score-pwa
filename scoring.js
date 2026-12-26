/* 网球记分引擎：天天有网球让分制度 + 无占先。浏览器与 Node 共用。 */
(function (global) {
  'use strict';

  // 赛制：target=目标局数, tiebreakAt=抢七触发局分, winBy2=赢6局需领先2局, limitMin=限时
  function formatFor(mode, draw) {
    draw = String(draw);
    if (mode === 'singles') {
      if (draw === '4') return { target: 6, tiebreakAt: 6, winBy2: true, limitMin: 40, label: '单打4签 · 6局 · 6:6抢七 · 限时40分钟' };
      return { target: 4, tiebreakAt: 3, winBy2: false, limitMin: 30, label: '单打8签 · 4局 · 3:3抢七 · 限时30分钟' };
    }
    if (draw === '4') return { target: 6, tiebreakAt: 5, winBy2: false, limitMin: 40, label: '双打4签 · 6局 · 5:5抢七 · 限时40分钟' };
    return { target: 4, tiebreakAt: 3, winBy2: false, limitMin: 30, label: '双打' + draw + '签 · 4局 · 3:3抢七 · 限时30分钟' };
  }

  // 让分点：女子1点、56岁以上1点，可叠加。双打按类型：女双2、混双1、男双0，再加56+人数。
  function handicapPoints(config) {
    if (config.mode === 'singles') {
      return config.players.map(function (p) {
        return (p.female ? 1 : 0) + (p.age56 ? 1 : 0);
      });
    }
    var base = { '男双': 0, '混双': 1, '女双': 2 };
    return config.teams.map(function (t) {
      return (base[t.type] || 0) + (t.age56Count || 0);
    });
  }

  // 返回 {diff(带符号,封顶2), weaker(点多方下标或-1), stronger}
  function handicapInfo(points) {
    var raw = points[0] - points[1];
    var diff = Math.max(-2, Math.min(2, raw));
    if (diff === 0) return { diff: 0, weaker: -1, stronger: -1 };
    var weaker = diff > 0 ? 0 : 1;
    return { diff: diff, weaker: weaker, stronger: 1 - weaker };
  }

  // 常规局开局：返回 {points:[a,b], court:'一区'|'二区', handicap:bool}
  function gameStart(info, server) {
    var pts = [0, 0];
    var apply = false;
    if (info.diff !== 0) {
      if (Math.abs(info.diff) === 2) apply = true;
      else if (server === info.weaker) apply = true;
    }
    if (apply) pts[info.stronger] = -1;
    return { points: pts, court: apply ? '二区' : '一区', handicap: apply };
  }

  // 抢七开局：视为第一发球方的发球局
  function tiebreakStart(info, firstServer) {
    var pts = [0, 0];
    var apply = false;
    if (info.diff !== 0) {
      if (Math.abs(info.diff) === 2) apply = true;
      else if (firstServer === info.weaker) apply = true;
    }
    if (apply) pts[info.stronger] = -1;
    return {
      points: pts,
      court: apply ? '二区' : '一区',
      handicap: apply,
      firstServeCount: apply ? 2 : 1 // 让分时二区连发两次；不让分时一区先发一球
    };
  }

  function pointLabel(level) {
    return ({ '-1': '-15', '0': '0', '1': '15', '2': '30', '3': '40' })[String(level)] || String(level);
  }

  function createMatch(config) {
    var fmt = formatFor(config.mode, config.draw);
    var points = handicapPoints(config);
    var info = handicapInfo(points);
    var server = config.firstServer || 0;
    var gs = gameStart(info, server);
    var m = {
      config: config,
      format: fmt,
      handicapPoints: points,
      handicap: info,
      games: [0, 0],
      points: gs.points.slice(),
      initPoints: gs.points.slice(),
      gameHandicap: gs.handicap,
      server: server,
      inTiebreak: false,
      tbPoints: null,
      tbInit: null,
      tbFirstServer: null,
      tbFirstServeCount: 1,
      tbHandicap: false,
      finished: false,
      winner: -1,
      finishReason: '',
      lateNote: '',
      startedAt: Date.now(),
      elapsedMs: 0,
      pointLog: []
    };
    if (config.latePenalty && config.latePenalty.type === 'game') {
      m.games[config.latePenalty.awardTo] += 1;
      m.lateNote = config.latePenalty.note || '';
    }
    if (config.latePenalty && config.latePenalty.type === 'forfeit') {
      m.finished = true;
      m.winner = config.latePenalty.awardTo;
      m.finishReason = '迟到判负';
      m.lateNote = config.latePenalty.note || '';
    }
    return m;
  }

  function pointsPlayedInGame(m) {
    return (m.points[0] - m.initPoints[0]) + (m.points[1] - m.initPoints[1]);
  }

  function currentCourt(m) {
    var offset, played;
    if (m.inTiebreak) {
      offset = m.tbHandicap ? 1 : 0;
      played = (m.tbPoints[0] - m.tbInit[0]) + (m.tbPoints[1] - m.tbInit[1]);
    } else {
      offset = m.gameHandicap ? 1 : 0;
      played = pointsPlayedInGame(m);
    }
    return (offset + played) % 2 === 0 ? '一区' : '二区';
  }

  function currentServer(m) {
    if (!m.inTiebreak) return m.server;
    var played = (m.tbPoints[0] - m.tbInit[0]) + (m.tbPoints[1] - m.tbInit[1]);
    var first = m.tbFirstServer, other = 1 - first, n = m.tbFirstServeCount;
    if (played < n) return first;
    var segment = Math.floor((played - n) / 2);
    return segment % 2 === 0 ? other : first;
  }

  function matchWonByGames(m, side) {
    var g = m.games, o = 1 - side;
    if (m.format.winBy2) return g[side] >= 6 && g[side] - g[o] >= 2;
    return g[side] >= m.format.target;
  }

  function startNextGame(m) {
    m.server = 1 - m.server;
    var gs = gameStart(m.handicap, m.server);
    m.points = gs.points.slice();
    m.initPoints = gs.points.slice();
    m.gameHandicap = gs.handicap;
  }

  function startTiebreak(m) {
    var firstServer = 1 - m.server; // 发球轮次延续
    var ts = tiebreakStart(m.handicap, firstServer);
    m.inTiebreak = true;
    m.tbFirstServer = firstServer;
    m.tbPoints = ts.points.slice();
    m.tbInit = ts.points.slice();
    m.tbHandicap = ts.handicap;
    m.tbFirstServeCount = ts.firstServeCount;
    m.server = firstServer;
  }

  // 记一分，side=得分方下标。返回事件字符串。
  function scorePoint(m, side) {
    if (m.finished) return 'finished';
    var other = 1 - side;
    if (m.inTiebreak) {
      m.tbPoints[side] += 1;
      m.pointLog.push(side);
      if (m.tbPoints[side] >= 7 && m.tbPoints[side] - m.tbPoints[other] >= 2) {
        m.games[side] += 1;
        m.finished = true;
        m.winner = side;
        m.finishReason = '抢七获胜';
        return 'match';
      }
      return 'point';
    }
    // 无占先：40分方再得一分即赢局（含40:40决胜分）
    if (m.points[side] >= 3) {
      m.pointLog.push(side);
      m.games[side] += 1;
      if (matchWonByGames(m, side)) {
        m.finished = true;
        m.winner = side;
        m.finishReason = '局分获胜';
        return 'match';
      }
      if (m.games[0] === m.format.tiebreakAt && m.games[1] === m.format.tiebreakAt) {
        startTiebreak(m);
        return 'tiebreak';
      }
      startNextGame(m);
      return 'game';
    }
    m.points[side] += 1;
    m.pointLog.push(side);
    return 'point';
  }

  // 局点/赛点提示：side 下一分赢局或赢比赛
  function pointStakes(m, side) {
    if (m.finished) return '';
    var other = 1 - side;
    if (m.inTiebreak) {
      var next = m.tbPoints[side] + 1;
      if (next >= 7 && next - m.tbPoints[other] >= 2) return '赛点';
      return '';
    }
    if (m.points[side] < 3) return '';
    var g = m.games.slice(); g[side] += 1;
    var winsMatch = m.format.winBy2
      ? (g[side] >= 6 && g[side] - g[other] >= 2)
      : (g[side] >= m.format.target);
    if (winsMatch) return '赛点';
    if (g[0] === m.format.tiebreakAt && g[1] === m.format.tiebreakAt) return '抢七点';
    return currentServer(m) === side ? '局点' : '破发点';
  }

  function scoreText(m) {
    if (m.inTiebreak || (m.finished && m.tbPoints)) {
      return m.games[0] + ':' + m.games[1] + '（抢七 ' + m.tbPoints[0] + ':' + m.tbPoints[1] + '）';
    }
    return m.games[0] + ':' + m.games[1];
  }

  var api = {
    formatFor: formatFor,
    handicapPoints: handicapPoints,
    handicapInfo: handicapInfo,
    gameStart: gameStart,
    tiebreakStart: tiebreakStart,
    pointLabel: pointLabel,
    createMatch: createMatch,
    scorePoint: scorePoint,
    currentCourt: currentCourt,
    currentServer: currentServer,
    pointStakes: pointStakes,
    scoreText: scoreText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TennisScoring = api;
})(typeof window !== 'undefined' ? window : globalThis);
