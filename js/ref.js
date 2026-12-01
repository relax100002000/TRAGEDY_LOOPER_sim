// 惨劇RoopeR 模擬器 — 規則參考面板
'use strict';

var REF = (function () {
  var SUB = 'sheet', FILTER = '';
  try { SUB = localStorage.getItem('TL_REF_SUB') || 'sheet'; } catch (e) {}
  var TABS = [['sheet', '早見表'], ['flow', '流程'], ['rule', '規則'], ['role', '身分'], ['inc', '事件'], ['card', '行動卡'], ['char', '角色']];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // 效果文字排版：【…】上色、換行
  function fx(s) {
    return esc(s).replace(/【([^】]+)】/g, function (m, t) {
      var c = /敗北|失敗/.test(t) ? 'rLose' : /強制/.test(t) ? 'rForce' : /任意/.test(t) ? 'rOpt' : 'rTag';
      return '<span class="' + c + '">【' + t + '】</span>';
    }).replace(/\n/g, '<br>');
  }
  function zh() { return LANG === 'zh'; }
  function match(txt) { return !FILTER || txt.toLowerCase().indexOf(FILTER.toLowerCase()) >= 0; }

  // 這局有關的資訊（脚本家／遊戲結束看得到全部；主角只看得到判明的ルールX）
  function ctx(V) {
    var s = V.scen, full = !s.hidden, c = { full: full, Y: null, X: [], roles: {}, inc: {}, cast: {} };
    if (full) { c.Y = s.Y; c.X = s.X.slice(); s.cast.forEach(function (x) { c.roles[x.role] = (c.roles[x.role] || 0) + 1; if (x.back) c.roles[x.back] = (c.roles[x.back] || 0) + 1; }); }
    else (V.known || []).forEach(function (k) { if (k.k === 'ruleX' && c.X.indexOf(k.name) < 0) c.X.push(k.name); });
    s.inc.forEach(function (i) { (c.inc[i.name] = c.inc[i.name] || []).push(i.day); });
    s.cast.forEach(function (x) { c.cast[x.id] = 1; });
    return c;
  }

  // ---- 流程
  var FLOW = [
    { k: 'loopStart', n: '輪迴開始', d: '角色回到初始區域，移除所有指示物，死者復活，「每輪迴限1次」重置。之後處理「輪迴開始時」的效果。' },
    { k: 'mmCards', n: '劇本家行動階段', d: '劇本家把3張行動卡背面朝上，放在3個不同目標（角色或地點）上。' },
    { k: 'pCards', n: '主角行動階段', d: '從隊長開始依序，每位主角放1張行動卡。不能放在其他主角已放卡的目標上。' },
    { k: 'resolve', n: '行動結算階段', d: '翻開所有卡 → 禁止類卡使同一目標上的同種卡無效 → 處理移動 → 處理指示物。地點上只有暗躍卡有效。' },
    { k: 'mmAbility', n: '劇本家能力階段', d: '劇本家使用身分／規則的「劇本家能力階段」任意能力（幕後黑手、誤導者、不祥的傳聞等）。' },
    { k: 'pAbility', n: '主角能力階段', d: '隊長決定要使用哪些友好能力（角色友好指示物 ≥ 需求；每個能力每天1次）。身分有「無視友好」時劇本家可拒絕，「絕對無視友好」必定拒絕。' },
    { k: 'incident', n: '事件階段', d: '當天排定的事件：犯人存活且不安指示物 ≥ 不安臨界 → 發生並公開事件名稱（不公開犯人）。' },
    { k: 'leader', n: '隊長交替', d: '隊長交給下一位主角。' },
    { k: 'turnEnd', n: '回合結束階段', d: '處理連續殺人犯、殺手、主戀人、時間旅行者（最終日）等效果。最終日結束後進入輪迴結束。' },
    { k: 'loopEnd', n: '輪迴結束', d: '檢查失敗條件（規則Y、朋友等）。沒有失敗 → 主角勝利。失敗且還有輪迴 → 下一輪迴。最終輪迴失敗 → 最終決戰。' },
    { k: 'final', n: '最終決戰', d: '主角推理所有登場角色的身分，全部正確則主角勝利，否則劇本家勝利。' }
  ];
  function flowHtml(V) {
    var h = '<div class="refSec">';
    FLOW.forEach(function (f, i) {
      if (!match(f.n + f.d)) return;
      h += '<div class="flowStep' + (V && V.phase === f.k ? ' now' : '') + '"><span class="no">' + (i + 1) + '</span><b>' + f.n + '</b><div>' + esc(f.d) + '</div></div>';
    });
    h += '<h4>移動方向</h4><div class="mvWrap"><div class="mvGrid">' +
      TL.BOARDS.map(function (b) { return '<div style="grid-row:' + (b.r + 1) + ';grid-column:' + (b.c + 1) + '">' + b.name + '</div>'; }).join('') +
      '</div><div class="small">↕ 縱向：醫院⇔都市、神社⇔學校<br>↔ 橫向：醫院⇔神社、都市⇔學校<br>✕ 斜向：醫院⇔學校、神社⇔都市<br>' +
      '兩張移動合成：↕+↕=↕、↔+↔=↔、↕+↔=✕、↕+✕=↔、↔+✕=↕<br>目的地是禁止區域時不移動。</div></div>';
    h += '<h4>其他要點</h4><ul class="small">' +
      '<li>主角打出2張以上「暗躍禁止」時，這些卡全部無效。</li>' +
      '<li>不能把行動卡放在屍體上。</li>' +
      '<li>「直ちにループを終了」＝立即結束本輪迴並視為主角失敗。</li>' +
      '<li>主角死亡（病院の事件、殺手等）＝主角失敗。</li></ul>';
    return h + '</div>';
  }

  // ---- 規則
  function ruleBox(r, kind, c) {
    var used = kind === 'Y' ? c.Y === r.name : c.X.indexOf(r.name) >= 0;
    var txt = TL.tx.rule(r) || '';
    if (!match(r.name + (TL.ZH.ruleName[r.name] || '') + txt + Object.keys(r.roles).join())) return '';
    var h = '<div class="refBox' + (used ? ' used' : '') + '"><div class="hd"><span class="kind k' + kind + '">' + kind + '</span><b>' + esc(r.name) + '</b>' + (zh() && TL.ZH.ruleName[r.name] && TL.ZH.ruleName[r.name] !== r.name ? '<span class="zhn">' + esc(TL.ZH.ruleName[r.name]) + '</span>' : '') + (used ? '<span class="badge">' + (c.full ? '本局使用' : '已判明') + '</span>' : '') + '</div>';
    h += '<div class="chips">' + Object.keys(r.roles).map(function (k) { return '<span class="chip">' + esc(zh() ? (TL.ZH.roleName[k] || k) : k) + ' ×' + r.roles[k] + (r.minus && k === 'マイナス' ? '（0~2）' : '') + '</span>'; }).join('') + (Object.keys(r.roles).length ? '' : '<span class="small">（無追加身分）</span>') + '</div>';
    if (txt) h += '<div class="eff">' + fx(txt) + '</div>';
    return h + '</div>';
  }
  function ruleHtml(V, set, c) {
    return '<div class="refSec"><h4>規則Y（選1）</h4>' + set.Y.map(function (r) { return ruleBox(r, 'Y', c); }).join('') +
      '<h4>規則X（選' + set.nX + '）</h4>' + set.X.map(function (r) { return ruleBox(r, 'X', c); }).join('') + '</div>';
  }

  // ---- 身分
  function roleHtml(V, set, c) {
    var h = '<div class="refSec">';
    ['パーソン'].concat(set.roleOrder).forEach(function (r) {
      var R = TL.ROLES[r], t = TL.tx.role(r);
      if (!match(r + (TL.ZH.roleName[r] || '') + t)) return;
      var n = c.roles[r];
      h += '<div class="refBox' + (n ? ' used' : '') + '"><div class="hd"><b>' + esc(r) + '</b>' + (zh() && TL.ZH.roleName[r] ? '<span class="zhn">' + esc(TL.ZH.roleName[r]) + '</span>' : '') +
        (R.max ? '<span class="chip">上限' + R.max + '</span>' : '') +
        (R.refuse === 'gw' ? '<span class="chip cRef">友好無視</span>' : R.refuse === 'abs' ? '<span class="chip cAbs">絶対友好無視</span>' : '') +
        (n ? '<span class="badge">本局 ×' + n + '</span>' : '') + '</div><div class="eff">' + fx(t) + '</div>';
      var src = set.Y.concat(set.X).filter(function (x) { return x.roles[r]; }).map(function (x) { return TL.tx.ruleN(x.name); });
      if (src.length) h += '<div class="small">出現於：' + esc(src.join('、')) + '</div>';
      h += '</div>';
    });
    return h + '</div>';
  }

  // ---- 事件
  function incHtml(V, set, c) {
    var h = '<div class="refSec">';
    set.incidents.forEach(function (n) {
      var t = TL.tx.inc(n);
      if (!match(n + (TL.ZH.incName[n] || '') + t)) return;
      var d = c.inc[n];
      h += '<div class="refBox' + (d ? ' used' : '') + '"><div class="hd"><b>' + esc(n) + '</b>' + (zh() && TL.ZH.incName[n] && TL.ZH.incName[n] !== n ? '<span class="zhn">' + esc(TL.ZH.incName[n]) + '</span>' : '') +
        (d ? '<span class="badge">第' + d.join('、') + '日</span>' : '') + '</div><div class="eff">' + fx(t) + '</div></div>';
    });
    h += '<div class="small">事件在當天的事件階段判定：犯人存活、且不安指示物 ≥ 不安臨界時發生。即使效果沒有對象，事件仍算發生。</div>';
    return h + '</div>';
  }

  // ---- 行動卡
  function cardHtml(V) {
    function grid(owner, list, title) {
      var h = '<h4>' + title + '（' + list.length + '張）</h4><div class="cardGrid">';
      list.forEach(function (cd) {
        var d = TL.ZH.card[cd.name] || '';
        if (!match(cd.name + d)) return;
        h += '<div class="cardCell"><img src="' + TL.cardImg(owner, cd.id) + '"><div><b>' + esc(cd.name) + '</b>' + (cd.once ? '<span class="chip cOnce">每輪迴1次</span>' : '') + '<div class="small">' + esc(d) + '</div></div></div>';
      });
      return h + '</div>';
    }
    return '<div class="refSec">' + grid('M', TL.MM_CARDS, '劇本家') + grid(0, TL.P_CARDS, '主角（每人一套）') + '</div>';
  }

  // ---- 角色
  function charHtml(V, c) {
    var h = '<div class="refSec"><label class="small"><input type="checkbox" id="refAllCh"' + (REF.allCh ? ' checked' : '') + ' onchange="REF.allCh=this.checked;REF.rerender()"> 顯示全部角色（否則只顯示本局登場）</label>';
    TL.CHARS.forEach(function (d) {
      if (!REF.allCh && !c.cast[d.id]) return;
      var txt = d.name + (TL.ZH.chName[d.id] || '') + (d.trait ? TL.tx.trait(d.id) : '') + d.gw.map(function (g, i) { return TL.tx.gw(d.id, i); }).join('');
      if (!match(txt)) return;
      h += '<div class="refBox charRow"><img src="' + d.img + '"><div style="flex:1"><div class="hd"><b>' + esc(d.name) + '</b>' + (zh() ? '<span class="zhn">' + esc(TL.ZH.chName[d.id] || '') + '</span>' : '') +
        '<span class="chip">不安臨界 ' + d.lim + '</span>' + TL.tx.tags(d.tags).map(function (t) { return '<span class="chip cTag">' + esc(t) + '</span>'; }).join('') + '</div>';
      h += '<div class="small">初期：' + (d.area === '*' ? '劇本家決定' : TL.BOARD[d.area].name) + (d.forbid.length ? '　禁止：' + d.forbid.map(function (b) { return TL.BOARD[b].name; }).join('・') : '') + '</div>';
      if (d.trait) h += '<div class="eff"><span class="rTag">【特性】</span>' + fx(TL.tx.trait(d.id)) + '</div>';
      d.gw.forEach(function (g, i) { h += '<div class="eff"><span class="gwN">♥' + g.n + '</span>' + (g.once ? '<span class="chip cOnce">每輪迴1次</span>' : '') + fx(TL.tx.gw(d.id, i)) + '</div>'; });
      if (!d.gw.length) h += '<div class="small">（沒有友好能力）</div>';
      h += '</div></div>';
    });
    return h + '</div>';
  }


  // ---- 早見表（仿官方サマリーシート）
  var CIRC = ['', '①', '②', '③', '④'];
  function rn(r) { return zh() && TL.ZH.roleName[r] ? TL.ZH.roleName[r] : r; }
  function lines(t) { return String(t || '').split('\n').filter(function (x) { return x; }); }
  function sheetHtml(V, set, c, wide) {
    var roles = set.roleOrder;
    // 規則表
    var h = '<div class="sheet' + (wide ? ' wide' : '') + '"><div class="shMain">';
    var stx = TL.tx.setText(V.scen.set);
    if (stx && match(stx)) h += '<div class="shBar">' + (zh() ? '本セットの追加規則' : '各種追加ルール') + '</div><div class="shNote">' + esc(stx).replace(/\n/g, '<br>') + '</div>';
    h += '<table class="shT shRule"><tr><th class="diag"></th><th class="rname">' + (zh() ? '規則名稱' : 'ルール名') + '</th>' +
      roles.map(function (r) { return '<th class="vt" title="' + esc(r + (TL.ZH.roleName[r] ? '／' + TL.ZH.roleName[r] : '')) + '"><span>' + esc(rn(r)) + '</span></th>'; }).join('') +
      (wide ? '<th>' + (zh() ? '追加規則' : '追加ルール') + '</th>' : '') + '</tr>';
    [['Y', set.Y], ['X', set.X]].forEach(function (g) {
      g[1].forEach(function (r, i) {
        var used = g[0] === 'Y' ? c.Y === r.name : c.X.indexOf(r.name) >= 0;
        var txt = TL.tx.rule(r) || '';
        if (!match(r.name + (TL.ZH.ruleName[r.name] || '') + txt)) return;
        h += '<tr class="' + (used ? 'used' : '') + (i === 0 ? ' gTop' : '') + '">' + (i === 0 || FILTER ? '<td class="grp" rowspan="' + (FILTER ? 1 : g[1].length + (wide ? 0 : g[1].filter(function (x) { return TL.tx.rule(x); }).length)) + '"><span>Rule ' + g[0] + '</span></td>' : '') +
          '<td class="rname">' + (used ? '★' : '') + esc(r.name) + (zh() && TL.ZH.ruleName[r.name] && TL.ZH.ruleName[r.name] !== r.name ? '<br><small>' + esc(TL.ZH.ruleName[r.name]) + '</small>' : '') + '</td>' +
          roles.map(function (k) {
            var n = r.roles[k], mark = '';
            if (!n) Object.keys(r.roles).forEach(function (pk) { var p = pk.split('/'); if (p.length > 1) { if (p[0] === k) mark = '表'; if (p[1] === k) mark = '裏'; } });
            if (r.minus && k === 'マイナス') return '<td class="ct">0~2</td>';
            if (r.liar && ['キラー', 'クロマク', 'フラグメント'].indexOf(k) >= 0) mark = '?';
            if ((r.exKP && k === 'キーパーソン') || (r.zombie && k === 'ゾンビ')) mark = '?';
            return '<td class="ct' + (mark === '裏' ? ' ura' : '') + '">' + (n ? CIRC[n] || n : mark) + '</td>';
          }).join('') +
          (wide ? '<td class="add">' + fx(txt) + '</td></tr>' : '</tr>' + (txt ? '<tr class="' + (used ? 'used' : '') + '"><td class="add sub" colspan="' + (roles.length + 1 + (FILTER ? 1 : 0)) + '">' + fx(txt) + '</td></tr>' : ''));
      });
    });
    h += '</table>';
    // 役職表
    h += '<table class="shT shRole"><tr><th>' + (zh() ? '身分' : '役職名') + '</th><th>' + (zh() ? '上限' : '上限') + '</th><th>' + (zh() ? '條文能力' : '条文能力') + '</th><th>' + (zh() ? '能力' : '能力') + '</th></tr>';
    roles.forEach(function (r) {
      var R = TL.ROLES[r], L = lines(TL.tx.role(r));
      if (!match(r + (TL.ZH.roleName[r] || '') + L.join(''))) return;
      if (/^（/.test(L[0] || '')) L = [''];
      var used = c.roles[r];
      var ref = R.refuse === 'gw' ? (zh() ? '無視友好' : '友好無視') : R.refuse === 'abs' ? (zh() ? '絕對無視友好' : '絶対友好無視') : '';
      L.forEach(function (ln, i) {
        h += '<tr class="' + (used ? 'used' : '') + (i === 0 ? ' gTop' : '') + '">';
        if (i === 0) h += '<td class="rname" rowspan="' + L.length + '">' + (used ? '★' : '') + esc(r) + (zh() && TL.ZH.roleName[r] ? '<br><small>' + esc(TL.ZH.roleName[r]) + '</small>' : '') + '</td><td class="ct" rowspan="' + L.length + '">' + (R.max || '') + '</td><td class="ct" rowspan="' + L.length + '">' + ref + '</td>';
        h += '<td class="add">' + fx(ln) + '</td></tr>';
      });
    });
    h += '</table>';
    // 事件表
    h += '<table class="shT shInc"><tr><th>' + (zh() ? '事件名稱' : '事件名') + '</th><th>' + (zh() ? '事件效果' : '事件効果') + '</th></tr>';
    set.incidents.forEach(function (n) {
      var L = lines(TL.tx.inc(n)), d = c.inc[n];
      if (!match(n + (TL.ZH.incName[n] || '') + L.join(''))) return;
      L.forEach(function (ln, i) {
        h += '<tr class="' + (d ? 'used' : '') + (i === 0 ? ' gTop' : '') + '">';
        if (i === 0) h += '<td class="rname" rowspan="' + L.length + '">' + esc(n) + (zh() && TL.ZH.incName[n] && TL.ZH.incName[n] !== n ? '<br><small>' + esc(TL.ZH.incName[n]) + '</small>' : '') + (d ? '<br><small class="day">第' + d.join('・') + '日</small>' : '') + '</td>';
        h += '<td class="add">' + fx(ln) + '</td></tr>';
      });
    });
    h += '</table></div>';
    // 側欄：行動卡＋角色
    h += '<div class="shSide">';
    function act(title, list) {
      var cells = list.map(function (cd) { return cd.name + (cd.once ? '<small>（1L1回）</small>' : ''); });
      // 同名合併（不安+1 ×2）
      var seen = {}, out = [];
      list.forEach(function (cd, i) { if (seen[cd.name]) { seen[cd.name].n++; return; } seen[cd.name] = { n: 1, i: out.length }; out.push(cells[i]); });
      out = out.map(function (x, i) { var nm = Object.keys(seen).filter(function (k) { return seen[k].i === i; })[0]; return seen[nm].n > 1 ? x + '<small>（' + seen[nm].n + '枚）</small>' : x; });
      var hh = '<div class="shBar">' + title + '</div><table class="shT shAct"><tr>';
      out.forEach(function (x, i) { if (i && i % 3 === 0) hh += '</tr><tr>'; hh += '<td>' + x + '</td>'; });
      return hh + '</tr></table>';
    }
    h += act(zh() ? '劇本家行動卡' : 'Actions of Writer', TL.MM_CARDS);
    h += act(zh() ? '主角行動卡（每人）' : 'Actions of Hero', TL.P_CARDS);
    h += '<div class="shBar">' + (zh() ? '角色' : 'Chessmen') + '<label class="shAll"><input type="checkbox"' + (REF.allCh ? ' checked' : '') + ' onchange="REF.allCh=this.checked;REF.rerender()">' + (zh() ? '全部' : '全員') + '</label></div>';
    TL.CHARS.forEach(function (d) {
      if (!REF.allCh && !c.cast[d.id]) return;
      var body = [];
      if (d.trait) body.push('<span class="tg">[' + (zh() ? '特性' : '特性') + ']</span>' + esc(TL.tx.trait(d.id)));
      d.gw.forEach(function (g, i) { body.push('<span class="tg">[' + (zh() ? '友好' : '友好') + g.n + (g.once ? ':1L1' : '') + ']</span>' + esc(TL.tx.gw(d.id, i))); });
      if (!match(d.name + (TL.ZH.chName[d.id] || '') + body.join(''))) return;
      var area = (d.area === '*' ? (zh() ? '劇本家決定' : '任意') : TL.BOARD[d.area].name) + (d.forbid.length ? ' ／✕' + d.forbid.map(function (b) { return TL.BOARD[b].name; }).join('') : '');
      h += '<div class="chm"><div class="chmH"><b>' + esc(d.name) + '</b>' + (zh() && TL.ZH.chName[d.id] ? '<small>' + esc(TL.ZH.chName[d.id]) + '</small>' : '') +
        '<span>' + (zh() ? '不安臨界' : '不安臨界') + ' <b class="lim">' + d.lim + '</b></span><span>' + esc(TL.tx.tags(d.tags).join('／')) + '</span></div>' +
        '<div class="chmA">' + esc(area) + '</div>' + body.map(function (x) { return '<div>' + x + '</div>'; }).join('') + (body.length ? '' : '<div class="chmA">—</div>') + '</div>';
    });
    h += '</div></div>';
    return h;
  }

  var lastArgs = null;
  function html(V, wide) {
    if (!V) return '';
    var set = TL.SETS[V.scen.set], c = ctx(V);
    var h = '<div class="refTop"><div class="refTabs">' + TABS.map(function (t) { return '<button class="' + (SUB === t[0] ? 'on' : '') + '" onclick="REF.sub(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<input id="refFilter" placeholder="搜尋…" value="' + esc(FILTER) + '" oninput="REF.filter(this.value)">' +
      (wide ? '' : '<button onclick="REF.openWide()" title="放大顯示">⤢</button>') + '</div>';
    h += '<div class="small refSet">' + esc(set.name) + '　' + (c.full ? '★＝本局使用' : '★＝已判明／本局排定') + '</div>';
    h += '<div class="refBody' + (wide && SUB !== 'sheet' ? ' wide' : '') + (SUB === 'sheet' ? ' sheetBody' : '') + '">';
    if (SUB === 'sheet') h += sheetHtml(V, set, c, wide);
    else if (SUB === 'flow') h += flowHtml(V);
    else if (SUB === 'rule') h += ruleHtml(V, set, c);
    else if (SUB === 'role') h += roleHtml(V, set, c);
    else if (SUB === 'inc') h += incHtml(V, set, c);
    else if (SUB === 'card') h += cardHtml(V);
    else if (SUB === 'char') h += charHtml(V, c);
    return h + '</div>';
  }
  var wideOpen = false, OPEN = true;
  try { OPEN = localStorage.getItem('TL_REF_OPEN') !== '0'; } catch (e) {}
  // 放在整個盤面下方的規則參考區
  function rerender(keepFocus) {
    var dock = document.getElementById('refDock'); if (!dock) return;
    var f = document.getElementById('refFilter'), pos = keepFocus && f ? f.selectionStart : null;
    var head = '<div class="refDockHead" onclick="REF.toggle()"><h3>' + (OPEN ? '▼' : '▶') + ' 規則參考</h3><span class="small">點此' + (OPEN ? '收合' : '展開') + '</span></div>';
    dock.innerHTML = head + (OPEN && typeof V !== 'undefined' && V ? html(V, true) : '');
    if (keepFocus) { var el = document.getElementById('refFilter'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} } }
  }
  return {
    html: html, allCh: false,
    sub: function (k) { SUB = k; try { localStorage.setItem('TL_REF_SUB', k); } catch (e) {} rerender(); },
    filter: function (v) { FILTER = v; rerender(true); },
    rerender: rerender,
    toggle: function () { OPEN = !OPEN; try { localStorage.setItem('TL_REF_OPEN', OPEN ? '1' : '0'); } catch (e) {} rerender(); },
    openWide: function () {}, closeWide: function () {},
    isWide: function () { return false; }
  };
})();
