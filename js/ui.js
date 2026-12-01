// 惨劇RoopeR 模擬器 — 介面＋連線
'use strict';

var SAVE_KEY = 'TL_SIM_STATE', CFG_KEY = 'TL_SIM_CFG';
var G = null;        // 權威狀態（本機／房主）
var V = null;        // 目前畫面用的視圖
var SEAT = 'P';      // 我的座位
var CFG = { mode: 'ai', ai: true, pAI: [false, false, false] };   // mode: ai | hot | net
var SEL = {};        // 介面暫存選擇
var TAB = 'sch';
var NET = { peer: null, conns: [], host: true, code: '' };
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function cn(id) { return TL.CHAR[id].name; }
var PHASE = { setup: '準備', loopStart: 'ループ開始', mmCards: '脚本家行動フェイズ', pCards: '主人公行動フェイズ', resolve: '行動解決フェイズ', mmAbility: '脚本家能力フェイズ', pAbility: '主人公能力フェイズ', incident: '事件フェイズ', turnEnd: 'ターン終了フェイズ', loopEnd: 'ループ終了', final: '最終決戦', over: 'ゲーム終了' };
var CNT_IMG = { gw: 'img/tokens/chip_01.png', par: 'img/tokens/chip_02.png', intr: 'img/tokens/chip_03.png', guard: 'img/tokens/guard.png', hope: 'img/tokens/chip_11.png', despair: 'img/tokens/chip_12.png' };

// ======================================================================
// 動作
// ======================================================================
function isHost() { return CFG.mode !== 'net' || NET.host; }
function act(a) {
  if (!isHost()) { sendHost({ t: 'act', a: a }); SEL = {}; return; }
  var err = ENG.apply(G, SEAT, a);
  if (err) { toast(err); return; }
  SEL = {};
  changed();
}
function changed() {
  save();
  broadcast();
  refreshView();
  scheduleAI();
}
var aiTimer = null;
function pAIOn() { return (CFG.pAI || []).some(function (x) { return x; }); }
function pAIAll() { return (CFG.pAI || []).every(function (x) { return x; }) && (CFG.pAI || []).length === 3; }
// 這個提示是否由 AI 負責
function aiOwns(who) {
  if (who === 'M') return !!CFG.ai;
  if (/^P[0-2]$/.test(who)) return !!(CFG.pAI || [])[+who.charAt(1)];
  if (who === 'P' || who === 'ALL') return pAIAll();
  return false;
}
function scheduleAI() {
  if (!isHost() || !G || G.over) return;
  if (pAIOn()) PAI.observe(G);
  if (!G.prompt || !aiOwns(G.prompt.who)) return;
  clearTimeout(aiTimer);
  var delay = G.prompt.who === 'M' ? 450 : 650;
  aiTimer = setTimeout(function () {
    if (!G.prompt || !aiOwns(G.prompt.who)) return;
    var who = G.prompt.who, mm = who === 'M';
    var a = mm ? AI.act(G) : PAI.act(G);
    if (!a) return;
    var err = ENG.apply(G, mm ? 'M' : 'P', a);
    if (err) {
      console.warn('AI err', err, a);
      if (G.prompt && G.prompt.kind === 'mmAbility') ENG.apply(G, 'M', { t: 'mmAbil', end: 1 });
      else if (G.prompt && G.prompt.kind === 'pAbility') ENG.apply(G, 'P', { t: 'gw', end: 1 });
    }
    changed();
  }, (window.FAST ? 5 : delay));
}
function refreshView() {
  if (isHost()) V = G ? ENG.view(G, SEAT) : null;
  render();
}
function save() { try { if (G && isHost()) localStorage.setItem(SAVE_KEY, JSON.stringify(G)); localStorage.setItem(CFG_KEY, JSON.stringify(CFG)); } catch (e) {} }
var toastT = null;
function toast(m) {
  var d = $('toast'); if (!d) { d = document.createElement('div'); d.id = 'toast'; d.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#7a2440;color:#fff;padding:8px 16px;border-radius:6px;z-index:99'; document.body.appendChild(d); }
  d.textContent = m; d.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(function () { d.style.display = 'none'; }, 2600);
}

// ======================================================================
// 畫面
// ======================================================================
function myTurn() { return V && V.prompt && ENG.canAct(SEAT, V.prompt.who) && V.prompt.kind !== 'wait' && !(isHost() && aiOwns(V.prompt.who)); }
function knownRole(id) {
  var k = (V.known || []).filter(function (x) { return x.k === 'role' && x.ch === id; });
  return k.length ? k[k.length - 1].role : null;
}
function render() {
  $('seatSel').value = SEAT;
  $('seatSel').disabled = CFG.mode === 'ai' || (CFG.mode === 'net' && !NET.host && false);
  if (!V) { $('status').textContent = '請按「新遊戲」開始'; $('board').innerHTML = ''; $('prompt').innerHTML = '<div class="title">尚未開始</div><button class="primary" onclick="openNew()">新遊戲</button>'; renderTab(); return; }
  var s = V.scen, sd = TL.SETS[s.set];
  var st = (V.over ? '' : '第 ' + V.loop + '/' + s.loops + ' ループ　第 ' + V.day + '/' + s.days + ' 日　') + esc(PHASE[V.phase] || V.phase) + (V.over ? '' : '　<span class="leader">リーダー：' + TL.PROT[V.leader] + '</span>');
  if (sd.ex) st += '　<span class="exg" title="Exゲージ"><img src="img/tokens/chip_10.png">Ex ' + V.ex + '</span>';
  if (sd.world) st += '　<span class="world ' + (V.ex % 2 ? 'back' : 'front') + '">' + (V.ex % 2 ? '裏世界' : '表世界') + '</span>';
  if (sd.traitor) st += '　<span class="small">死亡済 ' + Object.keys(V.deadTok || {}).length + '・交友済 ' + Object.keys(V.friendTok || {}).length + '</span>';
  if (V.exCard && V.exCard.mine) st += '　<span class="leader" title="主人公の秘密">あなたのExカード：' + V.exCard.mine + '</span>';
  if (SEAT === 'M' && V.exCard && !V.exCard.mine && !V.scen.hidden) st += '　<span class="small">Exカード：' + [0, 1, 2].map(function (p) { return TL.PROT[p] + '=' + V.exCard[p]; }).join(' ') + '</span>';
  $('status').innerHTML = st;
  renderPrompt();
  renderBoard();
  renderMM();
  renderTab();
  REF.rerender();
}
function tgtOn(t) { return SEL.targets && SEL.targets.indexOf(t) >= 0; }
function placedOn(t) { return V.placed.filter(function (x) { return x.t === t; }); }
function placedImgs(t) {
  var plan = (SEL.plan || []).filter(function (x) { return x.t === t; }).map(function (x) { return '<img class="selCard" src="' + TL.cardImg(SEL.owner, x.c) + '" title="' + esc(TL.card(SEL.owner, x.c).name) + '（予定）">'; });
  return placedOn(t).map(function (x) {
    var nm = x.c ? TL.card(x.o, x.c).name : '（裏向き）';
    return '<img src="' + TL.cardImg(x.o, x.c) + '" class="' + (x.nul ? 'nul' : '') + '" title="' + (x.o === 'M' ? '脚本家' : '主人公' + TL.PROT[x.o]) + '：' + esc(nm) + (x.nul ? '（無効）' : '') + (x.as ? '（友好+1として解決）' : '') + '">';
  }).concat(plan).join('');
}
function visibleCast() { return Object.keys(V.ch); }
function renderBoard() {
  var h = '', sd = TL.SETS[V.scen.set];
  TL.BOARDS.forEach(function (b) {
    var t = 'b:' + b.id;
    h += '<div class="area' + (tgtOn(t) ? ' tgt' : '') + '" style="background-image:url(' + b.img + ');grid-row:' + (b.r + 1) + ';grid-column:' + (b.c + 1) + '" data-t="' + t + '">';
    h += '<div class="areaHead"><span class="nm">' + b.name + '</span><span class="bintr" title="暗躍' + (sd.hsa ? '（犠牲者＝パーソンの死体として扱う）' : '') + '"><img src="' + CNT_IMG.intr + '">' + V.bd[b.id] + '</span>';
    if (V.curseBd && V.curseBd[b.id]) h += '<span class="bintr" title="呪いカード（ボード）"><img src="img/extra/extra_a.png" class="curseImg">×' + V.curseBd[b.id] + '</span>';
    if (sd.hsa) { ENG.bind(V); h += '<span class="small" title="死体の数（暗躍Cを含む）">死体 ' + ENG.corpsesIn(V, b.id) + '</span>'; }
    (V.closed || []).forEach(function (c) { if (c.b === b.id && V.day >= c.from && V.day <= c.to) h += '<span class="small" style="color:#ff8080">⛔クローズド（〜第' + c.to + '日）</span>'; });
    h += '<span class="bpc">' + placedImgs(t) + '</span>';
    var turf = V.scen.cast.filter(function (c) { return c.id === 'boss' && c.turf === b.id; })[0];
    if (turf) h += '<img src="img/tokens/turf.png" style="width:22px" title="大物のテリトリー">';
    h += '</div><div class="chars">';
    visibleCast().forEach(function (id) {
      var o = V.ch[id];
      if (o.removed || o.area !== b.id) return;
      h += charHtml(id);
    });
    h += '</div></div>';
  });
  $('board').innerHTML = h;
  var off = V.scen.cast.filter(function (c) { return V.ch[c.id] && V.ch[c.id].removed; });
  $('offBoard').innerHTML = off.length ? 'ボード外：' + off.map(function (c) { return esc(cn(c.id)) + (c.godLoop ? '（第' + c.godLoop + 'ループから）' : '') + (c.transferDay ? '（第' + c.transferDay + '日に登場）' : ''); }).join('、') : '';
  Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (el) {
    el.addEventListener('click', function (e) { var t = el.getAttribute('data-t'); e.stopPropagation(); if (tgtOn(t)) onTarget(t); else if (t.charAt(0) === 'c') showDetail(t.slice(2)); });
  });
}
function charHtml(id) {
  var o = V.ch[id], d = TL.CHAR[id], t = 'c:' + id;
  var r = null, cls = 'role', full = !V.scen.hidden;
  if (full) { ENG.bind(V); r = ENG.scriptRole(id); var er = ENG.role(id); if (er !== r && er !== r.split('/')[0]) r += '→' + er; }
  else { r = knownRole(id); if (r) cls += ' known'; }
  var h = '<div class="chr' + (o.dead ? ' dead' : '') + (tgtOn(t) ? ' tgt' : '') + '" data-t="' + t + '" title="' + esc(charTip(id)) + '">';
  h += '<img class="cimg" src="' + (o.dead ? d.imgDead : d.img) + '" alt="' + esc(d.name) + '">';
  if (r) h += '<div class="' + cls + '">' + esc(r) + '</div>';
  h += '<div class="limit" title="不安臨界">臨' + d.lim + '</div>';
  var marks = '';
  if (o.ex) marks += '<img src="img/extra/extra_back.png" title="Exカード' + (o.fakeEx ? '（偽装自殺：主人公はカードをセットできない）' : '') + '">';
  if (o.curse) marks += '<img src="img/extra/extra_a.png" title="呪いカード（憑りついている）">';
  if (V.deadTok && V.deadTok[id]) marks += '<img src="img/tokens/token_01.png" title="死亡済トークン">';
  if (V.friendTok && V.friendTok[id]) marks += '<img src="img/tokens/token_02.png" title="交友済トークン">';
  if (marks) h += '<div class="marks">' + marks + '</div>';
  h += '<div class="cnts">';
  ['par', 'gw', 'intr', 'hope', 'despair', 'guard'].forEach(function (k) { if (o[k]) h += '<span class="cnt" title="' + ENG.KN[k] + '"><img src="' + CNT_IMG[k] + '">' + o[k] + '</span>'; });
  h += '</div><div class="pc">' + placedImgs(t) + '</div>';
  h += '<div class="nm">' + esc(d.name) + (o.dead ? '（死亡）' : '') + '</div></div>';
  return h;
}
function showDetail(id) {
  var d = TL.CHAR[id], o = V.ch[id];
  var h = '<div style="display:flex;gap:8px"><img src="' + (o.dead ? d.imgDead : d.img) + '" style="width:150px;border-radius:6px">';
  h += '<div class="small">' + esc(charTip(id)).replace(/\n/g, '<br>');
  h += '<br><br>' + ['par', 'gw', 'intr', 'hope', 'despair', 'guard'].filter(function (k) { return o[k] || ['par', 'gw', 'intr'].indexOf(k) >= 0; }).map(function (k) { return ENG.KN[k] + ' ' + o[k]; }).join('／') + (o.dead ? '<br>（死亡）' : '') + (o.ex ? '<br>Exカードあり' : '') + (o.curse ? '<br>呪いが憑りついている' : '');
  var r = V.scen.hidden ? knownRole(id) : (ENG.bind(V), ENG.scriptRole(id)); if (r) h += '<br>' + (V.scen.hidden ? '判明役職' : '役職') + '：<b>' + esc(TL.tx.roleN(r)) + '</b><br>' + esc(TL.tx.role(r)).replace(/\n/g, '<br>');
  h += '</div></div>';
  $('detail').innerHTML = h;
}
function areaName(a) { if (a === '*') return '脚本家が決定'; return a.split('|').map(function (x) { return TL.BOARD[x].name; }).join('か'); }
function charTip(id) {
  var d = TL.CHAR[id], s = TL.tx.chN(id) + '　不安臨界 ' + d.lim + '　[' + TL.tx.tags(d.tags).join('・') + ']\n初期エリア：' + areaName(d.area) + (d.forbid.length ? '　禁止エリア：' + d.forbid.map(function (b) { return TL.BOARD[b].name; }).join('・') : '');
  if (d.trait) s += '\n【特性】' + TL.tx.trait(id);
  d.gw.forEach(function (g, i) { s += '\n友好' + g.n + (g.once ? '（每輪迴限1次）' : '') + '：' + TL.tx.gw(id, i); });
  return s;
}

