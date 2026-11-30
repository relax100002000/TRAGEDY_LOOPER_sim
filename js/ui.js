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
var CNT_IMG = { gw: 'img/tokens/chip_01.png', par: 'img/tokens/chip_02.png', intr: 'img/tokens/chip_03.png', guard: 'img/tokens/guard.png' };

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
  }, delay);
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
  var s = V.scen;
  $('status').innerHTML = (V.over ? '' : '第 ' + V.loop + '/' + s.loops + ' ループ　第 ' + V.day + '/' + s.days + ' 日　') + esc(PHASE[V.phase] || V.phase) + (V.over ? '' : '　<span class="leader">リーダー：' + TL.PROT[V.leader] + '</span>');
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
    return '<img src="' + TL.cardImg(x.o, x.c) + '" class="' + (x.nul ? 'nul' : '') + '" title="' + (x.o === 'M' ? '脚本家' : '主人公' + TL.PROT[x.o]) + '：' + esc(nm) + (x.nul ? '（無効）' : '') + '">';
  }).concat(plan).join('');
}
function renderBoard() {
  var h = '';
  TL.BOARDS.forEach(function (b) {
    var t = 'b:' + b.id;
    h += '<div class="area' + (tgtOn(t) ? ' tgt' : '') + '" style="background-image:url(' + b.img + ');grid-row:' + (b.r + 1) + ';grid-column:' + (b.c + 1) + '" data-t="' + t + '">';
    h += '<div class="areaHead"><span class="nm">' + b.name + '</span><span class="bintr" title="暗躍"><img src="' + CNT_IMG.intr + '">' + V.bd[b.id] + '</span><span class="bpc">' + placedImgs(t) + '</span>';
    var turf = V.scen.cast.filter(function (c) { return c.id === 'boss' && c.turf === b.id; })[0];
    if (turf) h += '<img src="img/tokens/turf.png" style="width:22px" title="大物のテリトリー">';
    h += '</div><div class="chars">';
    V.scen.cast.forEach(function (c) {
      var o = V.ch[c.id];
      if (o.removed || o.area !== b.id) return;
      h += charHtml(c.id);
    });
    h += '</div></div>';
  });
  $('board').innerHTML = h;
  var off = V.scen.cast.filter(function (c) { return V.ch[c.id].removed; });
  $('offBoard').innerHTML = off.length ? 'ボード外：' + off.map(function (c) { return esc(cn(c.id)) + (c.godLoop ? '（第' + c.godLoop + 'ループから）' : ''); }).join('、') : '';
  Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (el) {
    el.addEventListener('click', function (e) { var t = el.getAttribute('data-t'); e.stopPropagation(); if (tgtOn(t)) onTarget(t); else if (t.charAt(0) === 'c') showDetail(t.slice(2)); });
  });
}
function charHtml(id) {
  var o = V.ch[id], d = TL.CHAR[id], t = 'c:' + id;
  var r = null, cls = 'role', full = !V.scen.hidden;
  if (full) { ENG.bind(V); r = ENG.baseRole(id); var er = ENG.role(id); if (er !== r) r += '→' + er; }
  else { r = knownRole(id); if (r) cls += ' known'; }
  var h = '<div class="chr' + (o.dead ? ' dead' : '') + (tgtOn(t) ? ' tgt' : '') + '" data-t="' + t + '" title="' + esc(charTip(id)) + '">';
  h += '<img class="cimg" src="' + (o.dead ? d.imgDead : d.img) + '" alt="' + esc(d.name) + '">';
  if (r) h += '<div class="' + cls + '">' + esc(r) + '</div>';
  h += '<div class="limit" title="不安臨界">臨' + d.lim + '</div>';
  h += '<div class="cnts">';
  ['par', 'gw', 'intr', 'guard'].forEach(function (k) { if (o[k]) h += '<span class="cnt"><img src="' + CNT_IMG[k] + '">' + o[k] + '</span>'; });
  h += '</div><div class="pc">' + placedImgs(t) + '</div>';
  h += '<div class="nm">' + esc(d.name) + (o.dead ? '（死亡）' : '') + '</div></div>';
  return h;
}
function showDetail(id) {
  var d = TL.CHAR[id], o = V.ch[id];
  var h = '<div style="display:flex;gap:8px"><img src="' + (o.dead ? d.imgDead : d.img) + '" style="width:150px;border-radius:6px">';
  h += '<div class="small">' + esc(charTip(id)).replace(/\n/g, '<br>');
  h += '<br><br>不安 ' + o.par + '／友好 ' + o.gw + '／暗躍 ' + o.intr + (o.guard ? '／護衛 ' + o.guard : '') + (o.dead ? '<br>（死亡）' : '');
  var r = V.scen.hidden ? knownRole(id) : ENG.baseRole(id); if (r) h += '<br>' + (V.scen.hidden ? '判明役職' : '役職') + '：<b>' + esc(TL.tx.roleN(r)) + '</b><br>' + esc(TL.tx.role(r)).replace(/\n/g, '<br>');
  h += '</div></div>';
  $('detail').innerHTML = h;
}
function charTip(id) {
  var d = TL.CHAR[id], s = TL.tx.chN(id) + '　不安臨界 ' + d.lim + '　[' + TL.tx.tags(d.tags).join('・') + ']\n初期エリア：' + (d.area === '*' ? '脚本家が決定' : TL.BOARD[d.area].name) + (d.forbid.length ? '　禁止エリア：' + d.forbid.map(function (b) { return TL.BOARD[b].name; }).join('・') : '');
  if (d.trait) s += '\n【特性】' + TL.tx.trait(id);
  d.gw.forEach(function (g, i) { s += '\n友好' + g.n + (g.once ? '（每輪迴限1次）' : '') + '：' + TL.tx.gw(id, i); });
  return s;
}

