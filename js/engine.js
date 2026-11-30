// 惨劇RoopeR 模擬器 — 規則引擎（純狀態，可序列化，由房主端執行）
'use strict';

var ENG = (function () {
  var G = null;          // 目前操作中的狀態
  var FN = {};           // 佇列任務 / 提示回應處理器

  // ---------------------------------------------------------------- 工具
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function log(msg, secret) { G.logN = (G.logN || 0) + 1; G.log.push({ m: msg, s: secret ? 1 : 0, l: G.loop, d: G.day, i: G.logN }); if (G.log.length > 600) G.log.shift(); }
  function cn(id) { return TL.CHAR[id].name; }
  function bn(id) { return TL.BOARD[id].name; }
  function setDef() { return TL.SETS[G.scen.set]; }
  function cast() { return G.scen.cast.map(function (c) { return c.id; }); }
  function ch(id) { return G.ch[id]; }
  function onBoard(id) { var c = G.ch[id]; return c && !c.removed; }
  function alive(id) { var c = G.ch[id]; return c && !c.removed && !c.dead; }
  function sameArea(a, b) { return G.ch[a].area === G.ch[b].area; }
  function inArea(area) { return cast().filter(function (id) { return alive(id) && G.ch[id].area === area; }); }
  function baseRole(id) { var c = G.scen.cast.filter(function (x) { return x.id === id; })[0]; return c ? c.role : 'パーソン'; }
  function hasRuleX(flag) { return G.scen.X.some(function (n) { var r = setDef().X.filter(function (x) { return x.name === n; })[0]; return r && r[flag]; }); }
  function ruleY() { var n = G.scen.Y; return setDef().Y.filter(function (y) { return y.name === n; })[0]; }
  // 有效役職（妄想拡大ウイルス）
  function role(id) {
    var r = baseRole(id);
    if (r === 'パーソン' && hasRuleX('virus') && G.ch[id].par >= 3) return 'シリアルキラー';
    return r;
  }
  function isKeyPerson(id) {
    var r = role(id);
    if (r === 'キーパーソン') return true;
    if (r === 'ファクター' && G.bd.city >= 2) return true;
    return false;
  }
  function isConspiracy(id) {
    var r = role(id);
    if (r === 'ミスリーダー') return true;
    if (r === 'ファクター' && G.bd.school >= 2) return true;
    return false;
  }
  function refuseType(id) { return (TL.ROLES[role(id)] || {}).refuse || 0; }
  function initialArea(id) { return G.initArea[id]; }

  // ---------------------------------------------------------------- 建立
  function newGame(scen, opt) {
    G = {
      v: 1, scen: clone(scen), opt: opt || {},
      loop: 0, day: 0, leader: 0, phase: 'setup', over: null,
      ch: {}, bd: { hospital: 0, shrine: 0, city: 0, school: 0 }, initArea: {},
      hand: { M: {}, 0: {}, 1: {}, 2: {} },
      placed: [], queue: [], prompt: null, log: [], known: [], incLog: [],
      gwUsedDay: {}, gwUsedLoop: {}, mmUsedDay: {}, mmUsedLoop: {},
      lost: null, prevGw: [], revealedEver: {}, patientFree: false, henchStop: false, butterfly: false,
      guess: null, seq: 0
    };
    G.scen.cast.forEach(function (c) { G.ch[c.id] = { area: TL.CHAR[c.id].area, par: 0, gw: 0, intr: 0, guard: 0, dead: false, removed: false }; });
    log('遊戲開始：' + setDef().name + '／' + G.scen.loops + ' ループ × ' + G.scen.days + ' 日');
    G.queue = [{ f: 'loopStart' }];
    run();
    return G;
  }

  // ---------------------------------------------------------------- 佇列
  function run() {
    var guard = 0;
    while (!G.prompt && G.queue.length && !G.over && guard++ < 500) {
      var t = G.queue.shift();
      FN[t.f](t.a || {});
    }
    G.seq++;
  }
  function push(f, a) { G.queue.push({ f: f, a: a }); }
  function pushFront(list) { G.queue = list.concat(G.queue); }
  function ask(p) { G.prompt = p; }

  // ---------------------------------------------------------------- 敗北／死亡
  function protLose(reason) {
    if (G.lost) return;
    G.lost = reason;
    log('★ 主人公の敗北：' + reason);
    G.prompt = null;
    G.queue = [{ f: 'loopEnd' }];
  }
  function kill(id, cause) {
    var c = G.ch[id];
    if (!c || c.dead || c.removed) return false;
    if (role(id) === 'タイムトラベラー') { log(cn(id) + ' は死亡しなかった。', 0); return false; }
    if (c.guard > 0) { c.guard--; log(cn(id) + ' の護衛カウンターが1つ取り除かれ、死亡を免れた。'); return false; }
    var r = role(id), kp = isKeyPerson(id);
    c.dead = true;
    log('✝ ' + cn(id) + ' が死亡した。' + (cause ? '（' + cause + '）' : ''));
    if (r === 'メインラバーズ') cast().forEach(function (o) { if (o !== id && alive(o) && role(o) === 'ラバーズ') { G.ch[o].par += 6; log(cn(o) + ' に不安カウンター6つ。'); } });
    if (r === 'ラバーズ') cast().forEach(function (o) { if (o !== id && alive(o) && role(o) === 'メインラバーズ') { G.ch[o].par += 6; log(cn(o) + ' に不安カウンター6つ。'); } });
    if (kp) protLose(cn(id) + ' の死亡');
    return true;
  }
  function revive(id) { var c = G.ch[id]; if (c && c.dead) { c.dead = false; log('✚ ' + cn(id) + ' が蘇生した。'); } }
  function reveal(id, why) {
    var r = role(id);
    G.known.push({ k: 'role', ch: id, role: r, loop: G.loop, why: why || '' });
    G.revealedEver[id] = 1;
    log('🔍 ' + cn(id) + ' の役職は「' + r + '」' + (why ? '（' + why + '）' : ''));
  }
  function moveTo(id, area, ignoreForbid) {
    var c = G.ch[id];
    if (!ignoreForbid && forbidden(id, area)) return false;
    c.area = area; return true;
  }
  function forbidden(id, area) {
    if (id === 'patient' && G.patientFree) return false;
    return TL.CHAR[id].forbid.indexOf(area) >= 0;
  }

  // ---------------------------------------------------------------- ループ
  FN.loopStart = function () {
    G.loop++; G.day = 0; G.lost = null;
    G.patientFree = false; G.henchStop = false; G.butterfly = false;
    G.placed = []; G.incLog = G.incLog.filter(function () { return true; });
    G.gwUsedLoop = {}; G.mmUsedLoop = {}; G.gwUsedDay = {}; G.mmUsedDay = {};
    ['M', 0, 1, 2].forEach(function (o) { G.hand[o] = {}; });
    TL.BOARDS.forEach(function (b) { G.bd[b.id] = 0; });
    G.scen.cast.forEach(function (sc) {
      var c = G.ch[sc.id], d = TL.CHAR[sc.id];
      c.par = 0; c.gw = 0; c.intr = 0; c.guard = 0; c.dead = false; c.removed = false;
      c.area = d.area === '*' ? 'city' : d.area;
      if (sc.id === 'god' && G.loop < (sc.godLoop || 1)) c.removed = true;
      G.initArea[sc.id] = c.area;
    });
    log('━━ 第 ' + G.loop + ' ループ 開始 ━━');
    G.phase = 'loopStart';
    var q = [];
    if (G.ch.henchman) q.push({ f: 'askHench' });
    if (G.ch.scientist) q.push({ f: 'askSci' });
    if (hasRuleX('thread') && G.prevGw.length) q.push({ f: 'thread' });
    q.push({ f: 'friendStart' });
    q.push({ f: 'dayStart' });
    pushFront(q);
  };
  FN.askHench = function () {
    ask({ who: 'M', kind: 'choice', h: 'ansHench', title: '手先の初期エリアを決める', opts: TL.BOARDS.map(function (b) { return { v: b.id, l: b.name }; }) });
  };
  FN.ansHench = function (ctx, v) { G.ch.henchman.area = v; G.initArea.henchman = v; log('手先の初期エリア：' + bn(v)); };
  FN.askSci = function () {
    ask({ who: 'M', kind: 'choice', h: 'ansSci', title: '学者に置くカウンターを選ぶ', opts: [{ v: 'gw', l: '友好' }, { v: 'par', l: '不安' }, { v: 'intr', l: '暗躍' }] });
  };
  FN.ansSci = function (ctx, v) { G.ch.scientist[v]++; log('学者に' + { gw: '友好', par: '不安', intr: '暗躍' }[v] + 'カウンターを1つ置いた。'); };
  FN.thread = function () {
    G.prevGw.forEach(function (id) { if (onBoard(id)) G.ch[id].par += 2; });
    log('因果の糸：前ループ終了時に友好カウンターのあったキャラクター（' + G.prevGw.map(cn).join('、') + '）に不安カウンター2つ。');
  };
  FN.friendStart = function () {
    cast().forEach(function (id) { if (baseRole(id) === 'フレンド' && G.revealedEver[id] && onBoard(id)) { G.ch[id].gw++; log(cn(id) + '（フレンド）に友好カウンター1つ。'); } });
  };

  // ---------------------------------------------------------------- 日
  FN.dayStart = function () {
    G.day++; G.placed = []; G.gwUsedDay = {}; G.mmUsedDay = {};
    log('── 第 ' + G.loop + ' ループ 第 ' + G.day + ' 日（リーダー：主人公' + TL.PROT[G.leader] + '）');
    G.phase = 'mmCards';
    ask({ who: 'M', kind: 'mmCards', title: '脚本家：行動カードを3枚セット' });
  };
  function validTarget(t) {
    if (t.charAt(0) === 'b') return !!TL.BOARD[t.slice(2)];
    var id = t.slice(2);
    if (!G.ch[id] || !alive(id)) return false;
    if (id === 'illusion') return false;
    return true;
  }
  function cardAvail(o, cid) {
    var c = TL.card(o, cid); if (!c) return false;
    return !(c.once && G.hand[o][cid] === 'used');
  }
  // 脚本家出牌：list [{c, t}]
  function placeMM(list) {
    if (!list || list.length !== 3) return '必須剛好 3 張';
    var ts = {}, cs = {};
    for (var i = 0; i < 3; i++) {
      var x = list[i];
      if (!cardAvail('M', x.c)) return '卡片不可用：' + x.c;
      if (cs[x.c]) return '同一張卡不能用兩次'; cs[x.c] = 1;
      if (!validTarget(x.t)) return '無效的對象';
      if (ts[x.t]) return '3 張卡必須放在不同對象'; ts[x.t] = 1;
    }
    list.forEach(function (x) { G.placed.push({ o: 'M', c: x.c, t: x.t, up: false }); });
    log('脚本家が行動カードを3枚セットした。');
    G.prompt = null;
    G.phase = 'pCards';
    var order = [G.leader, (G.leader + 1) % 3, (G.leader + 2) % 3];
    order.forEach(function (p) { push('askPCard', { p: p }); });
    push('resolve');
    run();
    return null;
  }
  FN.askPCard = function (a) {
    ask({ who: 'P' + a.p, kind: 'pCard', p: a.p, title: '主人公' + TL.PROT[a.p] + '：行動カードを1枚セット' });
  };
  function placeP(p, c, t) {
    if (!G.prompt || G.prompt.kind !== 'pCard' || G.prompt.p !== p) return '還沒輪到這位主人公';
    if (!cardAvail(p, c)) return '卡片不可用';
    if (!validTarget(t)) return '無效的對象';
    if (G.placed.some(function (x) { return x.o !== 'M' && x.t === t; })) return '其他主人公已在此對象放牌';
    G.placed.push({ o: p, c: c, t: t, up: false });
    log('主人公' + TL.PROT[p] + ' が行動カードをセットした。');
    G.prompt = null; run(); return null;
  }

  // ---------------------------------------------------------------- 行動解決
  FN.resolve = function () {
    G.phase = 'resolve';
    G.placed.forEach(function (x) { x.up = true; x.nul = false; });
    log('行動カード公開：' + G.placed.map(function (x) { return (x.o === 'M' ? '脚本家' : TL.PROT[x.o]) + '「' + TL.card(x.o, x.c).name + '」→' + tName(x.t); }).join('、'));
    // 1ループ1回カード使用
    G.placed.forEach(function (x) { if (TL.card(x.o, x.c).once) G.hand[x.o][x.c] = 'used'; });
    // 主人公の暗躍禁止 2枚以上 → 無効
    var pni = G.placed.filter(function (x) { return x.o !== 'M' && TL.card(x.o, x.c).k === 'noIntr'; });
    if (pni.length >= 2) { pni.forEach(function (x) { x.nul = true; }); log('暗躍禁止が2枚以上出ているため、それらは無効化された。'); }
    // カルティスト判定
    var cultTargets = [];
    cast().forEach(function (id) {
      if (!alive(id) || role(id) !== 'カルティスト') return;
      var a = G.ch[id].area;
      G.placed.forEach(function (x) {
        if (x.nul || TL.card(x.o, x.c).k !== 'noIntr') return;
        var tgtArea = x.t.charAt(0) === 'b' ? x.t.slice(2) : G.ch[x.t.slice(2)].area;
        if (tgtArea !== a) return;
        var hasIntr = G.placed.some(function (y) { return y.t === x.t && TL.card(y.o, y.c).k === 'intr'; });
        if (x.t.charAt(0) === 'b' || hasIntr || illusionOn(x.t)) if (cultTargets.indexOf(x.t) < 0) cultTargets.push(x.t);
      });
    });
    if (cultTargets.length) {
      ask({ who: 'M', kind: 'yesno', h: 'ansCult', ctx: { ts: cultTargets }, title: 'カルティスト：' + cultTargets.map(tName).join('、') + ' への暗躍禁止を無視しますか？' });
      return;
    }
    doResolve([]);
  };
  function illusionOn(t) { return t.charAt(0) === 'b' && G.ch.illusion && alive('illusion') && G.ch.illusion.area === t.slice(2); }
  FN.ansCult = function (ctx, yes) { if (yes) log('（カルティストの能力により暗躍禁止が無視された）'); doResolve(yes ? ctx.ts : []); };
  function tName(t) { return t.charAt(0) === 'b' ? bn(t.slice(2)) : cn(t.slice(2)); }
  function doResolve(cultIgnore) {
    // 對象 → 卡列表（幻想：同エリアのボード上のカードも受ける）
    var targets = {};
    G.placed.forEach(function (x) { (targets[x.t] = targets[x.t] || []).push(x); });
    function cardsFor(t) {
      var l = (targets[t] || []).slice();
      if (t === 'c:illusion') { var bt = 'b:' + G.ch.illusion.area; l = l.concat(targets[bt] || []); }
      return l;
    }
    // 禁止
    function applyForbid(t, list) {
      var has = function (k) { return list.some(function (x) { return !x.nul && TL.card(x.o, x.c).k === k; }); };
      var isChar = t.charAt(0) === 'c', id = isChar ? t.slice(2) : null;
      list.forEach(function (x) {
        var k = TL.card(x.o, x.c).k;
        if (x.nul) return;
        if (k === 'par' && has('noPar')) x._n = 1;
        if (k === 'gw' && has('noGw') && !(isChar && role(id) === 'タイムトラベラー')) x._n = 1;
        if (k === 'intr' && has('noIntr') && cultIgnore.indexOf(t) < 0) x._n = 1;
        if (k === 'mv' && has('noMv')) x._n = 1;
      });
    }
    var all = Object.keys(targets);
    if (G.ch.illusion && alive('illusion') && all.indexOf('c:illusion') < 0 && targets['b:' + G.ch.illusion.area]) all.push('c:illusion');
    var eff = {};
    all.forEach(function (t) {
      var list = cardsFor(t).map(function (x) { return { o: x.o, c: x.c, nul: x.nul, ref: x }; });
      applyForbid(t, list);
      eff[t] = list.filter(function (x) { return !x.nul && !x._n; });
      // 公開用：無効化表示（本來對象のみ）
      list.forEach(function (x) { if (x._n && x.ref.t === t) x.ref.nul = true; });
    });
    // 移動
    var moves = [];
    all.forEach(function (t) {
      if (t.charAt(0) !== 'c') return;
      var id = t.slice(2); if (!alive(id)) return;
      var mv = null;
      eff[t].forEach(function (x) { var c = TL.card(x.o, x.c); if (c.k === 'mv') mv = TL.MOVE_SUM(mv, c.mv); });
      if (mv) moves.push({ id: id, to: TL.moveDest(G.ch[id].area, mv) });
    });
    moves.forEach(function (m) {
      if (forbidden(m.id, m.to)) log(cn(m.id) + ' は禁止エリアのため移動しない。');
      else { G.ch[m.id].area = m.to; log(cn(m.id) + ' → ' + bn(m.to)); }
    });
    // カウンター
    all.forEach(function (t) {
      eff[t].forEach(function (x) {
        var c = TL.card(x.o, x.c);
        if (t.charAt(0) === 'b') { if (c.k === 'intr') G.bd[t.slice(2)] += c.v; return; }
        var o = G.ch[t.slice(2)];
        if (c.k === 'par') o.par = Math.max(0, o.par + c.v);
        else if (c.k === 'gw') o.gw += c.v;
        else if (c.k === 'intr') o.intr += c.v;
      });
    });
    log('行動解決 完了。');
    G.phase = 'mmAbility';
    push('askMMAbility');
    run();
  }

  // ---------------------------------------------------------------- 脚本家能力フェイズ
  function mmAbilities() {
    var res = [];
    cast().forEach(function (id) {
      if (!alive(id)) return;
      var r = role(id);
      if (r === 'クロマク') res.push({ k: 'brain', src: id, l: cn(id) + '（クロマク）：同エリアのキャラ/ボードに暗躍+1' });
      if (isConspiracy(id)) res.push({ k: 'ct', src: id, l: cn(id) + '（' + (r === 'ファクター' ? 'ファクター→' : '') + 'ミスリーダー）：同エリアのキャラに不安+1' });
      if (id === 'doctor' && refuseType(id) && G.ch[id].gw >= 2) res.push({ k: 'doctor', src: id, l: '医者（友好無視・友好2以上）：同エリアの他キャラに不安±1' });
    });
    if (hasRuleX('rumor')) res.push({ k: 'rumor', src: '', l: '不穏な噂：任意のボードに暗躍+1（1ループ1回）', once: 1 });
    return res.filter(function (a) { return !(a.once ? G.mmUsedLoop[a.k + a.src] : G.mmUsedDay[a.k + a.src]); });
  }
  function mmTargets(a) {
    var src = a.src, areas = src ? [G.ch[src].area] : [];
    if (src === 'boss' && G.scen.cast.filter(function (c) { return c.id === 'boss'; })[0].turf) areas.push(G.scen.cast.filter(function (c) { return c.id === 'boss'; })[0].turf);
    var chars = cast().filter(function (id) { return alive(id) && areas.indexOf(G.ch[id].area) >= 0; });
    if (a.k === 'brain') return chars.map(function (id) { return 'c:' + id; }).concat(areas.map(function (b) { return 'b:' + b; }));
    if (a.k === 'ct') return chars.map(function (id) { return 'c:' + id; });
    if (a.k === 'doctor') return chars.filter(function (id) { return id !== src; }).map(function (id) { return 'c:' + id; });
    if (a.k === 'rumor') return TL.BOARDS.map(function (b) { return 'b:' + b.id; });
    return [];
  }
  FN.askMMAbility = function () {
    ask({ who: 'M', kind: 'mmAbility', title: '脚本家能力フェイズ' });
  };
  function useMM(a) {
    if (!G.prompt || G.prompt.kind !== 'mmAbility') return '現在不是脚本家能力フェイズ';
    if (a.end) { G.prompt = null; G.phase = 'pAbility'; push('askPAbility'); run(); return null; }
    var av = mmAbilities().filter(function (x) { return x.k === a.k && x.src === (a.src || ''); })[0];
    if (!av) return '此能力無法使用';
    if (mmTargets(av).indexOf(a.tg) < 0) return '無效的對象';
    if (av.once) G.mmUsedLoop[av.k + av.src] = 1; else G.mmUsedDay[av.k + av.src] = 1;
    var tid = a.tg.slice(2);
    if (av.k === 'brain' || av.k === 'rumor') { if (a.tg.charAt(0) === 'b') G.bd[tid]++; else G.ch[tid].intr++; log('脚本家の能力：' + tName(a.tg) + ' に暗躍カウンター1つ。'); }
    else if (av.k === 'ct') { G.ch[tid].par++; log('脚本家の能力：' + tName(a.tg) + ' に不安カウンター1つ。'); }
    else if (av.k === 'doctor') { G.ch[tid].par = Math.max(0, G.ch[tid].par + (a.v < 0 ? -1 : 1)); log('脚本家が医者の能力を使用：' + tName(a.tg) + ' の不安' + (a.v < 0 ? '-1' : '+1')); }
    G.seq++;
    return null;
  }

  // ---------------------------------------------------------------- 主人公能力フェイズ
  FN.askPAbility = function () {
    ask({ who: 'P' + G.leader, kind: 'pAbility', title: '主人公能力フェイズ（リーダー：主人公' + TL.PROT[G.leader] + '）' });
  };
  // 能力可否與對象清單
  function gwAbilities() {
    var res = [];
    cast().forEach(function (id) {
      if (!alive(id)) return;
      TL.CHAR[id].gw.forEach(function (g, i) {
        var key = id + '#' + i, why = '';
        if (G.ch[id].gw < g.n) why = '友好不足';
        else if (G.gwUsedDay[key]) why = '本日使用済';
        else if (g.once && G.gwUsedLoop[key]) why = '本ループ使用済';
        else if (g.fx === 'richGw' && ['school', 'city'].indexOf(G.ch[id].area) < 0) why = '学校か都市にいない';
        else if (g.fx === 'mikoIntr' && G.ch[id].area !== 'shrine') why = '神社にいない';
        else if (g.fx === 'mysteryRole' && G.loop < 2) why = '第2ループ以降';
        var tg = why ? [] : gwTargets(id, g);
        if (!why && tg !== null && !tg.length) why = '対象なし';
        res.push({ ch: id, i: i, n: g.n, once: g.once, text: g.text, fx: g.fx, ok: !why, why: why, targets: tg });
      });
    });
    return res;
  }
  // 回傳：null=不需對象；陣列=可選對象
  function gwTargets(id, g) {
    var a = G.ch[id].area;
    var same = cast().filter(function (o) { return alive(o) && G.ch[o].area === a; });
    var others = same.filter(function (o) { return o !== id; });
    var C = function (l) { return l.map(function (o) { return 'c:' + o; }); };
    switch (g.fx) {
      case 'parMinusStudent': return C(others.filter(function (o) { return TL.CHAR[o].tags.indexOf('学生') >= 0; }));
      case 'richGw': return C(same);
      case 'roleSameArea': return C(same);
      case 'guard': return C(same);
      case 'doctorPar': return C(others);
      case 'kill': return C(others);
      case 'revive': return C(cast().filter(function (o) { return onBoard(o) && G.ch[o].dead && G.ch[o].area === a; }));
      case 'intrMinus': return C(same).concat(['b:' + a]);
      case 'parMinus': return C(others);
      case 'gwPlus': return C(others);
      case 'parPlusAny': return C(cast().filter(function (o) { return o !== id && alive(o); }));
      case 'intrPlus': return C(same).concat(['b:' + a]);
      case 'roleTurf': var tf = (G.scen.cast.filter(function (c) { return c.id === 'boss'; })[0] || {}).turf;
        return C(cast().filter(function (o) { return o !== id && alive(o) && G.ch[o].area === tf; }));
      case 'nursePar': return C(others.filter(function (o) { return G.ch[o].par >= TL.CHAR[o].lim; }));
      case 'illMove': return C(same);
      case 'culpritOccurred': return G.incLog.filter(function (x) { return x.loop === G.loop; }).map(function (x) { return 'i:' + x.idx; });
      case 'culpritAny': return G.scen.inc.map(function (x, i) { return 'i:' + i; });
      case 'informer': return setDef().X.map(function (x) { return 'x:' + x.name; });
      case 'repCard': return TL.P_CARDS.filter(function (c) { return c.once && G.hand[G.leader][c.id] === 'used'; }).map(function (c) { return 'k:' + c.id; });
      default: return null;
    }
  }
  function useGw(a) {
    if (!G.prompt || G.prompt.kind !== 'pAbility') return '現在不是主人公能力フェイズ';
    if (a.end) { G.prompt = null; push('incidents'); run(); return null; }
    var ab = gwAbilities().filter(function (x) { return x.ch === a.ch && x.i === a.i; })[0];
    if (!ab || !ab.ok) return '此能力無法使用' + (ab ? '（' + ab.why + '）' : '');
    if (ab.targets && ab.targets.indexOf(a.tg) < 0) return '請選擇有效對象';
    if (ab.fx === 'illMove' && !TL.BOARD[a.b]) return '請選擇移動目的地';
    if (ab.fx === 'doctorPar' && !(a.v === 1 || a.v === -1)) return '請選擇 +1 或 -1';
    var key = a.ch + '#' + a.i;
    G.gwUsedDay[key] = 1; if (ab.once) G.gwUsedLoop[key] = 1;
    var g = TL.CHAR[a.ch].gw[a.i];
    log('友好能力宣言：' + cn(a.ch) + '（友好' + g.n + '）' + (a.tg ? '→ ' + anyName(a.tg) : ''));
    var rt = refuseType(a.ch);
    var ctx = { ch: a.ch, i: a.i, t: a.tg || null, b: a.b || null, v: a.v || 0 };
    if (rt && !g.noRefuse) {
      if (rt === 'abs') { log('→ 能力は拒否された。'); G.seq++; return null; }
      G.prompt = null;
      ask({ who: 'M', kind: 'yesno', h: 'ansRefuse', ctx: ctx, title: '友好無視：' + cn(a.ch) + ' の能力（' + g.text.slice(0, 30) + '…）を拒否しますか？', back: 'pAbility' });
      G.seq++;
      return null;
    }
    applyGw(ctx);
    G.seq++;
    return null;
  }
  FN.ansRefuse = function (ctx, yes) {
    if (yes) log('→ 能力は拒否された。'); else applyGw(ctx);
    if (!G.prompt && !G.lost) FN.askPAbility();
  };
  function anyName(t) {
    var k = t.charAt(0), v = t.slice(2);
    if (k === 'c' || k === 'b') return tName(t);
    if (k === 'i') return '第' + G.scen.inc[+v].day + '日の事件「' + G.scen.inc[+v].name + '」';
    if (k === 'x') return 'ルールX「' + v + '」';
    if (k === 'k') return TL.card(0, v).name;
    return t;
  }
  function applyGw(x) {
    var g = TL.CHAR[x.ch].gw[x.i], tid = x.t ? x.t.slice(2) : null, tk = x.t ? x.t.charAt(0) : '';
    switch (g.fx) {
      case 'parMinusStudent': case 'parMinus': case 'nursePar':
        G.ch[tid].par = Math.max(0, G.ch[tid].par - 1); log(cn(tid) + ' の不安-1'); break;
      case 'richGw': case 'gwPlus': G.ch[tid].gw++; log(cn(tid) + ' の友好+1'); break;
      case 'mikoIntr': G.bd.shrine = Math.max(0, G.bd.shrine - 1); log('神社の暗躍-1'); break;
      case 'roleSameArea': case 'roleTurf': reveal(tid, cn(x.ch) + 'の能力'); break;
      case 'roleSelf': case 'mysteryRole': reveal(x.ch, cn(x.ch) + 'の能力'); break;
      case 'culpritOccurred': case 'culpritAny':
        var inc = G.scen.inc[+tid];
        G.known.push({ k: 'culprit', idx: +tid, ch: inc.culprit, loop: G.loop });
        log('🔍 第' + inc.day + '日の事件「' + inc.name + '」の犯人は ' + cn(inc.culprit)); break;
      case 'guard': G.ch[tid].guard++; log(cn(tid) + ' に護衛カウンター1つ'); break;
      case 'informer':
        var used = G.scen.X.filter(function (n) { return n !== tid; });
        if (!used.length) { log('情報屋：公開できるルールXがない。'); break; }
        if (used.length === 1) { revealX(used[0]); break; }
        FN.askInformer({ opts: used });
        break;
      case 'doctorPar': G.ch[tid].par = Math.max(0, G.ch[tid].par + x.v); log(cn(tid) + ' の不安' + (x.v > 0 ? '+1' : '-1')); break;
      case 'freePatient': G.patientFree = true; log('このループ中、入院患者は禁止エリアを失う。'); break;
      case 'repCard': G.hand[G.leader][tid] = 'ok'; log('リーダーの「' + TL.card(0, tid).name + '」が手札に戻った。'); break;
      case 'kill': kill(tid, '異世界人の能力'); break;
      case 'revive': revive(tid); break;
      case 'intrMinus': if (tk === 'b') G.bd[tid] = Math.max(0, G.bd[tid] - 1); else G.ch[tid].intr = Math.max(0, G.ch[tid].intr - 1); log(tName(x.t) + ' の暗躍-1'); break;
      case 'parPlusAny': G.ch[tid].par++; log(cn(tid) + ' の不安+1'); break;
      case 'intrPlus': if (tk === 'b') G.bd[tid]++; else G.ch[tid].intr++; log(tName(x.t) + ' の暗躍+1'); break;
      case 'henchStop': G.henchStop = true; log('このループ中、手先は自身が犯人の事件を発生させない。'); break;
      case 'sciClear': var s = G.ch[x.ch]; s.par = s.gw = s.intr = 0; log('学者のカウンターをすべて取り除いた。'); break;
      case 'illMove': G.ch[tid].area = x.b; log(cn(tid) + ' → ' + bn(x.b)); break;
      case 'illRemove': G.ch[x.ch].removed = true; log('幻想がボードから取り除かれた。'); break;
    }
  }
  FN.askInformer = function (a) {
    ask({ who: 'M', kind: 'choice', h: 'ansInformer', title: '情報屋：公開するルールXを選ぶ', opts: a.opts.map(function (n) { return { v: n, l: n }; }), back: 'pAbility' });
  };
  FN.ansInformer = function (ctx, v) { revealX(v); if (!G.lost) FN.askPAbility(); };
  function revealX(n) { G.known.push({ k: 'ruleX', name: n, loop: G.loop }); log('🔍 ルールX「' + n + '」が使われている。'); }

  // ---------------------------------------------------------------- 事件フェイズ
  FN.incidents = function () {
    G.phase = 'incident';
    var q = [];
    G.scen.inc.forEach(function (inc, idx) { if (inc.day === G.day) q.push({ f: 'incident', a: { idx: idx } }); });
    q.push({ f: 'turnEnd' });
    pushFront(q);
  };
  FN.incident = function (a) {
    var inc = G.scen.inc[a.idx], c = inc.culprit;
    var ok = alive(c) && G.ch[c].par >= TL.CHAR[c].lim && !(c === 'henchman' && G.henchStop);
    if (!ok) { log('（第' + G.day + '日：事件「' + inc.name + '」は発生しなかった）'); return; }
    G.incLog.push({ loop: G.loop, day: G.day, idx: a.idx, name: inc.name });
    log('⚠ 事件発生：「' + inc.name + '」');
    var ca = G.ch[c].area;
    var all = cast().filter(alive);
    var C = function (l) { return l.map(function (o) { return { v: o, l: cn(o) }; }); };
    switch (inc.name) {
      case '殺人事件':
        var vs = all.filter(function (o) { return o !== c && G.ch[o].area === ca; });
        if (vs.length) ask({ who: 'M', kind: 'choice', h: 'incKill', title: '殺人事件：死亡させるキャラクター', opts: C(vs) });
        break;
      case '不安拡大':
        ask({ who: 'M', kind: 'choice', h: 'incSpreadA', title: '不安拡大：不安+2 を置くキャラクター', opts: C(all) }); break;
      case '邪気の汚染': G.bd.shrine += 2; log('神社に暗躍カウンター2つ。'); break;
      case '自殺': kill(c, '自殺'); break;
      case '病院の事件':
        if (G.bd.hospital >= 1) { var hs = all.filter(function (o) { return G.ch[o].area === 'hospital'; }); hs.forEach(function (o) { kill(o, '病院の事件'); }); }
        if (G.bd.hospital >= 2 && !G.lost) protLose('病院の事件で主人公が死亡');
        break;
      case '遠隔殺人':
        var rs = all.filter(function (o) { return G.ch[o].intr >= 2; });
        if (rs.length) ask({ who: 'M', kind: 'choice', h: 'incKill', title: '遠隔殺人：死亡させるキャラクター', opts: C(rs) });
        break;
      case '行方不明':
        ask({ who: 'M', kind: 'choice', h: 'incMissing', ctx: { c: c }, title: '行方不明：犯人の移動先', opts: TL.BOARDS.map(function (b) { return { v: b.id, l: b.name }; }) }); break;
      case '流布':
        ask({ who: 'M', kind: 'choice', h: 'incRumorA', title: '流布：友好-2 するキャラクター', opts: C(all) }); break;
      case '蝶の羽ばたき':
        G.butterfly = true;
        var bs = all.filter(function (o) { return G.ch[o].area === ca; });
        if (bs.length) ask({ who: 'M', kind: 'choice', h: 'incButterfly', title: '蝶の羽ばたき：カウンターを置く（キャラ／種類）', opts: [].concat.apply([], bs.map(function (o) { return [['gw', '友好'], ['par', '不安'], ['intr', '暗躍']].map(function (k) { return { v: o + '|' + k[0], l: cn(o) + '：' + k[1] }; }); })) });
        break;
    }
  };
  FN.incKill = function (ctx, v) { kill(v, '事件'); };
  FN.incSpreadA = function (ctx, v) {
    G.ch[v].par += 2; log(cn(v) + ' に不安カウンター2つ。');
    var o = cast().filter(function (x) { return alive(x) && x !== v; });
    if (o.length) ask({ who: 'M', kind: 'choice', h: 'incSpreadB', title: '不安拡大：暗躍+1 を置く別のキャラクター', opts: o.map(function (x) { return { v: x, l: cn(x) }; }) });
  };
  FN.incSpreadB = function (ctx, v) { G.ch[v].intr++; log(cn(v) + ' に暗躍カウンター1つ。'); };
  FN.incMissing = function (ctx, v) { G.ch[ctx.c].area = v; G.bd[v]++; log('犯人が ' + bn(v) + ' に移動し、' + bn(v) + ' に暗躍カウンター1つ。'); };
  FN.incRumorA = function (ctx, v) {
    G.ch[v].gw = Math.max(0, G.ch[v].gw - 2); log(cn(v) + ' から友好カウンター2つを取り除いた。');
    var o = cast().filter(function (x) { return alive(x) && x !== v; });
    if (o.length) ask({ who: 'M', kind: 'choice', h: 'incRumorB', title: '流布：友好+2 する別のキャラクター', opts: o.map(function (x) { return { v: x, l: cn(x) }; }) });
  };
  FN.incRumorB = function (ctx, v) { G.ch[v].gw += 2; log(cn(v) + ' に友好カウンター2つ。'); };
  FN.incButterfly = function (ctx, v) { var p = v.split('|'); G.ch[p[0]][p[1]]++; log(cn(p[0]) + ' に' + { gw: '友好', par: '不安', intr: '暗躍' }[p[1]] + 'カウンター1つ。'); };

  // ---------------------------------------------------------------- ターン終了
  FN.turnEnd = function () {
    G.phase = 'turnEnd';
    // シリアルキラー（同時）
    var victims = [];
    cast().forEach(function (id) {
      if (!alive(id) || role(id) !== 'シリアルキラー') return;
      var o = cast().filter(function (x) { return x !== id && alive(x) && G.ch[x].area === G.ch[id].area; });
      if (o.length === 1 && victims.indexOf(o[0]) < 0) victims.push(o[0]);
    });
    victims.forEach(function (v) { kill(v, 'ターン終了フェイズ'); });
    if (G.lost) return;
    var q = [];
    cast().forEach(function (id) {
      if (!alive(id)) return;
      var r = role(id);
      if (r === 'キラー') {
        cast().forEach(function (k) { if (alive(k) && isKeyPerson(k) && sameArea(k, id) && G.ch[k].intr >= 2) q.push({ f: 'optKillKP', a: { k: k } }); });
        if (G.ch[id].intr >= 4) q.push({ f: 'optProtDie', a: { src: id, why: 'キラーの能力' } });
      }
      if (r === 'メインラバーズ' && G.ch[id].intr >= 1 && G.ch[id].par >= 3) q.push({ f: 'optProtDie', a: { src: id, why: 'メインラバーズの能力' } });
      if (r === 'タイムトラベラー' && G.day === G.scen.days && G.ch[id].gw <= 2) q.push({ f: 'optProtDie', a: { src: id, why: 'タイムトラベラーの能力', tt: 1 } });
    });
    q.push({ f: 'dayEnd' });
    pushFront(q);
  };
  FN.optKillKP = function (a) {
    if (!alive(a.k)) return;
    ask({ who: 'M', kind: 'yesno', h: 'ansKillKP', ctx: a, title: 'キラー：' + cn(a.k) + '（暗躍2以上）を死亡させますか？' });
  };
  FN.ansKillKP = function (ctx, yes) { if (yes) kill(ctx.k, 'ターン終了フェイズ'); };
  FN.optProtDie = function (a) {
    if (!alive(a.src)) return;
    ask({ who: 'M', kind: 'yesno', h: 'ansProtDie', ctx: a, title: a.why + '：' + (a.tt ? '主人公を敗北させますか？' : '主人公を死亡させますか？') });
  };
  FN.ansProtDie = function (ctx, yes) { if (yes) protLose(ctx.tt ? 'タイムトラベラーの友好が足りなかった' : '主人公の死亡（ターン終了フェイズ）'); };
  FN.dayEnd = function () {
    G.leader = (G.leader + 1) % 3;
    if (G.day >= G.scen.days) push('loopEnd'); else push('dayStart');
  };

  // ---------------------------------------------------------------- ループ終了
  FN.loopEnd = function () {
    G.phase = 'loopEnd'; G.prompt = null;
    // フレンド
    cast().forEach(function (id) {
      if (baseRole(id) === 'フレンド' && onBoard(id) && G.ch[id].dead) {
        if (!G.known.some(function (k) { return k.k === 'role' && k.ch === id && k.loop === G.loop; })) reveal(id, 'フレンドの敗北条件');
        if (!G.lost) G.lost = cn(id) + '（フレンド）が死亡している';
      }
    });
    var y = ruleY(), L = y && y.lose, why = null;
    function brainArea() { var b = cast().filter(function (id) { return baseRole(id) === 'クロマク'; })[0]; return b ? initialArea(b) : null; }
    function witchArea() { var b = cast().filter(function (id) { return baseRole(id) === 'ウィッチ'; })[0]; return b ? initialArea(b) : null; }
    if (L === 'brainArea2' && brainArea() && G.bd[brainArea()] >= 2) why = 'クロマクの初期エリアに暗躍2以上';
    if (L === 'school2' && G.bd.school >= 2) why = '学校に暗躍2以上';
    if (L === 'shrine2' && G.bd.shrine >= 2) why = '神社に暗躍2以上';
    if (L === 'kp2') cast().forEach(function (id) { if (baseRole(id) === 'キーパーソン' && G.ch[id].intr >= 2) why = 'キーパーソンに暗躍2以上'; });
    if (L === 'butterfly' && G.butterfly) why = '蝶の羽ばたきが発生した';
    if (L === 'witchArea2' && witchArea() && G.bd[witchArea()] >= 2) why = 'ウィッチの初期エリアに暗躍2以上';
    if (why && !G.lost) G.lost = 'ルールY（' + why + '）';
    G.prevGw = cast().filter(function (id) { return onBoard(id) && G.ch[id].gw > 0; });
    if (G.lost) {
      log('━━ 第 ' + G.loop + ' ループ 終了：主人公の敗北（' + G.lost + '）');
      if (G.loop >= G.scen.loops) {
        G.phase = 'final';
        log('最終ループで敗北 → 最終決戦（役職の推理）');
        ask({ who: 'P', kind: 'final', title: '最終決戦：全キャラクターの役職を当てる' });
      } else {
        ask({ who: 'ALL', kind: 'nextLoop', title: '第 ' + G.loop + ' ループ終了（主人公の敗北）。次のループへ' });
      }
    } else {
      finish('P', '第 ' + G.loop + ' ループを敗北せずに終えた');
    }
  };
  FN.ansNext = function () { push('loopStart'); };
  function finish(w, why) {
    G.over = { winner: w, why: why };
    G.phase = 'over'; G.prompt = null; G.queue = [];
    log('★★ ' + (w === 'P' ? '主人公の勝利' : '脚本家の勝利') + '：' + why);
  }
  function finalGuess(map) {
    if (!G.prompt || G.prompt.kind !== 'final') return '現在不是最終決戦';
    var wrong = [];
    G.scen.cast.forEach(function (c) { if ((map[c.id] || 'パーソン') !== c.role) wrong.push(c.id); });
    G.guess = map;
    log('最終決戦の推理：' + G.scen.cast.map(function (c) { return cn(c.id) + '=' + (map[c.id] || 'パーソン'); }).join('、'));
    if (wrong.length) finish('M', '最終決戦で推理を外した（' + wrong.length + '人）');
    else finish('P', '最終決戦で全役職を言い当てた');
    return null;
  }

  // ---------------------------------------------------------------- 手動調整（脚本家）
  function manual(a) {
    if (a.k === 'cnt') {
      if (a.tg.charAt(0) === 'b') G.bd[a.tg.slice(2)] = Math.max(0, G.bd[a.tg.slice(2)] + a.v);
      else G.ch[a.tg.slice(2)][a.f] = Math.max(0, G.ch[a.tg.slice(2)][a.f] + a.v);
      log('（手動調整）' + tName(a.tg) + ' ' + { par: '不安', gw: '友好', intr: '暗躍', guard: '護衛' }[a.f || 'intr'] + (a.v > 0 ? '+' : '') + a.v);
    } else if (a.k === 'kill') { kill(a.id, '手動'); }
    else if (a.k === 'revive') { revive(a.id); }
    else if (a.k === 'move') { G.ch[a.id].area = a.b; log('（手動調整）' + cn(a.id) + ' → ' + bn(a.b)); }
    else if (a.k === 'lose') { protLose(a.why || '脚本家による敗北宣言'); }
    run();
    return null;
  }

  // ---------------------------------------------------------------- 對外：行動分派
  // seat: 'M' | 'P' | 'P0' | 'P1' | 'P2'
  function canAct(seat, who) {
    if (who === 'ALL') return true;
    if (who === 'M') return seat === 'M';
    if (who === 'P') return seat.charAt(0) === 'P';
    if (who.charAt(0) === 'P') return seat === 'P' || seat === who;
    return false;
  }
  function apply(state, seat, a) {
    G = state;
    if (G.over && a.t !== 'noop') return '遊戲已結束';
    var p = G.prompt, err = null;
    if (a.t === 'manual') { if (seat !== 'M') return '只有脚本家能手動調整'; return manual(a); }
    if (!p) return '目前沒有待處理的動作';
    if (!canAct(seat, p.who)) return '現在不是你的回合';
    switch (a.t) {
      case 'mmCards': if (p.kind !== 'mmCards') return '狀態不符'; err = placeMM(a.list); break;
      case 'pCard': err = placeP(p.p, a.c, a.tg); break;
      case 'mmAbil': err = useMM(a); break;
      case 'gw': err = useGw(a); if (!err) run(); break;
      case 'ans':
        if (['choice', 'yesno', 'nextLoop'].indexOf(p.kind) < 0) return '狀態不符';
        if (p.kind === 'choice' && !p.opts.some(function (o) { return o.v === a.v; })) return '無效選項';
        G.prompt = null;
        if (p.kind === 'nextLoop') FN.ansNext(); else FN[p.h](p.ctx || {}, a.v);
        run(); break;
      case 'final': err = finalGuess(a.map || {}); break;
      default: err = '未知的動作';
    }
    return err;
  }

  // 依座位過濾（隱藏資訊）
  function view(state, seat) {
    var v = clone(state);
    if (seat === 'M' || v.over) return v;
    var sc = v.scen;
    v.scen = { set: sc.set, loops: sc.loops, days: sc.days, title: sc.title, note: sc.note,
      cast: sc.cast.map(function (c) { return { id: c.id, turf: c.turf }; }),
      inc: sc.inc.map(function (i) { return { day: i.day, name: i.name }; }), hidden: 1 };
    v.hand.M = {};
    v.placed.forEach(function (x) {
      if (x.up) return;
      if (x.o === 'M' || (seat !== 'P' && 'P' + x.o !== seat)) x.c = null;
    });
    v.log = v.log.filter(function (l) { return !l.s; });
    if (v.prompt && v.prompt.who === 'M') v.prompt = { who: 'M', kind: 'wait', title: '脚本家が考え中…' };
    v.queue = [];
    v.initArea = {};
    delete v.ai; delete v.pai;
    return v;
  }

  return {
    newGame: newGame, apply: apply, view: view, run: function (s) { G = s; run(); },
    // 供 UI / AI 查詢（需先 bind 狀態）
    bind: function (s) { G = s; },
    role: function (id) { return role(id); }, baseRole: baseRole, alive: alive, onBoard: onBoard,
    gwAbilities: function (s) { G = s; return gwAbilities(); },
    mmAbilities: function (s) { G = s; return mmAbilities(); },
    mmTargets: function (s, a) { G = s; return mmTargets(a); },
    validTarget: function (s, t) { G = s; return validTarget(t); },
    cardAvail: function (s, o, c) { G = s; return cardAvail(o, c); },
    isKeyPerson: function (s, id) { G = s; return isKeyPerson(id); },
    anyName: function (s, t) { G = s; return anyName(t); },
    canAct: canAct, tName: function (s, t) { G = s; return tName(t); }
  };
})();