// ---------------------------------------------------------------- 提示面板
function overTitle(o) {
  if (o.winner === 'P') return '🎉 主人公の勝利';
  if (o.winner === 'M') return '💀 脚本家の勝利';
  return '🗡 裏切り者の勝利';
}
function renderPrompt() {
  var p = V.prompt, h = '';
  if (V.over) {
    h = '<div class="title">' + overTitle(V.over) + '</div><div>' + esc(V.over.why) + '</div>';
    if (V.exCard && V.exCard[0]) h += '<div class="small">Exカード：' + [0, 1, 2].map(function (q) { return '主人公' + TL.PROT[q] + '=' + V.exCard[q]; }).join('、') + '</div>';
    h += '<pre class="small">' + esc(SCEN.describe(V.scen)) + '</pre><button class="primary" onclick="openNew()">再來一局</button> <button onclick="saveCurrentScen()">把這個劇本存入劇本庫</button>';
    $('prompt').innerHTML = h; return;
  }
  if (!p) { $('prompt').innerHTML = '<div class="wait">處理中…</div>'; return; }
  var ttl = p.title;
  if (p.h === 'ansRefuse' && p.ctx && p.ctx.ch) ttl = (LANG === 'zh' ? '無視友好：要拒絕 ' + TL.tx.chN(p.ctx.ch) + ' 的能力嗎？\n「' + TL.tx.gw(p.ctx.ch, p.ctx.i) + '」' : p.title);
  h += '<div class="title" style="white-space:pre-wrap">' + esc(ttl) + '</div>';
  if (!myTurn()) {
    SEL.targets = [];
    h += '<div class="wait">等待' + whoName(p.who) + '…</div>';
    $('prompt').innerHTML = h; return;
  }
  if (p.kind === 'mmCards') h += cardPickerHtml('M');
  else if (p.kind === 'pCard') h += cardPickerHtml(p.p);
  else if (p.kind === 'mmAbility') h += mmAbilityHtml();
  else if (p.kind === 'pAbility') h += pAbilityHtml();
  else if (p.kind === 'choice') h += '<div class="btns">' + p.opts.map(function (o, i) { return '<button onclick="ansChoice(' + i + ')">' + esc(o.l) + '</button>'; }).join('') + '</div>';
  else if (p.kind === 'yesno') h += '<div class="btns"><button class="primary" onclick="act({t:\'ans\',v:true})">是</button><button onclick="act({t:\'ans\',v:false})">否</button></div>';
  else if (p.kind === 'nextLoop') h += '<div class="btns"><button class="primary" onclick="act({t:\'ans\',v:1})">開始下一個ループ</button></div>';
  else if (p.kind === 'final') h += finalHtml();
  else if (p.kind === 'culpritGuess') h += culpritHtml();
  $('prompt').innerHTML = h;
  bindPrompt();
}
function whoName(w) { if (isHost() && aiOwns(w)) return w === 'M' ? 'AI 脚本家' : 'AI 主角'; return w === 'M' ? '脚本家' : w === 'P' ? '主人公' : w === 'ALL' ? '任一玩家' : '主人公' + TL.PROT[+w.slice(1)]; }
function ansChoice(i) { act({ t: 'ans', v: V.prompt.opts[i].v }); }

