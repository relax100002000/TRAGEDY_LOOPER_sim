// 惨劇RoopeR 模擬器 — 規則引擎（純狀態，可序列化，由房主端執行）
// 支援 FS / BTX / MZ / MCX / HSA / WM / LL / AHR
'use strict';

var ENG = (function () {
  var G = null;
  var FN = {};
  var KINDS = ['par', 'gw', 'intr', 'hope', 'despair', 'guard'];
  var KN = { par: '不安', gw: '友好', intr: '暗躍', hope: '希望', despair: '絶望', guard: '護衛' };

  // ================================================================ 工具
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function log(msg, secret) { G.logN = (G.logN || 0) + 1; G.log.push({ m: msg, s: secret ? 1 : 0, l: G.loop, d: G.day, i: G.logN }); if (G.log.length > 800) G.log.shift(); }
  function cn(id) { return TL.CHAR[id].name; }
  function bn(id) { return TL.BOARD[id].name; }
  function setDef() { return TL.SETS[G.scen.set]; }
  function cast() { return Object.keys(G.ch); }
  function scast(id) { return G.scen.cast.filter(function (x) { return x.id === id; })[0]; }
  function onBoard(id) { var c = G.ch[id]; return !!c && !c.removed; }
  function alive(id) { var c = G.ch[id]; return !!c && !c.removed && !c.dead; }
  function corpse(id) { var c = G.ch[id]; return !!c && !c.removed && c.dead; }
  function rule(kind, name) { return setDef()[kind].filter(function (r) { return r.name === name; })[0]; }
  function ruleY() { var n = G.yAlt && G.scen.Y2 ? G.scen.Y2 : G.scen.Y; return rule('Y', n) || {}; }
  function realY() { return rule('Y', G.scen.Y) || {}; }
  function ruleXs() { return G.scen.X.map(function (n) { return rule('X', n); }).filter(Boolean); }
  function hasX(flag) { return ruleXs().some(function (r) { return r[flag]; }); }
  function hasY(flag) { return !!realY()[flag]; }
  function hasRule(flag) { return hasX(flag) || hasY(flag); }
  function isBack() { return !!(setDef().world && (G.ex % 2 === 1)); }
  function hasTag(id, t) { return TL.CHAR[id].tags.indexOf(t) >= 0; }
  function adjBoards(b) { var B = TL.BOARD[b]; return TL.BOARDS.filter(function (x) { return (x.r === B.r) !== (x.c === B.c); }).map(function (x) { return x.id; }); }
  function diag(b) { return TL.moveDest(b, 'd'); }
  function areaOf(id) { if (G.twinCulprit === id) return diag(G.ch[id].area); return G.ch[id].area; }
  function charsIn(b, inclDead) { return cast().filter(function (o) { return (inclDead ? onBoard(o) : alive(o)) && G.ch[o].area === b; }); }
  function sameAreaChars(id, inclSelf) { var a = areaOf(id); return cast().filter(function (o) { return alive(o) && G.ch[o].area === a && (inclSelf || o !== id); }); }
  function kindsOn(id) { var c = G.ch[id]; return ['par', 'gw', 'intr', 'hope', 'despair'].filter(function (k) { return c[k] > 0; }).length; }
  function totalCounters(id) { var c = G.ch[id]; return c.par + c.gw + c.intr + c.hope + c.despair + c.guard; }

  // ================================================================ 役職
  function baseRole(id) {
    if (id === 'parttime2') { var p = scast('parttime'); return p ? p.role : 'パーソン'; }
    var c = scast(id); return c ? c.role : 'パーソン';
  }
  function backRole(id) {
    if (id === 'parttime2') { var p = scast('parttime'); return p ? p.back || null : null; }
    var c = scast(id); return c ? c.back || null : null;
  }
  function scriptRoleStr(id) { var b = backRole(id); return baseRole(id) + (b ? '/' + b : ''); }
  function role(id) {
    if (!G.ch[id]) return 'パーソン';
    if (id === 'parttime') return 'パーソン';
    var r = baseRole(id);
    if (isBack() && backRole(id)) r = backRole(id);
    if (G.ch[id].ex && hasY('exKP')) return 'キーパーソン';
    if (r === 'パーソン' && hasX('virus') && cPar(id) >= 3) return 'シリアルキラー';
    if ((r === 'パーソン' || r === 'フラグメント') && hasX('fantasyVirus') && isBack() && kindsOn(id) >= 2) return 'シリアルキラー';
    if (hasY('zombie') && G.ch[id].dead && ['パーソン', 'チキンハート', 'ミカケダオシ'].indexOf(r) >= 0) return 'ゾンビ';
    return r;
  }
  // 能力として持つか（獲得能力を含む）
  function hasAbil(id, r) {
    var me = role(id);
    if (me === r) return true;
    if (me === 'ファクター') { if (r === 'ミスリーダー' && bdIntr('school') >= 2) return true; if (r === 'キーパーソン' && bdIntr('city') >= 2) return true; }
    if (me === 'フェイスレス') { if (r === 'ミスリーダー' && G.ex <= 1) return true; if (r === 'ディープワン' && G.ex >= 2) return true; }
    if (me === 'ジョーカー' && G.day > 0 && G.day % 3 === 0 && ['ミスリーダー', 'クロマク', 'シリアルキラー'].indexOf(r) >= 0) return true;
    if (me === 'パラノイア' && r === 'キーパーソン' && hasX('deepCity')) return true;
    return false;
  }
  function isKeyPerson(id) { return hasAbil(id, 'キーパーソン'); }
  function refuse(id) {
    var R = TL.ROLES[role(id)] || {}, c = G.ch[id], res = { gw: false, abs: false, puppet: false };
    if (R.refuse === 'gw') res.gw = true;
    if (R.refuse === 'abs') res.abs = true;
    if (R.refuse === 'puppet') { res.gw = true; res.puppet = true; }
    if (role(id) === 'ミカケダオシ' && cPar(id) >= 2) res.abs = true;
    if (role(id) === 'シークレット' && hasX('liar')) res.gw = true;
    if (hasX('strings') && res.gw) res.puppet = true;
    if (c.hope > 0) { res.gw = false; res.puppet = false; }
    if (c.despair > 0) { res.abs = true; if (hasX('strings')) res.puppet = true; }
    return res;
  }
  function hasRefuse(id) { var r = refuse(id); return r.gw || r.abs; }
  function immortal(id) {
    var r = role(id), R = TL.ROLES[r] || {};
    if (r === 'ミカケダオシ') return cPar(id) < 2;
    return !!R.imm;
  }

  // ================================================================ カウンター計數
  function cPar(id) { var c = G.ch[id]; return c.par + c.despair; }
  function cGw(id) { var c = G.ch[id]; return c.gw + c.hope; }
  function cIntr(id) { var c = G.ch[id]; return Math.max(0, c.intr + c.despair - c.hope); }
  function gwAvail(id) { return isBack() ? cPar(id) : cGw(id); }
  function bdIntr(b) {
    var n = G.bd[b];
    if (hasY('sealedEnd')) charsIn(b, true).forEach(function (o) { n += G.ch[o].despair - G.ch[o].hope; });
    return Math.max(0, n);
  }
  function corpsesIn(b) { var n = charsIn(b, true).filter(corpse).length; if (setDef().hsa) n += G.bd[b]; return n; }
  function corpsesAll() { var n = 0; TL.BOARDS.forEach(function (b) { n += corpsesIn(b.id); }); if (!setDef().hsa) { n = cast().filter(corpse).length; } return n; }
  function zombiesIn(b) {
    var n = charsIn(b, true).filter(function (o) { return corpse(o) && role(o) === 'ゾンビ'; }).length;
    if (setDef().hsa && hasY('zombie')) n += G.bd[b];
    return n;
  }

  // ================================================================ 建立
  function newGame(scen, opt) {
    G = {
      v: 2, scen: clone(scen), opt: opt || {},
      loop: 0, day: 0, leader: 0, phase: 'setup', over: null,
      ch: {}, bd: { hospital: 0, shrine: 0, city: 0, school: 0 }, initArea: {},
      hand: { M: {}, 0: {}, 1: {}, 2: {} }, extraHand: { M: {}, 0: {}, 1: {}, 2: {} },
      placed: [], queue: [], prompt: null, log: [], known: [], incLog: [],
      gwUsedDay: {}, gwUsedLoop: {}, mmUsedDay: {}, mmUsedLoop: {},
      lost: null, prevGw: [], prevDead: [], prevEx: 0, revealedEver: {}, revealedLoop: {},
      patientFree: false, girlFree: false, henchStop: false, butterfly: false, protImmortal: false,
      ex: 0, exInc: false, worldMove: false, curseBd: {}, closed: [], noMove: {}, servantExtra: [],
      deadTok: {}, friendTok: {}, firstOcc: {}, hound: false, houndFire: false, madNight: false, silver: false,
      madness: false, oneCardDay: 0, oneCardDie: false, willHope: false, yAlt: false, exCard: null,
      guess: null, seq: 0, gid: Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36)
    };
    G.scen.cast.forEach(function (c) {
      var t = TL.splitRole(c.role); if (t.back) { c.role = t.front; c.back = t.back; }
      G.ch[c.id] = newCh(c.id);
    });
    if (G.ch.parttime && !G.ch.parttime2) G.ch.parttime2 = newCh('parttime2');
    if (setDef().traitor) {
      var L = shuffle(['A', 'B', 'C']); G.exCard = { 0: L[0], 1: L[1], 2: L[2] };
    }
    log('遊戲開始：' + setDef().name + '／' + G.scen.loops + ' ループ × ' + G.scen.days + ' 日');
    G.queue = [{ f: 'loopStart' }];
    run();
    return G;
  }
  function newCh(id) { return { area: 'city', par: 0, gw: 0, intr: 0, guard: 0, hope: 0, despair: 0, ex: false, curse: false, dead: false, removed: false }; }

  // ================================================================ 佇列
  function run() {
    var guard = 0;
    while (!G.prompt && G.queue.length && !G.over && guard++ < 800) {
      var t = G.queue.shift();
      FN[t.f](t.a || {});
    }
    G.seq++;
  }
  function push(f, a) { G.queue.push({ f: f, a: a }); }
  function pushFront(list) { G.queue = list.concat(G.queue); }
  function ask(p) { G.prompt = p; }
  function askChoice(who, h, title, opts, ctx) {
    if (!opts.length) return false;
    ask({ who: who, kind: 'choice', h: h, title: title, opts: opts, ctx: ctx || {} });
    return true;
  }
  function charOpts(l) { return l.map(function (o) { return { v: o, l: cn(o) }; }); }
  function boardOpts(l) { return (l || TL.BOARDS.map(function (b) { return b.id; })).map(function (b) { return { v: b, l: bn(b) }; }); }

  // ================================================================ 敗北／死亡
  function protLose(reason) {
    if (G.lost || G.over) return;
    G.lost = reason;
    log('★ 主人公の敗北：' + reason);
    G.prompt = null;
    G.queue = [{ f: 'loopEnd' }];
  }
  function protDie(reason) {
    if (G.protImmortal) { log('（軍人の能力により主人公は死亡しなかった：' + reason + '）'); return; }
    protLose(reason);
  }
  function exAdd(n, why) {
    if (!setDef().ex || !n) return;
    G.ex += n; G.exInc = true;
    log('Exゲージ ' + (n > 0 ? '+' : '') + n + ' → ' + G.ex + (why ? '（' + why + '）' : ''));
    if (setDef().ex === 'wm' && G.ex >= 3 && G.ex - n < 3) log('Ex3+ 旧き印：以降、2つ以上の暗躍禁止も無効化されない。');
  }
  function worldMove(why) { if (!setDef().world) return; if (!G.worldMove) log('世界移動が行われる' + (why ? '（' + why + '）' : '') + '。'); G.worldMove = true; }
  function kill(id, cause) {
    var c = G.ch[id];
    if (!c || c.dead || c.removed) return false;
    if (immortal(id)) { log(cn(id) + ' は死亡しなかった。'); return false; }
    if (c.guard > 0) { c.guard--; log(cn(id) + ' の護衛カウンターが1つ取り除かれ、死亡を免れた。'); return false; }
    // 従者が代わりに死亡
    if (G.ch.servant && alive('servant') && id !== 'servant' && servantTargets().indexOf(id) >= 0 && G.ch.servant.area === c.area) {
      log('従者が ' + cn(id) + ' の代わりに死亡する。'); return kill('servant', cause);
    }
    var r = role(id), kp = isKeyPerson(id);
    c.dead = true;
    if (!G.deadTok[id]) { G.deadTok[id] = 1; }
    log('✝ ' + cn(id) + ' が死亡した。' + (cause ? '（' + cause + '）' : ''));
    if (c.curse) { c.curse = false; G.curseBd[c.area] = (G.curseBd[c.area] || 0) + 1; }
    if (r === 'メインラバーズ') cast().forEach(function (o) { if (o !== id && alive(o) && role(o) === 'ラバーズ') { G.ch[o].par += 6; log(cn(o) + ' に不安カウンター6つ。'); } });
    if (r === 'ラバーズ') cast().forEach(function (o) { if (o !== id && alive(o) && role(o) === 'メインラバーズ') { G.ch[o].par += 6; log(cn(o) + ' に不安カウンター6つ。'); } });
    if (r === 'マジシャン') { c.par = 0; }
    if (r === 'ディープワン') { reveal(id, 'ディープワンの死亡'); exAdd(1, 'ディープワンの死亡'); }
    if (r === 'シークレット') revealSecret(id, 'シークレットの死亡');
    if (r === 'インフルエンサー') cast().forEach(function (o) { if (o !== id && alive(o) && G.initArea[o] === G.initArea[id]) G.ch[o].par++; });
    if (r === 'ゴシップ') {
      var gs = cast().filter(function (o) { return alive(o) && G.ch[o].area === c.area; });
      if (gs.length) pushFront([{ f: 'askGossip', a: { opts: gs } }]);
    }
    if (kp) protLose(cn(id) + ' の死亡');
    return true;
  }
  FN.askGossip = function (a) {
    var o = a.opts.filter(alive);
    if (!o.length) return;
    askChoice('M', 'ansGossip', 'ゴシップの死亡：[絶望C]を置くキャラクター', charOpts(o));
  };
  FN.ansGossip = function (ctx, v) {
    G.ch[v].despair++; log(cn(v) + ' に絶望カウンター1つ。');
    if (setDef().world) ask({ who: 'M', kind: 'yesno', h: 'ansWorldOpt', title: 'ゴシップ：世界移動を行いますか？' });
  };
  FN.ansWorldOpt = function (ctx, yes) { if (yes) worldMove(ctx.why || ''); };
  function revive(id) { var c = G.ch[id]; if (c && c.dead) { c.dead = false; log('✚ ' + cn(id) + ' が蘇生した。'); } }
  function reveal(id, why, shown) {
    var r = shown || scriptRoleNow(id);
    G.known.push({ k: 'role', ch: id, role: r, loop: G.loop, why: why || '' });
    G.revealedEver[id] = 1; G.revealedLoop[id] = r;
    log('🔍 ' + cn(id) + ' の役職は「' + r + '」' + (why ? '（' + why + '）' : ''));
    if (r === 'シークレット') onSecretRevealed();
  }
  function scriptRoleNow(id) { return role(id); }
  function revealSecret(id, why) { if (!G.revealedLoop[id]) reveal(id, why); }
  function onSecretRevealed() {
    if (G.loop <= 2 && G.day > 0) {
      G.oneCardDay = G.day + 1;
      log('シークレットの役職公開：次の日、脚本家は行動カードを1枚しか置けない。');
      if (G.day + 1 > G.scen.days) { /* 次の日がない */ }
      if (G.day === G.scen.days) G.oneCardDie = true;
    }
  }
  function forbidden(id, area) {
    if (id === 'patient' && G.patientFree) return false;
    if (id === 'littlegirl' && G.girlFree) return area === 'school' ? false : false;
    return TL.CHAR[id].forbid.indexOf(area) >= 0;
  }
  function moveBlocked(id, from, to) {
    if (G.noMove[id] && G.noMove[id] === G.day) return 'このキャラクターは今日移動できない';
    var cl = G.closed.filter(function (x) { return G.day >= x.from && G.day <= x.to && (x.b === from || x.b === to); })[0];
    if (cl) return 'クローズドサークル（' + bn(cl.b) + '）';
    return null;
  }
  function servantTargets() { return cast().filter(function (o) { return o === 'rich' || o === 'boss' || G.servantExtra.indexOf(o) >= 0; }); }
  // 移動（servant を伴う）
  function doMove(id, to, ignoreForbid, why) {
    var from = G.ch[id].area;
    if (from === to) return false;
    if (!ignoreForbid && forbidden(id, to)) { log(cn(id) + ' は禁止エリアのため移動しない。'); return false; }
    var bl = moveBlocked(id, from, to); if (bl) { log(cn(id) + ' は移動しない（' + bl + '）。'); return false; }
    G.ch[id].area = to; log(cn(id) + ' → ' + bn(to) + (why ? '（' + why + '）' : ''));
    if (id !== 'servant' && G.ch.servant && alive('servant') && G.ch.servant.area === from && servantTargets().indexOf(id) >= 0 && !G._servantMoved) {
      G._servantMoved = true; G.ch.servant.area = to; log('従者も一緒に ' + bn(to) + ' へ移動。');
    }
    return true;
  }

  // ================================================================ 手札
  function baseCards(o) { return (o === 'M' ? TL.MM_CARDS : TL.P_CARDS).filter(function (c) { return !c.ex; }).map(function (c) { return c.id; }); }
  function handCards(o) {
    var res = baseCards(o), sd = setDef();
    if (o === 'M') { if ((sd.mmExtra || []).indexOf('m11') >= 0) res.push('m11'); if (G.extraHand.M.m12) res.push('m12'); }
    else { if ((sd.pExtra || []).indexOf('p9') >= 0) res.push('p9'); if (G.extraHand[o].p10) res.push('p10'); }
    return res;
  }
  function cardAvail(o, cid) {
    if (handCards(o).indexOf(cid) < 0) return false;
    var c = TL.card(o, cid); if (!c) return false;
    return !(c.once && G.hand[o][cid] === 'used');
  }
  function giveDespair(why) { if (!G.extraHand.M.m12) { G.extraHand.M.m12 = 1; G.hand.M.m12 = 'ok'; log('脚本家は「絶望＋1」を得る（' + why + '）。'); } }
  function giveHope(why) { var any = false; [0, 1, 2].forEach(function (p) { if (!G.extraHand[p].p10) { G.extraHand[p].p10 = 1; any = true; } }); if (any) log('主人公は「希望＋1」を得る（' + why + '）。'); }

  // ================================================================ ループ
  FN.loopStart = function () {
    var prevLoopEx = G.ex;
    G.prevEx = prevLoopEx;
    G.loop++; G.day = 0; G.lost = null;
    G.patientFree = false; G.girlFree = false; G.henchStop = false; G.butterfly = false; G.protImmortal = false;
    G.placed = []; G.gwUsedLoop = {}; G.mmUsedLoop = {}; G.gwUsedDay = {}; G.mmUsedDay = {};
    G.revealedLoop = {}; G.closed = []; G.noMove = {}; G.servantExtra = []; G.hound = false; G.houndFire = false;
    G.silver = false; G.oneCardDay = 0; G.oneCardDie = false; G.exInc = false; G.worldMove = false; G.curseBd = {};
    G.willOcc = false; G.execOcc = false; G.lostOcc = false; G.monsterN = 0;
    ['M', 0, 1, 2].forEach(function (o) { G.hand[o] = {}; G.extraHand[o] = {}; });
    TL.BOARDS.forEach(function (b) { G.bd[b.id] = 0; });
    if (setDef().ex === 'mc' || setDef().ex === 'ah') G.ex = 0;
    cast().forEach(function (id) {
      var c = G.ch[id], d = TL.CHAR[id], sc = scast(id) || {};
      var keep = c;
      G.ch[id] = newCh(id); c = G.ch[id];
      c.area = d.area === '*' ? 'city' : d.area === 'city|school' ? 'city' : d.area;
      if (id === 'god' && G.loop < (sc.godLoop || 1)) c.removed = true;
      if (id === 'transfer' && (sc.transferDay || 1) > 0) c.removed = true;
      if (id === 'parttime2') c.removed = true;
      G.initArea[id] = c.area;
    });
    log('━━ 第 ' + G.loop + ' ループ 開始 ━━');
    G.phase = 'loopStart';
    var q = [];
    if (G.ch.henchman) q.push({ f: 'askInitArea', a: { id: 'henchman', opts: TL.BOARDS.map(function (b) { return b.id; }) } });
    if (G.ch.servant) q.push({ f: 'askInitArea', a: { id: 'servant', opts: ['city', 'school'] } });
    if (G.ch.scientist) q.push({ f: 'askSci' });
    if (G.ch.blackcat) q.push({ f: 'blackcat' });
    if (hasX('thread') && G.prevGw.length) q.push({ f: 'thread' });
    if ((hasY('exKP') || hasX('exDice')) && G.loop > 1) q.push({ f: 'exCardStart' });
    if (hasX('psycho') && G.loop > 1 && prevLoopEx <= 2) q.push({ f: 'psycho' });
    if (hasX('madTruth') && G.scen.Y2) q.push({ f: 'madTruth' });
    if (setDef().hsa) { if (hasY('cursedLand')) q.push({ f: 'curseStart', a: { r: 'ゴースト' } }); if (hasX('witchCurse')) q.push({ f: 'curseStart', a: { r: 'ウィッチ' } }); }
    q.push({ f: 'friendStart' });
    q.push({ f: 'handStart' });
    q.push({ f: 'dayStart' });
    pushFront(q);
  };
  FN.askInitArea = function (a) { askChoice('M', 'ansInitArea', cn(a.id) + 'の初期エリアを決める', boardOpts(a.opts), { id: a.id }); };
  FN.ansInitArea = function (ctx, v) { G.ch[ctx.id].area = v; G.initArea[ctx.id] = v; log(cn(ctx.id) + 'の初期エリア：' + bn(v), 0); };
  FN.askSci = function () { askChoice('M', 'ansSci', '学者に置くカウンターを選ぶ', [{ v: 'gw', l: '友好' }, { v: 'par', l: '不安' }, { v: 'intr', l: '暗躍' }]); };
  FN.ansSci = function (ctx, v) { G.ch.scientist[v]++; log('学者に' + KN[v] + 'カウンターを1つ置いた。'); };
  FN.blackcat = function () { G.bd.shrine++; log('黒猫：神社に暗躍カウンター1つ。'); };
  FN.thread = function () {
    G.prevGw.forEach(function (id) { if (onBoard(id)) G.ch[id].par += 2; });
    log('因果の糸：前ループ終了時に友好カウンターのあったキャラクター（' + G.prevGw.map(cn).join('、') + '）に不安カウンター2つ。');
  };
  FN.exCardStart = function () {
    var o = G.prevDead.filter(onBoard);
    if (!o.length) return;
    askChoice('M', 'ansExCard', (hasY('exKP') ? '因果の絆' : '神のサイコロ') + '：Exカードをセットするキャラクター（前ループ終了時に死亡していた）', charOpts(o));
  };
  FN.ansExCard = function (ctx, v) { G.ch[v].ex = true; log(cn(v) + ' にExカードがセットされた。'); };
  FN.psycho = function () { exAdd(1, '隔離病棟サイコ'); };
  FN.madTruth = function () { if (G.ex >= 2) { G.yAlt = true; log('狂った真実：このループ中、ルールYの敗北条件が変化する。'); } else G.yAlt = false; };
  FN.curseStart = function (a) {
    var id = cast().filter(function (x) { return baseRole(x) === a.r; })[0]; if (!id) return;
    ask({ who: 'M', kind: 'yesno', h: 'ansCurseStart', ctx: { b: G.initArea[id] }, title: (a.r === 'ゴースト' ? '呪われし地' : '魔女の呪い') + '：' + bn(G.initArea[id]) + ' に呪いカードを置きますか？' });
  };
  FN.ansCurseStart = function (ctx, yes) { if (yes) { G.curseBd[ctx.b] = (G.curseBd[ctx.b] || 0) + 1; log(bn(ctx.b) + ' に呪いカードが置かれた。'); } };
  FN.friendStart = function () {
    cast().forEach(function (id) { if (baseRole(id) === 'フレンド' && G.revealedEver[id] && onBoard(id)) { G.ch[id].gw++; log(cn(id) + '（フレンド）に友好カウンター1つ。'); } });
  };
  FN.handStart = function () {
    var sd = setDef();
    if (sd.world && G.loop === 1) giveDespair('第1ループ');
    if (hasX('worldline')) { if (G.loop % 2 === 0) giveDespair('世界線を越えて'); if (G.loop === G.scen.loops) giveHope('世界線を越えて'); }
    if (G.loop > 1) {
      cast().forEach(function (id) {
        if (baseRole(id) !== 'フラグメント') return;
        if (G.prevDead.indexOf(id) >= 0) giveDespair('フラグメント');
        else if ((G.prevGwN || {})[id] >= 2) giveHope('フラグメント');
      });
      if (cast().some(function (id) { return baseRole(id) === 'カタリベ'; }) && G.prevEx >= 3) giveHope('カタリベ');
      if (G.willHope) giveHope('遺言');
    }
    G.willHope = false;
  };

  // ================================================================ 日
  FN.dayStart = function () {
    G.day++; G.placed = []; G.gwUsedDay = {}; G.mmUsedDay = {}; G.madNight = false; G._servantMoved = false;
    log('── 第 ' + G.loop + ' ループ 第 ' + G.day + ' 日（リーダー：主人公' + TL.PROT[G.leader] + '）');
    // ターン開始フェイズ
    var tr = scast('transfer');
    if (tr && G.ch.transfer.removed && (tr.transferDay || 1) === G.day) { G.ch.transfer.removed = false; G.initArea.transfer = G.ch.transfer.area; log('転校生が ' + bn(G.ch.transfer.area) + ' に配置された。'); }
    if (G.ch.parttime && corpse('parttime') && G.ch.parttime2 && G.ch.parttime2.removed && !G.ch.parttime2.dead) { G.ch.parttime2.removed = false; G.ch.parttime2.area = 'city'; G.initArea.parttime2 = 'city'; log('都市にアルバイト？が配置された。'); }
    var q = [];
    if (setDef().ex === 'wm' && G.ex >= 1 && G.day === 1) q.push({ f: 'askCharm' });
    q.push({ f: 'askMMCards' });
    pushFront(q);
  };
  FN.askCharm = function () {
    var o = cast().filter(alive);
    ask({ who: 'P' + G.leader, kind: 'choice', h: 'ansCharm', title: 'Ex1+ 感応のまじない：友好カウンターを2つ置くキャラクター（置かない場合は「なし」）', opts: [{ v: '', l: 'なし' }].concat(charOpts(o)) });
  };
  FN.ansCharm = function (ctx, v) { if (v) { G.ch[v].gw += 2; log('感応のまじない：' + cn(v) + ' に友好カウンター2つ。'); } };
  FN.askMMCards = function () {
    G.phase = 'mmCards';
    var n = G.oneCardDay === G.day ? 1 : 3;
    ask({ who: 'M', kind: 'mmCards', n: n, title: '脚本家：行動カードを' + n + '枚セット' });
  };
  function validTarget(t, owner) {
    if (t.charAt(0) === 'b') return !!TL.BOARD[t.slice(2)];
    var id = t.slice(2);
    if (!G.ch[id] || !alive(id)) return false;
    if (id === 'illusion') return false;
    if (owner === 'M') { var r = role(id); if (r === 'プロフェシー' || r === 'ウェアウルフ') return false; }
    if (owner != null && owner !== 'M' && G.ch[id].fakeEx) return false;
    return true;
  }
  function placeMM(list) {
    var n = G.prompt.n || 3;
    if (!list || list.length !== n) return '必須剛好 ' + n + ' 張';
    var ts = {}, cs = {};
    for (var i = 0; i < n; i++) {
      var x = list[i];
      if (!cardAvail('M', x.c)) return '卡片不可用：' + x.c;
      if (cs[x.c]) return '同一張卡不能用兩次'; cs[x.c] = 1;
      if (!validTarget(x.t, 'M')) return '無效的對象';
      var cd = TL.card('M', x.c);
      if (x.t.charAt(0) === 'b' && cd.k !== 'intr' && cd.k !== 'noPar' && cd.k !== 'noGw' && cd.k !== 'mv') { /* ボードにも置ける（効果なし） */ }
      if (ts[x.t]) return '卡必須放在不同對象'; ts[x.t] = 1;
    }
    list.forEach(function (x) { G.placed.push({ o: 'M', c: x.c, t: x.t, up: false }); });
    log('脚本家が行動カードを' + n + '枚セットした。');
    G.prompt = null;
    G.phase = 'pCards';
    [G.leader, (G.leader + 1) % 3, (G.leader + 2) % 3].forEach(function (p) { push('askPCard', { p: p }); });
    push('resolve');
    run();
    return null;
  }
  FN.askPCard = function (a) { ask({ who: 'P' + a.p, kind: 'pCard', p: a.p, title: '主人公' + TL.PROT[a.p] + '：行動カードを1枚セット' }); };
  function placeP(p, c, t) {
    if (!G.prompt || G.prompt.kind !== 'pCard' || G.prompt.p !== p) return '還沒輪到這位主人公';
    if (!cardAvail(p, c)) return '卡片不可用';
    if (!validTarget(t, p)) return '無效的對象';
    if (G.placed.some(function (x) { return x.o !== 'M' && x.t === t; })) return '其他主人公已在此對象放牌';
    G.placed.push({ o: p, c: c, t: t, up: false });
    log('主人公' + TL.PROT[p] + ' が行動カードをセットした。');
    G.prompt = null; run(); return null;
  }

  // ================================================================ 行動解決
  function tName(t) { return t.charAt(0) === 'b' ? bn(t.slice(2)) : cn(t.slice(2)); }
  function cardK(x) { return x.as || TL.card(x.o, x.c).k; }
  FN.resolve = function () {
    G.phase = 'resolve';
    G.placed.forEach(function (x) { x.up = true; x.nul = false; x.as = null; });
    log('行動カード公開：' + G.placed.map(function (x) { return (x.o === 'M' ? '脚本家' : TL.PROT[x.o]) + '「' + TL.card(x.o, x.c).name + '」→' + tName(x.t); }).join('、'));
    G.placed.forEach(function (x) { if (TL.card(x.o, x.c).once) G.hand[x.o][x.c] = 'used'; });
    // 希望+1：2人以上なら友好+1
    var hopes = G.placed.filter(function (x) { return x.o !== 'M' && x.c === 'p10'; });
    if (hopes.length >= 2) { hopes.forEach(function (x) { x.as = 'gw'; x.v = 1; }); log('希望+1が2枚以上出ているため、友好+1として扱う。'); }
    else if (hopes.length === 1) { [0, 1, 2].forEach(function (p) { G.extraHand[p].p10 = 0; }); }
    if (G.placed.some(function (x) { return x.o === 'M' && x.c === 'm12'; })) G.extraHand.M.m12 = 0;
    var pni = G.placed.filter(function (x) { return x.o !== 'M' && cardK(x) === 'noIntr'; });
    if (pni.length >= 2) {
      if (setDef().ex === 'wm' && G.ex >= 3) log('（旧き印：暗躍禁止は無効化されない）');
      else { pni.forEach(function (x) { x.nul = true; }); log('暗躍禁止が2枚以上出ているため、それらは無効化された。'); }
    }
    var cultTargets = [];
    cast().forEach(function (id) {
      if (!alive(id) || role(id) !== 'カルティスト') return;
      var a = G.ch[id].area;
      G.placed.forEach(function (x) {
        if (x.nul || cardK(x) !== 'noIntr') return;
        var tgtArea = x.t.charAt(0) === 'b' ? x.t.slice(2) : G.ch[x.t.slice(2)].area;
        if (tgtArea !== a) return;
        var hasIntr = G.placed.some(function (y) { return y.t === x.t && cardK(y) === 'intr'; });
        if (x.t.charAt(0) === 'b' || hasIntr || illusionOn(x.t)) if (cultTargets.indexOf(x.t) < 0) cultTargets.push(x.t);
      });
    });
    if (cultTargets.length) { ask({ who: 'M', kind: 'yesno', h: 'ansCult', ctx: { ts: cultTargets }, title: 'カルティスト：' + cultTargets.map(tName).join('、') + ' への暗躍禁止を無視しますか？' }); return; }
    doResolve([]);
  };
  function illusionOn(t) { return t.charAt(0) === 'b' && G.ch.illusion && alive('illusion') && G.ch.illusion.area === t.slice(2); }
  FN.ansCult = function (ctx, yes) { if (yes) log('（カルティストの能力により暗躍禁止が無視された）'); doResolve(yes ? ctx.ts : []); };
  function doResolve(cultIgnore) {
    var targets = {};
    G.placed.forEach(function (x) { (targets[x.t] = targets[x.t] || []).push(x); });
    function cardsFor(t) { var l = (targets[t] || []).slice(); if (t === 'c:illusion') l = l.concat(targets['b:' + G.ch.illusion.area] || []); return l; }
    function applyForbid(t, list) {
      var has = function (k) { return list.some(function (x) { return !x.nul && cardK(x) === k; }); };
      var isChar = t.charAt(0) === 'c', id = isChar ? t.slice(2) : null;
      list.forEach(function (x) {
        var k = cardK(x); if (x.nul) return;
        if (k === 'par' && has('noPar')) x._n = 1;
        if (k === 'gw' && has('noGw') && !(isChar && (role(id) === 'タイムトラベラー' || role(id) === 'ブレインシフター'))) x._n = 1;
        if (k === 'intr' && has('noIntr') && cultIgnore.indexOf(t) < 0) x._n = 1;
        if (k === 'mv' && (has('noMv') || (hasX('noGwMv') && has('noGw')))) x._n = 1;
      });
    }
    var all = Object.keys(targets);
    if (G.ch.illusion && alive('illusion') && all.indexOf('c:illusion') < 0 && targets['b:' + G.ch.illusion.area]) all.push('c:illusion');
    var eff = {};
    all.forEach(function (t) {
      var list = cardsFor(t).map(function (x) { return { o: x.o, c: x.c, nul: x.nul, as: x.as, v: x.v, ref: x }; });
      applyForbid(t, list);
      eff[t] = list.filter(function (x) { return !x.nul && !x._n; });
      list.forEach(function (x) { if (x._n && x.ref.t === t) x.ref.nul = true; });
    });
    // 移動
    var moves = [];
    all.forEach(function (t) {
      if (t.charAt(0) !== 'c') return;
      var id = t.slice(2); if (!alive(id)) return;
      var mv = null;
      eff[t].forEach(function (x) { var c = TL.card(x.o, x.c); if (cardK(x) === 'mv') mv = TL.MOVE_SUM(mv, c.mv); });
      if (mv) moves.push({ id: id, to: TL.moveDest(G.ch[id].area, mv) });
    });
    G._servantMoved = false;
    var servantFollow = moves.some(function (m) { return m.id !== 'servant' && servantTargets().indexOf(m.id) >= 0 && G.ch.servant && alive('servant') && G.ch[m.id].area === G.ch.servant.area; });
    moves.forEach(function (m) { if (m.id === 'servant' && servantFollow) return; doMove(m.id, m.to); });
    // カウンター
    all.forEach(function (t) {
      eff[t].forEach(function (x) {
        var c = TL.card(x.o, x.c), k = cardK(x), v = x.v != null ? x.v : c.v;
        if (t.charAt(0) === 'b') { if (k === 'intr') G.bd[t.slice(2)] += v; return; }
        var o = G.ch[t.slice(2)];
        if (k === 'par') o.par = Math.max(0, o.par + v);
        else if (k === 'gw') o.gw += v;
        else if (k === 'intr') o.intr += v;
        else if (k === 'despair') o.despair += v;
        else if (k === 'hope') o.hope += v;
      });
    });
    log('行動解決 完了。');
    G.phase = 'mmAbility';
    push('mmForced');
    push('askMMAbility');
    run();
  }

  // ================================================================ 脚本家能力フェイズ
  // 強制能力（ゴースト／チキンハート／セラピスト／ご神木）
  FN.mmForced = function () {
    var q = [];
    cast().forEach(function (id) {
      var r = role(id);
      if (r === 'ゴースト' && corpse(id)) q.push({ f: 'fGhost', a: { id: id } });
      if (alive(id) && r === 'チキンハート' && cPar(id) >= 2) q.push({ f: 'fChicken', a: { id: id } });
      if (alive(id) && r === 'セラピスト' && G.ex >= 1) q.push({ f: 'fTherapist', a: { id: id } });
    });
    if (G.ch.tree && alive('tree') && hasRefuse('tree') && totalCounters('tree') > 0) q.push({ f: 'fTree' });
    pushFront(q);
  };
  FN.fGhost = function (a) {
    var o = cast().filter(function (x) { return alive(x) && (G.ch[x].area === G.ch[a.id].area || G.ch[x].area === G.initArea[a.id]); });
    askChoice('M', 'ansGhost', 'ゴースト（強制）：[不安C]を置くキャラクター', charOpts(o));
  };
  FN.ansGhost = function (ctx, v) { G.ch[v].par++; log('脚本家の能力：' + cn(v) + ' に不安カウンター1つ。'); };
  FN.fChicken = function (a) { if (!alive(a.id)) return; askChoice('M', 'ansChicken', 'チキンハート（強制）：' + cn(a.id) + ' の移動先', boardOpts(adjBoards(G.ch[a.id].area)), { id: a.id }); };
  FN.ansChicken = function (ctx, v) { doMove(ctx.id, v, true, '脚本家の能力'); };
  FN.fTherapist = function (a) { var o = sameAreaChars(a.id).filter(function (x) { return G.ch[x].par > 0; }); if (o.length) askChoice('M', 'ansTherapist', 'セラピスト（強制）：[不安C]を1つ取り除くキャラクター', charOpts(o)); };
  FN.ansTherapist = function (ctx, v) { G.ch[v].par--; log('脚本家の能力：' + cn(v) + ' の不安カウンター1つを取り除いた。'); };
  FN.fTree = function () {
    var o = sameAreaChars('tree'), ks = KINDS.filter(function (k) { return G.ch.tree[k] > 0; });
    var opts = []; o.forEach(function (x) { ks.forEach(function (k) { opts.push({ v: x + '|' + k, l: cn(x) + '：' + KN[k] }); }); });
    askChoice('M', 'ansTree', 'ご神木（強制）：カウンターを移すキャラクター／種類', opts);
  };
  FN.ansTree = function (ctx, v) { var p = v.split('|'); G.ch.tree[p[1]]--; G.ch[p[0]][p[1]]++; log('ご神木の' + KN[p[1]] + 'カウンターが ' + cn(p[0]) + ' に移された。'); };

  function mmAbilities() {
    var res = [];
    cast().forEach(function (id) {
      if (!alive(id)) return;
      var r = role(id), nm = cn(id);
      if (hasAbil(id, 'クロマク')) res.push({ k: 'brain', src: id, l: nm + '（クロマク）：同エリアのキャラ/ボードに暗躍+1' });
      if (hasAbil(id, 'ミスリーダー')) res.push({ k: 'ct', src: id, l: nm + '（ミスリーダー）：同エリアのキャラに不安+1' });
      if (hasAbil(id, 'ディープワン')) res.push({ k: 'deep', src: id, l: nm + '（ディープワン）：同エリアのキャラ/ボードに暗躍+1' });
      if (r === 'パラノイア') res.push({ k: 'para', src: id, l: nm + '（パラノイア）：自身に暗躍か不安+1', kinds: ['intr', 'par'] });
      if (r === 'マジシャン') res.push({ k: 'magic', src: id, l: nm + '（マジシャン）：同エリアの不安1以上のキャラを隣のボードへ（全マジシャンで1ループ1回）', once: 1, key: 'magic' });
      if (r === 'ナーサリーライム') res.push({ k: 'nursery', src: id, l: nm + '（ナーサリーライム）：同エリアのキャラに不安か友好+1（1ループ1回）', once: 1, kinds: ['par', 'gw'] });
      if (r === 'カタリベ' && G.ex >= 1) res.push({ k: 'katari', src: id, l: nm + '（カタリベ）：同エリアの他キャラ2人の間でカウンター1つ移動' });
      if (r === 'ゴシップ') res.push({ k: 'gossip', src: id, l: nm + '（ゴシップ）：同エリアのキャラに友好+1' });
      if (id === 'doctor' && hasRefuse(id) && cGw(id) >= 2) res.push({ k: 'doctor', src: id, l: '医者（友好無視・友好2以上）：同エリアの他キャラに不安±1', vs: [1, -1] });
      if (id === 'higher' && hasRefuse(id) && cGw(id) >= 1) res.push({ k: 'higher', src: id, l: '上位存在（友好無視・友好1以上）：同エリアのキャラに希望か絶望+1（1ループ1回）', once: 1, kinds: ['hope', 'despair'], key: 'higher' });
      // 傀儡友好無視：友好能力を脚本家が使う
      if (refuse(id).puppet) TL.CHAR[id].gw.forEach(function (g, i) {
        if (gwAvail(id) < g.n) return;
        res.push({ k: 'puppet', src: id, i: i, l: nm + '（傀儡）：友好' + g.n + '能力を使う', once: g.once, key: 'gw:' + id + '#' + i });
      });
    });
    if (hasX('rumor')) res.push({ k: 'rumor', src: '', l: '不穏な噂：任意のボードに暗躍+1（1ループ1回）', once: 1 });
    if (hasX('factorX')) res.push({ k: 'factorX', src: '', l: '不定因子χ怪：ファクターのいるボードに暗躍+1（1ループ1回）', once: 1 });
    if (hasX('monster') && (G.monsterN || 0) < 2) res.push({ k: 'monster', src: '', l: '怪物の暗躍：友好無視を持つキャラのいるボードに暗躍+1（1日1回・1ループ2回）' });
    return res.filter(function (a) {
      var key = a.key || (a.k + a.src);
      if (a.k === 'puppet') { if (G.mmUsedDay[key] || G.gwUsedDay[key.slice(3)]) return false; if (a.once && (G.gwUsedLoop[key.slice(3)])) return false; }
      return !(a.once ? G.mmUsedLoop[key] : G.mmUsedDay[key]);
    }).map(function (a) { a.targets = mmTargets(a); return a; }).filter(function (a) { return a.targets === null || a.targets.length; });
  }
  function mmTargets(a) {
    var src = a.src, areas = src ? [G.ch[src].area] : [];
    var bs = scast('boss'); if (src === 'boss' && bs && bs.turf) areas.push(bs.turf);
    var chars = cast().filter(function (id) { return alive(id) && areas.indexOf(G.ch[id].area) >= 0; });
    var C = function (l) { return l.map(function (id) { return 'c:' + id; }); };
    switch (a.k) {
      case 'brain': case 'deep': return C(chars).concat(areas.map(function (b) { return 'b:' + b; }));
      case 'ct': case 'gossip': case 'nursery': return C(chars);
      case 'doctor': return C(chars.filter(function (id) { return id !== src; }));
      case 'higher': return C(chars);
      case 'para': return ['c:' + src];
      case 'magic': return C(chars.filter(function (id) { return cPar(id) >= 1; }));
      case 'katari': return chars.filter(function (id) { return id !== src; }).length >= 2 ? C(chars.filter(function (id) { return id !== src && totalCounters(id) > 0; })) : [];
      case 'rumor': return TL.BOARDS.map(function (b) { return 'b:' + b.id; });
      case 'factorX': return cast().filter(function (id) { return alive(id) && role(id) === 'ファクター'; }).map(function (id) { return 'b:' + G.ch[id].area; });
      case 'monster': var bb = []; cast().forEach(function (id) { if (alive(id) && hasRefuse(id) && bb.indexOf('b:' + G.ch[id].area) < 0) bb.push('b:' + G.ch[id].area); }); return bb;
      case 'puppet': var g = TL.CHAR[src].gw[a.i]; return gwTargets(src, g);
    }
    return [];
  }
  // 能力が追加で必要とする選択（UI 用）
  function abilityNeeds(a) {
    var n = {};
    if (a.kinds) n.kind = a.kinds;
    if (a.vs) n.v = a.vs;
    if (a.k === 'magic') n.b = 'adj';
    if (a.k === 'katari') { n.t2 = 'sameOther'; n.kind = 'fromT'; }
    if (a.k === 'puppet') { var g = TL.CHAR[a.src].gw[a.i]; return gwNeeds(a.src, g); }
    return n;
  }
  FN.askMMAbility = function () { ask({ who: 'M', kind: 'mmAbility', title: '脚本家能力フェイズ' }); };
  function useMM(a) {
    if (!G.prompt || G.prompt.kind !== 'mmAbility') return '現在不是脚本家能力フェイズ';
    if (a.end) { G.prompt = null; G.phase = 'pAbility'; push('pAbilityStart'); run(); return null; }
    var av = mmAbilities().filter(function (x) { return x.k === a.k && x.src === (a.src || '') && (x.i == null || x.i === a.i); })[0];
    if (!av) return '此能力無法使用';
    if (av.targets && av.targets.indexOf(a.tg) < 0) return '無效的對象';
    var key = av.key || (av.k + av.src);
    var tid = a.tg ? a.tg.slice(2) : null, isB = a.tg && a.tg.charAt(0) === 'b';
    if (av.k === 'puppet') { var e0 = checkGwParams(av.src, TL.CHAR[av.src].gw[av.i], a); if (e0) return e0; }
    if ((av.k === 'para' || av.k === 'nursery' || av.k === 'higher') && (av.kinds || []).indexOf(a.kind) < 0) return '請選擇カウンター種類';
    if (av.k === 'magic' && adjBoards(G.ch[tid].area).indexOf(a.b) < 0) return '請選擇相鄰的ボード';
    if (av.k === 'katari') { var tt2 = a.tg2 ? a.tg2.slice(2) : null; if (!tt2 || tt2 === tid || tt2 === av.src || !alive(tt2) || G.ch[tt2].area !== G.ch[av.src].area) return '請選擇移動目標'; if (!(G.ch[tid][a.kind] > 0)) return '該角色沒有此種カウンター'; }
    G.prompt = null;
    switch (av.k) {
      case 'brain': case 'rumor': case 'deep': case 'factorX': case 'monster':
        if (isB) G.bd[tid]++; else G.ch[tid].intr++; log('脚本家の能力：' + tName(a.tg) + ' に暗躍カウンター1つ。');
        if (av.k === 'monster') G.monsterN = (G.monsterN || 0) + 1;
        break;
      case 'ct': G.ch[tid].par++; log('脚本家の能力：' + tName(a.tg) + ' に不安カウンター1つ。'); break;
      case 'gossip': G.ch[tid].gw++; log('脚本家の能力：' + tName(a.tg) + ' に友好カウンター1つ。'); break;
      case 'para': case 'nursery': case 'higher':
        if ((av.kinds || []).indexOf(a.kind) < 0) return '請選擇カウンター種類';
        G.ch[tid][a.kind]++; log('脚本家の能力：' + tName(a.tg) + ' に' + KN[a.kind] + 'カウンター1つ。'); break;
      case 'doctor': G.ch[tid].par = Math.max(0, G.ch[tid].par + (a.v < 0 ? -1 : 1)); log('脚本家が医者の能力を使用：' + tName(a.tg) + ' の不安' + (a.v < 0 ? '-1' : '+1')); break;
      case 'magic':
        if (adjBoards(G.ch[tid].area).indexOf(a.b) < 0) return '請選擇相鄰的ボード';
        doMove(tid, a.b, true, '脚本家の能力'); break;
      case 'katari':
        var t2 = a.tg2 ? a.tg2.slice(2) : null;
        if (!t2 || t2 === tid || t2 === av.src || !alive(t2) || G.ch[t2].area !== G.ch[av.src].area) return '請選擇移動目標';
        if (!(G.ch[tid][a.kind] > 0)) return '該角色沒有此種カウンター';
        G.ch[tid][a.kind]--; G.ch[t2][a.kind]++; log('脚本家の能力：' + cn(tid) + ' の' + KN[a.kind] + 'カウンターを ' + cn(t2) + ' に移動。'); break;
      case 'puppet':
        var g = TL.CHAR[av.src].gw[av.i];
        var err = checkGwParams(av.src, g, a); if (err) return err;
        log('脚本家が ' + cn(av.src) + ' の友好能力（友好' + g.n + '）を使用' + (a.tg ? '：→ ' + anyName(a.tg) : ''));
        G.gwUsedDay[av.src + '#' + av.i] = 1; if (g.once) G.gwUsedLoop[av.src + '#' + av.i] = 1;
        applyGw({ ch: av.src, i: av.i, t: a.tg || null, t2: a.tg2 || null, b: a.b || null, v: a.v || 0, kind: a.kind || null, by: 'M' });
        if (g.once && setDef().world) worldMove('1ループ1回制限の友好能力');
        break;
    }
    if (av.once) G.mmUsedLoop[key] = 1; else G.mmUsedDay[key] = 1;
    run();
    if (!G.prompt && !G.over && !G.lost && G.phase === 'mmAbility') FN.askMMAbility();
    G.seq++;
    return null;
  }

  // ================================================================ 主人公能力フェイズ
  FN.pAbilityStart = function () {
    G.phase = 'pAbility';
    checkTraitorB();
    if (!G.over) FN.askPAbility();
  };
  FN.askPAbility = function () { ask({ who: 'P' + G.leader, kind: 'pAbility', title: '主人公能力フェイズ（リーダー：主人公' + TL.PROT[G.leader] + '）' }); };
  function gwAbilities() {
    var res = [];
    cast().forEach(function (id) {
      if (!alive(id)) return;
      TL.CHAR[id].gw.forEach(function (g, i) {
        var key = id + '#' + i, why = '';
        if (gwAvail(id) < g.n) why = (isBack() ? '不安' : '友好') + '不足';
        else if (G.gwUsedDay[key]) why = '本日使用済';
        else if (g.once && G.gwUsedLoop[key]) why = '本ループ使用済';
        else why = gwCond(id, g);
        var tg = why ? [] : gwTargets(id, g);
        if (!why && tg !== null && !tg.length) why = '対象なし';
        res.push({ ch: id, i: i, n: g.n, once: g.once, text: g.text, fx: g.fx, ok: !why, why: why, targets: tg, needs: why ? {} : gwNeeds(id, g) });
      });
    });
    if (G.ch.tree && alive('tree') && totalCounters('tree') > 0 && !G.gwUsedDay['tree#t']) {
      var tg = sameAreaChars('tree').map(function (o) { return 'c:' + o; });
      res.push({ ch: 'tree', i: -1, n: 0, text: 'ご神木の特性：このキャラクターの上のカウンター1つを同一エリアの他のキャラクター1人に移す。', fx: 'treeMove', ok: tg.length > 0, why: tg.length ? '' : '対象なし', targets: tg, needs: { kind: KINDS.filter(function (k) { return G.ch.tree[k] > 0; }) } });
    }
    return res;
  }
  function gwCond(id, g) {
    switch (g.fx) {
      case 'richGw': return ['school', 'city'].indexOf(G.ch[id].area) < 0 ? '学校か都市にいない' : '';
      case 'mikoIntr': return G.ch[id].area !== 'shrine' ? '神社にいない' : '';
      case 'mysteryRole': case 'copyRole': return G.loop < 2 ? '第2ループ以降' : '';
    }
    return '';
  }
  function gwTargets(id, g) {
    var a = G.ch[id].area;
    var same = cast().filter(function (o) { return alive(o) && G.ch[o].area === a; });
    var others = same.filter(function (o) { return o !== id; });
    var C = function (l) { return l.map(function (o) { return 'c:' + o; }); };
    var crit = function (o) { return cPar(o) >= TL.CHAR[o].lim; };
    switch (g.fx) {
      case 'parMinusStudent': return C(others.filter(function (o) { return hasTag(o, '学生'); }));
      case 'richGw': case 'roleSameArea': case 'guard': case 'parPlus2': case 'hopeDespair': case 'illMove': case 'ptRole': return C(same);
      case 'doctorPar': case 'kill': case 'parMinus': case 'gwPlus': return C(others);
      case 'revive': return C(cast().filter(function (o) { return corpse(o) && G.ch[o].area === a; }));
      case 'intrMinus': case 'intrPlus': return C(same).concat(['b:' + a]);
      case 'parPlusAny': return C(cast().filter(function (o) { return o !== id && alive(o); }));
      case 'roleTurf': var tf = (scast('boss') || {}).turf; return C(cast().filter(function (o) { return o !== id && alive(o) && G.ch[o].area === tf; }));
      case 'nursePar': return C(others.filter(crit));
      case 'culpritOccurred': return G.incLog.filter(function (x) { return x.loop === G.loop; }).map(function (x) { return 'i:' + x.idx; }).filter(function (v, i, s) { return s.indexOf(v) === i; });
      case 'culpritAny': return G.scen.inc.map(function (x, i) { return 'i:' + i; });
      case 'informer': return setDef().X.map(function (x) { return 'x:' + x.name; });
      case 'repCard': return TL.P_CARDS.filter(function (c) { return c.once && G.hand[G.leader][c.id] === 'used'; }).map(function (c) { return 'k:' + c.id; });
      case 'moveCounter': return others.length >= 2 ? C(others.filter(function (o) { return totalCounters(o) > 0; })) : [];
      case 'roleCorpse': return C(cast().filter(corpse));
      case 'aiIncident': return G.scen.inc.map(function (x, i) { return 'i:' + i; });
      case 'teacherPar': return C(same.filter(function (o) { return hasTag(o, '学生'); }));
      case 'roleStudent': return C(same.filter(function (o) { return hasTag(o, '学生'); }));
      case 'intrToGw': return C(others.filter(function (o) { return G.ch[o].intr > 0; }));
      case 'gwToCritical': return C(cast().filter(function (o) { return o !== id && alive(o) && crit(o); }));
      case 'roleCritical': return C(others.filter(crit));
      case 'girlMove': return null;
      case 'sisterUse':
        var r = []; others.forEach(function (o) { if (!hasTag(o, '大人')) return; TL.CHAR[o].gw.forEach(function (gg, ii) { var k = o + '#' + ii; if (G.gwUsedDay[k] || (gg.once && G.gwUsedLoop[k]) || gg.fx === 'sisterUse') return; r.push('g:' + o + '#' + ii); }); }); return r;
      case 'servantAdd': return C(cast().filter(function (o) { return o !== id && alive(o); }));
      default: return null;
    }
  }
  function gwNeeds(id, g) {
    switch (g.fx) {
      case 'doctorPar': case 'teacherPar': return { v: [-1, 1] };
      case 'illMove': return { b: 'all' };
      case 'girlMove': return { b: 'adjSelf' };
      case 'hopeDespair': return { kind: ['hope', 'despair'] };
      case 'moveCounter': return { t2: 'sameOther', kind: 'fromT' };
    }
    return {};
  }
  function checkGwParams(id, g, a) {
    var tg = gwTargets(id, g);
    if (tg && tg.indexOf(a.tg) < 0) return '請選擇有效對象';
    var nd = gwNeeds(id, g);
    if (nd.v && nd.v.indexOf(a.v) < 0) return '請選擇 +1 或 -1';
    if (nd.b === 'all' && !TL.BOARD[a.b]) return '請選擇移動目的地';
    if (nd.b === 'adjSelf' && adjBoards(G.ch[id].area).indexOf(a.b) < 0) return '請選擇相鄰的ボード';
    if (nd.kind && nd.kind !== 'fromT' && nd.kind.indexOf(a.kind) < 0) return '請選擇カウンター種類';
    if (nd.t2) { var t2 = a.tg2 ? a.tg2.slice(2) : null; if (!t2 || 'c:' + t2 === a.tg || t2 === id || !alive(t2) || G.ch[t2].area !== G.ch[id].area) return '請選擇第二個對象'; if (!(G.ch[a.tg.slice(2)][a.kind] > 0)) return '該角色沒有此種カウンター'; }
    return null;
  }
  function useGw(a) {
    if (!G.prompt || G.prompt.kind !== 'pAbility') return '現在不是主人公能力フェイズ';
    if (a.end) { G.prompt = null; checkTraitorB(); if (!G.over) push('incidents'); run(); return null; }
    var ab = gwAbilities().filter(function (x) { return x.ch === a.ch && x.i === a.i; })[0];
    if (!ab || !ab.ok) return '此能力無法使用' + (ab ? '（' + ab.why + '）' : '');
    if (ab.fx === 'treeMove') {
      if (ab.targets.indexOf(a.tg) < 0) return '請選擇有效對象';
      if (!(G.ch.tree[a.kind] > 0)) return '請選擇カウンター種類';
      G.gwUsedDay['tree#t'] = 1; G.ch.tree[a.kind]--; G.ch[a.tg.slice(2)][a.kind]++;
      log('ご神木の' + KN[a.kind] + 'カウンターを ' + cn(a.tg.slice(2)) + ' に移した。'); G.seq++; return null;
    }
    var g = TL.CHAR[a.ch].gw[a.i];
    var err = checkGwParams(a.ch, g, a); if (err) return err;
    var key = a.ch + '#' + a.i;
    G.gwUsedDay[key] = 1; if (g.once) G.gwUsedLoop[key] = 1;
    if (!G.friendTok[a.ch]) G.friendTok[a.ch] = 1;
    log('友好能力宣言：' + cn(a.ch) + '（友好' + g.n + '）' + (a.tg ? '→ ' + anyName(a.tg) : ''));
    var rf = refuse(a.ch);
    var ctx = { ch: a.ch, i: a.i, t: a.tg || null, t2: a.tg2 || null, b: a.b || null, v: a.v || 0, kind: a.kind || null };
    if ((rf.gw || rf.abs) && !g.noRefuse) {
      if (rf.abs) { refused(ctx); G.seq++; return null; }
      G.prompt = null;
      ask({ who: 'M', kind: 'yesno', h: 'ansRefuse', ctx: ctx, title: '友好無視：' + cn(a.ch) + ' の能力（' + g.text.slice(0, 30) + '…）を拒否しますか？' });
      G.seq++; return null;
    }
    G.prompt = null;
    resolvedGw(ctx);
    G.seq++; return null;
  }
  function refused(ctx) {
    var g = TL.CHAR[ctx.ch].gw[ctx.i];
    log('→ 能力は拒否された。');
    if (setDef().ex === 'wm') exAdd(1, '友好能力の拒否');
    if (g.once && setDef().hopeSys) { delete G.gwUsedLoop[ctx.ch + '#' + ctx.i]; }
  }
  function resolvedGw(ctx) {
    var g = TL.CHAR[ctx.ch].gw[ctx.i];
    applyGw(ctx);
    afterGw(ctx);
    if (g.once && setDef().world) worldMove('1ループ1回制限の友好能力');
  }
  // 友好能力解決後の役職能力
  function afterGw(ctx) {
    var id = ctx.ch, r = role(id);
    if (r === 'ウィザード') { reveal(id, 'ウィザードの能力'); if (setDef().ex) ask({ who: 'P' + G.leader, kind: 'yesno', h: 'ansWizardEx', title: 'ウィザード：Exゲージを1増加させますか？' }); }
    if (r === 'インフルエンサー' && !G.gwUsedLoop['infl:' + id]) { G.gwUsedLoop['infl:' + id] = 1; cast().forEach(function (o) { if (o !== id && alive(o) && G.initArea[o] === G.initArea[id]) { G.ch[o].gw++; G.ch[o].par++; } }); log('インフルエンサー：同じ初期エリアの他の全員に友好・不安カウンター1つずつ。'); }
    if (r === 'シークレット') revealSecret(id, 'シークレットの能力');
    if (r === 'マリオネット' && alive(id) && kindsOn(id) >= 2) { kill(id, 'マリオネット'); worldMove('マリオネット'); }
    if (r === 'ナーサリーライム' && ctx.t && ctx.t.charAt(0) === 'c') kill(ctx.t.slice(2), 'ナーサリーライム');
    if (r === 'アリス' && G.ex >= 1 && !G.gwUsedLoop['alice:' + id]) { G.gwUsedLoop['alice:' + id] = 1; sameAreaChars(id).forEach(function (o) { G.ch[o].hope++; }); log('アリス：同一エリアの他の全員に希望カウンター1つ。'); }
  }
  FN.ansWizardEx = function (ctx, yes) { if (yes) exAdd(1, 'ウィザード'); if (!G.lost && !G.over) FN.askPAbility(); };
  FN.ansRefuse = function (ctx, yes) {
    if (yes) refused(ctx); else resolvedGw(ctx);
    if (!G.prompt && !G.lost && !G.over) FN.askPAbility();
  };
  function anyName(t) {
    var k = t.charAt(0), v = t.slice(2);
    if (k === 'c' || k === 'b') return tName(t);
    if (k === 'i') return '第' + G.scen.inc[+v].day + '日の事件「' + pubIncName(G.scen.inc[+v]) + '」';
    if (k === 'x') return 'ルールX「' + v + '」';
    if (k === 'k') return TL.card(0, v).name;
    if (k === 'g') { var p = v.split('#'); return cn(p[0]) + 'の友好' + TL.CHAR[p[0]].gw[+p[1]].n + '能力'; }
    return t;
  }
  function pubIncName(inc) { return inc.pub || inc.name; }
  function applyGw(x) {
    var g = TL.CHAR[x.ch].gw[x.i], tid = x.t ? x.t.slice(2) : null, tk = x.t ? x.t.charAt(0) : '';
    var by = x.by || 'P';
    switch (g.fx) {
      case 'parMinusStudent': case 'parMinus': case 'nursePar': G.ch[tid].par = Math.max(0, G.ch[tid].par - 1); log(cn(tid) + ' の不安-1'); break;
      case 'richGw': case 'gwPlus': case 'gwToCritical': G.ch[tid].gw++; log(cn(tid) + ' の友好+1'); break;
      case 'mikoIntr': G.bd.shrine = Math.max(0, G.bd.shrine - 1); log('神社の暗躍-1'); break;
      case 'roleSameArea': case 'roleTurf': case 'roleCorpse': case 'roleStudent': case 'roleCritical': reveal(tid, cn(x.ch) + 'の能力'); break;
      case 'roleSelf': case 'mysteryRole': reveal(x.ch, cn(x.ch) + 'の能力'); break;
      case 'culpritOccurred': case 'culpritAny':
        var inc = G.scen.inc[+tid];
        if (inc.culprit.charAt(1) === ':') { G.known.push({ k: 'culprit', idx: +tid, ch: inc.culprit, loop: G.loop }); log('🔍 第' + inc.day + '日の事件「' + pubIncName(inc) + '」の犯人は ' + bn(inc.culprit.slice(2)) + 'の群像'); break; }
        G.known.push({ k: 'culprit', idx: +tid, ch: inc.culprit, loop: G.loop });
        log('🔍 第' + inc.day + '日の事件「' + pubIncName(inc) + '」の犯人は ' + cn(inc.culprit)); break;
      case 'guard': G.ch[tid].guard++; log(cn(tid) + ' に護衛カウンター1つ'); break;
      case 'informer':
        var used = G.scen.X.filter(function (n) { return n !== tid; });
        if (!used.length) { log('情報屋：公開できるルールXがない。'); break; }
        if (used.length === 1) { revealX(used[0]); break; }
        askChoice('M', 'ansInformer', '情報屋：公開するルールXを選ぶ', used.map(function (n) { return { v: n, l: n }; }));
        break;
      case 'doctorPar': case 'teacherPar': G.ch[tid].par = Math.max(0, G.ch[tid].par + x.v); log(cn(tid) + ' の不安' + (x.v > 0 ? '+1' : '-1')); break;
      case 'freePatient': G.patientFree = true; log('このループ中、入院患者は禁止エリアを失う。'); break;
      case 'repCard': G.hand[G.leader][tid] = 'ok'; log('リーダーの「' + TL.card(0, tid).name + '」が手札に戻った。'); break;
      case 'kill': kill(tid, cn(x.ch) + 'の能力'); break;
      case 'revive': revive(tid); if (setDef().hsa) {} break;
      case 'intrMinus': if (tk === 'b') G.bd[tid] = Math.max(0, G.bd[tid] - 1); else G.ch[tid].intr = Math.max(0, G.ch[tid].intr - 1); log(tName(x.t) + ' の暗躍-1'); break;
      case 'parPlusAny': G.ch[tid].par++; log(cn(tid) + ' の不安+1'); break;
      case 'intrPlus': if (tk === 'b') G.bd[tid]++; else G.ch[tid].intr++; log(tName(x.t) + ' の暗躍+1'); break;
      case 'henchStop': G.henchStop = true; log('このループ中、手先は自身が犯人の事件を発生させない。'); break;
      case 'sciClear':
        var s = G.ch[x.ch]; s.par = s.gw = s.intr = 0; log('学者のカウンターをすべて取り除いた。');
        if (setDef().ex) askChoice(by === 'M' ? 'M' : 'P' + G.leader, 'ansSciEx', '学者：Exゲージを増減させる', [{ v: 1, l: '+1' }, { v: -1, l: '−1' }]);
        break;
      case 'illMove': doMove(tid, x.b, true, cn(x.ch) + 'の能力'); break;
      case 'illRemove': G.ch[x.ch].removed = true; G.ch[x.ch].curse = false; log('幻想がボードから取り除かれた。'); break;
      case 'moveCounter': var t2 = x.t2.slice(2); G.ch[tid][x.kind]--; G.ch[t2][x.kind]++; log(cn(tid) + ' の' + KN[x.kind] + 'カウンターを ' + cn(t2) + ' に移動。'); break;
      case 'aiIncident':
        var ii = G.scen.inc[+tid], nm = pubIncName(ii);
        if (setDef().incidents.indexOf(nm) < 0 && !TL.INCIDENTS[nm]) { log('A.I.：その事件は効果がない。'); break; }
        log('A.I.が事件「' + nm + '」の効果を解決する（リーダーが決定）。');
        G.twinCulprit = null;
        incEffect(nm, 'ai', 'P' + G.leader, null);
        break;
      case 'intrToGw': G.ch[tid].intr--; G.ch[tid].gw++; log(cn(tid) + ' の暗躍カウンター1つが友好カウンターに置き換えられた。'); break;
      case 'parPlus2': G.ch[tid].par += 2; log(cn(tid) + ' に不安カウンター2つ。'); break;
      case 'protImmortal': G.protImmortal = true; log('このループ中、主人公は死亡しない。'); break;
      case 'girlFree': G.girlFree = true; log('このループ中、女の子は禁止エリアを失う。'); break;
      case 'girlMove': doMove(x.ch, x.b, true, '女の子の能力'); break;
      case 'copyRole':
        var mine = baseRole(x.ch), same = cast().filter(function (o) { return o !== x.ch && baseRole(o) === mine; });
        log('🔍 コピーキャットと同じ役職のキャラクター：' + (same.length ? same.map(cn).join('、') : 'なし'));
        G.known.push({ k: 'same', ch: x.ch, list: same, loop: G.loop }); break;
      case 'sisterUse':
        var p = tid.split('#'), sid = p[0], si = +p[1], sg = TL.CHAR[sid].gw[si];
        G.gwUsedDay[sid + '#' + si] = 1; if (sg.once) G.gwUsedLoop[sid + '#' + si] = 1;
        log('妹が ' + cn(sid) + ' の友好' + sg.n + '能力を使う。');
        pushFront([{ f: 'sisterParams', a: { sid: sid, si: si } }]);
        break;
      case 'ptRole': reveal(x.ch, 'アルバイト？の能力'); G.ch[tid].gw += 2; log(cn(tid) + ' に友好カウンター2つ。'); break;
      case 'servantAdd': G.servantExtra.push(tid); log('このループ中、' + cn(tid) + ' も従者の特性の対象になる。'); break;
      case 'hopeDespair': G.ch[tid][x.kind]++; log(cn(tid) + ' に' + KN[x.kind] + 'カウンター1つ。'); break;
    }
  }
  FN.ansSciEx = function (ctx, v) { exAdd(+v, '学者'); if (G.phase === 'pAbility' && !G.prompt && !G.lost) FN.askPAbility(); };
  // 妹：借用能力のパラメータを順に尋ねる
  FN.sisterParams = function (a) {
    var g = TL.CHAR[a.sid].gw[a.si], tg = gwTargets(a.sid, g), nd = gwNeeds(a.sid, g);
    a.ctx = a.ctx || { ch: a.sid, i: a.si };
    if (tg && a.ctx.t == null) { if (!tg.length) { log('対象がない。'); return; } askChoice('P' + G.leader, 'ansSister', '妹：' + cn(a.sid) + 'の能力の対象', tg.map(function (t) { return { v: t, l: anyName(t) }; }), { a: a, f: 't' }); return; }
    if (nd.v && a.ctx.v == null) { askChoice('P' + G.leader, 'ansSister', '妹：+1 か −1', [{ v: -1, l: '−1' }, { v: 1, l: '+1' }], { a: a, f: 'v' }); return; }
    if (nd.b && a.ctx.b == null) { askChoice('P' + G.leader, 'ansSister', '妹：移動先', boardOpts(nd.b === 'adjSelf' ? adjBoards(G.ch[a.sid].area) : null), { a: a, f: 'b' }); return; }
    if (nd.t2 && a.ctx.t2 == null) { var o = sameAreaChars(a.sid).filter(function (x) { return 'c:' + x !== a.ctx.t; }); askChoice('P' + G.leader, 'ansSister', '妹：移動先のキャラクター', o.map(function (x) { return { v: 'c:' + x, l: cn(x) }; }), { a: a, f: 't2' }); return; }
    if (nd.kind && a.ctx.kind == null) { var ks = nd.kind === 'fromT' ? KINDS.filter(function (k) { return G.ch[a.ctx.t.slice(2)][k] > 0; }) : nd.kind; askChoice('P' + G.leader, 'ansSister', '妹：カウンターの種類', ks.map(function (k) { return { v: k, l: KN[k] }; }), { a: a, f: 'kind' }); return; }
    applyGw(a.ctx); afterGw(a.ctx);
    if (g.once && setDef().world) worldMove('1ループ1回制限の友好能力');
    if (!G.prompt && !G.lost && !G.over) FN.askPAbility();
  };
  FN.ansSister = function (ctx, v) { ctx.a.ctx[ctx.f] = v; FN.sisterParams(ctx.a); };
  FN.ansInformer = function (ctx, v) { revealX(v); if (!G.lost && G.phase === 'pAbility') FN.askPAbility(); };
  function revealX(n) { if (G.known.some(function (k) { return k.k === 'ruleX' && k.name === n; })) return; G.known.push({ k: 'ruleX', name: n, loop: G.loop }); log('🔍 ルールX「' + n + '」が使われている。'); }

  // ================================================================ 事件フェイズ
  FN.incidents = function () {
    G.phase = 'incident';
    G.incToday = 0;
    var q = [];
    G.scen.inc.forEach(function (inc, idx) { if (inc.day === G.day) q.push({ f: 'incident', a: { idx: idx } }); });
    q.push({ f: 'incidentsEnd' });
    q.push({ f: 'turnEnd' });
    pushFront(q);
  };
  function culpritOf(inc) {
    var c = inc.culprit;
    if (c === 'parttime' && G.ch.parttime2 && !G.ch.parttime2.removed) return 'parttime2';
    return c;
  }
  function incOccurs(inc) {
    var P = TL.INC_PROP[inc.name] || {};
    var c = culpritOf(inc);
    if (c.charAt(1) === ':') { // 群像事件
      var b = c.slice(2), need = P.group || 0;
      return corpsesIn(b) >= need;
    }
    if (!alive(c)) return false;
    if (c === 'henchman' && G.henchStop) return false;
    // プロフェシー：同一エリアの他キャラが犯人の事件は発生しない
    if (cast().some(function (o) { return o !== c && alive(o) && role(o) === 'プロフェシー' && G.ch[o].area === G.ch[c].area; })) return false;
    if (role(c) === 'ゼッタイシャ') return true;
    if (P.always) return true;
    if (cast().some(function (o) { return alive(o) && role(o) === 'ウォッチャー' && G.ch[o].area === G.ch[c].area; }) && G.ch[c].despair >= 1) return true;
    if (G.ex === 0 && setDef().ex && cast().some(function (o) { return alive(o) && role(o) === 'メイタンテイ' && G.ch[o].area === G.ch[c].area; })) return true;
    var lim = TL.CHAR[c].lim + (P.lim || 0);
    if (hasX('prophecyX') && role(c) === 'パーソン' && cast().some(function (o) { return alive(o) && role(o) === 'プロフェシー'; })) lim -= 1;
    var cnt;
    if (P.judge === 'intr') cnt = cIntr(c);
    else if (P.judge === 'gw') cnt = cGw(c);
    else cnt = isBack() ? cGw(c) : cPar(c);
    if (c === 'ai') cnt = G.ch.ai.par + G.ch.ai.gw + G.ch.ai.intr + G.ch.ai.hope + G.ch.ai.despair;
    if ((hasY('strych') && (inc.name === '連続殺人' || inc.name === '自殺')) || role(c) === 'ヒトハシラ') cnt = cPar(c) + cIntr(c);
    return cnt >= lim;
  }
  FN.incident = function (a) {
    var inc = G.scen.inc[a.idx], c = culpritOf(inc), P = TL.INC_PROP[inc.name] || {};
    if (!incOccurs(inc)) { log('（第' + G.day + '日：事件「' + pubIncName(inc) + '」は発生しなかった）'); return; }
    G.incLog.push({ loop: G.loop, day: G.day, idx: a.idx, name: pubIncName(inc) });
    G.incToday++;
    log('⚠ 事件発生：「' + pubIncName(inc) + '」');
    var first = !G.firstOcc[inc.name]; G.firstOcc[inc.name] = (G.firstOcc[inc.name] || 0) + 1;
    if (setDef().ex === 'mc') exAdd(P.ex != null ? P.ex : 1, '事件の発生');
    if (G.hound) G.houndFire = true;
    if (inc.name === '遺言') G.willOcc = true;
    if (inc.name === '実行者') G.execOcc = true;
    if (inc.name === '忘れ物') G.lostOcc = true;
    var isGroup = c.charAt(1) === ':';
    if (!isGroup && c === 'blackcat') { log('（黒猫が犯人のため、何も起きない）'); return; }
    G.twinCulprit = (!isGroup && role(c) === 'ツイン') ? c : null;
    var times = (!isGroup && c === 'guru') ? 2 : 1;
    var q = [];
    for (var i = 0; i < times; i++) q.push({ f: 'incEff', a: { name: inc.name, c: isGroup ? null : c, b: isGroup ? c.slice(2) : null, first: first } });
    if (!isGroup && role(c) === 'フール') q.push({ f: 'foolAfter', a: { c: c } });
    q.push({ f: 'incClear' });
    pushFront(q);
  };
  FN.incClear = function () { G.twinCulprit = null; };
  FN.foolAfter = function (a) { G.ch[a.c].par = 0; G.ch[a.c].despair = 0; log('フール：' + cn(a.c) + ' の不安カウンターをすべて取り除いた。'); };
  FN.incEff = function (a) { incEffect(a.name, a.c, 'M', a.b, a.first); };
  FN.incidentsEnd = function () {
    if (G.houndFire && G.hound) { G.houndFire = false; protDie('猟犬の嗅覚'); return; }
    G.houndFire = false;
    if (G.silver) { G.silver = false; log('銀の銃弾：ループを終了させる。'); G.queue = [{ f: 'loopEnd' }]; }
  };
  // 事件効果。c=犯人（'ai' 可）、who=決定者、gb=群像のボード
  function incEffect(name, c, who, gb, first) {
    var ca = gb || (c ? (c === 'ai' ? G.ch.ai.area : areaOf(c)) : null);
    if (c === 'ai') c = 'ai';
    var all = cast().filter(alive);
    var ctx = { c: c, who: who, ca: ca };
    var sameOthers = all.filter(function (o) { return o !== c && G.ch[o].area === ca; });
    switch (name) {
      case '殺人事件': case '連続殺人': case '衝動殺人':
        askChoice(who, 'incKill', name + '：死亡させるキャラクター', charOpts(sameOthers), ctx); break;
      case '狂気殺人':
        askChoice(who, 'incKill', name + '：死亡させるキャラクター', charOpts(all.filter(function (o) { return G.ch[o].area === ca; })), ctx); break;
      case '冒涜殺人':
        askChoice(who, 'incBlas', '冒涜殺人：死亡させるキャラクター、または暗躍を置く', [{ v: '#board', l: bn(ca) + ' に暗躍+1' }].concat(charOpts(sameOthers)), ctx); break;
      case '不安拡大': askChoice(who, 'incSpreadA', '不安拡大：不安+2 を置くキャラクター', charOpts(all), ctx); break;
      case '邪気の汚染': G.bd.shrine += 2; log('神社に暗躍カウンター2つ。'); break;
      case '自殺': if (c && c !== 'ai') kill(c, '自殺'); break;
      case '遺言': if (c && c !== 'ai') kill(c, '遺言'); G.willHope = true; log('次のループ開始時に主人公は「希望＋1」を得る。'); break;
      case '病院の事件': boardKill('hospital', '病院の事件', true); break;
      case 'テロリズム': boardKill('city', 'テロリズム', true); break;
      case '大暴動': if (bdIntr('school') >= 1) charsIn('school').forEach(function (o) { kill(o, '大暴動'); }); if (bdIntr('city') >= 1) charsIn('city').forEach(function (o) { kill(o, '大暴動'); }); break;
      case '遠隔殺人': askChoice(who, 'incKill', '遠隔殺人：死亡させるキャラクター', charOpts(all.filter(function (o) { return cIntr(o) >= 2; })), ctx); break;
      case '行方不明': askChoice(who, 'incMissing', '行方不明：犯人の移動先', boardOpts(), ctx); break;
      case '流布': askChoice(who, 'incRumorA', '流布：友好-2 するキャラクター', charOpts(all), ctx); break;
      case '蝶の羽ばたき':
        G.butterfly = true;
        var bs = all.filter(function (o) { return G.ch[o].area === ca; });
        askChoice(who, 'incAddCounter', '蝶の羽ばたき：カウンターを置く（キャラ／種類）', [].concat.apply([], bs.map(function (o) { return ['gw', 'par', 'intr'].map(function (k) { return { v: o + '|' + k, l: cn(o) + '：' + KN[k] }; }); })), ctx);
        break;
      case '陰謀工作': askChoice(who, 'incPlot', '陰謀工作：解決する効果', [{ v: '連続殺人', l: '連続殺人' }, { v: '行方不明', l: '行方不明' }], ctx); break;
      case '告白': if (c && c !== 'ai') reveal(c, '告白'); break;
      case '打開':
        askChoice('P' + G.leader, 'incBreak', '打開（リーダー）：暗躍カウンターを2つ取り除く対象', TL.BOARDS.map(function (b) { return { v: 'b:' + b.id, l: b.name }; }).concat(all.map(function (o) { return { v: 'c:' + o, l: cn(o) }; })), ctx); break;
      case '偽装自殺': if (c && c !== 'ai') { G.ch[c].ex = true; G.ch[c].fakeEx = true; log(cn(c) + ' にExカードがセットされた（主人公はこのキャラクターに行動カードをセットできない）。'); } break;
      case '偽装事件': if (c && c !== 'ai' && bdIntr(G.initArea[c]) >= 2) protDie('偽装事件'); break;
      case '前兆': askChoice(who, 'incAddPar', '前兆：不安+1 を置くキャラクター', charOpts(all.filter(function (o) { return G.ch[o].area === ca; })), ctx); break;
      case '猟奇殺人': pushFront([{ f: 'incEff2', a: { name: '連続殺人', ctx: ctx } }, { f: 'incEff2', a: { name: '不安拡大', ctx: ctx } }]); break;
      case '不審な手紙': askChoice(who, 'incLetterA', '不審な手紙：移動させるキャラクター', charOpts(all.filter(function (o) { return G.ch[o].area === ca; })), ctx); break;
      case 'クローズドサークル': G.closed.push({ b: ca, from: G.day, to: G.day + 2 }); log('クローズドサークル：' + bn(ca) + ' からの移動・への移動が第' + G.day + '〜' + (G.day + 2) + '日禁止される。'); break;
      case '銀の銃弾': G.silver = true; break;
      case '遂行者': askChoice('P' + G.leader, 'incKill', '遂行者（リーダー）：死亡させるキャラクター', charOpts(all), ctx); break;
      case '噂の御呪い': if (c && c !== 'ai') { G.ch[c].curse = true; log(cn(c) + ' に呪いカードが憑りついた。'); } break;
      case '立てこもり': pushFront(sameOthers.map(function (o) { return { f: 'incBarricade', a: { id: o, who: who } }; })); break;
      case '狂気の夜':
        var z = 0; TL.BOARDS.forEach(function (b) { z += zombiesIn(b.id); });
        if (z >= 6) { G.madNight = true; log('狂気の夜：このターンのターン終了フェイズに主人公は死亡する。'); } else G.madNight = true;
        break;
      case '呪いの目覚め': G.curseBd[ca] = (G.curseBd[ca] || 0) + 1; log(bn(ca) + ' に呪いカードが置かれた。'); break;
      case '穢れの噴出': askChoice(who, 'incSpurtA', '穢れの噴出：不安+2 を置くキャラクター', charOpts(all), ctx); break;
      case '死者の黙示録':
        charsIn(ca).forEach(function (o) { kill(o, '死者の黙示録'); });
        if (!G.lost && corpsesIn(ca) >= 5) protDie('死者の黙示録');
        break;
      case '集団自殺': if (c && c !== 'ai' && cIntr(c) >= 1) charsIn(ca).forEach(function (o) { kill(o, '集団自殺'); }); break;
      case '滅びの火': if (first) { all.forEach(function (o) { kill(o, '滅びの火'); }); protDie('滅びの火'); } break;
      case '猟犬の嗅覚': G.hound = true; G.houndFire = false; log('猟犬の嗅覚：以降このループ中に他の事件が発生したら、その事件フェイズの終了時に主人公は死亡する。'); break;
      case '発見': exAdd(1, '発見'); break;
      case '実行者': askChoice('M', 'incExecA', '実行者：キャラクターを選ぶ主人公を選ぶ', [0, 1, 2].map(function (p) { return { v: p, l: '主人公' + TL.PROT[p] }; }), ctx); break;
      case '豹変': if (c && c !== 'ai') { var ia = G.initArea[c]; if (bdIntr(ia) >= 2) protDie('豹変'); else { G.bd[ia] += 2; log(bn(ia) + ' に暗躍カウンター2つ。'); } } break;
      case '希望の光': case '狭間の陽光': askChoice('P' + G.leader, 'incHope', name + '（リーダー）：希望+1 を置くキャラクター', charOpts(all), ctx); break;
      case '絶望の闇': askChoice(who, 'incDespair', '絶望の闇：絶望+1 を置くキャラクター', charOpts(all), ctx); break;
      case '次元変貌': worldMove('次元変貌'); break;
      case '次元歪曲': pushFront([{ f: 'incWorldOpt', a: { who: who } }, { f: 'incEff2', a: { name: '_warp', ctx: ctx } }]); break;
      case '_warp': askChoice(who, 'incWarpA', '次元歪曲：不安+2 を置くキャラクター', charOpts(all), ctx); break;
      case '次元断層': pushFront([{ f: 'incWorldOpt', a: { who: who } }, { f: 'incFault', a: { c: c } }]); break;
      case '忘れ物': askChoice(who, 'incLostA', '忘れ物：暗躍+1 を置くキャラクター', charOpts(all.filter(function (o) { return G.ch[o].area === ca; })), ctx); break;
      case '空想事件': askChoice(who, 'incFancy', '空想事件：解決する事件', ['衝動殺人', '次元歪曲', '忘れ物'].map(function (n) { return { v: n, l: n }; }), ctx); break;
      case '特異点':
        if (!isBack()) { if (first) protDie('特異点'); else worldMove('特異点'); }
        else if (c && c !== 'ai' && bdIntr(G.initArea[c]) >= 1) protDie('特異点');
        break;
      default: log('（事件効果「' + name + '」は未実装）');
    }
  }
  function boardKill(b, why, protToo) {
    var n = bdIntr(b);
    if (n >= 1) charsIn(b).forEach(function (o) { kill(o, why); });
    if (protToo && n >= 2 && !G.lost) protDie(why);
  }
  FN.incEff2 = function (a) { incEffect(a.name, a.ctx.c, a.ctx.who, null); };
  FN.incKill = function (ctx, v) { kill(v, '事件'); };
  FN.incBlas = function (ctx, v) { if (v === '#board') { G.bd[ctx.ca]++; log(bn(ctx.ca) + ' に暗躍カウンター1つ。'); } else kill(v, '冒涜殺人'); };
  FN.incSpreadA = function (ctx, v) {
    G.ch[v].par += 2; log(cn(v) + ' に不安カウンター2つ。');
    var o = cast().filter(function (x) { return alive(x) && x !== v; });
    askChoice(ctx.who, 'incSpreadB', '不安拡大：暗躍+1 を置く別のキャラクター', charOpts(o), ctx);
  };
  FN.incSpreadB = function (ctx, v) { G.ch[v].intr++; log(cn(v) + ' に暗躍カウンター1つ。'); };
  FN.incMissing = function (ctx, v) { if (ctx.c && ctx.c !== 'ai') { G.ch[ctx.c].area = v; } G.bd[v]++; log('犯人が ' + bn(v) + ' に移動し、' + bn(v) + ' に暗躍カウンター1つ。'); };
  FN.incRumorA = function (ctx, v) {
    G.ch[v].gw = Math.max(0, G.ch[v].gw - 2); log(cn(v) + ' から友好カウンター2つを取り除いた。');
    var o = cast().filter(function (x) { return alive(x) && x !== v; });
    askChoice(ctx.who, 'incRumorB', '流布：友好+2 する別のキャラクター', charOpts(o), ctx);
  };
  FN.incRumorB = function (ctx, v) { G.ch[v].gw += 2; log(cn(v) + ' に友好カウンター2つ。'); };
  FN.incAddCounter = function (ctx, v) { var p = v.split('|'); G.ch[p[0]][p[1]]++; log(cn(p[0]) + ' に' + KN[p[1]] + 'カウンター1つ。'); };
  FN.incPlot = function (ctx, v) { incEffect(v, ctx.c, ctx.who, null); };
  FN.incBreak = function (ctx, v) { var id = v.slice(2); if (v.charAt(0) === 'b') G.bd[id] = Math.max(0, G.bd[id] - 2); else G.ch[id].intr = Math.max(0, G.ch[id].intr - 2); log('打開：' + tName(v) + ' から暗躍カウンター2つを取り除いた。'); };
  FN.incAddPar = function (ctx, v) { G.ch[v].par++; log(cn(v) + ' に不安カウンター1つ。'); };
  FN.incLetterA = function (ctx, v) { askChoice(ctx.who, 'incLetterB', '不審な手紙：' + cn(v) + ' の移動先', boardOpts(), { id: v }); };
  FN.incLetterB = function (ctx, v) { G.ch[ctx.id].area = v; G.noMove[ctx.id] = G.day + 1; log(cn(ctx.id) + ' → ' + bn(v) + '（次の日は移動できない）'); };
  FN.incBarricade = function (a) { if (!alive(a.id)) return; var o = TL.BOARDS.map(function (b) { return b.id; }).filter(function (b) { return b !== G.ch[a.id].area; }); askChoice(a.who, 'incBarricadeB', '立てこもり：' + cn(a.id) + ' の移動先', boardOpts(o), { id: a.id }); };
  FN.incBarricadeB = function (ctx, v) { G.ch[ctx.id].area = v; log(cn(ctx.id) + ' → ' + bn(v)); };
  FN.incSpurtA = function (ctx, v) { G.ch[v].par += 2; log(cn(v) + ' に不安カウンター2つ。'); askChoice(ctx.who, 'incSpurtB', '穢れの噴出：暗躍+1 を置くボード', boardOpts(), ctx); };
  FN.incSpurtB = function (ctx, v) { G.bd[v]++; log(bn(v) + ' に暗躍カウンター1つ。'); };
  FN.incExecA = function (ctx, v) { var o = cast().filter(alive); askChoice('P' + v, 'incKill', '実行者（主人公' + TL.PROT[v] + '）：死亡させるキャラクター', charOpts(o), ctx); };
  FN.incHope = function (ctx, v) { G.ch[v].hope++; log(cn(v) + ' に希望カウンター1つ。'); };
  FN.incDespair = function (ctx, v) { G.ch[v].despair++; log(cn(v) + ' に絶望カウンター1つ。'); };
  FN.incWorldOpt = function (a) { if (setDef().world) ask({ who: a.who, kind: 'yesno', h: 'ansWorldOpt', ctx: { why: '事件' }, title: '世界移動を行いますか？' }); };
  FN.incWarpA = function (ctx, v) { G.ch[v].par += 2; log(cn(v) + ' に不安カウンター2つ。'); askChoice(ctx.who, 'incWarpB', '次元歪曲：友好+2 を置く別のキャラクター', charOpts(cast().filter(function (x) { return alive(x) && x !== v; })), ctx); };
  FN.incWarpB = function (ctx, v) { G.ch[v].gw += 2; log(cn(v) + ' に友好カウンター2つ。'); };
  FN.incFault = function (a) { if (a.c && a.c !== 'ai' && G.ch[a.c] && kindsOn(a.c) >= 3) protDie('次元断層'); };
  FN.incLostA = function (ctx, v) { G.ch[v].intr++; log(cn(v) + ' に暗躍カウンター1つ。'); if (ctx.c && ctx.c !== 'ai') askChoice(ctx.who, 'incLostB', '忘れ物：犯人の移動先', boardOpts(), ctx); };
  FN.incLostB = function (ctx, v) { G.ch[ctx.c].area = v; log(cn(ctx.c) + ' → ' + bn(v)); };
  FN.incFancy = function (ctx, v) { incEffect(v, ctx.c, ctx.who, null); };

  // ================================================================ ターン終了
  FN.turnEnd = function () {
    G.phase = 'turnEnd';
    var q = [];
    if (G.worldMove) { G.worldMove = false; q.push({ f: 'teWorld' }); }
    if (setDef().hsa) q.push({ f: 'teCurse' });
    q.push({ f: 'teAuto' });
    q.push({ f: 'teOptional' });
    q.push({ f: 'teLate' });
    q.push({ f: 'dayEnd' });
    pushFront(q);
  };
  FN.teWorld = function () { exAdd(1, '世界移動'); log(isBack() ? '→ 裏世界' : '→ 表世界'); };
  FN.teCurse = function () {
    var q = [];
    cast().forEach(function (id) { if (onBoard(id) && G.ch[id].curse) q.push({ f: 'teCursePoss', a: { id: id } }); });
    Object.keys(G.curseBd).forEach(function (b) { for (var i = 0; i < G.curseBd[b]; i++) q.push({ f: 'teCurseBoard', a: { b: b } }); });
    pushFront(q);
  };
  FN.teCursePoss = function (a) {
    var c = G.ch[a.id]; if (!c.curse) return;
    c.curse = false;
    if (alive(a.id)) kill(a.id, '呪い');
    G.curseBd[c.area] = (G.curseBd[c.area] || 0) + 1;
  };
  FN.teCurseBoard = function (a) {
    if (!G.curseBd[a.b]) return;
    var o = charsIn(a.b).filter(function (x) { return !G.ch[x].curse; });
    if (!o.length) {
      if (hasY('cursedLand')) ask({ who: 'M', kind: 'yesno', h: 'ansProtDie', ctx: { why: '呪われし地' }, title: '呪われし地：呪いカードをセットすべきキャラクターがいない。主人公を死亡させますか？' });
      return;
    }
    askChoice('M', 'teCurseSet', bn(a.b) + 'の呪い：憑りつくキャラクター', charOpts(o), { b: a.b });
  };
  FN.teCurseSet = function (ctx, v) { G.curseBd[ctx.b]--; G.ch[v].curse = true; log('呪いが ' + cn(v) + ' に憑りついた。'); };
  // 強制処理
  FN.teAuto = function () {
    // シリアルキラー（同時）
    var victims = [];
    cast().forEach(function (id) {
      if (!alive(id) || !hasAbil(id, 'シリアルキラー')) return;
      var o = cast().filter(function (x) { return x !== id && alive(x) && G.ch[x].area === G.ch[id].area; });
      if (o.length === 1 && victims.indexOf(o[0]) < 0) victims.push(o[0]);
    });
    victims.forEach(function (v) { kill(v, 'ターン終了フェイズ'); });
    if (G.lost) return;
    if (G.ch.parttime && alive('parttime') && totalCounters('parttime') >= 3) kill('parttime', 'アルバイト');
    cast().forEach(function (id) { if (alive(id) && role(id) === 'モクゲキシャ' && cPar(id) >= 4) { if (kill(id, 'モクゲキシャ')) exAdd(1, 'モクゲキシャ'); } });
    if (G.lost) return;
    var q = [];
    cast().forEach(function (id) {
      if (!alive(id)) return; var r = role(id);
      if (r === 'ドリッパー') { if (G.ex >= 2 && !G.mmUsedLoop['drip:' + id]) q.push({ f: 'teForcedKill', a: { src: id, key: 'drip:' + id, why: 'ドリッパー' } }); if (G.ex >= 4) q.push({ f: 'teDie', a: { why: 'ドリッパー' } }); }
      if (r === 'パイドパイパー' && G.ex >= 2 && !G.mmUsedLoop['piper:' + id]) q.push({ f: 'teForcedKill', a: { src: id, key: 'piper:' + id, why: 'パイドパイパー' } });
    });
    if (hasY('zombie') || cast().some(function (id) { return role(id) === 'ゾンビ'; })) q.push({ f: 'teZombie' });
    pushFront(q);
  };
  FN.teDie = function (a) { protDie(a.why); };
  FN.teForcedKill = function (a) {
    if (!alive(a.src)) return;
    var o = sameAreaChars(a.src, true);
    if (!o.length) return;
    G.mmUsedLoop[a.key] = 1;
    askChoice('M', 'teKill', a.why + '（強制）：死亡させるキャラクター', charOpts(o));
  };
  FN.teKill = function (ctx, v) { kill(v, 'ターン終了フェイズ'); };
  FN.teZombie = function () {
    var areas = TL.BOARDS.map(function (b) { return b.id; }).filter(function (b) {
      var living = charsIn(b).filter(function (o) { return role(o) !== 'ゾンビ'; }).length;
      return zombiesIn(b) > living && charsIn(b).length > 0;
    });
    if (!areas.length) return;
    var o = []; areas.forEach(function (b) { o = o.concat(charsIn(b)); });
    askChoice('M', 'teKill', 'ゾンビ（強制）：死亡させるキャラクター', charOpts(o));
  };
  // 任意能力
  FN.teOptional = function () {
    if (G.lost) return;
    var q = [], last = G.day === G.scen.days;
    cast().forEach(function (id) {
      if (!alive(id)) return;
      var r = role(id);
      if (r === 'キラー' || r === 'ヴァンパイア') cast().forEach(function (k) { if (alive(k) && isKeyPerson(k) && G.ch[k].area === G.ch[id].area && cIntr(k) >= 2) q.push({ f: 'optKill', a: { k: k, why: r } }); });
      if (r === 'キラー' && cIntr(id) >= 4) q.push({ f: 'optProtDie', a: { src: id, why: 'キラーの能力' } });
      if (r === 'ヴァンパイア' && corpsesIn(G.initArea[id]) >= 2) q.push({ f: 'optProtDie', a: { src: id, why: 'ヴァンパイアの能力' } });
      if (r === 'ウェアウルフ' && G.madNight) q.push({ f: 'optProtDie', a: { src: id, why: 'ウェアウルフの能力' } });
      if (r === 'ナイトメア') { q.push({ f: 'optNightmare', a: { src: id } }); var tot = 0; cast().forEach(function (o) { if (corpse(o)) tot += cIntr(o); }); if (tot >= 3) q.push({ f: 'optProtDie', a: { src: id, why: 'ナイトメアの能力' } }); }
      if (r === 'ニンジャ') cast().forEach(function (k) { if (k !== id && alive(k) && G.ch[k].area === G.ch[id].area && cIntr(k) >= 2) q.push({ f: 'optKill', a: { k: k, why: 'ニンジャ' } }); });
      if (r === 'メインラバーズ' && cIntr(id) >= 1 && cPar(id) >= 3) q.push({ f: 'optProtDie', a: { src: id, why: 'メインラバーズの能力' } });
      if (r === 'タイムトラベラー' && last && cGw(id) <= 2) q.push({ f: 'optProtDie', a: { src: id, why: 'タイムトラベラーの能力', tt: 1 } });
      if (r === 'ヒトハシラ' && cIntr(id) >= 2 && cPar(id) >= 2) q.push({ f: 'optPillar', a: { src: id } });
      if (r === 'ナーサリーライム' && kindsOn(id) >= 4) q.push({ f: 'optProtDie', a: { src: id, why: 'ナーサリーライムの能力' } });
      if (r === 'ブレインシフター' && last && kindsOn(id) <= 2) q.push({ f: 'optProtDie', a: { src: id, why: 'ブレインシフターの能力' } });
      if (r === 'パイドパイパー') q.push({ f: 'optPiper', a: { src: id } });
      if (r === 'ウォッチャー' && last && hasY('devil') && totalCounters(id) <= 1) q.push({ f: 'optProtDie', a: { src: id, why: '悪魔の脚本' } });
    });
    if (hasY('sealedEnd') && bdIntr('shrine') >= 2) q.push({ f: 'optProtDie', a: { src: '', why: '封印されし終末' } });
    if (hasX('untold') && G.ex >= 3) q.push({ f: 'optProtDie', a: { src: '', why: '語られざるべき怪物' } });
    if ((hasY('zombie') || cast().some(function (id) { return corpse(id) && role(id) === 'ゾンビ'; })) && cast().some(function (id) { return corpse(id) && role(id) === 'ゾンビ'; })) q.push({ f: 'optZombieMove' });
    pushFront(q);
  };
  FN.optKill = function (a) { if (!alive(a.k) || G.lost) return; ask({ who: 'M', kind: 'yesno', h: 'ansKillOpt', ctx: a, title: a.why + '：' + cn(a.k) + '（暗躍2以上）を死亡させますか？' }); };
  FN.ansKillOpt = function (ctx, yes) { if (yes) kill(ctx.k, 'ターン終了フェイズ'); };
  FN.optProtDie = function (a) {
    if (G.lost || (a.src && !alive(a.src))) return;
    ask({ who: 'M', kind: 'yesno', h: 'ansProtDie', ctx: a, title: a.why + '：' + (a.tt ? '主人公を敗北させますか？' : '主人公を死亡させますか？') });
  };
  FN.ansProtDie = function (ctx, yes) { if (yes) { if (ctx.tt) protLose('タイムトラベラーの友好が足りなかった'); else protDie('主人公の死亡（ターン終了フェイズ）'); } };
  FN.optNightmare = function (a) { if (!alive(a.src) || G.lost) return; var o = sameAreaChars(a.src); askChoice('M', 'ansNightmare', 'ナイトメア：死亡させるキャラクター（任意）', [{ v: '', l: '使わない' }].concat(charOpts(o))); };
  FN.ansNightmare = function (ctx, v) { if (v) kill(v, 'ターン終了フェイズ'); };
  FN.optPillar = function (a) { if (G.lost) return; ask({ who: 'M', kind: 'yesno', h: 'ansPillar', title: 'ヒトハシラ：全てのキャラクターと主人公を死亡させますか？' }); };
  FN.ansPillar = function (ctx, yes) { if (yes) { cast().filter(alive).forEach(function (o) { kill(o, 'ヒトハシラ'); }); protDie('ヒトハシラ'); } };
  FN.optPiper = function (a) {
    if (!alive(a.src) || G.lost) return;
    var o = cast().filter(function (x) { return corpse(x) && G.ch[x].area === G.ch[a.src].area; });
    if (!o.length) return;
    askChoice('M', 'ansPiper', 'パイドパイパー：暗躍+1 を置く死体（任意）', [{ v: '', l: '使わない' }].concat(charOpts(o)));
  };
  FN.ansPiper = function (ctx, v) { if (!v) return; G.ch[v].intr++; log(cn(v) + '（死体）に暗躍カウンター1つ。'); var tot = 0; cast().forEach(function (o) { if (corpse(o)) tot += cIntr(o); }); if (tot >= 3) protDie('パイドパイパー'); };
  FN.optZombieMove = function () {
    if (G.lost) return;
    var opts = [];
    cast().forEach(function (id) { if (corpse(id) && role(id) === 'ゾンビ') adjBoards(G.ch[id].area).forEach(function (b) { opts.push({ v: id + '|' + b, l: cn(id) + ' → ' + bn(b) }); }); });
    askChoice('M', 'ansZombieMove', 'ゾンビ：死体を隣のエリアへ移動（任意）', [{ v: '', l: '使わない' }].concat(opts));
  };
  FN.ansZombieMove = function (ctx, v) { if (!v) return; var p = v.split('|'); G.ch[p[0]].area = p[1]; log('ゾンビ（' + cn(p[0]) + 'の死体）→ ' + bn(p[1])); };
  FN.teLate = function () {
    if (G.lost) return;
    if (G.madNight) { var z = 0; TL.BOARDS.forEach(function (b) { z += zombiesIn(b.id); }); if (z >= 6) { protDie('狂気の夜'); return; } }
    if (G.oneCardDie && G.day === G.scen.days) { G.oneCardDie = false; protDie('シークレット'); return; }
    if (setDef().ex === 'wm' && G.ex >= 4) { G.madness = true; log('Ex4+ 発狂：主人公は死亡し、残るループは失われる。'); protDie('発狂'); return; }
    checkTraitorA();
  };
  FN.dayEnd = function () {
    G.leader = (G.leader + 1) % 3;
    if (G.day >= G.scen.days) push('loopEnd'); else push('dayStart');
  };

  // ================================================================ 裏切り者（Last Liar）
  function traitorLetters() {
    if (!setDef().traitor) return [];
    if (hasY('finalPlan') && cast().some(function (id) { return baseRole(id) === 'キーパーソン' && G.ch[id].hope > 0; })) return [];
    return ruleXs().filter(function (r) { return r.traitor; }).map(function (r) { return r.traitor; });
  }
  function protOf(letter) { if (!G.exCard) return null; for (var p = 0; p < 3; p++) if (G.exCard[p] === letter) return p; return null; }
  function checkTraitorA() {
    if (traitorLetters().indexOf('A') < 0) return;
    if (Object.keys(G.deadTok).length >= 5) traitorWin('A', '死亡済トークンが5個以上');
  }
  function checkTraitorB() {
    if (traitorLetters().indexOf('B') < 0) return;
    if (Object.keys(G.friendTok).length >= 6) traitorWin('B', '交友済トークンが6個以上');
  }
  function traitorWin(L, why) {
    var p = protOf(L);
    G.over = { winner: 'T' + p, letter: L, why: '裏切り者（主人公' + TL.PROT[p] + '＝Exカード' + L + '）の特殊勝利条件：' + why };
    G.phase = 'over'; G.prompt = null; G.queue = [];
    log('★★ ' + G.over.why);
  }

  // ================================================================ ループ終了
  FN.loopEnd = function () {
    G.phase = 'loopEnd'; G.prompt = null;
    cast().forEach(function (id) {
      var br = baseRole(id);
      if (!onBoard(id) || !G.ch[id].dead) return;
      if (br === 'フレンド' && !G.ch[id].ex) {
        if (!G.known.some(function (k) { return k.k === 'role' && k.ch === id && k.loop === G.loop; })) reveal(id, 'フレンドの敗北条件');
        if (!G.lost) G.lost = cn(id) + '（フレンド）が死亡している';
      }
      if (role(id) === 'ウィザード' && !G.lost) G.lost = 'ウィザードが死亡している';
      if (role(id) === 'アリス' && !G.lost) G.lost = 'アリスが死亡している';
    });
    var why = loseCheck(ruleY()) || ruleXs().map(loseCheck).filter(Boolean)[0];
    if (why && !G.lost) G.lost = 'ルール（' + why + '）';
    if (setDef().ex === 'wm' && G.ex >= 2 && G.scen.X[0]) revealX(G.scen.X[0]);
    G.prevGw = cast().filter(function (id) { return onBoard(id) && G.ch[id].gw > 0; });
    G.prevGwN = {}; cast().forEach(function (id) { G.prevGwN[id] = alive(id) ? cGw(id) : 0; });
    G.prevDead = cast().filter(corpse);
    if (G.lost) {
      log('━━ 第 ' + G.loop + ' ループ 終了：主人公の敗北（' + G.lost + '）');
      if (G.loop >= G.scen.loops || G.madness) startFinal();
      else ask({ who: 'ALL', kind: 'nextLoop', title: '第 ' + G.loop + ' ループ終了（主人公の敗北）。次のループへ' });
    } else {
      var tl = traitorLetters();
      finish('P', '第 ' + G.loop + ' ループを敗北せずに終えた' + (tl.length ? '（裏切り者 ' + tl.map(function (L) { return '主人公' + TL.PROT[protOf(L)]; }).join('、') + ' は敗北）' : ''));
    }
  };
  function loseCheck(r) {
    if (!r || !r.lose) return null;
    var L = r.lose;
    var roleInit = function (rn) { var id = cast().filter(function (x) { return baseRole(x) === rn; })[0]; return id ? G.initArea[id] : null; };
    switch (L) {
      case 'brainArea2': var a = roleInit('クロマク'); return a && bdIntr(a) >= 2 ? 'クロマクの初期エリアに暗躍2以上' : null;
      case 'school2': return bdIntr('school') >= 2 ? '学校に暗躍2以上' : null;
      case 'shrine2': return bdIntr('shrine') >= 2 ? '神社に暗躍2以上' : null;
      case 'kp2': return cast().some(function (id) { return baseRole(id) === 'キーパーソン' && cIntr(id) >= 2; }) ? 'キーパーソンに暗躍2以上' : null;
      case 'butterfly': return G.butterfly ? '蝶の羽ばたきが発生した' : null;
      case 'witchArea2': var w = roleInit('ウィッチ'); return w && bdIntr(w) >= 2 ? 'ウィッチの初期エリアに暗躍2以上' : null;
      case 'secretRecord': return Object.keys(G.revealedLoop).some(function (id) { return ['クロマク', 'ファクター', 'マジシャン'].indexOf(G.revealedLoop[id]) >= 0; }) ? 'クロマク／ファクター／マジシャンの役職が公開された' : null;
      case 'ninja2': return cast().some(function (id) { return baseRole(id) === 'ニンジャ' && onBoard(id) && cIntr(id) >= 2; }) ? 'ニンジャに暗躍2以上' : null;
      case 'alive6': return cast().filter(alive).length <= 6 ? '生存するキャラクターが6人以下' : null;
      case 'ex3': return G.ex >= 3 ? 'Exゲージ3以上' : null;
      case 'ex1': return G.ex <= 1 ? 'Exゲージ1以下' : null;
      case 'blackSchool': return bdIntr('school') >= G.loop - 1 ? '学校に暗躍' + (G.loop - 1) + '以上' : null;
      case 'par12': var s = 0; cast().forEach(function (id) { if (alive(id)) s += cPar(id); }); return s >= 12 ? '生存キャラの不安合計12以上' : null;
      case 'intr5': return cast().filter(function (id) { return alive(id) && cIntr(id) >= 1; }).length >= 5 ? '暗躍のある生存キャラが5人以上' : null;
      case 'dagon': return bdIntr('shrine') >= G.ex ? '神社に暗躍がExゲージ以上' : null;
      case 'exInc': return G.exInc ? 'このループ中にExゲージが増加した' : null;
      case 'bloodRite': return corpsesAll() >= G.ex ? '死体がExゲージ以上' : null;
      case 'willExec': return (G.willOcc || G.execOcc) ? '遺言か実行者が発生した' : null;
      case 'front': return !isBack() ? '表世界にいる' : null;
      case 'motherGoose': return corpsesAll() >= Math.min(G.loop, 3) ? '死体が' + Math.min(G.loop, 3) + '個以上' : null;
      case 'willLost': return (G.willOcc || G.lostOcc) ? '遺言か忘れ物が発生した' : null;
      case 'fading': var z = cast().filter(function (id) { return baseRole(id) === 'ゼッタイシャ'; })[0]; return G.ex + (z ? cIntr(z) : 0) >= 3 ? 'Exゲージ＋ゼッタイシャの暗躍が3以上' : null;
    }
    return null;
  }
  function startFinal() {
    G.phase = 'final';
    var tl = traitorLetters();
    if (tl.length) log('最後の戦い：裏切り者は ' + tl.map(function (L) { return '主人公' + TL.PROT[protOf(L)] + '（Exカード' + L + '）'; }).join('、'));
    if (tl.indexOf('C') >= 0) {
      log('主人公C（裏切り者）が事件の犯人を推理する。');
      ask({ who: 'P' + protOf('C'), kind: 'culpritGuess', title: '私こそが名探偵：全ての事件の犯人を当てる' });
      return;
    }
    log('最終ループで敗北 → 最後の戦い（役職の推理）');
    ask({ who: 'P', kind: 'final', title: '最後の戦い：全キャラクターの役職を当てる' });
  }
  FN.ansNext = function () { push('loopStart'); };
  function finish(w, why) {
    G.over = { winner: w, why: why };
    G.phase = 'over'; G.prompt = null; G.queue = [];
    log('★★ ' + (w === 'P' ? '主人公の勝利' : '脚本家の勝利') + '：' + why);
  }
  function culpritGuess(map) {
    if (!G.prompt || G.prompt.kind !== 'culpritGuess') return '狀態不符';
    var ok = G.scen.inc.every(function (inc, i) { return map[i] === inc.culprit; });
    log('主人公Cの犯人推理：' + G.scen.inc.map(function (inc, i) { return '第' + inc.day + '日=' + (map[i] ? (map[i].charAt(1) === ':' ? bn(map[i].slice(2)) + 'の群像' : cn(map[i])) : '？'); }).join('、'));
    if (ok) { traitorWin('C', '全ての事件の犯人を当てた'); return null; }
    log('→ 外れた。裏切り者でない主人公で最後の戦いを行う。');
    G.prompt = null;
    ask({ who: 'P', kind: 'final', title: '最後の戦い：全キャラクターの役職を当てる' });
    return null;
  }
  function finalGuess(map) {
    if (!G.prompt || G.prompt.kind !== 'final') return '現在不是最終決戦';
    var wrong = [];
    G.scen.cast.forEach(function (c) {
      var ans = c.role + (c.back ? '/' + c.back : ''), g = map[c.id] || 'パーソン';
      if (g === ans) return;
      if (G.scen.plusFrag && c.role === 'フラグメント' && g === 'パーソン') return;
      wrong.push(c.id);
    });
    G.guess = map;
    log('最終決戦の推理：' + G.scen.cast.map(function (c) { return cn(c.id) + '=' + (map[c.id] || 'パーソン'); }).join('、'));
    var tl = traitorLetters();
    if (wrong.length) finish('M', '最終決戦で推理を外した（' + wrong.length + '人）');
    else finish('P', '最終決戦で全役職を言い当てた' + (tl.length ? '（裏切り者は敗北）' : ''));
    return null;
  }

  // ================================================================ 手動調整（脚本家）
  function manual(a) {
    if (a.k === 'cnt') {
      if (a.tg.charAt(0) === 'b') G.bd[a.tg.slice(2)] = Math.max(0, G.bd[a.tg.slice(2)] + a.v);
      else G.ch[a.tg.slice(2)][a.f] = Math.max(0, G.ch[a.tg.slice(2)][a.f] + a.v);
      log('（手動調整）' + tName(a.tg) + ' ' + (KN[a.f] || '暗躍') + (a.v > 0 ? '+' : '') + a.v);
    } else if (a.k === 'kill') { kill(a.id, '手動'); }
    else if (a.k === 'revive') { revive(a.id); }
    else if (a.k === 'move') { G.ch[a.id].area = a.b; log('（手動調整）' + cn(a.id) + ' → ' + bn(a.b)); }
    else if (a.k === 'ex') { G.ex = Math.max(0, G.ex + a.v); if (a.v > 0) G.exInc = true; log('（手動調整）Exゲージ ' + (a.v > 0 ? '+' : '') + a.v + ' → ' + G.ex); }
    else if (a.k === 'lose') { protLose(a.why || '脚本家による敗北宣言'); }
    run();
    return null;
  }

  // ================================================================ 對外：行動分派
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
      case 'gw': err = useGw(a); if (!err) { run(); if (!G.prompt && !G.over && !G.queue.length && G.phase === 'pAbility' && !G.lost) FN.askPAbility(); } break;
      case 'ans':
        if (['choice', 'yesno', 'nextLoop'].indexOf(p.kind) < 0) return '狀態不符';
        if (p.kind === 'choice' && !p.opts.some(function (o) { return o.v === a.v; })) return '無效選項';
        G.prompt = null;
        if (p.kind === 'nextLoop') FN.ansNext(); else FN[p.h](p.ctx || {}, a.v);
        run();
        if (!G.prompt && !G.over && !G.queue.length) {
          if (G.phase === 'pAbility' && !G.lost) FN.askPAbility();
          else if (G.phase === 'mmAbility' && !G.lost) FN.askMMAbility();
        }
        break;
      case 'final': err = finalGuess(a.map || {}); break;
      case 'culprits': err = culpritGuess(a.map || {}); break;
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
      cast: sc.cast.map(function (c) { return { id: c.id, turf: c.turf, transferDay: c.transferDay }; }),
      inc: sc.inc.map(function (i) { return { day: i.day, name: i.pub || i.name, group: i.culprit && i.culprit.charAt(1) === ':' ? i.culprit : undefined }; }), hidden: 1, plusFrag: sc.plusFrag };
    v.hand.M = {}; v.extraHand.M = {};
    v.placed.forEach(function (x) { if (x.up) return; if (x.o === 'M' || (seat !== 'P' && 'P' + x.o !== seat)) x.c = null; });
    v.log = v.log.filter(function (l) { return !l.s; });
    if (v.prompt && v.prompt.who === 'M') v.prompt = { who: 'M', kind: 'wait', title: '脚本家が考え中…' };
    v.queue = []; v.initArea = {}; v.prevDead = []; v.prevGwN = {};
    if (v.exCard) { var mine = seat.length === 2 ? v.exCard[+seat.charAt(1)] : null; v.exCard = mine ? { mine: mine, p: +seat.charAt(1) } : null; }
    delete v.ai; delete v.pai;
    return v;
  }

  return {
    newGame: newGame, apply: apply, view: view, run: function (s) { G = s; run(); },
    bind: function (s) { G = s; },
    role: function (id) { return role(id); }, baseRole: function (id) { return baseRole(id); }, scriptRole: function (id) { return scriptRoleStr(id); },
    alive: function (id) { return alive(id); }, onBoard: function (id) { return onBoard(id); },
    gwAbilities: function (s) { G = s; return gwAbilities(); },
    mmAbilities: function (s) { G = s; return mmAbilities(); },
    abilityNeeds: function (s, a) { G = s; return abilityNeeds(a); },
    mmTargets: function (s, a) { G = s; return mmTargets(a); },
    validTarget: function (s, t, o) { G = s; return validTarget(t, o); },
    cardAvail: function (s, o, c) { G = s; return cardAvail(o, c); },
    handCards: function (s, o) { G = s; return handCards(o); },
    isKeyPerson: function (s, id) { G = s; return isKeyPerson(id); },
    anyName: function (s, t) { G = s; return anyName(t); },
    adjBoards: adjBoards, isBack: function (s) { G = s; return isBack(); },
    refuse: function (s, id) { G = s; return refuse(id); },
    count: function (s, id, k) { G = s; return k === 'par' ? cPar(id) : k === 'gw' ? cGw(id) : k === 'intr' ? cIntr(id) : G.ch[id][k]; },
    bdIntr: function (s, b) { G = s; return bdIntr(b); }, corpsesIn: function (s, b) { G = s; return corpsesIn(b); },
    traitorLetters: function (s) { G = s; return traitorLetters(); },
    canAct: canAct, tName: function (s, t) { G = s; return tName(t); }, KN: KN, KINDS: KINDS
  };
})();