// ---------------------------------------------------------------- 提示面板
function renderPrompt() {
  var p = V.prompt, h = '';
  if (V.over) {
    h = '<div class="title">' + (V.over.winner === 'P' ? '🎉 主人公の勝利' : '💀 脚本家の勝利') + '</div><div>' + esc(V.over.why) + '</div>';
    h += '<pre class="small">' + esc(SCEN.describe(V.scen)) + '</pre><button class="primary" onclick="openNew()">再來一局</button>';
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
  $('prompt').innerHTML = h;
  bindPrompt();
}
function whoName(w) { if (isHost() && aiOwns(w)) return w === 'M' ? 'AI 脚本家' : 'AI 主角'; return w === 'M' ? '脚本家' : w === 'P' ? '主人公' : w === 'ALL' ? '任一玩家' : '主人公' + TL.PROT[+w.slice(1)]; }
function ansChoice(i) { act({ t: 'ans', v: V.prompt.opts[i].v }); }

// 出牌
function allTargets() {
  ENG.bind(V);
  return V.scen.cast.map(function (c) { return 'c:' + c.id; }).concat(TL.BOARDS.map(function (b) { return 'b:' + b.id; })).filter(function (t) { return ENG.validTarget(V, t); });
}
function cardPickerHtml(owner) {
  if (SEL.owner !== owner) SEL = { owner: owner, plan: [], card: null };
  var deck = owner === 'M' ? TL.MM_CARDS : TL.P_CARDS, need = owner === 'M' ? 3 : 1;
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
    tgs = allTargets().filter(function (t) {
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
      var need = SEL.owner === 'M' ? 3 : 1;
      if (SEL.plan.length >= need) { if (need === 1) SEL.plan = []; else { toast('已選滿，先移除一張'); return; } }
      SEL.card = im.getAttribute('data-card'); render();
    });
  });
}
function onTarget(t) {
  if (SEL.mode === 'abil') { SEL.pick(t); return; }
  if (!SEL.card) return;
  SEL.plan.push({ c: SEL.card, t: t }); SEL.card = null; SEL.targets = []; render();
}