// 出牌
function allTargets(owner) {
  ENG.bind(V);
  return visibleCast().map(function (id) { return 'c:' + id; }).concat(TL.BOARDS.map(function (b) { return 'b:' + b.id; })).filter(function (t) { return ENG.validTarget(V, t, owner); });
}
function needCards(owner) { return owner === 'M' ? ((V.prompt && V.prompt.n) || 3) : 1; }
function cardPickerHtml(owner) {
  if (SEL.owner !== owner) SEL = { owner: owner, plan: [], card: null };
  var deck = ENG.handCards(V, owner).map(function (c) { return TL.card(owner, c); }), need = needCards(owner);
  var h = '<div id="hand">';
  deck.forEach(function (c) {
    var used = !ENG.cardAvail(V, owner, c.id), inPlan = SEL.plan.some(function (x) { return x.c === c.id; });
    h += '<img src="' + TL.cardImg(owner, c.id) + '" data-card="' + c.id + '" class="' + (used || inPlan ? 'used' : '') + (SEL.card === c.id ? ' sel' : '') + '" title="' + esc(c.name) + (c.once ? '（每輪迴限1次）' : '') + (LANG === 'zh' && TL.ZH.card[c.name] ? '：' + TL.ZH.card[c.name] : '') + (used ? '：使用済' : '') + '">';
  });
  h += '</div><div class="small">' + (SEL.card ? '選擇對象（盤面上發光的角色或區域）' : '點選一張卡，再點選對象。') + '</div>';
  h += '<div class="mmPlan">' + SEL.plan.map(function (x, i) { return TL.card(owner, x.c).name + ' → ' + ENG.tName(V, x.t) + ' <a href="#" onclick="unplan(' + i + ');return false">✕</a>'; }).join('<br>') + '</div>';
  h += '<div class="btns"><button class="primary" ' + (SEL.plan.length === need ? '' : 'disabled') + ' onclick="confirmCards()">確定（' + SEL.plan.length + '/' + need + '）</button></div>';
  var tgs = [];
  if (SEL.card) {
    tgs = allTargets(owner).filter(function (t) {
      if (SEL.plan.some(function (x) { return x.t === t; })) return false;
      if (owner !== 'M' && V.placed.some(function (x) { return x.o !== 'M' && x.t === t; })) return false;
      return true;
    });
  }
  SEL.targets = tgs;
  return h;
}
function unplan(i) { SEL.plan.splice(i, 1); render(); }
function confirmCards() {
  if (SEL.owner === 'M') act({ t: 'mmCards', list: SEL.plan.map(function (x) { return { c: x.c, t: x.t }; }) });
  else act({ t: 'pCard', c: SEL.plan[0].c, tg: SEL.plan[0].t });
}
function bindPrompt() {
  Array.prototype.forEach.call(document.querySelectorAll('#hand img'), function (im) {
    im.addEventListener('click', function () {
      if (im.classList.contains('used')) return;
      var need = needCards(SEL.owner);
      if (SEL.plan.length >= need) { if (need === 1) SEL.plan = []; else { toast('已選滿，先移除一張'); return; } }
      SEL.card = im.getAttribute('data-card'); render();
    });
  });
}
function onTarget(t) {
  if (SEL.mode === 'abil') { abilPick(t); return; }
  if (!SEL.card) return;
  SEL.plan.push({ c: SEL.card, t: t }); SEL.card = null; SEL.targets = []; render();
}

// ---------------------------------------------------------------- 能力の対象・追加選択（共通）
function abilSrc() { return SEL.kind === 'mm' ? SEL.ab.src : SEL.ab.ch; }
function abilStep() {
  var a = SEL.ab, p = SEL.p, n = SEL.needs || {};
  if (a.targets && p.tg == null) return 'tg';
  if (n.t2 && p.tg2 == null) return 'tg2';
  if (n.kind && p.kind == null) return 'kind';
  if (n.v && p.v == null) return 'v';
  if (n.b && p.b == null) return 'b';
  return null;
}
function abilOptions(step) {
  var a = SEL.ab, p = SEL.p, n = SEL.needs || {}, src = abilSrc();
  if (step === 'tg') return a.targets.map(function (t) { return { v: t, l: ENG.anyName(V, t) }; });
  if (step === 'tg2') return visibleCast().filter(function (x) { return ENG.alive(x) && V.ch[x].area === V.ch[src].area && x !== src && 'c:' + x !== p.tg; }).map(function (x) { return { v: 'c:' + x, l: cn(x) }; });
  if (step === 'kind') { var ks = n.kind === 'fromT' ? ENG.KINDS.filter(function (k) { return p.tg && V.ch[p.tg.slice(2)][k] > 0; }) : n.kind; return ks.map(function (k) { return { v: k, l: ENG.KN[k] }; }); }
  if (step === 'v') return n.v.map(function (v) { return { v: v, l: v > 0 ? '+1' : '−1' }; });
  if (step === 'b') { var bs = n.b === 'all' ? TL.BOARDS.map(function (b) { return b.id; }) : ENG.adjBoards(V.ch[n.b === 'adjSelf' ? src : p.tg.slice(2)].area); return bs.map(function (b) { return { v: b, l: TL.BOARD[b].name }; }); }
  return [];
}
function startAbil(kind, ab) {
  ENG.bind(V);
  SEL = { mode: 'abil', kind: kind, ab: ab, needs: kind === 'mm' ? ENG.abilityNeeds(V, ab) : (ab.needs || {}), p: {} };
  abilNext();
}
function abilNext() {
  var st = abilStep();
  if (!st) { abilSubmit(); return; }
  SEL.step = st;
  SEL.targets = (st === 'tg' || st === 'tg2') ? abilOptions(st).map(function (o) { return o.v; }).filter(function (t) { return /^[cb]:/.test(t); }) : [];
  render();
}
function abilPick(v) { var st = SEL.step; if (st === 'v') v = +v; SEL.p[st] = v; abilNext(); }
function abilSubmit() {
  var a = SEL.ab, p = SEL.p, base = SEL.kind === 'mm' ? { t: 'mmAbil', k: a.k, src: a.src, i: a.i } : { t: 'gw', ch: a.ch, i: a.i };
  ['tg', 'tg2', 'kind', 'v', 'b'].forEach(function (k) { if (p[k] != null) base[k] = p[k]; });
  act(base);
}
function abilPanelHtml(title) {
  if (SEL.mode !== 'abil' || !SEL.step) return '';
  var st = SEL.step, lbl = { tg: '選擇對象', tg2: '選擇第二個對象（移動目的地）', kind: '選擇指示物種類', v: '+1 或 −1', b: '選擇地點' }[st];
  var h = '<div class="ab ok" style="border-color:#ffd27a"><b>' + esc(title) + '</b>：' + lbl;
  h += '<div class="btns">' + abilOptions(st).map(function (o) { return '<button onclick=\'abilPick(' + JSON.stringify(o.v) + ')\'>' + esc(o.l) + '</button>'; }).join('') + '</div>';
  if (st === 'tg' || st === 'tg2') h += '<div class="small">（也可直接點盤面上發光的對象）</div>';
  h += '<button onclick="SEL={};render()">取消</button></div>';
  return h;
}

// 脚本家能力
function mmAbilityHtml() {
  var list = ENG.mmAbilities(V), h = '';
  if (SEL.mode === 'abil' && SEL.kind === 'mm') h += abilPanelHtml(SEL.ab.l);
  if (!list.length) h += '<div class="small">沒有可用的能力。</div>';
  list.forEach(function (a, i) { h += '<div class="ab ok" onclick="pickMM(' + i + ')">' + esc(a.l) + (a.k === 'puppet' ? '<br><span class="small">' + esc(TL.tx.gw(a.src, a.i)) + '</span>' : '') + '</div>'; });
  h += '<div class="btns"><button class="primary" onclick="act({t:\'mmAbil\',end:1})">結束脚本家能力フェイズ</button></div>';
  return h;
}
function pickMM(i) { startAbil('mm', ENG.mmAbilities(V)[i]); }

