// 惨劇RoopeR 模擬器 — 脚本（隨機產生／檢查）
'use strict';

var SCEN = (function () {
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function rule(set, k, name) { return TL.SETS[set][k].filter(function (r) { return r.name === name; })[0]; }

  // 依規則計算需要的役職（minusN：最低の脚本用）
  function requiredRoles(s) {
    var need = {}, add = function (r, n) { need[r] = (need[r] || 0) + n; };
    var y = rule(s.set, 'Y', s.Y); if (y) Object.keys(y.roles).forEach(function (r) { add(r, y.roles[r]); });
    s.X.forEach(function (n) {
      var x = rule(s.set, 'X', n); if (!x) return;
      Object.keys(x.roles).forEach(function (r) { add(r, (x.minus && r === 'マイナス' && s.minusN != null) ? s.minusN : x.roles[r]); });
    });
    return need;
  }

  // 檢查脚本，回傳錯誤字串陣列
  function validate(s) {
    var err = [], set = TL.SETS[s.set];
    if (!set) return ['未知的惨劇セット'];
    if (!rule(s.set, 'Y', s.Y)) err.push('請選擇ルールY');
    if (s.X.length !== set.nX) err.push('ルールX 必須選 ' + set.nX + ' 個');
    if (s.X.length === 2 && s.X[0] === s.X[1]) err.push('ルールX 不可重複');
    if (s.loops < 1 || s.loops > 8) err.push('ループ數 1~8');
    if (s.days < 2 || s.days > 8) err.push('日數 2~8');
    if (s.cast.length < 4) err.push('登場角色至少 4 人');
    var need = requiredRoles(s), have = {};
    s.cast.forEach(function (c) { if (c.role !== 'パーソン' && c.id !== 'mystery') have[c.role] = (have[c.role] || 0) + 1; });
    var mys = s.cast.filter(function (c) { return c.id === 'mystery'; })[0];
    Object.keys(need).forEach(function (r) { if ((have[r] || 0) !== need[r]) err.push('役職「' + r + '」需要 ' + need[r] + ' 人（目前 ' + (have[r] || 0) + '）'); });
    Object.keys(have).forEach(function (r) { if (!need[r]) err.push('役職「' + r + '」不在所選規則中'); });
    if (mys && mys.role !== 'パーソン') {
      if (need[mys.role]) err.push('イレギュラー不能是規則追加的役職');
      if (set.roleOrder.indexOf(mys.role) < 0) err.push('イレギュラー的役職不在此セット');
    }
    Object.keys(TL.ROLES).forEach(function (r) { var mx = TL.ROLES[r].max; var cnt = s.cast.filter(function (c) { return c.role === r; }).length; if (mx && cnt > mx) err.push('役職「' + r + '」上限 ' + mx + ' 人'); });
    var y = rule(s.set, 'Y', s.Y);
    if (y && y.kpGirl) s.cast.forEach(function (c) { if (c.role === 'キーパーソン' && TL.CHAR[c.id].tags.indexOf('少女') < 0) err.push('僕と契約しようよ！：キーパーソン必須是少女'); });
    var days = {};
    s.inc.forEach(function (i) {
      if (set.incidents.indexOf(i.name) < 0) err.push('事件「' + i.name + '」不在此セット');
      if (i.day < 1 || i.day > s.days) err.push('事件日期超出範圍');
      if (days[i.day]) err.push('同一天只能有一個事件'); days[i.day] = 1;
      if (!s.cast.some(function (c) { return c.id === i.culprit; })) err.push('事件犯人不在登場角色中');
    });
    s.cast.forEach(function (c) {
      if (c.id === 'boss' && !TL.BOARD[c.turf]) err.push('大物需要指定テリトリー');
      if (c.id === 'god' && !(c.godLoop >= 1)) err.push('神格需要指定登場ループ');
    });
    return err;
  }

  // 隨機產生（diff: 1 易 ~ 3 難）
  function random(set, diff) {
    diff = diff || 2;
    var sd = TL.SETS[set];
    for (var tries = 0; tries < 300; tries++) {
      var s = { set: set, Y: pick(sd.Y).name, X: shuffle(sd.X.map(function (x) { return x.name; })).slice(0, sd.nX), title: '隨機脚本', note: '' };
      if (s.X.indexOf('最低の脚本') >= 0) s.minusN = pick([0, 1, 2]);
      var need = requiredRoles(s);
      var roles = [];
      Object.keys(need).forEach(function (r) { for (var i = 0; i < need[r]; i++) roles.push(r); });
      var bad = Object.keys(TL.ROLES).some(function (r) { var mx = TL.ROLES[r].max; return mx && (need[r] || 0) > mx; });
      if (bad) continue;
      var nCast = Math.max(roles.length + 3, 7 + Math.floor(Math.random() * 3));
      var pool = TL.CHARS.filter(function (c) { return ['mystery', 'illusion', 'god', 'boss', 'henchman', 'scientist'].indexOf(c.id) < 0; }).map(function (c) { return c.id; });
      if (Math.random() < 0.3) pool.push(pick(['god', 'boss', 'henchman', 'scientist', 'illusion']));
      var chosen = shuffle(pool).slice(0, nCast);
      var y = rule(set, 'Y', s.Y);
      var cast = chosen.map(function (id) { return { id: id, role: 'パーソン' }; });
      // 少女 KP
      var order = shuffle(cast);
      if (y.kpGirl) order.sort(function (a, b) { return (TL.CHAR[b.id].tags.indexOf('少女') >= 0) - (TL.CHAR[a.id].tags.indexOf('少女') >= 0); });
      if (order.length < roles.length) continue;
      var ri = roles.indexOf('キーパーソン');
      if (ri > 0) { roles.splice(ri, 1); roles.unshift('キーパーソン'); }
      roles.forEach(function (r, i) { order[i].role = r; });
      if (y.kpGirl && !cast.some(function (c) { return c.role === 'キーパーソン' && TL.CHAR[c.id].tags.indexOf('少女') >= 0; })) continue;
      // 特殊角色設定
      cast.forEach(function (c) {
        if (c.id === 'boss') c.turf = pick(TL.BOARDS).id;
        if (c.id === 'god') c.godLoop = pick([1, 2]);
      });
      s.cast = cast;
      s.days = [5, 6, 7][Math.min(2, diff - 1 + Math.floor(Math.random() * 2))] - (set === 'FS' ? 1 : 0);
      s.loops = { 1: 5, 2: 4, 3: 3 }[diff] + (set === 'FS' ? 0 : 0);
      // 事件
      var nInc = Math.min(s.days - 1, 2 + Math.floor(Math.random() * 3));
      var dayPool = shuffle(Array.from({ length: s.days - 1 }, function (_, i) { return i + 2; })).slice(0, nInc).sort(function (a, b) { return a - b; });
      var culPool = shuffle(cast.filter(function (c) { return c.id !== 'god' || c.godLoop === 1; }).map(function (c) { return c.id; }));
      var incNames = sd.incidents.slice();
      if (y.lose === 'butterfly' && incNames.indexOf('蝶の羽ばたき') >= 0) incNames.push('蝶の羽ばたき', '蝶の羽ばたき');
      s.inc = dayPool.map(function (d, i) {
        // 不安臨界が日数に対して低めの犯人を優先
        var cand = culPool.filter(function (id) { return TL.CHAR[id].lim <= d; });
        var cu = cand[i] || culPool[i];
        return { day: d, name: pick(incNames), culprit: cu };
      });
      if (y.lose === 'butterfly' && !s.inc.some(function (i) { return i.name === '蝶の羽ばたき'; })) s.inc[s.inc.length - 1].name = '蝶の羽ばたき';
      // 犯人不重複
      var seen = {}, dup = false; s.inc.forEach(function (i) { if (seen[i.culprit]) dup = true; seen[i.culprit] = 1; });
      if (dup) continue;
      if (validate(s).length) continue;
      return s;
    }
    return null;
  }

  // 脚本文字化（給脚本家看）
  function describe(s) {
    var lines = [];
    lines.push('惨劇セット：' + TL.SETS[s.set].name + '　' + s.loops + 'ループ × ' + s.days + '日');
    lines.push('ルールY：' + s.Y);
    lines.push('ルールX：' + s.X.join('、') + (s.minusN != null ? '（マイナス ' + s.minusN + ' 人）' : ''));
    lines.push('');
    s.cast.forEach(function (c) {
      lines.push(TL.CHAR[c.id].name + '：' + c.role + (c.turf ? '（テリトリー：' + TL.BOARD[c.turf].name + '）' : '') + (c.godLoop ? '（第' + c.godLoop + 'ループから登場）' : ''));
    });
    lines.push('');
    s.inc.forEach(function (i) { lines.push('第' + i.day + '日：' + i.name + '　犯人：' + TL.CHAR[i.culprit].name); });
    return lines.join('\n');
  }

  return { validate: validate, random: random, describe: describe, requiredRoles: requiredRoles, rule: rule };
})();