// 脚本家能力
function mmAbilityHtml() {
  var list = ENG.mmAbilities(V), h = '';
  if (!list.length) h += '<div class="small">沒有可用的能力。</div>';
  list.forEach(function (a, i) { h += '<div class="ab ok" onclick="pickMM(' + i + ')">' + esc(a.l) + '</div>'; });
  if (SEL.mode === 'abil' && SEL.mm) {
    h += '<div class="small">→ 選擇對象（盤面發光處）</div>';
    if (SEL.mm.k === 'doctor') h += '<div class="btns"><label><input type="radio" name="dv" value="1" checked onchange="SEL.v=1">不安+1</label><label><input type="radio" name="dv" value="-1" onchange="SEL.v=-1">不安-1</label></div>';
  }
  h += '<div class="btns"><button class="primary" onclick="act({t:\'mmAbil\',end:1})">結束脚本家能力フェイズ</button></div>';
  return h;
}
function pickMM(i) {
  var a = ENG.mmAbilities(V)[i];
  SEL = { mode: 'abil', mm: a, v: 1, targets: ENG.mmTargets(V, a) };
  SEL.pick = function (t) { act({ t: 'mmAbil', k: a.k, src: a.src, tg: t, v: SEL.v }); };
  render();
}

// 主人公友好能力
function pAbilityHtml() {
  var list = ENG.gwAbilities(V), h = '<div class="small">點選可用的友好能力（友好カウンター數足夠者）。</div>';
  var byCh = {};
  list.forEach(function (a, i) {
    h += '<div class="ab ' + (a.ok ? 'ok' : 'no') + '"' + (a.ok ? ' onclick="pickGw(' + i + ')"' : '') + '><b>' + esc(cn(a.ch)) + '</b>（友好' + a.n + (a.once ? '・每輪迴限1次' : '') + '）' + (a.ok ? '' : '<span class="why">' + esc(a.why) + '</span>') + '<br>' + esc(TL.tx.gw(a.ch, a.i)) + '</div>';
  });
  if (SEL.mode === 'abil' && SEL.gw) h = gwTargetHtml() + h;
  h += '<div class="btns"><button class="primary" onclick="act({t:\'gw\',end:1})">結束主人公能力フェイズ</button></div>';
  return h;
}
function pickGw(i) {
  var a = ENG.gwAbilities(V)[i];
  if (!a.targets && a.fx !== 'illMove') { act({ t: 'gw', ch: a.ch, i: a.i }); return; }
  SEL = { mode: 'abil', gw: a, v: 1, targets: (a.targets || []).filter(function (t) { return /^[cb]:/.test(t); }) };
  SEL.pick = function (t) {
    if (a.fx === 'illMove' && !SEL.b) { SEL.t = t; render(); return; }
    act({ t: 'gw', ch: a.ch, i: a.i, tg: t, v: SEL.v, b: SEL.b });
  };
  render();
}
function gwTargetHtml() {
  var a = SEL.gw, h = '<div class="ab ok" style="border-color:#ffd27a"><b>' + esc(cn(a.ch)) + '</b>：選擇對象';
  if (a.fx === 'doctorPar') h += '<div class="btns"><label><input type="radio" name="dv" checked onchange="SEL.v=1">不安+1</label><label><input type="radio" name="dv" onchange="SEL.v=-1">不安-1</label></div>';
  if (a.fx === 'illMove') {
    h += '<div class="btns">移動目的地：' + TL.BOARDS.map(function (b) { return '<button onclick="SEL.b=\'' + b.id + '\';' + (SEL.t ? 'SEL.pick(SEL.t)' : 'render()') + '">' + b.name + '</button>'; }).join('') + '</div>';
  }
  var other = (a.targets || []).filter(function (t) { return !/^[cb]:/.test(t); });
  h += '<div class="btns">' + (a.targets || []).map(function (t) { return '<button onclick="SEL.pick(\'' + t + '\')">' + esc(ENG.anyName(V, t)) + '</button>'; }).join('') + '</div>';
  if (!other.length) h += '<div class="small">（也可直接點盤面上發光的對象）</div>';
  h += '<button onclick="SEL={};render()">取消</button></div>';
  return h;
}

