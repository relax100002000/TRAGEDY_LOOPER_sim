// 惨劇RoopeR 模擬器 — AI 脚本家（路線規劃型）
// 每個輪迴開始時列出劇本中所有可行的「主角失敗路線」並估算勝算，
// 選定主攻＋備用；被主角擋下（或路線失效）就切換，下一輪迴偏好換別條路線。
// 規劃資料存在 G.ai（engine.view 只給脚本家／遊戲結束後看）。
'use strict';

var AI = (function () {
  var G;
  function R() { return Math.random(); }
  function cast() { return G.scen.cast.map(function (c) { return c.id; }); }
  function alive(id) { return !!G.ch[id] && ENG.alive(id); }
  function role(id) { return ENG.role(id); }
  function base(id) { return ENG.baseRole(id); }
  function lim(id) { return TL.CHAR[id].lim; }
  function cn(id) { return TL.CHAR[id].name; }
  function bn(b) { return TL.BOARD[b].name; }
  function ruleY() { return SCEN.rule(G.scen.set, 'Y', G.scen.Y) || {}; }
  function byRole(r) { return cast().filter(function (id) { return alive(id) && role(id) === r; }); }
  function kps() { return cast().filter(function (id) { return alive(id) && ENG.isKeyPerson(G, id); }); }
  function friends() { return cast().filter(function (id) { return alive(id) && base(id) === 'フレンド'; }); }
  function daysLeft(d) { return (d == null ? G.scen.days : d) - G.day + 1; }
  function secret(m) { G.log.push({ m: '［AI］' + m, s: 1, l: G.loop, d: G.day }); }
  function forbid(id, area) { return TL.CHAR[id].forbid.indexOf(area) >= 0 && !(id === 'patient' && G.patientFree); }
  function knownRole(id) { return (G.known || []).some(function (k) { return k.k === 'role' && k.ch === id; }); }

  // ================================================================ 路線
  // 每條路線：{id, fam, label, cost, need(可行), wishes:[{k,t,w,dest,n}], targets:[]}
  // wish k：intr / par / noPar / mv / noGw ；n＝還需要幾個
  function moveWishes(a, b, w) {
    // 讓 a、b 同區域：移動 a 到 b 的區域，或 b 到 a 的區域
    var res = [];
    if (G.ch[a].area === G.ch[b].area) return res;
    if (!forbid(a, G.ch[b].area)) res.push({ k: 'mv', t: 'c:' + a, dest: G.ch[b].area, w: w });
    if (!forbid(b, G.ch[a].area)) res.push({ k: 'mv', t: 'c:' + b, dest: G.ch[a].area, w: w });
    return res;
  }
  function parSupport(id) { // 每天除了卡片外還能加不安的來源（誤導者能力）
    return cast().some(function (o) { return alive(o) && (role(o) === 'ミスリーダー') && G.ch[o].area === G.ch[id].area; }) ? 1 : 0;
  }
  function intrSupport(t) { // クロマク能力
    var area = t.charAt(0) === 'b' ? t.slice(2) : G.ch[t.slice(2)].area;
    return byRole('クロマク').some(function (o) { return G.ch[o].area === area; }) ? 1 : 0;
  }
  function culpritNeed(inc) {
    var c = inc.culprit; if (/^b:/.test(c) || !G.ch[c] || !alive(c)) return null;
    if (c === 'henchman' && G.henchStop) return null;
    var dl = daysLeft(inc.day); if (dl <= 0) return null;
    var need = Math.max(0, lim(c) - G.ch[c].par);
    if (need > dl * (1 + parSupport(c))) return null;
    return { c: c, need: need, dl: dl };
  }
  function routes() {
    var list = [], L = ruleY().lose;
    var push = function (r) { if (r) list.push(r); };
    // 規則Y：地點暗躍
    var boardOf = { school2: 'school', shrine2: 'shrine' };
    var initOf = function (r) { var id = cast().filter(function (x) { return base(x) === r; })[0]; return id ? G.initArea[id] : null; };
    var lb = boardOf[L] || (L === 'brainArea2' ? initOf('クロマク') : L === 'witchArea2' ? initOf('ウィッチ') : L === 'dagon' ? 'shrine' : L === 'blackSchool' ? 'school' : null);
    if (ruleY().sealedEnd) lb = 'shrine';
    var needB = L === 'dagon' ? Math.max(1, G.ex) : L === 'blackSchool' ? Math.max(0, G.loop - 1) : 2;
    if (lb) {
      var n = Math.max(0, needB - ENG.bdIntr(G, lb));
      var w = [{ k: 'intr', t: 'b:' + lb, n: n, w: 1 }];
      byRole('クロマク').forEach(function (b) { if (G.ch[b].area !== lb && !forbid(b, lb)) w.push({ k: 'mv', t: 'c:' + b, dest: lb, w: 0.5 }); });
      push({ id: 'board', fam: 'board', label: bn(lb) + '暗躍2（規則Y）', cost: n / (1 + intrSupport('b:' + lb)), done: n === 0, wishes: w, targets: ['b:' + lb] });
    }
    if (L === 'ninja2') byRole('ニンジャ').forEach(function (p) {
      var n = Math.max(0, 2 - ENG.count(G, p, 'intr'));
      push({ id: 'ninja2', fam: 'kp2', label: cn(p) + '暗躍2（規則Y）', cost: n, done: n === 0, wishes: [{ k: 'intr', t: 'c:' + p, n: n, w: 1 }], targets: ['c:' + p] });
    });
    if (L === 'kp2') kps().forEach(function (p) {
      var n = Math.max(0, 2 - ENG.count(G, p, 'intr'));
      push({ id: 'kp2', fam: 'kp2', label: cn(p) + '暗躍2（規則Y）', cost: n, done: n === 0, wishes: [{ k: 'intr', t: 'c:' + p, n: n, w: 1 }], targets: ['c:' + p] });
    });
    if (L === 'butterfly') G.scen.inc.forEach(function (inc) {
      if (inc.name !== '蝶の羽ばたき') return; var cu = culpritNeed(inc); if (!cu) return;
      push({ id: 'bf' + inc.day, fam: 'incident', label: '蝴蝶振翅（第' + inc.day + '日）', cost: cu.need / cu.dl * 2, wishes: [{ k: 'par', t: 'c:' + cu.c, n: cu.need, w: 1 }, { k: 'noPar', t: 'c:' + cu.c, w: cu.need <= 1 ? 0.7 : 0.2 }], targets: ['c:' + cu.c] });
    });
    // 殺手
    byRole('キラー').concat(byRole('ヴァンパイア'), byRole('ニンジャ')).forEach(function (k) {
      (role(k) === 'ニンジャ' ? kps().concat(friends()) : kps()).forEach(function (p) {
        if (p === k) return;
        var n = Math.max(0, 2 - ENG.count(G, p, 'intr')), apart = G.ch[k].area !== G.ch[p].area;
        push({ id: 'killer', fam: 'killer', label: '殺手(' + cn(k) + ')殺關鍵人物(' + cn(p) + ')', cost: n + (apart ? 1 : 0),
          wishes: [{ k: 'intr', t: 'c:' + p, n: n, w: 1 }].concat(moveWishes(k, p, 0.8)), targets: ['c:' + p, 'c:' + k] });
      });
      if (role(k) !== 'キラー') return;
      var n4 = Math.max(0, 4 - ENG.count(G, k, 'intr'));
      if (n4 <= daysLeft() * 1.5) push({ id: 'killerSelf', fam: 'killerSelf', label: '殺手(' + cn(k) + ')暗躍4', cost: n4 * 0.9, wishes: [{ k: 'intr', t: 'c:' + k, n: n4, w: 1 }], targets: ['c:' + k] });
    });
    // 主戀人
    byRole('メインラバーズ').forEach(function (m) {
      var ni = Math.max(0, 1 - G.ch[m].intr), np = Math.max(0, 3 - G.ch[m].par);
      push({ id: 'lover', fam: 'lover', label: '主戀人(' + cn(m) + ')', cost: ni + np * 0.8, wishes: [{ k: 'intr', t: 'c:' + m, n: ni, w: 1 }, { k: 'par', t: 'c:' + m, n: np, w: 1 }], targets: ['c:' + m] });
    });
    // 範囲殺害役職（ナイトメア／ドリッパー／パイドパイパー）と関鍵人物を同じエリアに
    byRole('ナイトメア').concat(byRole('ドリッパー'), byRole('パイドパイパー')).forEach(function (k) {
      kps().forEach(function (p) {
        var ok = role(k) === 'ナイトメア' || G.ex >= 2;
        push({ id: 'area' + k + p, fam: 'areaKill', label: cn(k) + '(' + role(k) + ')殺關鍵人物(' + cn(p) + ')', cost: (G.ch[k].area !== G.ch[p].area ? 1.5 : 0.3) + (ok ? 0 : 2), wishes: moveWishes(k, p, 1), targets: ['c:' + k, 'c:' + p] });
      });
    });
    byRole('ヒトハシラ').forEach(function (h) {
      var ni = Math.max(0, 2 - ENG.count(G, h, 'intr')), np = Math.max(0, 2 - ENG.count(G, h, 'par'));
      push({ id: 'pillar', fam: 'lover', label: 'ヒトハシラ(' + cn(h) + ')', cost: ni + np, wishes: [{ k: 'intr', t: 'c:' + h, n: ni, w: 1 }, { k: 'par', t: 'c:' + h, n: np, w: 1 }], targets: ['c:' + h] });
    });
    // 事件路線：殺死關鍵人物／朋友、醫院事件
    var victims = kps().map(function (p) { return { id: p, why: '關鍵人物' }; }).concat(friends().map(function (f) { return { id: f, why: '朋友' }; }));
    G.scen.inc.forEach(function (inc) {
      var cu = culpritNeed(inc); if (!cu) return;
      var pw = [{ k: 'par', t: 'c:' + cu.c, n: cu.need, w: 1 }, { k: 'noPar', t: 'c:' + cu.c, w: cu.need <= 1 ? 0.6 : 0.1 }];
      var base = cu.need / cu.dl * 2;
      var protB = { '病院の事件': 'hospital', 'テロリズム': 'city' }[inc.name];
      if (protB) {
        var nh = Math.max(0, 2 - ENG.bdIntr(G, protB));
        push({ id: 'hosp' + inc.day, fam: 'incident', label: inc.name + '（第' + inc.day + '日）', cost: base + nh, wishes: pw.concat([{ k: 'intr', t: 'b:' + protB, n: nh, w: 1 }]), targets: ['c:' + cu.c, 'b:' + protB] });
      }
      if (inc.name === '偽装事件' || inc.name === '豹変') {
        var ib = G.initArea[cu.c], ni2 = Math.max(0, 2 - ENG.bdIntr(G, ib));
        push({ id: 'init' + inc.day, fam: 'incident', label: inc.name + '（第' + inc.day + '日）', cost: base + ni2, wishes: pw.concat([{ k: 'intr', t: 'b:' + ib, n: ni2, w: 1 }]), targets: ['c:' + cu.c, 'b:' + ib] });
      }
      victims.forEach(function (v) {
        if (['殺人事件', '連続殺人', '衝動殺人', '狂気殺人', '冒涜殺人', '猟奇殺人'].indexOf(inc.name) >= 0 && v.id !== cu.c) {
          var apart = G.ch[cu.c].area !== G.ch[v.id].area;
          push({ id: 'murder' + inc.day + v.id, fam: 'incident', label: '謀殺事件（第' + inc.day + '日）殺' + v.why + cn(v.id), cost: base + (apart ? 1 : 0),
            wishes: pw.concat(cu.dl <= 2 ? moveWishes(cu.c, v.id, 0.8) : []), targets: ['c:' + cu.c, 'c:' + v.id] });
        }
        if (inc.name === '遠隔殺人') {
          var ni = Math.max(0, 2 - G.ch[v.id].intr);
          push({ id: 'remote' + inc.day + v.id, fam: 'incident', label: '遠距殺人（第' + inc.day + '日）殺' + v.why + cn(v.id), cost: base + ni, wishes: pw.concat([{ k: 'intr', t: 'c:' + v.id, n: ni, w: 1 }]), targets: ['c:' + cu.c, 'c:' + v.id] });
        }
        if ((inc.name === '自殺' || inc.name === '遺言') && v.id === cu.c) push({ id: 'suicide' + inc.day, fam: 'incident', label: '自殺（第' + inc.day + '日）' + v.why + cn(v.id), cost: base, wishes: pw, targets: ['c:' + cu.c] });
      });
    });
    // 連續殺人犯和關鍵人物／朋友獨處
    byRole('シリアルキラー').forEach(function (s) {
      victims.forEach(function (v) {
        if (v.id === s) return;
        push({ id: 'sk' + v.id, fam: 'sk', label: '連續殺人犯(' + cn(s) + ')殺' + v.why + cn(v.id), cost: 2.5, wishes: moveWishes(s, v.id, 1), targets: ['c:' + s, 'c:' + v.id] });
      });
    });
    return list;
  }

  // ================================================================ 規劃
  function mem() {
    if (!G.ai) G.ai = { loop: 0, main: null, backup: null, used: {}, block: {}, hist: {}, mains: [], noted: {} };
    return G.ai;
  }
  function rate(r, M) {
    if (r.done) return -5;
    var s = 10 - r.cost * 1.6 + R() * 3;
    s -= (M.used[r.fam] || 0) * 1.2;        // 前幾輪主攻過的路線類型：換個打法
    s -= (M.hist[r.id] || 0) * 2;           // 前幾輪主攻過／被擋過的同一路線
    s -= (M.block[r.id] || 0) * 3;          // 本輪被擋過
    r.targets.forEach(function (t) { if (t.charAt(0) === 'c' && knownRole(t.slice(2))) s -= 1.5; }); // 已被識破的身分
    return s;
  }
  function plan(reason) {
    var M = mem(), rs = routes().filter(function (r) { return !r.done; });
    rs.forEach(function (r) { r.score = rate(r, M); });
    rs.sort(function (a, b) { return b.score - a.score; });
    var main = rs[0] || null, backup = rs.filter(function (r) { return main && r.fam !== main.fam; })[0] || rs[1] || null;
    M.main = main ? main.id : null; M.backup = backup ? backup.id : null; M.loop = G.loop;
    M.mainLabel = main ? main.label : '（無）'; M.backupLabel = backup ? backup.label : '（無）';
    secret((reason || '規劃') + '：主攻「' + M.mainLabel + '」／備用「' + M.backupLabel + '」');
  }
  function current() {
    var M = mem(), rs = routes(), find = function (id) { return rs.filter(function (r) { return r.id === id; })[0]; };
    if (M.loop !== G.loop) {
      // 結算上一輪：主攻過的路線與被擋次數，讓下一輪偏好換打法
      (M.mains || []).forEach(function (id) { M.hist[id] = (M.hist[id] || 0) + 1; });
      Object.keys(M.block).forEach(function (id) { M.hist[id] = (M.hist[id] || 0) + M.block[id] * 0.5; });
      (M.fams || []).forEach(function (f) { M.used[f] = (M.used[f] || 0) + 1; });
      M.block = {}; M.noted = {}; M.mains = []; M.fams = [];
      plan('第' + G.loop + '輪迴開始');
    } else {
      var m = M.main ? find(M.main) : null;
      if (M.main && (!m || m.done)) {
        if (m && m.done) secret('主攻「' + M.mainLabel + '」條件已達成，改推進其他路線');
        plan(m ? '追加路線' : '主攻路線失效，重新規劃');
      } else if (M.main && (M.block[M.main] || 0) >= 2 && !M.noted[M.main]) {
        M.noted[M.main] = 1;
        secret('主攻「' + M.mainLabel + '」被主角擋下 ' + M.block[M.main] + ' 次');
        var old = M.main; plan('切換路線');
        if (M.main === old) secret('（沒有更好的路線，繼續主攻）');
      }
    }
    if (M.main && M.mains.indexOf(M.main) < 0) M.mains.push(M.main);
    rs = routes();
    var main = find(M.main), backup = find(M.backup);
    if (main && M.fams.indexOf(main.fam) < 0) M.fams.push(main.fam);
    return { main: main, backup: backup, all: rs };
  }
  // 行動解決後：主角的卡是否打在主攻路線的目標上（擋路）
  function observe() {
    var M = mem(); if (!M.main || M.seenDay === G.loop * 100 + G.day) return;
    M.seenDay = G.loop * 100 + G.day;
    var rs = routes(), main = rs.filter(function (r) { return r.id === M.main; })[0]; if (!main) return;
    var blockKinds = { noIntr: 1, noMv: 1 };
    G.placed.forEach(function (x) {
      if (x.o === 'M' || !x.up) return;
      var c = TL.card(x.o, x.c);
      if (main.targets.indexOf(x.t) < 0) return;
      if (blockKinds[c.k] || (c.k === 'par' && c.v < 0)) M.block[M.main] = (M.block[M.main] || 0) + 1;
    });
  }

  // ================================================================ 出牌
  function wishScore(card, t, wishes, mult) {
    var s = 0;
    wishes.forEach(function (w) {
      if (w.t !== t) return;
      if ((w.k === 'intr' || w.k === 'par') && card.k === 'despair' && w.n > 0 && t.charAt(0) === 'c') s += w.w * mult * 1.2;
      if (w.k === 'intr' && card.k === 'intr' && w.n > 0) s += w.w * mult * (card.v >= 2 && w.n >= 2 ? 1.4 : 1);
      if (w.k === 'par' && card.k === 'par' && card.v > 0 && w.n > 0) s += w.w * mult;
      if (w.k === 'par' && card.k === 'par' && card.v < 0) s -= w.w * mult;
      if (w.k === 'noPar' && card.k === 'noPar') s += w.w * mult;
      if (w.k === 'mv' && card.k === 'mv' && TL.moveDest(G.ch[t.slice(2)].area, card.mv) === w.dest) s += w.w * mult;
    });
    return s;
  }
  function chooseCards() {
    var P = current();
    var targets = cast().map(function (id) { return 'c:' + id; }).concat(TL.BOARDS.map(function (b) { return 'b:' + b.id; })).filter(function (t) { return ENG.validTarget(G, t, 'M'); });
    var cards = ENG.handCards(G, 'M').filter(function (c) { return ENG.cardAvail(G, 'M', c); }).map(function (c) { return TL.card('M', c); });
    var NEED = (G.prompt && G.prompt.n) || 3;
    var pairs = [];
    cards.forEach(function (c) {
      targets.forEach(function (t) {
        var isC = t.charAt(0) === 'c', s = R() * 0.6;
        if (P.main) s += wishScore(c, t, P.main.wishes, 10);
        if (P.backup) s += wishScore(c, t, P.backup.wishes, 4);
        P.all.forEach(function (r) { if (r !== P.main && r !== P.backup) s += wishScore(c, t, r.wishes, 0.8); });
        if (c.once) s -= 1.2;
        if (!isC && c.k !== 'intr') s -= 3;
        if (c.k === 'mv' && isC && forbid(t.slice(2), TL.moveDest(G.ch[t.slice(2)].area, c.mv))) s -= 2;
        pairs.push({ c: c.id, t: t, s: s });
      });
    });
    pairs.sort(function (a, b) { return b.s - a.s; });
    var res = [], uc = {}, ut = {};
    pairs.forEach(function (p) { if (res.length < NEED && !uc[p.c] && !ut[p.t] && p.s >= 2.5) { res.push(p); uc[p.c] = 1; ut[p.t] = 1; } });
    // 剩下的位置放煙霧彈：看起來有威脅、但和主攻無關的目標
    var mainT = P.main ? P.main.targets : [];
    var decoyCards = cards.filter(function (c) { return !uc[c.id] && !c.once && (c.k === 'par' && c.v > 0 || c.k === 'intr' || c.k === 'noGw' || c.k === 'noPar'); });
    var decoyT = targets.filter(function (t) { return !ut[t] && mainT.indexOf(t) < 0 && t.charAt(0) === 'c'; });
    while (res.length < NEED) {
      var c = decoyCards.length ? decoyCards.splice(Math.floor(R() * decoyCards.length), 1)[0] : null;
      var t = decoyT.length ? decoyT.splice(Math.floor(R() * decoyT.length), 1)[0] : null;
      if (!c || !t) { var p = pairs.filter(function (q) { return !uc[q.c] && !ut[q.t]; })[0]; if (!p) break; c = TL.card('M', p.c); t = p.t; }
      res.push({ c: c.id, t: t }); uc[c.id] = 1; ut[t] = 1;
    }
    return res.map(function (p) { return { c: p.c, t: p.t }; });
  }

  // ================================================================ 能力
  function chooseAbility() {
    observe();
    var P = current(), list = ENG.mmAbilities(G);
    var wish = function (t, k) {
      var s = R() * 0.3, add = function (r, m) { if (r) r.wishes.forEach(function (w) { if (w.t === t && (w.k === k || (k === 'despair' && (w.k === 'intr' || w.k === 'par'))) && w.n > 0) s += m; }); };
      add(P.main, 10); add(P.backup, 4); P.all.forEach(function (r) { add(r, 0.8); });
      return s;
    };
    var INTR = ['brain', 'rumor', 'deep', 'factorX', 'monster'], PAR = ['ct', 'doctor'];
    for (var i = 0; i < list.length; i++) {
      var a = list[i], ts = a.targets; if (!ts || !ts.length) continue;
      var nd = ENG.abilityNeeds(G, a), act = { t: 'mmAbil', k: a.k, src: a.src, i: a.i };
      if (INTR.indexOf(a.k) >= 0 || PAR.indexOf(a.k) >= 0) {
        var k = INTR.indexOf(a.k) >= 0 ? 'intr' : 'par';
        var best = ts.map(function (t) { return { t: t, s: wish(t, k) }; }).sort(function (x, y) { return y.s - x.s; })[0];
        if ((a.k === 'rumor' || a.k === 'factorX') && best.s < 3 && G.day < G.scen.days) continue;
        if (a.k === 'doctor' && best.s < 1) continue;
        act.tg = best.t; act.v = 1; return act;
      }
      if (a.kinds) {
        var bestK = null;
        ts.forEach(function (t) { a.kinds.forEach(function (kk) { var sc = wish(t, kk === 'gw' || kk === 'hope' ? 'none' : kk); if (!bestK || sc > bestK.s) bestK = { t: t, k: kk, s: sc }; }); });
        if (bestK.s < 1) continue;
        act.tg = bestK.t; act.kind = bestK.k; return act;
      }
      if (a.k === 'magic') {
        var mv = null;
        ts.forEach(function (t) { ENG.adjBoards(G.ch[t.slice(2)].area).forEach(function (b) { P.all.forEach(function (r) { r.wishes.forEach(function (w) { if (w.k === 'mv' && w.t === t && w.dest === b) { var sc = (r === P.main ? 10 : r === P.backup ? 4 : 1); if (!mv || sc > mv.s) mv = { t: t, b: b, s: sc }; } }); }); }); });
        if (!mv) continue;
        act.tg = mv.t; act.b = mv.b; return act;
      }
      // その他（傀儡・カタリベ・ゴシップ等）：たまに使う
      if (R() < 0.25) {
        act.tg = ts[Math.floor(R() * ts.length)];
        if (nd.v) act.v = nd.v[0];
        if (nd.kind) { var ks = nd.kind === 'fromT' ? ENG.KINDS.filter(function (kk) { return G.ch[act.tg.slice(2)][kk] > 0; }) : nd.kind; act.kind = ks[Math.floor(R() * ks.length)]; }
        if (nd.b) act.b = nd.b === 'all' ? TL.BOARDS[Math.floor(R() * 4)].id : ENG.adjBoards(G.ch[nd.b === 'adjSelf' ? a.src : act.tg.slice(2)].area)[0];
        if (nd.t2) { var o = cast().filter(function (x) { return alive(x) && G.ch[x].area === G.ch[a.src].area && 'c:' + x !== act.tg && x !== a.src; }); if (!o.length) continue; act.tg2 = 'c:' + o[0]; }
        return act;
      }
    }
    return { t: 'mmAbil', end: 1 };
  }

  // ================================================================ 選擇
  function mainTargets() { var P = current(); return P.main ? P.main.targets.map(function (t) { return t.slice(2); }) : []; }
  function choose(p) {
    var o = p.opts.map(function (x) { return x.v; }), h = p.h, mt = mainTargets();
    var pref = function (arr) { return arr.filter(function (v) { return o.indexOf(v) >= 0; })[0]; };
    if (h === 'teKill' || h === 'teCurseSet' || h === 'incDespair' || h === 'ansNightmare') { var kk = pref(mt.filter(function (id) { return G.ch[id] && ENG.isKeyPerson(G, id); })) || pref(kps()) || pref(friends()); if (kk) return kk; if (h === 'ansNightmare') return ''; }
    if (h === 'incBlas') { var kb2 = pref(kps()) || pref(friends()); return kb2 || '#board'; }
    if (h === 'ansGhost' || h === 'incAddPar' || h === 'incSpurtA' || h === 'incWarpA') { var cu2 = G.scen.inc.filter(function (i) { return i.day > G.day && G.ch[i.culprit] && alive(i.culprit) && G.ch[i.culprit].par < lim(i.culprit); }).map(function (i) { return i.culprit; }); var c3 = pref(mt.concat(cu2)); if (c3) return c3; }
    if (h === 'ansZombieMove' || h === 'ansPiper') return o.filter(function (v) { return v; })[0] || '';
    if (h === 'incKill') { var v = pref(mt.filter(function (id) { return G.ch[id] && (ENG.isKeyPerson(G, id) || base(id) === 'フレンド'); })) || pref(kps()) || pref(friends()); if (v) return v; }
    if (h === 'incSpreadA') { var cu = G.scen.inc.filter(function (i) { return i.day > G.day && alive(i.culprit) && G.ch[i.culprit].par < lim(i.culprit); }).map(function (i) { return i.culprit; }); var c2 = pref(mt.concat(cu)); if (c2) return c2; }
    if (h === 'incSpreadB') { var k2 = pref(mt.concat(kps(), byRole('キラー'))); if (k2) return k2; }
    if (h === 'incMissing') { var P = current(); var bt = P.main && P.main.targets.filter(function (t) { return t.charAt(0) === 'b'; })[0]; if (bt) return bt.slice(2); }
    if (h === 'incRumorA') return o.slice().sort(function (a, b) { return G.ch[b].gw - G.ch[a].gw; })[0];
    if (h === 'incRumorB') { var rf = o.filter(function (v) { return (TL.ROLES[role(v)] || {}).refuse; }); if (rf.length) return rf[0]; }
    if (h === 'incButterfly') { var kb = o.filter(function (v) { var q = v.split('|'); return q[1] === 'intr' && mt.indexOf(q[0]) >= 0; }); if (kb.length) return kb[0]; var pb = o.filter(function (v) { return /\|par$/.test(v); }); if (pb.length) return pb[0]; }
    if (h === 'ansSci') return 'intr';
    if (h === 'ansHench') { var P2 = current(), want = P2.main && P2.main.wishes.filter(function (w) { return w.k === 'mv' && w.t === 'c:henchman'; })[0]; if (want) return want.dest; }
    return o[Math.floor(R() * o.length)];
  }
  function yesno(p) {
    if (p.h === 'ansWorldOpt') return R() < 0.5;
    if (p.h === 'ansRefuse') {
      var g = TL.CHAR[p.ctx.ch].gw[p.ctx.i], mt = mainTargets();
      if (/役職|犯人|ルールX/.test(g.text)) return true;
      if (p.ctx.t && mt.indexOf(p.ctx.t.slice(2)) >= 0) return true;   // 影響主攻目標 → 拒絕
      if (/取り除く|蘇生/.test(g.text)) return R() < 0.7;
      return R() < 0.35;
    }
    return true;
  }

  function act(state) {
    G = state; ENG.bind(G);
    var p = G.prompt;
    if (!p || p.who !== 'M') return null;
    if (p.kind === 'mmCards') return { t: 'mmCards', list: chooseCards() };
    if (p.kind === 'mmAbility') return chooseAbility();
    if (p.kind === 'choice') return { t: 'ans', v: choose(p) };
    if (p.kind === 'yesno') return { t: 'ans', v: yesno(p) };
    return null;
  }
  return { act: act, routes: function (s) { G = s; ENG.bind(G); return routes(); } };
})();