// 主人公友好能力
function pAbilityHtml() {
  var list = ENG.gwAbilities(V), h = '<div class="small">點選可用的友好能力（' + (ENG.isBack(V) ? '裏世界：以不安カウンター判定' : '友好カウンター數足夠者') + '）。</div>';
  if (SEL.mode === 'abil' && SEL.kind === 'gw') h = abilPanelHtml(cn(SEL.ab.ch)) + h;
  list.forEach(function (a, i) {
    var txt = a.i < 0 ? a.text : TL.tx.gw(a.ch, a.i);
    h += '<div class="ab ' + (a.ok ? 'ok' : 'no') + '"' + (a.ok ? ' onclick="pickGw(' + i + ')"' : '') + '><b>' + esc(cn(a.ch)) + '</b>' + (a.i < 0 ? '（特性）' : '（友好' + a.n + (a.once ? '・每輪迴限1次' : '') + '）') + (a.ok ? '' : '<span class="why">' + esc(a.why) + '</span>') + '<br>' + esc(txt) + '</div>';
  });
  h += '<div class="btns"><button class="primary" onclick="act({t:\'gw\',end:1})">結束主人公能力フェイズ</button></div>';
  return h;
}
function pickGw(i) { startAbil('gw', ENG.gwAbilities(V)[i]); }

// 最終決戦
function roleChoices(set) {
  var sd = TL.SETS[set], r = ['パーソン'].concat(sd.roleOrder);
  sd.Y.concat(sd.X).forEach(function (x) { Object.keys(x.roles).forEach(function (k) { if (k.indexOf('/') >= 0 && r.indexOf(k) < 0) r.push(k); }); });
  return r;
}
function finalHtml() {
  var roles = roleChoices(V.scen.set);
  var tl = []; ENG.bind(V);
  var h = '<div class="small">為每位角色選擇役職，全部正確即主人公勝利。' + (TL.SETS[V.scen.set].world ? '表／裏會變化的角色請選「表/裏」組合。' : '') + '</div><table class="sch">';
  V.scen.cast.forEach(function (c) {
    var k = knownRole(c.id) || NOTE.roleGuess(c.id);
    h += '<tr><td>' + esc(cn(c.id)) + '</td><td><select id="fg_' + c.id + '">' + roles.map(function (r) { return '<option value="' + r + '"' + (r === (k || 'パーソン') ? ' selected' : '') + '>' + esc(TL.tx.roleN(r)) + '</option>'; }).join('') + '</select></td></tr>';
  });
  h += '</table><div class="btns"><button class="primary" onclick="submitFinal()">提交推理</button></div>';
  return h;
}
function submitFinal() {
  var m = {}; V.scen.cast.forEach(function (c) { m[c.id] = $('fg_' + c.id).value; });
  if (confirm('確定提交？')) act({ t: 'final', map: m });
}
function culpritHtml() {
  var h = '<div class="small">猜中全部事件的犯人，主人公C（裏切り者）單獨獲勝。</div><table class="sch">';
  V.scen.inc.forEach(function (inc, i) {
    var opts = inc.group ? [inc.group] : V.scen.cast.map(function (c) { return c.id; });
    h += '<tr><td>第' + inc.day + '日 ' + esc(TL.tx.incN(inc.name)) + '</td><td><select id="cg_' + i + '">' + opts.map(function (o) { return '<option value="' + o + '">' + esc(/^b:/.test(o) ? TL.BOARD[o.slice(2)].name + 'の群像' : cn(o)) + '</option>'; }).join('') + '</select></td></tr>';
  });
  return h + '</table><div class="btns"><button class="primary" onclick="submitCulprits()">提交</button></div>';
}
function submitCulprits() { var m = {}; V.scen.inc.forEach(function (inc, i) { m[i] = $('cg_' + i).value; }); act({ t: 'culprits', map: m }); }

// ---------------------------------------------------------------- 脚本家面板
function renderMM() {
  var el = $('mmPanel');
  if (SEAT !== 'M' || !V || V.scen.hidden) { el.style.display = 'none'; return; }
  el.style.display = '';
  var h = '<h3>脚本（非公開）' + (V.scen.title ? '：' + esc(V.scen.title) : '') + '</h3><pre class="small">' + esc(SCEN.describe(V.scen)) + '</pre>';
  if (V.scen.guide) h += '<div class="small"><b>脚本家への指針</b>：' + esc(V.scen.guide) + '</div>';
  h += '<div class="btns"><button onclick="saveCurrentScen()">把這個劇本存入劇本庫</button></div>';
  if (isHost() && G && !G.over) {
    h += '<details><summary class="small">手動調整（處理規則外情況，會公開記錄）</summary><div class="row"><select id="manT">' +
      visibleCast().map(function (id) { return '<option value="c:' + id + '">' + esc(cn(id)) + '</option>'; }).join('') +
      TL.BOARDS.map(function (b) { return '<option value="b:' + b.id + '">[' + b.name + ']</option>'; }).join('') + '</select>' +
      '<select id="manF">' + ENG.KINDS.map(function (k) { return '<option value="' + k + '">' + ENG.KN[k] + '</option>'; }).join('') + '</select>' +
      '<button onclick="man(1)">+1</button><button onclick="man(-1)">-1</button></div><div class="row"><button onclick="manK(\'kill\')">死亡</button><button onclick="manK(\'revive\')">蘇生</button>' +
      '<select id="manB">' + TL.BOARDS.map(function (b) { return '<option value="' + b.id + '">' + b.name + '</option>'; }).join('') + '</select><button onclick="manK(\'move\')">移動</button>' +
      (TL.SETS[V.scen.set].ex ? ' Exゲージ <button onclick="act({t:\'manual\',k:\'ex\',v:1})">+1</button><button onclick="act({t:\'manual\',k:\'ex\',v:-1})">-1</button>' : '') + '</div></details>';
  }
  el.innerHTML = h;
}
function man(v) { act({ t: 'manual', k: 'cnt', tg: $('manT').value, f: $('manT').value.charAt(0) === 'b' ? 'intr' : $('manF').value, v: v }); }
function manK(k) { var t = $('manT').value; if (t.charAt(0) !== 'c') { toast('請選擇角色'); return; } act({ t: 'manual', k: k, id: t.slice(2), b: $('manB').value }); }

// ---------------------------------------------------------------- 分頁
Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) {
  b.addEventListener('click', function () { TAB = b.getAttribute('data-tab'); Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (x) { x.classList.toggle('on', x === b); }); renderTab(); });
});
function renderTab() {
  var el = $('tab'), h = '';
  if (TAB === 'note' && V) { NOTE.render(el); return; }
  el.removeAttribute('data-note-key');
  if (!V) { el.innerHTML = '<div class="small">—</div>'; return; }
  var s = V.scen, set = TL.SETS[s.set];
  if (TAB === 'sch') {
    h += '<div><b>' + esc(set.name) + '</b>　' + s.loops + ' ループ × ' + s.days + ' 日' + (s.title ? '　<span class="small">' + esc(s.title) + '</span>' : '') + '</div>';
    h += '<div class="small">ルールY 1 個、ルールX ' + set.nX + ' 個</div>';
    h += '<table class="sch"><tr><th>日</th><th>事件</th><th>本ループ</th><th>過去ループ</th></tr>';
    s.inc.forEach(function (inc, i) {
      var now = V.incLog.filter(function (x) { return x.idx === i && x.loop === V.loop; }).length;
      var past = V.incLog.filter(function (x) { return x.idx === i && x.loop !== V.loop; }).map(function (x) { return x.loop; });
      var cul = (V.known || []).filter(function (k) { return k.k === 'culprit' && k.idx === i; })[0];
      h += '<tr class="' + (now ? 'occ' : '') + '"><td>' + inc.day + '</td><td title="' + esc(TL.tx.inc(inc.name)) + '">' + esc(TL.tx.incN(inc.name)) + (inc.group ? '<br><span class="small">群像：' + esc(SCEN.cName(inc.group)) + '</span>' : '') + (cul ? '<br><span class="small">犯人：' + esc(SCEN.cName(cul.ch)) + '</span>' : '') + (inc.culprit && SEAT === 'M' ? '<br><span class="small" style="color:#ff9fbf">犯人：' + esc(SCEN.cName(inc.culprit)) + (inc.pub ? '（真：' + esc(inc.name) + '）' : '') + '</span>' : '') + '</td><td>' + (now ? '発生' : (V.day >= inc.day ? '—' : '')) + '</td><td>' + (past.length ? '第' + past.join(',') + 'ループ発生' : '') + '</td></tr>';
    });
    h += '</table>';
    h += '<div class="small" style="margin-top:6px">登場人物：' + s.cast.map(function (c) { return esc(cn(c.id)); }).join('、') + '</div>';
    if (s.note) h += '<div class="small">' + esc(s.note) + '</div>';
  } else if (TAB === 'known') {
    h += '<div class="known">';
    if (!V.known || !V.known.length) h += '<div class="small">尚無判明情報。</div>';
    (V.known || []).forEach(function (k) {
      if (k.k === 'role') h += '<div>第' + k.loop + 'ループ：' + esc(cn(k.ch)) + ' ＝ <b>' + esc(k.role) + '</b> <span class="small">' + esc(k.why) + '</span></div>';
      if (k.k === 'culprit') h += '<div>第' + k.loop + 'ループ：第' + s.inc[k.idx].day + '日「' + esc(s.inc[k.idx].pub || s.inc[k.idx].name) + '」の犯人 ＝ <b>' + esc(SCEN.cName(k.ch)) + '</b></div>';
      if (k.k === 'same') h += '<div>第' + k.loop + 'ループ：' + esc(cn(k.ch)) + ' と同じ役職 ＝ <b>' + esc(k.list.length ? k.list.map(cn).join('、') : 'なし') + '</b></div>';
      if (k.k === 'ruleX') h += '<div>第' + k.loop + 'ループ：ルールX「<b>' + esc(k.name) + '</b>」が使われている</div>';
    });
    h += '</div>';
  } else if (TAB === 'ref') {
    h += REF.html(V, false);
  } else if (TAB === 'log') {
    h += '<div id="log">' + V.log.map(function (l) { return '<div class="' + (l.s ? 's' : '') + '">' + esc(l.m) + '</div>'; }).join('') + '</div>';
  }
  el.innerHTML = h;
  var lg = $('log'); if (lg) lg.scrollTop = lg.scrollHeight;
}
function roleList(r) { return Object.keys(r.roles).map(function (k) { return k + '×' + r.roles[k]; }).join('、'); }