// 最終決戦
function finalHtml() {
  var roles = ['パーソン'].concat(TL.SETS[V.scen.set].roleOrder);
  var h = '<div class="small">為每位角色選擇役職，全部正確即主人公勝利。</div><table class="sch">';
  V.scen.cast.forEach(function (c) {
    var k = knownRole(c.id);
    h += '<tr><td>' + esc(cn(c.id)) + '</td><td><select id="fg_' + c.id + '">' + roles.map(function (r) { return '<option' + (r === (k || 'パーソン') ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></td></tr>';
  });
  h += '</table><div class="btns"><button class="primary" onclick="submitFinal()">提交推理</button></div>';
  return h;
}
function submitFinal() {
  var m = {}; V.scen.cast.forEach(function (c) { m[c.id] = $('fg_' + c.id).value; });
  if (confirm('確定提交？')) act({ t: 'final', map: m });
}

// ---------------------------------------------------------------- 脚本家面板
function renderMM() {
  var el = $('mmPanel');
  if (SEAT !== 'M' || !V || V.scen.hidden) { el.style.display = 'none'; return; }
  el.style.display = '';
  var h = '<h3>脚本（非公開）</h3><pre class="small">' + esc(SCEN.describe(V.scen)) + '</pre>';
  if (isHost() && G && !G.over) {
    h += '<details><summary class="small">手動調整（處理規則外情況，會公開記錄）</summary><div class="row"><select id="manT">' +
      V.scen.cast.map(function (c) { return '<option value="c:' + c.id + '">' + esc(cn(c.id)) + '</option>'; }).join('') +
      TL.BOARDS.map(function (b) { return '<option value="b:' + b.id + '">[' + b.name + ']</option>'; }).join('') + '</select>' +
      '<select id="manF"><option value="par">不安</option><option value="gw">友好</option><option value="intr">暗躍</option><option value="guard">護衛</option></select>' +
      '<button onclick="man(1)">+1</button><button onclick="man(-1)">-1</button></div><div class="row"><button onclick="manK(\'kill\')">死亡</button><button onclick="manK(\'revive\')">蘇生</button>' +
      '<select id="manB">' + TL.BOARDS.map(function (b) { return '<option value="' + b.id + '">' + b.name + '</option>'; }).join('') + '</select><button onclick="manK(\'move\')">移動</button></div></details>';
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
      h += '<tr class="' + (now ? 'occ' : '') + '"><td>' + inc.day + '</td><td title="' + esc(TL.tx.inc(inc.name)) + '">' + esc(TL.tx.incN(inc.name)) + (cul ? '<br><span class="small">犯人：' + esc(cn(cul.ch)) + '</span>' : '') + (inc.culprit && SEAT === 'M' ? '<br><span class="small" style="color:#ff9fbf">犯人：' + esc(cn(inc.culprit)) + '</span>' : '') + '</td><td>' + (now ? '発生' : (V.day >= inc.day ? '—' : '')) + '</td><td>' + (past.length ? '第' + past.join(',') + 'ループ発生' : '') + '</td></tr>';
    });
    h += '</table>';
    h += '<div class="small" style="margin-top:6px">登場人物：' + s.cast.map(function (c) { return esc(cn(c.id)); }).join('、') + '</div>';
    if (s.note) h += '<div class="small">' + esc(s.note) + '</div>';
  } else if (TAB === 'known') {
    h += '<div class="known">';
    if (!V.known || !V.known.length) h += '<div class="small">尚無判明情報。</div>';
    (V.known || []).forEach(function (k) {
      if (k.k === 'role') h += '<div>第' + k.loop + 'ループ：' + esc(cn(k.ch)) + ' ＝ <b>' + esc(k.role) + '</b> <span class="small">' + esc(k.why) + '</span></div>';
      if (k.k === 'culprit') h += '<div>第' + k.loop + 'ループ：第' + s.inc[k.idx].day + '日「' + esc(s.inc[k.idx].name) + '」の犯人 ＝ <b>' + esc(cn(k.ch)) + '</b></div>';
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
  h += '<div class="row"><b>惨劇セット</b><select id="nSet"><option value="FS">First Steps（入門）</option><option value="BTX">Basic Tragedy Χ</option></select>' +
    '<b>難度</b><select id="nDiff"><option value="1">易（5ループ）</option><option value="2" selected>普通（4ループ）</option><option value="3">難（3ループ）</option></select></div>';
  h += '<div class="row"><b>脚本</b><label><input type="radio" name="ns" value="rnd" checked> 隨機產生</label><label><input type="radio" name="ns" value="edit"> 自訂（脚本編輯器）</label></div>';
  h += '<div id="edWrap"></div>';
  h += '<div class="btns"><button class="primary" onclick="startNew()">開始</button><button onclick="closeModal()">取消</button></div>';
  $('modalBox').innerHTML = h; $('modal').style.display = 'flex';
  function upd() {
    var m = document.querySelector('input[name=nm]:checked').value;
    $('netAiRow').style.display = m === 'net' ? '' : 'none';
    var ed = document.querySelector('input[name=ns]:checked').value === 'edit';
    var aiM = m === 'ai' || (m === 'net' && $('nAi').checked);
    document.querySelector('input[name=ns][value=edit]').disabled = aiM;
    if (aiM) { document.querySelector('input[name=ns][value=rnd]').checked = true; ed = false; }
    if (ed && !$('edWrap').innerHTML) ED.open($('nSet').value);
    if (!ed) $('edWrap').innerHTML = '';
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
  if (document.querySelector('input[name=ns]:checked').value === 'edit') {
    s = ED.read(); var e = SCEN.validate(s);
    if (e.length) { alert('脚本有問題：\n' + e.join('\n')); return; }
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

// ---------------------------------------------------------------- 脚本編輯器
var ED = {
  open: function (set) {
    var sd = TL.SETS[set], roles = ['パーソン'].concat(sd.roleOrder);
    var h = '<div class="ed"><div class="row">ループ <input id="edLoops" type="number" min="1" max="8" value="4" style="width:50px"> 日數 <input id="edDays" type="number" min="2" max="8" value="6" style="width:50px">' +
      ' ルールY <select id="edY">' + sd.Y.map(function (r) { return '<option>' + r.name + '</option>'; }).join('') + '</select>';
    for (var i = 0; i < sd.nX; i++) h += ' ルールX' + (i + 1) + ' <select id="edX' + i + '">' + sd.X.map(function (r, j) { return '<option' + (j === i ? ' selected' : '') + '>' + r.name + '</option>'; }).join('') + '</select>';
    h += ' <span id="edMinusW">マイナス人數 <select id="edMinus"><option>0</option><option>1</option><option selected>2</option></select></span>';
    h += ' <button onclick="ED.fillRandom()">隨機填入</button></div>';
    h += '<div class="small" id="edNeed"></div>';
    h += '<table><tr><th>登場</th><th>角色</th><th>役職</th><th>設定</th></tr>';
    TL.CHARS.forEach(function (c) {
      h += '<tr><td><input type="checkbox" id="edC_' + c.id + '"></td><td title="' + esc(charTip(c.id)) + '">' + c.name + '<span class="small">（臨' + c.lim + '）</span></td><td><select id="edR_' + c.id + '">' + roles.map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select></td><td>';
      if (c.id === 'boss') h += 'テリトリー <select id="edTurf">' + TL.BOARDS.map(function (b) { return '<option value="' + b.id + '">' + b.name + '</option>'; }).join('') + '</select>';
      if (c.id === 'god') h += '登場ループ <input id="edGod" type="number" min="1" max="8" value="1" style="width:40px">';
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
    tr.innerHTML = '<td>第<input type="number" min="1" max="8" value="' + (inc ? inc.day : i + 2) + '" style="width:40px" class="edDay">日</td><td><select class="edName">' + sd.incidents.map(function (n) { return '<option' + (inc && inc.name === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></td><td>犯人 <select class="edCul">' + TL.CHARS.map(function (c) { return '<option value="' + c.id + '"' + (inc && inc.culprit === c.id ? ' selected' : '') + '>' + c.name + '</option>'; }).join('') + '</select></td><td><button onclick="this.closest(\'tr\').remove();ED.check()">✕</button></td>';
    $('edInc').appendChild(tr); ED.check();
  },
  read: function () {
    var sd = TL.SETS[ED.set], s = { set: ED.set, loops: +$('edLoops').value, days: +$('edDays').value, Y: $('edY').value, X: [], cast: [], inc: [], title: '自訂脚本' };
    for (var i = 0; i < sd.nX; i++) s.X.push($('edX' + i).value);
    if (s.X.indexOf('最低の脚本') >= 0) s.minusN = +$('edMinus').value;
    TL.CHARS.forEach(function (c) {
      if (!$('edC_' + c.id).checked) return;
      var o = { id: c.id, role: $('edR_' + c.id).value };
      if (c.id === 'boss') o.turf = $('edTurf').value;
      if (c.id === 'god') o.godLoop = +$('edGod').value;
      s.cast.push(o);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#edInc tr'), function (tr) {
      s.inc.push({ day: +tr.querySelector('.edDay').value, name: tr.querySelector('.edName').value, culprit: tr.querySelector('.edCul').value });
    });
    s.inc.sort(function (a, b) { return a.day - b.day; });
    return s;
  },
  check: function () {
    var s = ED.read();
    $('edMinusW').style.display = s.X.indexOf('最低の脚本') >= 0 ? '' : 'none';
    var need = SCEN.requiredRoles(s);
    $('edNeed').textContent = '需要的役職：' + Object.keys(need).map(function (r) { return r + '×' + need[r]; }).join('、');
    $('edErr').textContent = SCEN.validate(s).join(' ／ ');
  },
  fillRandom: function () {
    var s = SCEN.random(ED.set, 2); if (!s) return;
    $('edLoops').value = s.loops; $('edDays').value = s.days; $('edY').value = s.Y;
    s.X.forEach(function (x, i) { $('edX' + i).value = x; });
    if (s.minusN != null) $('edMinus').value = s.minusN;
    TL.CHARS.forEach(function (c) { $('edC_' + c.id).checked = false; $('edR_' + c.id).value = 'パーソン'; });
    s.cast.forEach(function (c) { $('edC_' + c.id).checked = true; $('edR_' + c.id).value = c.role; if (c.turf) $('edTurf').value = c.turf; if (c.godLoop) $('edGod').value = c.godLoop; });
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
  if (G && G.v !== 1) G = null;
  if (CFG.mode === 'net') CFG.mode = CFG.ai ? 'ai' : 'hot';
  SEAT = CFG.ai ? 'P' : (localStorage.getItem('TL_SIM_SEAT') || 'P');
  var q = new URLSearchParams(location.search);
  refreshView();
  scheduleAI();
  if (q.get('room')) { openNet(); $('joinId').value = q.get('room'); }
  else if (!G) openNew();
})();
window.addEventListener('beforeunload', function () { try { localStorage.setItem('TL_SIM_SEAT', SEAT); } catch (e) {} });
