// 惨劇RoopeR 模擬器 — 主角 AI
// 只使用主角看得到的公開資訊（ENG.view(G,'P') 與公開紀錄），不偷看劇本。
// 記憶存在 G.pai：從紀錄推理身分線索、事件犯人候補、規則Y，供出牌、友好能力與最終決戰使用。
'use strict';

var PAI = (function () {
  var V, M;
  function R() { return Math.random(); }
  function castIds() { return V.scen.cast.map(function (c) { return c.id; }); }
  function alive(id) { var c = V.ch[id]; return c && !c.removed && !c.dead; }
  function lim(id) { return TL.CHAR[id].lim; }
  var NAME2ID = {}; TL.CHARS.forEach(function (c) { NAME2ID[c.name] = c.id; });
  function idOf(name) { return NAME2ID[name.trim()]; }
  var REFUSE_ROLES = ['キラー', 'クロマク', 'マイナス', 'ファクター', 'カルティスト', 'ウィッチ'];
  var ABS_ROLES = ['カルティスト', 'ウィッチ'];
  var DANGER = { '殺人事件': 3, '遠隔殺人': 3, '病院の事件': 3, '自殺': 2, '不安拡大': 2, '流布': 1.5, '行方不明': 2, '邪気の汚染': 2, '蝶の羽ばたき': 2 };
  var LOSE_Y = [
    [/学校に暗躍2以上/, '守るべき場所', 'school'], [/クロマクの初期エリア/, '復讐者の灯火', null], [/神社に暗躍2以上/, '封印されしモノ', 'shrine'],
    [/キーパーソンに暗躍2以上/, '僕と契約しようよ！', null], [/蝶の羽ばたき/, '未来改変プラン', null], [/ウィッチの初期エリア/, '巨大時限爆弾Χの存在', null]
  ];

  function mem(G) {
    if (!G.pai) G.pai = { lastI: 0, ev: {}, refused: {}, kpDeath: {}, ruleY: null, loseBoards: [], cand: {}, notCul: {}, lastDecl: null, mmIntr: {}, hot: {} };
    return G.pai;
  }
  function ev(id, role, v) { if (!id) return; M.ev[id] = M.ev[id] || {}; M.ev[id][role] = (M.ev[id][role] || 0) + v; }
  function knownRole(id) { var k = (V.known || []).filter(function (x) { return x.k === 'role' && x.ch === id; }); return k.length ? k[k.length - 1].role : null; }
  function knownX() { return (V.known || []).filter(function (k) { return k.k === 'ruleX'; }).map(function (k) { return k.name; }); }
  function knownCulprit(idx) { var k = (V.known || []).filter(function (x) { return x.k === 'culprit' && x.idx === idx; })[0]; return k ? k.ch : null; }
  function areaOfT(t) { return t.charAt(0) === 'b' ? t.slice(2) : V.ch[t.slice(2)].area; }
  function tName2T(s) { var b = TL.BOARDS.filter(function (x) { return x.name === s.trim(); })[0]; if (b) return 'b:' + b.id; var id = idOf(s); return id ? 'c:' + id : null; }
  function incKey(name, day) { return name + '@' + day; }

  // ================================================================ 觀察（每次狀態變化後由房主呼叫）
  function observe(G) {
    V = ENG.view(G, 'P'); M = mem(G);
    var last = null;
    V.log.forEach(function (l) {
      if (!l.i || l.i <= M.lastI) return;
      M.lastI = l.i; var m = l.m, x;
      if ((x = m.match(/^友好能力宣言：(.+?)（友好/))) M.lastDecl = idOf(x[1]);
      else if (m === '→ 能力は拒否された。' && M.lastDecl) {
        M.refused[M.lastDecl] = 1;
        REFUSE_ROLES.forEach(function (r) { ev(M.lastDecl, r, 2); });
      } else if (M.lastDecl && /^(.+?) の(不安|友好|暗躍)|役職は|護衛|蘇生|死亡した|手札に戻った|カウンターをすべて|→/.test(m) && !/拒否/.test(m)) {
        // 能力成功：不是絕對友好無視
        ABS_ROLES.forEach(function (r) { ev(M.lastDecl, r, -6); }); M.lastDecl = null;
      }
      if ((x = m.match(/^★ 主人公の敗北：(.+?) の死亡$/))) { var kp = idOf(x[1]); if (kp) { M.kpDeath[kp] = 1; ev(kp, 'キーパーソン', 8); ev(kp, 'ファクター', 1); } }
      if (/^★ 主人公の敗北：主人公の死亡（ターン終了フェイズ）/.test(m)) {
        castIds().forEach(function (id) { var c = V.ch[id]; if (c.dead || c.removed) return; if (c.intr >= 4) ev(id, 'キラー', 4); if (c.intr >= 1 && c.par >= 3) ev(id, 'メインラバーズ', 3); });
      }
      if (/タイムトラベラーの友好が足りなかった/.test(m)) castIds().forEach(function (id) { if (V.ch[id].gw <= 2 && alive(id)) ev(id, 'タイムトラベラー', 1.5); });
      if ((x = m.match(/ルールY（(.+)）/))) LOSE_Y.forEach(function (L) { if (L[0].test(x[1])) { M.ruleY = L[1]; if (L[2] && M.loseBoards.indexOf(L[2]) < 0) M.loseBoards.push(L[2]); } });
      if ((x = m.match(/^✝ (.+?) が死亡した。（(.+)）/))) {
        var vid = idOf(x[1]), cause = x[2];
        if (vid && cause === 'ターン終了フェイズ') {
          castIds().forEach(function (o) {
            if (o === vid || !alive(o) || V.ch[o].area !== V.ch[vid].area) return;
            ev(o, 'シリアルキラー', 2.5); if (V.ch[vid].intr >= 2) ev(o, 'キラー', 2.5);
          });
          if (V.ch[vid].intr >= 2) ev(vid, 'キーパーソン', 2);
        }
        last = vid;
      }
      if ((x = m.match(/^(.+?) に不安カウンター6つ。/))) { var lv = idOf(x[1]); ev(lv, 'ラバーズ', 4); ev(lv, 'メインラバーズ', 4); if (last) { ev(last, 'ラバーズ', 3); ev(last, 'メインラバーズ', 3); } }
      if ((x = m.match(/^脚本家の能力：(.+?) に(暗躍|不安)カウンター1つ。/))) {
        var t = tName2T(x[1]); if (t) { var a = areaOfT(t), role = x[2] === '暗躍' ? 'クロマク' : 'ミスリーダー';
          castIds().forEach(function (o) { if (alive(o) && V.ch[o].area === a) ev(o, role, 1); }); if (t.charAt(0) === 'b') M.hot[t] = (M.hot[t] || 0) + 1; }
      }
      if (/カルティストの能力により暗躍禁止が無視された/.test(m)) {
        V.placed.forEach(function (p) { if (p.o !== 'M' && p.c === 'p5') { var a2 = areaOfT(p.t); castIds().forEach(function (o) { if (alive(o) && V.ch[o].area === a2) ev(o, 'カルティスト', 3); }); } });
      }
      if ((x = m.match(/^⚠ 事件発生：「(.+)」/))) {
        var nm = x[1], key = incKey(nm, l.d);
        var cs = castIds().filter(function (o) { var c = V.ch[o]; return !c.removed && c.par >= lim(o) && !M.notCul[key + o]; });
        M.cand[key] = M.cand[key] ? M.cand[key].filter(function (o) { return cs.indexOf(o) >= 0; }) : cs;
      }
      if ((x = m.match(/^（第(\d+)日：事件「(.+)」は発生しなかった）/))) {
        var key2 = incKey(x[2], +x[1]);
        castIds().forEach(function (o) { if (alive(o) && V.ch[o].par >= lim(o)) M.notCul[key2 + o] = 1; });
      }
      if (/^行動カード公開/.test(m)) {
        V.placed.forEach(function (p) {
          if (p.o !== 'M' || !p.c) return; var c = TL.card('M', p.c);
          if (c.k === 'intr') { M.hot[p.t] = (M.hot[p.t] || 0) + 1; if (p.t.charAt(0) === 'c') { ev(p.t.slice(2), 'キーパーソン', 0.4); ev(p.t.slice(2), 'キラー', 0.3); } }
        });
      }
    });
  }

  // ================================================================ 威脅評估
  function culCands(inc) {
    var idx = V.scen.inc.indexOf(inc), k = knownCulprit(idx);
    if (k) return [k];
    var c = M.cand[incKey(inc.name, inc.day)];
    return c && c.length ? c : null;
  }
  function parDanger(id) {
    if (!alive(id)) return 0;
    var d = 0, c = V.ch[id];
    V.scen.inc.forEach(function (inc) {
      if (inc.day < V.day) return;
      var dl = inc.day - V.day + 1, gap = lim(id) - c.par;
      if (gap > dl) return;
      var cand = culCands(inc), w = DANGER[inc.name] || 1.5;
      if (cand) w *= cand.indexOf(id) >= 0 ? 2.2 : 0.15;
      if (M.notCul[incKey(inc.name, inc.day) + id]) w *= 0.1;
      d = Math.max(d, w * (gap <= 0 ? 1.5 : gap === 1 ? 1 : 0.5) / dl);
    });
    return d;
  }
  function kpScore(id) { return ((M.ev[id] || {})['キーパーソン'] || 0); }
  function intrDanger(t) {
    var isC = t.charAt(0) === 'c', s = 0;
    if (isC) { var id = t.slice(2); if (!alive(id)) return 0; s += V.ch[id].intr * 0.8 + kpScore(id) * 0.6 + ((M.ev[id] || {})['キラー'] || 0) * 0.3; }
    else { var b = t.slice(2); s += V.bd[b] * 1.2 + (M.loseBoards.indexOf(b) >= 0 ? 3 : 0); if (b === 'hospital' && V.scen.inc.some(function (i) { return i.name === '病院の事件' && i.day >= V.day; })) s += 2; }
    s += (M.hot[t] || 0) * 0.5;
    return s;
  }
  var FX_VAL = { roleCorpse: 3.5, teacherPar: 2.5, roleStudent: 3.5, intrToGw: 3, protImmortal: 3.5, copyRole: 3, gwToCritical: 1.5, roleCritical: 4, sisterUse: 2, ptRole: 4, hopeDespair: 2.5, moveCounter: 1,
    roleSameArea: 4, roleSelf: 3.5, mysteryRole: 3.5, roleTurf: 4, culpritOccurred: 3, culpritAny: 3, informer: 4, mikoIntr: 2.5, intrMinus: 3,
    parMinusStudent: 2.5, parMinus: 2.5, nursePar: 2.5, doctorPar: 2.5, gwPlus: 2, richGw: 2, guard: 3, revive: 2, repCard: 1.5, henchStop: 1.5, sciClear: 1, kill: 1 };
  function gwValue(id) {
    // 給這名角色友好的價值：最近一個還沒達到的友好能力
    if (!alive(id) || M.refused[id]) return 0;
    var g = V.ch[id].gw, best = 0;
    TL.CHAR[id].gw.forEach(function (a) { var v = FX_VAL[a.fx] || 0; if (a.n > g) best = Math.max(best, v / (a.n - g)); else best = Math.max(best, v * 0.2); });
    return best;
  }

  // ================================================================ 出牌
  function chooseCard(p) {
    var cards = ENG.handCards(V, p).filter(function (c) { return ENG.cardAvail(V, p, c); }).map(function (c) { return TL.card(p, c); });
    var ts = castIds().map(function (i) { return 'c:' + i; }).concat(TL.BOARDS.map(function (b) { return 'b:' + b.id; }))
      .filter(function (t) { return ENG.validTarget(V, t, p) && !V.placed.some(function (x) { return x.o !== 'M' && x.t === t; }); });
    var niUsed = V.placed.some(function (x) { return x.o !== 'M' && x.c === 'p5'; });
    var mmOn = function (t) { return V.placed.some(function (x) { return x.o === 'M' && x.t === t; }); };
    var best = null;
    cards.forEach(function (c) {
      ts.forEach(function (t) {
        var isC = t.charAt(0) === 'c', id = isC ? t.slice(2) : null, s = R() * 0.5, mm = mmOn(t);
        if (c.k === 'noIntr') { if (niUsed) s -= 20; s += (mm ? (isC ? 1.5 : 4) : 0) + intrDanger(t) * (mm ? 1 : 0.3); }
        else if (!isC) s -= 10;
        else if (c.k === 'par' && c.v < 0) s += V.ch[id].par > 0 ? parDanger(id) * 3 + (mm ? 1 : 0) - 1.2 : -5;
        else if (c.k === 'par') s -= 3;
        else if (c.k === 'hope') s += kpScore(id) * 1.2 + (hasRefuseHint(id) ? 1.5 : 0) - 0.5;
        else if (c.k === 'gw') s += gwValue(id) * (c.v === 2 ? 1.2 : 0.8) - (c.once ? 0.8 : 0);
        else if (c.k === 'noMv') s += mm ? (kpScore(id) + ((M.ev[id] || {})['キラー'] || 0) + ((M.ev[id] || {})['シリアルキラー'] || 0)) * 0.6 : -2;
        else if (c.k === 'mv') {
          var dest = TL.moveDest(V.ch[id].area, c.mv);
          if (TL.CHAR[id].forbid.indexOf(dest) >= 0) s -= 5;
          else {
            // 把疑似關鍵人物帶離高暗躍／危險區域
            if (kpScore(id) > 2 && V.ch[id].area === 'hospital' && V.bd.hospital >= 1) s += 2;
            s -= 1;
          }
        }
        if (!best || s > best.s) best = { c: c.id, t: t, s: s };
      });
    });
    return { t: 'pCard', c: best.c, tg: best.t };
  }

  // ================================================================ 友好能力
  function hasRefuseHint(id) { return !!M.refused[id]; }
  function suspicion(id) { var e = M.ev[id] || {}, s = 0; Object.keys(e).forEach(function (r) { s += Math.max(0, e[r]); }); return s; }
  function pickTarget(a) {
    var ts = a.targets || [], fx = a.fx, best = null;
    var sc = function (t) {
      var k = t.charAt(0), v = t.slice(2), s = R() * 0.2;
      if (k === 'c') {
        if (/role/.test(fx)) s += knownRole(v) ? -10 : 1 + suspicion(v) + (V.ch[v].intr * 0.3);
        if (/par|Par/.test(fx) && fx !== 'parPlusAny') s += parDanger(v) * 2 + V.ch[v].par * 0.2 - (V.ch[v].par ? 0 : 5);
        if (fx === 'gwPlus' || fx === 'richGw') s += gwValue(v);
        if (fx === 'guard') s += kpScore(v) + V.ch[v].intr * 0.5;
        if (fx === 'intrMinus' || fx === 'intrToGw') s += V.ch[v].intr ? intrDanger(t) : -5;
        if (fx === 'hopeDespair') s += kpScore(v) + 0.5;
        if (fx === 'gwToCritical' || fx === 'ptRole') s += gwValue(v) + 0.5;
        if (fx === 'kill') { var r = knownRole(v); s += (r === 'キラー' || r === 'シリアルキラー') ? 5 : -10; }
        if (fx === 'revive') s += kpScore(v) + (knownRole(v) === 'フレンド' ? 4 : 0) + 1;
      } else if (k === 'b') s += fx === 'intrMinus' ? (V.bd[v] ? intrDanger(t) : -5) : 0;
      else if (k === 'i') { var idx = +v; s += knownCulprit(idx) ? -10 : (DANGER[V.scen.inc[idx].name] || 1) + (V.scen.inc[idx].day >= V.day ? 1 : 0); }
      else if (k === 'x') s += knownX().indexOf(v) >= 0 ? -10 : 1;
      else if (k === 'k') s += { p2: 3, p8: 2, p4: 1.5 }[v] || 0;
      else if (k === 'g') { var pp = v.split('#'); s += (FX_VAL[TL.CHAR[pp[0]].gw[+pp[1]].fx] || 0) - 1; }
      return s;
    };
    ts.forEach(function (t) { var s = sc(t); if (!best || s > best.s) best = { t: t, s: s }; });
    return best;
  }
  function chooseAbility() {
    var list = ENG.gwAbilities(V).filter(function (a) { return a.ok; }), best = null;
    list.forEach(function (a) {
      var v = FX_VAL[a.fx] || 0; if (v <= 0) return;
      if (M.refused[a.ch] && !TL.CHAR[a.ch].gw[a.i].noRefuse) v -= 2.5;
      var act = { t: 'gw', ch: a.ch, i: a.i };
      if (a.targets) {
        var b = pickTarget(a); if (!b || b.s < 0.5) return;
        act.tg = b.t; v += Math.min(b.s, 4) * 0.3;
      }
      var nd = a.needs || {};
      if (nd.v) act.v = -1;
      if (nd.kind) { var ks = nd.kind === 'fromT' ? ENG.KINDS.filter(function (k) { return act.tg && V.ch[act.tg.slice(2)][k] > 0; }) : nd.kind; if (!ks.length) return; act.kind = ks.indexOf('hope') >= 0 ? 'hope' : ks.indexOf('intr') >= 0 ? 'intr' : ks[0]; }
      if (nd.b) { var bs = nd.b === 'adjSelf' ? ENG.adjBoards(V.ch[a.ch].area) : TL.BOARDS.map(function (x) { return x.id; }); act.b = bs[Math.floor(R() * bs.length)]; }
      if (nd.t2) { var o2 = castIds().filter(function (x) { return alive(x) && V.ch[x].area === V.ch[a.ch].area && 'c:' + x !== act.tg && x !== a.ch; }); if (!o2.length) return; act.tg2 = 'c:' + o2[0]; }
      if (a.fx === 'henchStop' && !V.scen.inc.some(function (i) { return i.day >= V.day; })) return;
      if (a.fx === 'sciClear' && V.ch[a.ch].intr + V.ch[a.ch].par < 2) return;
      if (!best || v > best.v) best = { v: v, a: act };
    });
    return best && best.v > 1 ? best.a : { t: 'gw', end: 1 };
  }

  // ================================================================ 最終決戦
  function combos(set) {
    var sd = TL.SETS[set], res = [], X = sd.X.map(function (x) { return x.name; });
    var xs = sd.nX === 1 ? X.map(function (a) { return [a]; }) : [].concat.apply([], X.map(function (a, i) { return X.slice(i + 1).map(function (b) { return [a, b]; }); }));
    sd.Y.forEach(function (y) { xs.forEach(function (x) { var mn = x.indexOf('最低の脚本') >= 0 ? [0, 1, 2] : [null]; mn.forEach(function (n) { res.push({ set: set, Y: y.name, X: x, minusN: n }); }); }); });
    return res;
  }
  function finalGuess() {
    var set = V.scen.set, kx = knownX(), cast = castIds(), bestAll = null;
    var known = {}; cast.forEach(function (id) { var r = knownRole(id); if (r) known[id] = r; });
    var kpDead = Object.keys(M.kpDeath);
    combos(set).forEach(function (cb) {
      if (M.ruleY && cb.Y !== M.ruleY) return;
      if (kx.some(function (n) { return cb.X.indexOf(n) < 0; })) return;
      var need = SCEN.requiredRoles(cb), slots = {};
      Object.keys(need).forEach(function (r) { slots[r] = need[r]; });
      var ok = true;
      var knownAssign = {};
      Object.keys(known).forEach(function (id) {
        var r = known[id]; if (r === 'パーソン') return;
        var key = slots[r] ? r : Object.keys(slots).filter(function (k) { return slots[k] && k.split('/').indexOf(r) >= 0; })[0];
        if (!key) ok = false; else { slots[key]--; knownAssign[id] = key; }
      });
      if (!ok) return;
      if (kpDead.length && !need['キーパーソン'] && !need['ファクター']) return;
      var y = SCEN.rule(set, 'Y', cb.Y), assign = {}, total = 0, pairs = [];
      cast.forEach(function (id) {
        if (known[id]) { assign[id] = knownAssign[id] || known[id]; return; }
        Object.keys(slots).forEach(function (r) {
          if (!slots[r]) return;
          var s = ((M.ev[id] || {})[r] || 0) + R() * 0.3;
          if (M.refused[id] && REFUSE_ROLES.indexOf(r) < 0) s -= 3;
          if (y.kpGirl && r === 'キーパーソン' && TL.CHAR[id].tags.indexOf('少女') < 0) s -= 100;
          pairs.push({ id: id, r: r, s: s });
        });
      });
      pairs.sort(function (a, b) { return b.s - a.s; });
      pairs.forEach(function (p) { if (assign[p.id] || !slots[p.r]) return; assign[p.id] = p.r; slots[p.r]--; total += p.s; });
      // 沒有分到身分的角色是普通人；若還有空位，代表有證據不足的身分，強制分給剩下的人（扣分）
      Object.keys(slots).forEach(function (r) { while (slots[r] > 0) { var free = cast.filter(function (id) { return !assign[id]; }); if (!free.length) { ok = false; break; } var f = free[Math.floor(R() * free.length)]; assign[f] = r; slots[r]--; total -= 0.5; } });
      if (!ok) return;
      cast.forEach(function (id) { if (!assign[id]) { assign[id] = 'パーソン'; if (M.refused[id]) total -= 2; } });
      if (!bestAll || total > bestAll.total) bestAll = { total: total, assign: assign, cb: cb };
    });
    var map = bestAll ? bestAll.assign : {};
    cast.forEach(function (id) { if (!map[id]) map[id] = known[id] || 'パーソン'; });
    return { t: 'final', map: map };
  }

  function chooseOpt(p) {
    var o = p.opts.map(function (x) { return x.v; }), h = p.h, best = null;
    var sc = function (v) {
      if (v === '' || v == null) return 0.5;
      var id = String(v).replace(/^c:/, '');
      if (h === 'incKill') return V.ch[id] ? (((M.ev[id] || {})['キラー'] || 0) + ((M.ev[id] || {})['シリアルキラー'] || 0) + suspicion(id) * 0.3 - kpScore(id) * 2 - (knownRole(id) === 'フレンド' ? 5 : 0)) : 0;
      if (h === 'incHope') return V.ch[id] ? kpScore(id) + 0.5 : 0;
      if (h === 'ansCharm') return V.ch[id] ? gwValue(id) : 0;
      if (h === 'incBreak') return String(v).charAt(0) === 'b' ? ENG.bdIntr(V, id) * 1.2 : (V.ch[id] ? V.ch[id].intr : 0);
      if (h === 'ansSciEx') return v === -1 ? 1 : 0;
      return R();
    };
    o.forEach(function (v) { var s = sc(v) + R() * 0.1; if (!best || s > best.s) best = { v: v, s: s }; });
    return best ? best.v : o[0];
  }
  function culpritGuessAct() {
    var map = {};
    V.scen.inc.forEach(function (inc, i) {
      if (inc.group) { map[i] = inc.group; return; }
      var k = knownCulprit(i), c = M.cand[incKey(inc.name, inc.day)];
      map[i] = k || (c && c[0]) || castIds()[Math.floor(R() * castIds().length)];
    });
    return { t: 'culprits', map: map };
  }

  // ================================================================ 入口
  // seatOk(who)：這個提示是否由 AI 主角負責
  function act(G) {
    observe(G);
    var p = V.prompt; if (!p) return null;
    if (p.kind === 'pCard') return chooseCard(p.p);
    if (p.kind === 'pAbility') return chooseAbility();
    if (p.kind === 'nextLoop') return { t: 'ans', v: 1 };
    if (p.kind === 'final') return finalGuess();
    if (p.kind === 'culpritGuess') return culpritGuessAct();
    if (p.kind === 'yesno') return { t: 'ans', v: p.h === 'ansWizardEx' ? false : true };
    if (p.kind === 'choice') return { t: 'ans', v: chooseOpt(p) };
    return null;
  }
  return { act: act, observe: observe };
})();