// ======================================================================
// 新遊戲
// ======================================================================
function openNew() {
  if (REF.isWide()) REF.closeWide();
  var h = '<h2>新遊戲</h2>';
  h += '<div class="row"><b>模式</b><label><input type="radio" name="nm" value="ai" ' + (CFG.mode === 'ai' ? 'checked' : '') + '> 單人：AI 當脚本家（隨機脚本）</label>' +
    '<label><input type="radio" name="nm" value="hot" ' + (CFG.mode === 'hot' ? 'checked' : '') + '> 同一台電腦（人類脚本家，切換視角）</label>' +
    '<label><input type="radio" name="nm" value="net" ' + (CFG.mode === 'net' ? 'checked' : '') + '> 連線房主</label></div>';
  h += '<div class="row" id="netAiRow"><label><input type="checkbox" id="nAi" ' + (CFG.ai ? 'checked' : '') + '> 連線時由 AI 當脚本家（所有人當主人公合作）</label></div>';
  h += '<div class="row"><b>主角 AI</b>' + [0, 1, 2].map(function (i) { return '<label><input type="checkbox" id="nPA' + i + '"' + ((CFG.pAI || [])[i] ? ' checked' : '') + '> 主人公' + TL.PROT[i] + '</label>'; }).join('') +
    '<span class="small">（勾選的主角由電腦操作；全勾＋人類脚本家＝你當脚本家對抗 AI 主角，全勾＋AI 脚本家＝觀戰）</span></div>';
  h += '<div class="row"><b>惨劇セット</b><select id="nSet">' + TL.SET_ORDER.map(function (k) { return '<option value="' + k + '">' + TL.SETS[k].name + (k === 'FS' ? '（入門）' : '') + '</option>'; }).join('') + '</select>' +
    '<b>難度</b><select id="nDiff"><option value="1">易（5ループ）</option><option value="2" selected>普通（4ループ）</option><option value="3">難（3ループ）</option></select></div>';
  h += '<div class="row"><b>脚本</b><label><input type="radio" name="ns" value="rnd" checked> 隨機產生</label><label><input type="radio" name="ns" value="edit"> 自訂（脚本編輯器）</label><label><input type="radio" name="ns" value="lib"> 劇本庫（<span id="libCnt">' + LIB.all().length + '</span>）</label></div>';
  h += '<div id="edWrap"></div><div id="libWrap"></div>';
  h += '<div class="btns"><button class="primary" onclick="startNew()">開始</button><button onclick="closeModal()">取消</button></div>';
  $('modalBox').innerHTML = h; $('modal').style.display = 'flex';
  function upd() {
    var m = document.querySelector('input[name=nm]:checked').value;
    $('netAiRow').style.display = m === 'net' ? '' : 'none';
    var ns = document.querySelector('input[name=ns]:checked').value, ed = ns === 'edit';
    var aiM = m === 'ai' || (m === 'net' && $('nAi').checked);
    document.querySelector('input[name=ns][value=edit]').disabled = aiM;
    if (aiM && ed) { document.querySelector('input[name=ns][value=rnd]').checked = true; ed = false; ns = 'rnd'; }
    if (ed && !$('edWrap').innerHTML) ED.open($('nSet').value);
    if (!ed) { $('edWrap').innerHTML = ''; ED.libId = null; }
    if (ns === 'lib') LIBUI.render(); else $('libWrap').innerHTML = '';
    $('nDiff').disabled = ns !== 'rnd';
  }
  Array.prototype.forEach.call(document.querySelectorAll('#modalBox input'), function (x) { x.addEventListener('change', upd); });
  $('nSet').addEventListener('change', function () { if ($('edWrap').innerHTML) ED.open($('nSet').value); });
  upd();
}
function closeModal() { if (REF.isWide()) REF.closeWide(); $('modal').style.display = 'none'; }
function startNew() {
  var m = document.querySelector('input[name=nm]:checked').value;
  var set = $('nSet').value, diff = +$('nDiff').value;
  var s;
  var ns = document.querySelector('input[name=ns]:checked').value;
  if (ns === 'edit') {
    s = ED.read(); var e = SCEN.validate(JSON.parse(JSON.stringify(s)));
    if (e.length) { alert('脚本有問題：\n' + e.join('\n')); return; }
  } else if (ns === 'lib') {
    if (!LIBUI.sel || !LIB.get(LIBUI.sel)) { alert('請先在劇本庫中選擇一個劇本'); return; }
    s = LIB.scen(LIBUI.sel); var e2 = SCEN.validate(JSON.parse(JSON.stringify(s)));
    if (e2.length) { alert('劇本有問題：\n' + e2.join('\n')); return; }
  } else s = SCEN.random(set, diff);
  if (!s) { alert('產生脚本失敗，請再試一次'); return; }
  CFG.mode = m;
  CFG.ai = m === 'ai' || (m === 'net' && $('nAi').checked);
  CFG.pAI = [0, 1, 2].map(function (i) { return $('nPA' + i).checked; });
  if (m !== 'net') leaveRoom(true);
  NET.host = true;
  SEAT = CFG.ai ? 'P' : (m === 'hot' ? 'M' : SEAT);
  if (m === 'net' && !CFG.ai && SEAT === 'P') SEAT = 'M';
  if (!CFG.ai && pAIAll()) SEAT = 'M';
  SEL = {};
  G = ENG.newGame(s, {});
  closeModal();
  changed();
  if (m === 'net' && !NET.peer) hostRoom();
}

