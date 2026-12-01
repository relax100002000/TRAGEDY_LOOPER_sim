// 惨劇RoopeR 模擬器 — 脚本（隨機產生／檢查）
'use strict';

var SCEN = (function () {
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function rule(set, k, name) { return TL.SETS[set][k].filter(function (r) { return r.name === name; })[0]; }
  function tags(id) { return TL.CHAR[id].tags; }
  function male(id) { var t = tags(id); return t.indexOf('男性') >= 0 || t.indexOf('少年') >= 0; }
  function female(id) { var t = tags(id); return t.indexOf('女性') >= 0 || t.indexOf('少女') >= 0; }
  function roleStr(c) { return c.role + (c.back ? '/' + c.back : ''); }
  function normRole(c) { var t = TL.splitRole(c.role); if (t.back) { c.role = t.front; c.back = t.back; } return c; }
  function roleMax(set, r) { var o = (TL.SETS[set].maxOverride || {})[r]; return o != null ? o : (TL.ROLES[r] || {}).max; }
  var SPECIAL = ['mystery', 'copycat', 'parttime2'];   // ルール役職を持てない

  // 依規則計算需要的役職（'表/裏' はひとつのキー）
  function requiredRoles(s) {
    var need = {}, add = function (r, n) { if (n > 0) need[r] = (need[r] || 0) + n; };
    var y = rule(s.set, 'Y', s.Y); if (y) Object.keys(y.roles).forEach(function (r) { add(r, y.roles[r]); });
    (s.X || []).forEach(function (n) {
      var x = rule(s.set, 'X', n); if (!x) return;
      Object.keys(x.roles).forEach(function (r) { add(r, (x.minus && r === 'マイナス' && s.minusN != null) ? s.minusN : x.roles[r]); });
      if (x.liar && s.liarAdd) add(s.liarAdd, 1);
    });
    return need;
  }
  function hasXflag(s, f) { return (s.X || []).some(function (n) { var x = rule(s.set, 'X', n); return x && x[f]; }); }

  function validate(s) {
    var err = [], set = TL.SETS[s.set];
    if (!set) return ['未知的惨劇セット'];
    var y = rule(s.set, 'Y', s.Y);
    if (!y) err.push('請選擇ルールY');
    if ((s.X || []).length !== set.nX) err.push('ルールX 必須選 ' + set.nX + ' 個');
    if (s.X.length === 2 && s.X[0] === s.X[1]) err.push('ルールX 不可重複');
    if (s.loops < 1 || s.loops > 8) err.push('ループ數 1~8');
    if (s.days < 2 || s.days > 8) err.push('日數 2~8');
    if (s.cast.length < 4) err.push('登場角色至少 4 人');
    s.cast.forEach(normRole);
    var need = requiredRoles(s), have = {};
    var hasSecret = s.cast.some(function (c) { return c.role === 'シークレット'; });
    if (hasXflag(s, 'liar') && hasSecret && s.liarAdd) err.push('嘘憑きの秘密：シークレットがいる場合は追加役職なし');
    if (hasXflag(s, 'liar') && !hasSecret && !s.liarAdd) err.push('嘘憑きの秘密：シークレットがいないため、キラー／クロマク／フラグメントのいずれかを追加');
    s.cast.forEach(function (c) { if (SPECIAL.indexOf(c.id) >= 0) return; var r = roleStr(c); if (r !== 'パーソン') have[r] = (have[r] || 0) + 1; });
    Object.keys(need).forEach(function (r) { if ((have[r] || 0) !== need[r]) err.push('役職「' + r + '」需要 ' + need[r] + ' 人（目前 ' + (have[r] || 0) + '）'); });
    Object.keys(have).forEach(function (r) { if (!need[r]) err.push('役職「' + r + '」不在所選規則中'); });
    var mys = s.cast.filter(function (c) { return c.id === 'mystery'; })[0];
    if (mys && mys.role !== 'パーソン') {
      if (need[mys.role]) err.push('イレギュラー不能是規則追加的役職');
      if (set.roleOrder.indexOf(mys.role) < 0) err.push('イレギュラー的役職不在此セット');
    }
    var cc = s.cast.filter(function (c) { return c.id === 'copycat'; })[0];
    if (cc) { var src = s.cast.filter(function (c) { return c.id === cc.copyOf; })[0]; if (!src || src.id === 'copycat') err.push('コピーキャット需要指定複製對象'); else { cc.role = src.role; cc.back = src.back; } }
    Object.keys(TL.ROLES).forEach(function (r) { var mx = roleMax(s.set, r); var cnt = s.cast.filter(function (c) { return c.role === r || c.back === r; }).length; if (mx && cnt > mx) err.push('役職「' + r + '」上限 ' + mx + ' 人'); });
    var byRole = function (r) { return s.cast.filter(function (c) { return c.role === r || c.back === r; }); };
    var X = (s.X || []).map(function (n) { return rule(s.set, 'X', n) || {}; });
    var flags = function (f) { return (y && y[f]) || X.some(function (x) { return x[f]; }); };
    if (flags('kpGirl')) byRole('キーパーソン').forEach(function (c) { if (tags(c.id).indexOf('少女') < 0) err.push('キーパーソン必須是少女'); });
    if (flags('kpFragGirl')) byRole('キーパーソン').concat(byRole('フラグメント')).forEach(function (c) { if (tags(c.id).indexOf('少女') < 0) err.push('叛逆の世界：キーパーソンとフラグメントは少女'); });
    if (flags('aliceGirl')) byRole('アリス').forEach(function (c) { if (tags(c.id).indexOf('少女') < 0) err.push('鏡の国のアリス：アリスは少女'); });
    if (flags('ninjaMale')) byRole('ニンジャ').forEach(function (c) { if (tags(c.id).indexOf('男性') < 0) err.push('漢の戦い：ニンジャは男性（少年不可）'); });
    if (flags('vampSex')) { var k = byRole('キーパーソン')[0], v = byRole('ヴァンパイア')[0]; if (k && v && !((male(k.id) && female(v.id)) || (female(k.id) && male(v.id)))) err.push('高貴なる血族：キーパーソンとヴァンパイアは異性'); }
    if (flags('prophecyX') && !s.inc.some(function (i) { return i.name === '自殺'; })) err.push('滅亡を謳うもの：事件に自殺を入れる');
    if (flags('madTruth')) { if (!s.cast.some(function (c) { return c.id === 'informer'; })) err.push('狂った真実：情報屋が登場する'); if (!s.Y2 || s.Y2 === s.Y || !rule(s.set, 'Y', s.Y2)) err.push('狂った真実：別のルールYを指定'); }
    s.cast.forEach(function (c) {
      var R = TL.ROLES[c.role] || {};
      if (c.id === 'sister' && (R.refuse === 'gw' || R.refuse === 'puppet' || (TL.ROLES[c.back] || {}).refuse === 'gw')) err.push('妹不能是友好無視的役職');
      if (c.id === 'ai' && c.role === 'パーソン' && !c.back) err.push('A.I. 不能是パーソン');
      if (c.id === 'boss' && !TL.BOARD[c.turf]) err.push('大物需要指定テリトリー');
      if (c.id === 'god' && !(c.godLoop >= 1)) err.push('神格需要指定登場ループ');
      if (c.id === 'transfer' && !(c.transferDay >= 1 && c.transferDay <= s.days)) err.push('転校生需要指定登場日');
    });
    var days = {};
    s.inc.forEach(function (i) {
      if (set.incidents.indexOf(i.name) < 0) err.push('事件「' + i.name + '」不在此セット');
      if (i.day < 1 || i.day > s.days) err.push('事件日期超出範圍');
      if (days[i.day]) err.push('同一天只能有一個事件'); days[i.day] = 1;
      var grp = (TL.INC_PROP[i.name] || {}).group != null;
      if (grp) { if (!/^b:/.test(i.culprit) || !TL.BOARD[i.culprit.slice(2)]) err.push('群像事件「' + i.name + '」的犯人必須是ボード'); }
      else if (!s.cast.some(function (c) { return c.id === i.culprit; })) err.push('事件「' + i.name + '」的犯人不在登場角色中');
      var cr = s.cast.filter(function (c) { return c.id === i.culprit; })[0];
      if (cr && (cr.role === 'メイタンテイ' || cr.back === 'メイタンテイ')) err.push('メイタンテイ不能是犯人');
    });
    // 犯人の重複（連続殺人のみ可）
    var cul = {};
    s.inc.forEach(function (i) { if (/^b:/.test(i.culprit)) return; (cul[i.culprit] = cul[i.culprit] || []).push(i.name); });
    Object.keys(cul).forEach(function (id) { if (cul[id].length > 1 && cul[id].some(function (n) { return n !== '連続殺人'; })) err.push(TL.CHAR[id].name + ' 擔任多個事件的犯人'); });
    // 必ず犯人になる役職
    s.cast.forEach(function (c) { [c.role, c.back].forEach(function (r) { if (r && (TL.ROLES[r] || {}).culprit && !cul[c.id]) err.push('役職「' + r + '」必須是某個事件的犯人'); }); });
    return err;
  }

  // 隨機產生（diff: 1 易 ~ 3 難）
  var POOL = ['boy', 'girl', 'rich', 'miko', 'police', 'office', 'informer', 'doctor', 'patient', 'rep', 'alien', 'idol', 'journalist', 'nurse',
    'forensic', 'teacher', 'soldier', 'littlegirl', 'guru', 'sister', 'higher'];
  function random(set, diff) {
    diff = diff || 2;
    var sd = TL.SETS[set];
    for (var tries = 0; tries < 600; tries++) {
      var s = { set: set, Y: pick(sd.Y).name, X: shuffle(sd.X.map(function (x) { return x.name; })).slice(0, sd.nX), title: '隨機脚本', note: '' };
      if (s.X.indexOf('最低の脚本') >= 0) s.minusN = pick([0, 1, 2]);
      var xr = s.X.map(function (n) { return rule(set, 'X', n); }), y = rule(set, 'Y', s.Y);
      if (xr.some(function (x) { return x.liar; })) {
        var hasSec = xr.some(function (x) { return x.roles['シークレット']; });
        if (!hasSec) s.liarAdd = pick(['キラー', 'クロマク', 'フラグメント']);
      }
      if (xr.some(function (x) { return x.madTruth; })) s.Y2 = pick(sd.Y.filter(function (yy) { return yy.name !== s.Y; })).name;
      var need = requiredRoles(s), roles = [];
      Object.keys(need).forEach(function (r) { for (var i = 0; i < need[r]; i++) roles.push(r); });
      if (Object.keys(need).some(function (r) { var mx = roleMax(set, r); return mx && need[r] > mx; })) continue;
      var nCast = Math.max(roles.length + 3, 7 + Math.floor(Math.random() * 3));
      var pool = POOL.slice();
      if (Math.random() < 0.35) pool.push(pick(['god', 'boss', 'henchman', 'scientist', 'transfer']));
      var chosen = shuffle(pool).slice(0, nCast);
      if (xr.some(function (x) { return x.madTruth; }) && chosen.indexOf('informer') < 0) chosen[0] = 'informer';
      var cast = chosen.map(function (id) { return { id: id, role: 'パーソン' }; });
      // 役職の割り当て（制約つき）
      var ok = true, free = shuffle(cast);
      var fit = function (c, r) {
        var t = TL.splitRole(r), rs = [t.front, t.back].filter(Boolean);
        if (c.id === 'sister' && rs.some(function (x) { var R = TL.ROLES[x] || {}; return R.refuse === 'gw' || R.refuse === 'puppet'; })) return false;
        if (rs.indexOf('キーパーソン') >= 0 && (y.kpGirl || xr.some(function (x) { return x.kpGirl; }) || y.kpFragGirl) && tags(c.id).indexOf('少女') < 0) return false;
        if (rs.indexOf('フラグメント') >= 0 && y.kpFragGirl && tags(c.id).indexOf('少女') < 0) return false;
        if (rs.indexOf('アリス') >= 0 && tags(c.id).indexOf('少女') < 0) return false;
        if (rs.indexOf('ニンジャ') >= 0 && y.ninjaMale && tags(c.id).indexOf('男性') < 0) return false;
        if (rs.indexOf('メイタンテイ') >= 0 && c.id === 'informer') return true;
        return true;
      };
      roles.sort(function (a, b) { return (b.indexOf('キーパーソン') >= 0) - (a.indexOf('キーパーソン') >= 0); });
      roles.forEach(function (r) {
        var c = free.filter(function (x) { return x.role === 'パーソン' && fit(x, r); })[0];
        if (!c) { ok = false; return; }
        var t = TL.splitRole(r); c.role = t.front; if (t.back) c.back = t.back;
      });
      if (!ok) continue;
      if (y.vampSex) { var k = cast.filter(function (c) { return c.role === 'キーパーソン'; })[0], v = cast.filter(function (c) { return c.role === 'ヴァンパイア'; })[0]; if (k && v && !((male(k.id) && female(v.id)) || (female(k.id) && male(v.id)))) continue; }
      cast.forEach(function (c) {
        if (c.id === 'boss') c.turf = pick(TL.BOARDS).id;
        if (c.id === 'god') c.godLoop = pick([1, 2]);
      });
      s.days = [5, 6, 7][Math.min(2, diff - 1 + Math.floor(Math.random() * 2))] - (set === 'FS' ? 1 : 0);
      s.loops = { 1: 5, 2: 4, 3: 3 }[diff];
      cast.forEach(function (c) { if (c.id === 'transfer') c.transferDay = 1 + Math.floor(Math.random() * Math.max(1, s.days - 2)); });
      // 事件
      var mustCul = cast.filter(function (c) { return [c.role, c.back].some(function (r) { return r && (TL.ROLES[r] || {}).culprit; }); }).map(function (c) { return c.id; });
      var nInc = Math.min(s.days - 1, Math.max(mustCul.length, 2 + Math.floor(Math.random() * 3)));
      var dayPool = shuffle(Array.from({ length: s.days - 1 }, function (_, i) { return i + 2; })).slice(0, nInc).sort(function (a, b) { return a - b; });
      var canCul = cast.filter(function (c) { return c.role !== 'メイタンテイ' && c.back !== 'メイタンテイ' && (c.id !== 'god' || c.godLoop === 1) && c.id !== 'blackcat'; }).map(function (c) { return c.id; });
      var culPool = mustCul.concat(shuffle(canCul.filter(function (id) { return mustCul.indexOf(id) < 0; })));
      var incNames = sd.incidents.slice();
      if (y.lose === 'butterfly') incNames.push('蝶の羽ばたき', '蝶の羽ばたき');
      var groupNames = incNames.filter(function (n) { return (TL.INC_PROP[n] || {}).group != null; });
      var used = 0;
      s.inc = dayPool.map(function (d, i) {
        var nm = pick(incNames);
        if (i < mustCul.length) { while ((TL.INC_PROP[nm] || {}).group != null) nm = pick(incNames); }
        if ((TL.INC_PROP[nm] || {}).group != null) return { day: d, name: nm, culprit: 'b:' + pick(TL.BOARDS).id };
        var cu = culPool[used++] || pick(canCul);
        return { day: d, name: nm, culprit: cu };
      });
      if (y.lose === 'butterfly' && !s.inc.some(function (i) { return i.name === '蝶の羽ばたき'; })) { var li = s.inc.filter(function (i) { return !/^b:/.test(i.culprit); }).pop(); if (li) li.name = '蝶の羽ばたき'; }
      if (xr.some(function (x) { return x.prophecyX; }) && !s.inc.some(function (i) { return i.name === '自殺'; })) { var ci = s.inc.filter(function (i) { return !/^b:/.test(i.culprit); })[0]; if (ci) ci.name = '自殺'; }
      s.inc.forEach(function (i) { if (i.name === '偽装事件' && Math.random() < 0.7) i.pub = pick(sd.incidents.filter(function (n) { return n !== '偽装事件' && (TL.INC_PROP[n] || {}).group == null; })); });
      s.cast = cast;
      if (validate(s).length) continue;
      return s;
    }
    return null;
  }

  function cName(id) { return /^b:/.test(id) ? TL.BOARD[id.slice(2)].name + 'の群像' : TL.CHAR[id].name; }
  function describe(s) {
    var lines = [];
    lines.push('惨劇セット：' + TL.SETS[s.set].name + '　' + s.loops + 'ループ × ' + s.days + '日');
    lines.push('ルールY：' + s.Y + (s.Y2 ? '（狂った真実の変化先：' + s.Y2 + '）' : ''));
    lines.push('ルールX：' + s.X.join('、') + (s.minusN != null ? '（マイナス ' + s.minusN + ' 人）' : '') + (s.liarAdd ? '（嘘憑き：' + s.liarAdd + '追加）' : ''));
    lines.push('');
    s.cast.forEach(function (c) {
      lines.push(TL.CHAR[c.id].name + '：' + roleStr(c) + (c.turf ? '（テリトリー：' + TL.BOARD[c.turf].name + '）' : '') + (c.godLoop ? '（第' + c.godLoop + 'ループから登場）' : '') + (c.transferDay ? '（第' + c.transferDay + '日に登場）' : '') + (c.copyOf ? '（' + TL.CHAR[c.copyOf].name + 'と同じ）' : ''));
    });
    lines.push('');
    s.inc.forEach(function (i) { lines.push('第' + i.day + '日：' + i.name + (i.pub ? '（公開名：' + i.pub + '）' : '') + '　犯人：' + cName(i.culprit)); });
    return lines.join('\n');
  }

  return { validate: validate, random: random, describe: describe, requiredRoles: requiredRoles, rule: rule, roleStr: roleStr, cName: cName };
})();
