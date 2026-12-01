// 惨劇RoopeR 模擬器 — 劇本庫（存在瀏覽器 localStorage；可匯出／匯入 JSON 檔或劇本代碼）
'use strict';

var LIB = (function () {
  var KEY = 'TL_SCEN_LIB';
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function store(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (e) { alert('無法儲存劇本庫：' + e.message); return false; } }
  function clean(s) {
    var c = JSON.parse(JSON.stringify(s));
    delete c.hidden;
    (c.cast || []).forEach(function (x) { if (x.back) { x.role = x.role + '/' + x.back; delete x.back; } });
    return c;
  }
  function uid() { return 'S' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function all() { return load(); }
  function get(id) { return load().filter(function (x) { return x.id === id; })[0] || null; }
  function save(name, s, id) {
    var l = load(), c = clean(s), it = id && l.filter(function (x) { return x.id === id; })[0];
    c.title = name || c.title || '未命名劇本';
    if (it) { it.name = c.title; it.set = c.set; it.s = c; it.saved = Date.now(); }
    else { it = { id: uid(), name: c.title, set: c.set, s: c, saved: Date.now() }; l.push(it); }
    return store(l) ? it.id : null;
  }
  function del(id) { store(load().filter(function (x) { return x.id !== id; })); }
  function scen(id) { var it = get(id); return it ? JSON.parse(JSON.stringify(it.s)) : null; }

  // ---- 匯出／匯入
  function toB64(str) { return btoa(unescape(encodeURIComponent(str))); }
  function fromB64(b) { return decodeURIComponent(escape(atob(b))); }
  function code(id) { var it = get(id); return it ? 'TLS1:' + toB64(JSON.stringify(it.s)) : ''; }
  function exportFile(ids) {
    var l = load().filter(function (x) { return !ids || ids.indexOf(x.id) >= 0; }).map(function (x) { return x.s; });
    var blob = new Blob([JSON.stringify({ format: 'tragedy-looper-sim', v: 1, scenarios: l }, null, 1)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tragedy_scenarios.json';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  // text：JSON（單一劇本、陣列或匯出檔）或 TLS1: 代碼（可多行）。回傳 {ok, bad:[訊息]}
  function importText(text) {
    var list = [], bad = [];
    text = String(text || '').trim();
    if (!text) return { ok: 0, bad: ['沒有內容'] };
    try {
      if (/^TLS1:/m.test(text)) text.split(/\s+/).forEach(function (t, i) { if (!/^TLS1:/.test(t)) return; try { list.push(JSON.parse(fromB64(t.slice(5)))); } catch (e) { bad.push('第' + (i + 1) + '個代碼無法解析'); } });
      else {
        var o = JSON.parse(text);
        if (Array.isArray(o)) list = o; else if (o && o.scenarios) list = o.scenarios; else list = [o];
      }
    } catch (e) { return { ok: 0, bad: ['無法解析：' + e.message] }; }
    var ok = 0, l = load();
    list.forEach(function (s, i) {
      var nm = (s && s.title) || ('匯入劇本' + (i + 1));
      if (!s || !TL.SETS[s.set]) { bad.push(nm + '：未知的惨劇セット'); return; }
      var e = SCEN.validate(JSON.parse(JSON.stringify(s)));
      if (e.length) { bad.push(nm + '：' + e.slice(0, 3).join('／')); return; }
      var c = clean(s); c.title = nm;
      l.push({ id: uid(), name: nm, set: c.set, s: c, saved: Date.now() }); ok++;
    });
    store(l);
    return { ok: ok, bad: bad };
  }
  return { all: all, get: get, save: save, del: del, scen: scen, code: code, exportFile: exportFile, importText: importText };
})();