// ---------------------------------------------------------------- 筆記（只存在這台電腦、這個座位；不會傳給其他玩家）
var NOTE = {
  key: function () { return 'TL_NOTE_' + ((V && V.gid) || 'default') + '_' + SEAT; },
  data: function () { try { return JSON.parse(localStorage.getItem(NOTE.key())) || {}; } catch (e) { return {}; } },
  put: function (f) { var d = NOTE.data(); f(d); d.t = Date.now(); try { localStorage.setItem(NOTE.key(), JSON.stringify(d)); } catch (e) {} NOTE.prune(); },
  prune: function () { // 只保留最近 30 局的筆記
    try { var ks = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^TL_NOTE_/.test(k)) ks.push(k); }
      if (ks.length <= 30) return; ks.map(function (k) { var d = {}; try { d = JSON.parse(localStorage.getItem(k)) || {}; } catch (e) {} return { k: k, t: d.t || 0 }; }).sort(function (a, b) { return a.t - b.t; }).slice(0, ks.length - 30).forEach(function (x) { localStorage.removeItem(x.k); }); } catch (e) {}
  },
  roleGuess: function (id) { var r = (NOTE.data().role || {})[id]; return r || null; },
  ST: ['', '○', '✕', '？'],
  render: function (el) {
    var key = NOTE.key();
    if (el.getAttribute('data-note-key') === key) { NOTE.refreshKnown(); return; }   // 輸入中不重繪
    el.setAttribute('data-note-key', key);
    var d = NOTE.data(), s = V.scen, sd = TL.SETS[s.set], roles = roleChoices(s.set);
    var h = '<div class="small">筆記只存在這台電腦、目前的視角（' + esc(SEAT === 'M' ? '脚本家' : SEAT === 'P' ? '主人公（全員）' : '主人公' + TL.PROT[+SEAT.charAt(1)]) + '），不會傳給其他玩家。最後的戰鬥會自動帶入你猜的身分。</div>';
    h += '<h4 class="nh">身分推理</h4><table class="sch note"><tr><th>角色</th><th>猜測身分</th><th>備註</th></tr>';
    s.cast.forEach(function (c) {
      var g = (d.role || {})[c.id] || '';
      h += '<tr><td>' + esc(cn(c.id)) + '<span class="small nk" data-nk="' + c.id + '"></span></td><td><select data-role="' + c.id + '"><option value="">—</option>' + roles.map(function (r) { return '<option value="' + r + '"' + (r === g ? ' selected' : '') + '>' + esc(TL.tx.roleN(r)) + '</option>'; }).join('') + '</select></td>' +
        '<td><input data-cn="' + c.id + '" value="' + esc((d.cn || {})[c.id] || '') + '" style="width:100%"></td></tr>';
    });
    h += '</table>';
    h += '<h4 class="nh">事件犯人</h4><table class="sch note"><tr><th>日</th><th>事件</th><th>猜測犯人</th></tr>';
    s.inc.forEach(function (inc, i) {
      var g = (d.cul || {})[i] || '';
      var opts = inc.group ? [inc.group] : s.cast.map(function (c) { return c.id; });
      h += '<tr><td>' + inc.day + '</td><td>' + esc(TL.tx.incN(inc.name)) + '</td><td><select data-cul="' + i + '"><option value="">—</option>' + opts.map(function (o) { return '<option value="' + o + '"' + (o === g ? ' selected' : '') + '>' + esc(SCEN.cName(o)) + '</option>'; }).join('') + '</select></td></tr>';
    });
    h += '</table>';
    h += '<h4 class="nh">規則候補 <span class="small">（點一下切換：○可能／✕排除／？存疑）</span></h4><div class="ruleNote">';
    [['Y', sd.Y], ['X', sd.X]].forEach(function (g) {
      h += '<div><b>規則' + g[0] + '</b> ' + g[1].map(function (r) { var st = (d.rule || {})[r.name] || 0; return '<span class="rn st' + st + '" data-rule="' + esc(r.name) + '" title="' + esc(TL.tx.rule(r) || '') + '">' + NOTE.ST[st] + esc(TL.tx.ruleN(r.name)) + '</span>'; }).join('') + '</div>';
    });
    h += '</div><h4 class="nh">自由筆記</h4><textarea id="noteFree" rows="8" style="width:100%" placeholder="每輪迴的發現、懷疑、作戰…">' + esc(d.free || '') + '</textarea>';
    h += '<div class="btns"><button onclick="NOTE.stamp()">插入目前輪迴／日</button><button onclick="NOTE.clear()">清空筆記</button></div>';
    el.innerHTML = h;
    el.querySelectorAll('select[data-role]').forEach(function (x) { x.addEventListener('change', function () { NOTE.put(function (d) { (d.role = d.role || {})[x.getAttribute('data-role')] = x.value; }); }); });
    el.querySelectorAll('select[data-cul]').forEach(function (x) { x.addEventListener('change', function () { NOTE.put(function (d) { (d.cul = d.cul || {})[x.getAttribute('data-cul')] = x.value; }); }); });
    el.querySelectorAll('input[data-cn]').forEach(function (x) { x.addEventListener('input', function () { NOTE.put(function (d) { (d.cn = d.cn || {})[x.getAttribute('data-cn')] = x.value; }); }); });
    el.querySelectorAll('.rn').forEach(function (x) { x.addEventListener('click', function () { var n = x.getAttribute('data-rule'), st; NOTE.put(function (d) { d.rule = d.rule || {}; st = ((d.rule[n] || 0) + 1) % 4; d.rule[n] = st; }); x.className = 'rn st' + st; x.textContent = NOTE.ST[st] + TL.tx.ruleN(n); }); });
    $('noteFree').addEventListener('input', function () { var v = this.value; NOTE.put(function (d) { d.free = v; }); });
    NOTE.refreshKnown();
  },
  refreshKnown: function () { // 已判明的身分顯示在角色名旁
    document.querySelectorAll('.nk').forEach(function (x) { var r = knownRole(x.getAttribute('data-nk')); x.textContent = r ? '（判明：' + r + '）' : ''; });
  },
  stamp: function () { var t = $('noteFree'), s = '【第' + V.loop + 'ループ 第' + V.day + '日】'; t.value += (t.value && !/\n$/.test(t.value) ? '\n' : '') + s; t.dispatchEvent(new Event('input')); t.focus(); },
  clear: function () { if (!confirm('清空這一局的筆記？')) return; try { localStorage.removeItem(NOTE.key()); } catch (e) {} $('tab').removeAttribute('data-note-key'); renderTab(); }
};

// ---------------------------------------------------------------- 劇本庫
function saveCurrentScen() {
  var sc = (G && isHost()) ? G.scen : V.scen;
  if (!sc || sc.hidden) { toast('看不到完整劇本'); return; }
  var nm = prompt('劇本名稱', sc.title && sc.title !== '隨機脚本' ? sc.title : ''); if (!nm) return;
  if (LIB.save(nm, sc)) toast('已存入劇本庫：' + nm);
}
var LIBUI = {
  sel: null,
  render: function () {
    var l = LIB.all(), h = '<div class="ed">';
    if (!l.length) h += '<div class="small">劇本庫是空的。可以在「自訂（脚本編輯器）」輸入劇本後按「存入劇本庫」，或在下方匯入。</div>';
    else {
      h += '<table class="sch libT"><tr><th></th><th>劇本</th><th>惨劇セット</th><th>規模</th><th></th></tr>';
      TL.SET_ORDER.forEach(function (k) {
        l.filter(function (x) { return x.set === k; }).forEach(function (x) {
          var s = x.s;
          h += '<tr class="' + (LIBUI.sel === x.id ? 'libSel' : '') + '"><td><input type="radio" name="libPick" value="' + x.id + '"' + (LIBUI.sel === x.id ? ' checked' : '') + ' onchange="LIBUI.pick(this.value)"></td><td>' + esc(x.name) + '</td><td>' + esc(TL.SETS[k].abbr || k) + '</td><td>' + s.loops + 'L×' + s.days + '日・' + s.cast.length + '人</td>' +
            '<td><button onclick="LIBUI.edit(\'' + x.id + '\')">編輯</button><button onclick="LIBUI.code(\'' + x.id + '\')">代碼</button><button onclick="LIBUI.del(\'' + x.id + '\')">刪除</button></td></tr>';
        });
      });
      h += '</table>';
      h += '<div class="small">選好劇本後按「開始」。劇本存在這台電腦的瀏覽器裡；換瀏覽器或清除資料前請先匯出備份。</div>';
    }
    h += '<details style="margin-top:6px"><summary>匯入／匯出</summary><div class="row"><button onclick="LIB.exportFile()"' + (l.length ? '' : ' disabled') + '>匯出全部（JSON 檔）</button> 匯入檔案 <input type="file" id="libFile" accept=".json,.txt"></div>' +
      '<div class="row"><textarea id="libText" rows="3" style="width:100%" placeholder="貼上劇本代碼（TLS1:…）或 JSON"></textarea></div><div class="btns"><button onclick="LIBUI.importText()">匯入貼上的內容</button></div></details>';
    $('libWrap').innerHTML = h + '</div>';
    if ($('libCnt')) $('libCnt').textContent = l.length;
    var f = $('libFile'); if (f) f.addEventListener('change', function () { var file = f.files[0]; if (!file) return; var r = new FileReader(); r.onload = function () { LIBUI.report(LIB.importText(r.result)); }; r.readAsText(file); });
  },
  pick: function (id) { LIBUI.sel = id; var it = LIB.get(id); if (it) $('nSet').value = it.set; LIBUI.render(); },
  edit: function (id) {
    var it = LIB.get(id); if (!it) return;
    if (document.querySelector('input[name=nm][value=ai]').checked) document.querySelector('input[name=nm][value=hot]').checked = true;
    $('nAi').checked = false;
    document.querySelector('input[name=ns][value=edit]').disabled = false;
    document.querySelector('input[name=ns][value=edit]').checked = true;
    $('libWrap').innerHTML = ''; $('nSet').value = it.set;
    ED.load(JSON.parse(JSON.stringify(it.s)), id);
  },
  code: function (id) { var c = LIB.code(id); prompt('劇本代碼（可複製給別人，在「匯入」貼上）', c); },
  del: function (id) { var it = LIB.get(id); if (it && confirm('刪除劇本「' + it.name + '」？')) { LIB.del(id); if (LIBUI.sel === id) LIBUI.sel = null; LIBUI.render(); } },
  importText: function () { LIBUI.report(LIB.importText($('libText').value)); },
  report: function (r) { alert('匯入 ' + r.ok + ' 個劇本' + (r.bad.length ? '\n\n無法匯入：\n' + r.bad.join('\n') : '')); LIBUI.render(); }
};

