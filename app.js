(function () {
  'use strict';
  var S = window.TennisScoring;
  var KEY = 'tennis-score-pwa-v1';
  var $ = function (id) { return document.getElementById(id); };

  var state = load() || { setup: defaultSetup(), match: null, undoStack: [], history: [] };
  var timerInt = null;

  function defaultSetup() {
    return {
      mode: 'doubles', draw: '8', firstServer: 0,
      names: ['飞天小鱼', '对手'],
      types: ['男双', '男双'], age56Count: [0, 0],
      players: [{ female: false, age56: false }, { female: false, age56: false }],
      lateSide: -1, lateMinutes: 0, latePenalty: 'none'
    };
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

  /* ---------- 设置页 ---------- */
  function segInit(id, attr, cb) {
    $(id).addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      Array.prototype.forEach.call($(id).children, function (x) { x.classList.toggle('on', x === b); });
      cb(b.dataset[attr]);
    });
  }
  function segSet(id, attr, val) {
    Array.prototype.forEach.call($(id).children, function (x) {
      x.classList.toggle('on', String(x.dataset[attr]) === String(val));
    });
  }

  function renderDrawSeg() {
    var draws = state.setup.mode === 'singles' ? ['8', '4'] : ['8', '6', '4'];
    if (draws.indexOf(state.setup.draw) < 0) state.setup.draw = '8';
    $('drawSeg').innerHTML = draws.map(function (d) {
      return '<button data-draw="' + d + '"' + (d === state.setup.draw ? ' class="on"' : '') + '>' + d + '签</button>';
    }).join('');
    $('formatHint').textContent = S.formatFor(state.setup.mode, state.setup.draw).label + ' · 无占先';
  }

  function renderSide(i) {
    var el = $(i === 0 ? 'sideA' : 'sideB');
    var label = i === 0 ? '甲方' : '乙方';
    var html = '<h2>' + label + '</h2>' +
      '<label class="row"><span>名称</span><input class="nameInput" id="name' + i + '" type="text" value="' +
      escapeHtml(state.setup.names[i]) + '"></label>';
    if (state.setup.mode === 'doubles') {
      html += '<div class="seg" id="typeSeg' + i + '">' + ['男双', '混双', '女双'].map(function (t) {
        return '<button data-type="' + t + '"' + (state.setup.types[i] === t ? ' class="on"' : '') + '>' + t + '</button>';
      }).join('') + '</div>' +
      '<label class="row"><span>56岁以上人数</span><span class="seg small" id="ageSeg' + i + '">' +
      [0, 1, 2].map(function (n) {
        return '<button data-v="' + n + '"' + (state.setup.age56Count[i] === n ? ' class="on"' : '') + '>' + n + '人</button>';
      }).join('') + '</span></label>';
    } else {
      var p = state.setup.players[i];
      html += '<label class="check"><input type="checkbox" id="female' + i + '"' + (p.female ? ' checked' : '') + '>女子（让分1点）</label>' +
        '<label class="check"><input type="checkbox" id="age56_' + i + '"' + (p.age56 ? ' checked' : '') + '>56岁以上（1970-12-31前出生，让分1点）</label>';
    }
    el.innerHTML = html;
    $('name' + i).addEventListener('input', function (e) { state.setup.names[i] = e.target.value; save(); });
    if (state.setup.mode === 'doubles') {
      segInit('typeSeg' + i, 'type', function (v) { state.setup.types[i] = v; save(); renderPreview(); });
      segInit('ageSeg' + i, 'v', function (v) { state.setup.age56Count[i] = +v; save(); renderPreview(); });
    } else {
      $('female' + i).addEventListener('change', function (e) { state.setup.players[i].female = e.target.checked; save(); renderPreview(); });
      $('age56_' + i).addEventListener('change', function (e) { state.setup.players[i].age56 = e.target.checked; save(); renderPreview(); });
    }
  }

  function buildConfig() {
    var st = state.setup;
    var cfg = { mode: st.mode, draw: st.draw, firstServer: st.firstServer, names: st.names.slice() };
    if (st.mode === 'singles') {
      cfg.players = st.players.map(function (p, i) { return { name: st.names[i], female: p.female, age56: p.age56 }; });
    } else {
      cfg.teams = st.types.map(function (t, i) { return { name: st.names[i], type: t, age56Count: st.age56Count[i] }; });
    }
    if (st.lateSide >= 0 && st.latePenalty !== 'none') {
      cfg.latePenalty = {
        type: st.latePenalty, awardTo: 1 - st.lateSide,
        note: (st.lateSide === 0 ? '甲方' : '乙方') + '迟到' + st.lateMinutes + '分钟（加5分钟热身共' +
          (st.lateMinutes + 5) + '分钟），' + (st.latePenalty === 'game' ? '罚一局' : '直接判负')
      };
    }
    return cfg;
  }

  function renderPreview() {
    var cfg = buildConfig();
    var pts = S.handicapPoints(cfg), info = S.handicapInfo(pts);
    var txt = '让分点 甲方 ' + pts[0] + ' : ' + pts[1] + ' 乙方。';
    if (info.diff === 0) txt += '点差0，不让分，一区发球。';
    else if (Math.abs(info.diff) === 1) txt += '点差1：只在' + (info.weaker === 0 ? '甲方' : '乙方') +
      '发球局让一分（对方-15、二区发球），抢七同理。';
    else txt += '点差2：每局让一分（-15、二区发球），抢七-1、二区连发两次。';
    $('handicapPreview').textContent = txt;
  }

  function renderLate() {
    var st = state.setup, total = (+st.lateMinutes || 0) + 5;
    var suggest = 'none';
    if (st.lateSide >= 0) {
      if (total >= 15) suggest = 'forfeit';
      else if (total >= 10) suggest = 'game';
    }
    $('lateHint').textContent = st.lateSide < 0
      ? '迟到时间加5分钟热身：共10分钟输一局，共15分钟直接判负。'
      : '迟到' + st.lateMinutes + '分钟 + 热身5分钟 = 共' + total + '分钟，建议：' +
        (suggest === 'forfeit' ? '直接判负' : suggest === 'game' ? '罚一局' : '不罚') + '（可手动调整）。';
    return suggest;
  }

  function renderHistory() {
    var el = $('historyList');
    if (!state.history.length) { el.innerHTML = '<p class="hint">暂无记录</p>'; return; }
    el.innerHTML = state.history.slice().reverse().map(function (h) {
      return '<div class="historyItem"><b>' + escapeHtml(h.names[0]) + ' ' + h.score + ' ' + escapeHtml(h.names[1]) +
        '</b> · ' + escapeHtml(h.winnerName) + ' 获胜<br><span class="hint">' + h.date + ' · ' + escapeHtml(h.meta) +
        (h.note ? ' · ' + escapeHtml(h.note) : '') + '</span></div>';
    }).join('');
  }

  function renderSetup() {
    segSet('modeSeg', 'mode', state.setup.mode);
    renderDrawSeg(); renderSide(0); renderSide(1);
    segSet('firstServerSeg', 'v', state.setup.firstServer);
    segSet('lateSideSeg', 'v', state.setup.lateSide);
    $('lateMinutes').value = state.setup.lateMinutes;
    segSet('latePenaltySeg', 'v', state.setup.latePenalty);
    renderPreview(); renderLate(); renderHistory();
  }

  /* ---------- 记分页 ---------- */
  function sideTypeText(m, i) {
    if (m.config.mode === 'singles') {
      var p = m.config.players[i];
      var tags = [];
      if (p.female) tags.push('女子');
      if (p.age56) tags.push('56岁以上');
      return '单打' + (tags.length ? ' · ' + tags.join(' · ') : '') + ' · 让分点' + m.handicapPoints[i];
    }
    return m.config.teams[i].type + ' · 让分点' + m.handicapPoints[i];
  }

  function renderMatch() {
    var m = state.match;
    if (!m) return;
    $('matchMeta').textContent = m.format.label + ' · 无占先' + (m.lateNote ? ' · ' + m.lateNote : '');
    var server = S.currentServer(m), court = S.currentCourt(m);
    $('serveInfo').innerHTML = m.finished ? '比赛结束' :
      '🎾 <b>' + escapeHtml(m.config.names[server]) + '</b> 发球 · ' + court + (m.inTiebreak ? ' · 抢七' : '');
    var stakes = [S.pointStakes(m, 0), S.pointStakes(m, 1)];
    $('stakes').textContent = m.finished ? '' :
      stakes.map(function (s, i) { return s ? m.config.names[i] + ' ' + s : ''; }).filter(Boolean).join('　');
    $('scoreBoard').innerHTML = [0, 1].map(function (i) {
      var pts = m.inTiebreak || (m.finished && m.tbPoints) ? m.tbPoints[i] : S.pointLabel(m.points[i]);
      return '<div class="player' + (!m.finished && server === i ? ' serving' : '') + '" data-side="' + i + '">' +
        '<div><div class="pname">' + (!m.finished && server === i ? '<span class="ball">🎾</span> ' : '') +
        escapeHtml(m.config.names[i]) + '</div><div class="ptype">' + sideTypeText(m, i) + '</div></div>' +
        '<div class="games">' + m.games[i] + '</div><div class="pts">' + pts + '</div></div>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('.player'), function (el) {
      el.addEventListener('click', function () { onPoint(+el.dataset.side); });
    });
    $('undoBtn').disabled = !state.undoStack.length;
    $('finishCard').hidden = !m.finished;
    if (m.finished) {
      $('finishTitle').textContent = '🏆 ' + m.config.names[m.winner] + ' 获胜';
      $('finishDetail').textContent = '比分 ' + S.scoreText(m) + ' · ' + m.finishReason +
        (m.lateNote ? ' · ' + m.lateNote : '');
    }
    $('renameA').value = m.config.names[0];
    $('renameB').value = m.config.names[1];
    updateTimer();
  }

  function elapsed(m) {
    return m.elapsedMs + (m.finished ? 0 : Date.now() - m.startedAt);
  }
  function updateTimer() {
    var m = state.match; if (!m) return;
    var sec = Math.floor(elapsed(m) / 1000), limit = m.format.limitMin * 60;
    var fmt = function (s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    $('timer').textContent = '用时 ' + fmt(sec) + ' / 限时 ' + fmt(limit) + (sec > limit ? '（已超时）' : '');
    $('timer').classList.toggle('over', sec > limit);
  }

  function show(view) {
    $('setupView').hidden = view !== 'setup';
    $('matchView').hidden = view !== 'match';
    if (timerInt) { clearInterval(timerInt); timerInt = null; }
    if (view === 'match') timerInt = setInterval(updateTimer, 1000);
  }

  function snapshot() {
    state.undoStack.push(JSON.stringify(state.match));
    if (state.undoStack.length > 300) state.undoStack.shift();
  }

  function onPoint(side) {
    var m = state.match;
    if (!m || m.finished) return;
    snapshot();
    S.scorePoint(m, side);
    if (m.finished) m.elapsedMs = elapsed(m);
    save(); renderMatch();
    if (navigator.vibrate) navigator.vibrate(30);
  }

  function startMatch() {
    state.match = S.createMatch(buildConfig());
    state.undoStack = [];
    save(); show('match'); renderMatch();
    if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {});
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 事件 ---------- */
  segInit('modeSeg', 'mode', function (v) { state.setup.mode = v; save(); renderSetup(); });
  $('drawSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    state.setup.draw = b.dataset.draw; save(); renderDrawSeg();
  });
  segInit('firstServerSeg', 'v', function (v) { state.setup.firstServer = +v; save(); });
  segInit('lateSideSeg', 'v', function (v) {
    state.setup.lateSide = +v;
    state.setup.latePenalty = renderLate(); segSet('latePenaltySeg', 'v', state.setup.latePenalty);
    save();
  });
  $('lateMinutes').addEventListener('input', function (e) {
    state.setup.lateMinutes = Math.max(0, +e.target.value || 0);
    state.setup.latePenalty = renderLate(); segSet('latePenaltySeg', 'v', state.setup.latePenalty);
    save();
  });
  segInit('latePenaltySeg', 'v', function (v) { state.setup.latePenalty = v; save(); });
  $('startBtn').addEventListener('click', startMatch);
  $('clearHistoryBtn').addEventListener('click', function () {
    if (confirm('清空全部历史比赛？')) { state.history = []; save(); renderHistory(); }
  });
  $('undoBtn').addEventListener('click', function () {
    var prev = state.undoStack.pop(); if (!prev) return;
    var wasFinished = state.match && state.match.finished;
    state.match = JSON.parse(prev);
    if (wasFinished && !state.match.finished) state.match.startedAt = Date.now();
    save(); renderMatch();
  });
  $('rematchBtn').addEventListener('click', function () {
    if (confirm('按相同设置再来一场？')) startMatch();
  });
  $('abandonBtn').addEventListener('click', function () {
    if (confirm('放弃当前比赛并回到设置？')) {
      state.match = null; state.undoStack = []; save(); renderSetup(); show('setup');
    }
  });
  $('renameBtn').addEventListener('click', function () {
    state.match.config.names = [$('renameA').value || '甲方', $('renameB').value || '乙方'];
    state.setup.names = state.match.config.names.slice();
    save(); renderMatch();
  });
  $('finishBtn').addEventListener('click', function () {
    var m = state.match;
    state.history.push({
      date: new Date().toLocaleString('zh-CN', { hour12: false }),
      names: m.config.names.slice(),
      score: S.scoreText(m),
      winnerName: m.config.names[m.winner],
      meta: m.format.label + ' · ' + m.finishReason,
      note: m.lateNote || ''
    });
    state.match = null; state.undoStack = [];
    save(); renderSetup(); show('setup');
  });

  /* ---------- PWA 安装 ---------- */
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredPrompt = e; $('installBtn').hidden = false;
  });
  $('installBtn').addEventListener('click', function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function () { deferredPrompt = null; $('installBtn').hidden = true; });
  });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }

  /* ---------- 启动 ---------- */
  renderSetup();
  if (state.match) {
    if (!state.match.finished) state.match.startedAt = Date.now(); // 重开页面不累计离开时间
    show('match'); renderMatch();
  } else {
    show('setup');
  }
})();