// ---------------------------------------------------------------- 脚本編輯器
var ED = {
  open: function (set) {
    var sd = TL.SETS[set], roles = roleChoices(set);
    var h = '<div class="ed"><div class="row">ループ <input id="edLoops" type="number" min="1" max="8" value="4" style="width:50px"> 日數 <input id="edDays" type="number" min="2" max="8" value="6" style="width:50px">' +
      ' ルールY <select id="edY">' + sd.Y.map(function (r) { return '<option>' + r.name + '</option>'; }).join('') + '</select>';
    for (var i = 0; i < sd.nX; i++) h += ' ルールX' + (i + 1) + ' <select id="edX' + i + '">' + sd.X.map(function (r, j) { return '<option' + (j === i ? ' selected' : '') + '>' + r.name + '</option>'; }).join('') + '</select>';
    h += ' <span id="edMinusW">マイナス人數 <select id="edMinus"><option>0</option><option>1</option><option selected>2</option></select></span>';
    h += ' <span id="edY2W">狂った真実の変化先 <select id="edY2">' + sd.Y.map(function (r) { return '<option>' + r.name + '</option>'; }).join('') + '</select></span>';
    h += ' <span id="edLiarW">嘘憑き追加 <select id="edLiar"><option value="">（なし）</option><option>キラー</option><option>クロマク</option><option>フラグメント</option></select></span>';
    h += ' <button onclick="ED.fillRandom()">隨機填入</button></div>';
    h += '<div class="row">劇本名稱 <input id="edTitle" style="width:220px" placeholder="例：第一個惨劇"> <button onclick="ED.saveLib()">存入劇本庫</button><span class="small" id="edLibMsg"></span></div>';
    h += '<div class="row">脚本家への指針（非公開） <textarea id="edGuide" rows="2" style="width:70%"></textarea></div>';
    h += '<div class="small" id="edNeed"></div>';
    h += '<table><tr><th>登場</th><th>角色</th><th>役職</th><th>設定</th></tr>';
    TL.CHARS.forEach(function (c) {
      if (c.spawn) return;
      h += '<tr><td><input type="checkbox" id="edC_' + c.id + '"></td><td title="' + esc(charTip(c.id)) + '">' + c.name + '<span class="small">（臨' + c.lim + '）</span></td><td><select id="edR_' + c.id + '">' + roles.map(function (r) { return '<option value="' + r + '">' + r + '</option>'; }).join('') + '</select></td><td>';
      if (c.id === 'boss') h += 'テリトリー <select id="edTurf">' + TL.BOARDS.map(function (b) { return '<option value="' + b.id + '">' + b.name + '</option>'; }).join('') + '</select>';
      if (c.id === 'god') h += '登場ループ <input id="edGod" type="number" min="1" max="8" value="1" style="width:40px">';
      if (c.id === 'transfer') h += '登場日 <input id="edTransfer" type="number" min="1" max="8" value="2" style="width:40px">';
      if (c.id === 'copycat') h += '複製對象 <select id="edCopy">' + TL.CHARS.filter(function (x) { return x.id !== 'copycat' && !x.spawn; }).map(function (x) { return '<option value="' + x.id + '">' + x.name + '</option>'; }).join('') + '</select>';
      if (c.id === 'parttime') h += '<span class="small">（役職は隱藏，由アルバイト？繼承）</span>';
      h += '</td></tr>';
    });
    h += '</table><b>事件</b><table id="edInc"></table><button onclick="ED.addInc()">＋事件</button>';
    h += '<div class="small" id="edErr" style="color:#ff8080"></div></div>';
    $('edWrap').innerHTML = h;
    ED.set = set; ED.incs = [];
    $('edWrap').addEventListener('change', ED.check);
    ED.check();
  },
  addInc: function (inc) {
    var sd = TL.SETS[ED.set], i = ED.incs.length; ED.incs.push(1);
    var tr = document.createElement('tr'); tr.id = 'edI' + i;
    var cul = TL.CHARS.filter(function (c) { return !c.spawn; }).map(function (c) { return '<option value="' + c.id + '"' + (inc && inc.culprit === c.id ? ' selected' : '') + '>' + c.name + '</option>'; }).join('') +
      TL.BOARDS.map(function (b) { return '<option value="b:' + b.id + '"' + (inc && inc.culprit === 'b:' + b.id ? ' selected' : '') + '>[' + b.name + 'の群像]</option>'; }).join('');
    tr.innerHTML = '<td>第<input type="number" min="1" max="8" value="' + (inc ? inc.day : i + 2) + '" style="width:40px" class="edDay">日</td><td><select class="edName">' + sd.incidents.map(function (n) { return '<option' + (inc && inc.name === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></td><td>犯人 <select class="edCul">' + cul + '</select></td>' +
      '<td class="edPubW">公開名 <select class="edPub"><option value="">（同じ）</option>' + sd.incidents.filter(function (n) { return n !== '偽装事件'; }).map(function (n) { return '<option' + (inc && inc.pub === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></td><td><button onclick="this.closest(\'tr\').remove();ED.check()">✕</button></td>';
    $('edInc').appendChild(tr); ED.check();
  },
  read: function () {
    var sd = TL.SETS[ED.set], s = { set: ED.set, loops: +$('edLoops').value, days: +$('edDays').value, Y: $('edY').value, X: [], cast: [], inc: [], title: ($('edTitle') && $('edTitle').value.trim()) || '自訂脚本' };
    if ($('edGuide') && $('edGuide').value.trim()) s.guide = $('edGuide').value.trim();
    for (var i = 0; i < sd.nX; i++) s.X.push($('edX' + i).value);
    var xr = s.X.map(function (n) { return SCEN.rule(ED.set, 'X', n) || {}; });
    if (s.X.indexOf('最低の脚本') >= 0) s.minusN = +$('edMinus').value;
    if (xr.some(function (x) { return x.madTruth; })) s.Y2 = $('edY2').value;
    if (xr.some(function (x) { return x.liar; }) && $('edLiar').value) s.liarAdd = $('edLiar').value;
    TL.CHARS.forEach(function (c) {
      if (c.spawn || !$('edC_' + c.id).checked) return;
      var o = { id: c.id, role: $('edR_' + c.id).value };
      if (c.id === 'boss') o.turf = $('edTurf').value;
      if (c.id === 'god') o.godLoop = +$('edGod').value;
      if (c.id === 'transfer') o.transferDay = +$('edTransfer').value;
      if (c.id === 'copycat') o.copyOf = $('edCopy').value;
      s.cast.push(o);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#edInc tr'), function (tr) {
      var o = { day: +tr.querySelector('.edDay').value, name: tr.querySelector('.edName').value, culprit: tr.querySelector('.edCul').value };
      if (o.name === '偽装事件' && tr.querySelector('.edPub').value) o.pub = tr.querySelector('.edPub').value;
      s.inc.push(o);
    });
    s.inc.sort(function (a, b) { return a.day - b.day; });
    return s;
  },
  check: function () {
    var s = ED.read();
    var xr = s.X.map(function (n) { return SCEN.rule(ED.set, 'X', n) || {}; });
    $('edMinusW').style.display = s.X.indexOf('最低の脚本') >= 0 ? '' : 'none';
    $('edY2W').style.display = xr.some(function (x) { return x.madTruth; }) ? '' : 'none';
    $('edLiarW').style.display = xr.some(function (x) { return x.liar; }) ? '' : 'none';
    Array.prototype.forEach.call(document.querySelectorAll('#edInc tr'), function (tr) { tr.querySelector('.edPubW').style.visibility = tr.querySelector('.edName').value === '偽装事件' ? 'visible' : 'hidden'; });
    var need = SCEN.requiredRoles(s);
    $('edNeed').textContent = '需要的役職：' + Object.keys(need).map(function (r) { return r + '×' + need[r]; }).join('、');
    $('edErr').textContent = SCEN.validate(JSON.parse(JSON.stringify(s))).join(' ／ ');
  },
  saveLib: function () {
    var s = ED.read(), e = SCEN.validate(JSON.parse(JSON.stringify(s)));
    if (e.length && !confirm('劇本還有問題：\n' + e.slice(0, 5).join('\n') + '\n\n仍要存入劇本庫嗎？')) return;
    if (!$('edTitle').value.trim()) { var nm = prompt('劇本名稱', s.title === '自訂脚本' ? '' : s.title); if (!nm) return; $('edTitle').value = nm; s.title = nm; }
    var id = LIB.save(s.title, s, ED.libId);
    if (id) { ED.libId = id; $('edLibMsg').textContent = '　已存入劇本庫：' + s.title; }
  },
  load: function (s, id) {
    ED.open(s.set); ED.fill(s); ED.libId = id || null;
    $('edTitle').value = s.title && s.title !== '自訂脚本' && s.title !== '隨機脚本' ? s.title : '';
    $('edGuide').value = s.guide || '';
    ED.check();
  },
  fillRandom: function () { var s = SCEN.random(ED.set, 2); if (s) ED.fill(s); },
  fill: function (s) {
    s = JSON.parse(JSON.stringify(s));
    $('edLoops').value = s.loops; $('edDays').value = s.days; $('edY').value = s.Y;
    s.X.forEach(function (x, i) { $('edX' + i).value = x; });
    if (s.minusN != null) $('edMinus').value = s.minusN;
    s.cast.forEach(function (c) { var t = TL.splitRole(c.role); if (t.back) { c.role = t.front; c.back = t.back; } });
    if (s.Y2) $('edY2').value = s.Y2;
    $('edLiar').value = s.liarAdd || '';
    TL.CHARS.forEach(function (c) { if (c.spawn) return; $('edC_' + c.id).checked = false; $('edR_' + c.id).value = 'パーソン'; });
    s.cast.forEach(function (c) { $('edC_' + c.id).checked = true; $('edR_' + c.id).value = SCEN.roleStr(c); if (c.turf) $('edTurf').value = c.turf; if (c.godLoop) $('edGod').value = c.godLoop; if (c.transferDay) $('edTransfer').value = c.transferDay; if (c.copyOf) $('edCopy').value = c.copyOf; });
    $('edInc').innerHTML = ''; ED.incs = [];
    s.inc.forEach(function (i) { ED.addInc(i); });
    ED.check();
  }
};

// ======================================================================
// 連線（PeerJS）：房主執行規則，客戶端只收自己座位的視圖
// ======================================================================
function peerOpts() {
  var q = new URLSearchParams(location.search), o = { debug: 1 };
  if (q.get('peerhost')) { o.host = q.get('peerhost'); o.port = +(q.get('peerport') || 9000); o.path = q.get('peerpath') || '/'; o.secure = false; }
  return o;
}
function netStat(s) { $('netStat').textContent = s; }
function openNet() {
  if (REF.isWide()) REF.closeWide();
  var h = '<h2>連線</h2><div class="small">房主負責執行規則與保存隱藏資訊（建議由脚本家開房；若 AI 當脚本家，任一主人公開房即可）。</div>';
  h += '<div class="row"><button onclick="closeModal();openNew();document.querySelector(\'input[name=nm][value=net]\').click()">開房（新遊戲）</button>' + (G && isHost() ? '<button onclick="CFG.mode=\'net\';hostRoom();closeModal()">用目前這局開房</button>' : '') + '</div>';
  h += '<div class="row">加入房間代碼 <input id="joinId" style="width:90px" value="' + esc(NET.code) + '"> 座位 <select id="joinSeat"><option value="P0">主人公A</option><option value="P1">主人公B</option><option value="P2">主人公C</option><option value="P">主人公（全員）</option><option value="M">脚本家</option></select><button class="primary" onclick="joinRoom()">加入</button></div>';
  h += '<div class="row"><button onclick="leaveRoom();closeModal()">離開連線</button><button onclick="closeModal()">關閉</button></div>';
  $('modalBox').innerHTML = h; $('modal').style.display = 'flex';
}
function hostRoom() {
  if (typeof Peer === 'undefined') { alert('PeerJS 載入失敗（需要網路）'); return; }
  leaveRoom(true);
  CFG.mode = 'net'; NET.host = true;
  var code = String(Math.floor(100000 + Math.random() * 900000)); NET.code = code;
  NET.peer = new Peer('tlsim-' + code, peerOpts());
  NET.peer.on('open', function () { netStat('房主・代碼 ' + code); toast('房間代碼：' + code); });
  NET.peer.on('connection', function (conn) { wireConn(conn); });
  NET.peer.on('error', function (err) { netStat('連線錯誤：' + err.type); });
  render();
}
function joinRoom() {
  if (typeof Peer === 'undefined') { alert('PeerJS 載入失敗（需要網路）'); return; }
  var code = $('joinId').value.trim(); if (!code) { alert('請輸入房間代碼'); return; }
  var seat = $('joinSeat').value;
  leaveRoom(true);
  CFG.mode = 'net'; NET.host = false; NET.code = code; SEAT = seat; G = null;
  NET.peer = new Peer(peerOpts());
  NET.peer.on('open', function () {
    var c = NET.peer.connect('tlsim-' + code, { reliable: true });
    wireConn(c); netStat('連線中…');
  });
  NET.peer.on('error', function (err) { netStat('連線錯誤：' + err.type); });
  closeModal();
}
function wireConn(conn) {
  conn.on('open', function () {
    NET.conns.push(conn);
    if (NET.host) { conn.seat = 'P'; netStat('房主・代碼 ' + NET.code + '・' + (NET.conns.length + 1) + ' 人'); }
    else { conn.send({ t: 'hello', seat: SEAT }); netStat('已加入 ' + NET.code + '（' + whoName(SEAT === 'P' ? 'P' : SEAT) + '）'); }
  });
  conn.on('data', function (m) {
    if (!m) return;
    if (NET.host) {
      if (m.t === 'hello') { conn.seat = m.seat; sendView(conn); }
      else if (m.t === 'act') {
        if (!G) return;
        var err = ENG.apply(G, conn.seat, m.a);
        if (err) conn.send({ t: 'err', e: err }); else changed();
      }
    } else {
      if (m.t === 'view') { V = m.v; render(); }
      else if (m.t === 'err') toast(m.e);
    }
  });
  conn.on('close', function () {
    NET.conns = NET.conns.filter(function (c) { return c !== conn; });
    netStat(NET.host ? '房主・代碼 ' + NET.code + '・' + (NET.conns.length + 1) + ' 人' : '已離線');
  });
}
function sendView(c) { if (G && c.open) c.send({ t: 'view', v: ENG.view(G, c.seat || 'P') }); }
function broadcast() { if (NET.host) NET.conns.forEach(sendView); }
function sendHost(m) { var c = NET.conns[0]; if (c && c.open) c.send(m); else toast('尚未連上房主'); }
function leaveRoom(quiet) {
  NET.conns.forEach(function (c) { try { c.close(); } catch (e) {} });
  NET.conns = [];
  if (NET.peer) { try { NET.peer.destroy(); } catch (e) {} }
  NET.peer = null;
  if (!quiet) { netStat('本機模式'); if (!NET.host) { NET.host = true; CFG.mode = 'hot'; try { G = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { G = null; } refreshView(); } }
}

// ======================================================================
// 初始化
// ======================================================================
$('btnNew').addEventListener('click', openNew);
$('btnLang').textContent = LANG === 'zh' ? '效果：中文' : '効果：日本語';
$('btnLang').addEventListener('click', function () { LANG = LANG === 'zh' ? 'ja' : 'zh'; try { localStorage.setItem('TL_LANG', LANG); } catch (e) {} this.textContent = LANG === 'zh' ? '效果：中文' : '効果：日本語'; render(); });
$('btnNet').addEventListener('click', openNet);
$('seatSel').addEventListener('change', function () {
  var v = this.value;
  if (CFG.mode === 'net' && !NET.host) { SEAT = v; sendHost({ t: 'hello', seat: v }); return; }
  if (v === 'M' && CFG.ai) { toast('AI 當脚本家時無法切換到脚本家視角'); this.value = SEAT; return; }
  if (v === 'M' && SEAT !== 'M' && G && !G.over && !confirm('切換到脚本家視角會看到非公開資訊，確定？')) { this.value = SEAT; return; }
  SEAT = v; SEL = {}; refreshView();
});
(function init() {
  try { CFG = JSON.parse(localStorage.getItem(CFG_KEY)) || CFG; } catch (e) {}
  if (!CFG.pAI) CFG.pAI = [false, false, false];
  try { G = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { G = null; }
  if (G && G.v !== 2) G = null;
  if (CFG.mode === 'net') CFG.mode = CFG.ai ? 'ai' : 'hot';
  SEAT = CFG.ai ? 'P' : (localStorage.getItem('TL_SIM_SEAT') || 'P');
  var q = new URLSearchParams(location.search);
  refreshView();
  scheduleAI();
  if (q.get('room')) { openNet(); $('joinId').value = q.get('room'); }
  else if (!G) openNew();
})();
window.addEventListener('beforeunload', function () { try { localStorage.setItem('TL_SIM_SEAT', SEAT); } catch (e) {} });
