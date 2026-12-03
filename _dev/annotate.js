/* 라성에너지 — 개발용 미리보기 주석판 (배포되지 않음)
   · _dev/preview.ps1 서버가 응답에만 끼워 넣는다. 원본 HTML 은 건드리지 않는다.
   · 주석은 _dev/annotations.json 에 저장된다.
   · 사이트 CSS 와 섞이지 않도록 Shadow DOM 안에서만 그린다. */
(function () {
  'use strict';
  if (window.__devnote) return;
  window.__devnote = true;

  var API = '/__dev/notes';
  var state = { round: 1, seq: 0, notes: [] };
  var mode = 'idle';            // idle | pick
  var formOpen = false;
  var listOpen = false;
  var pinsOn = true;
  var filter = 'latest';        // latest | open | all
  try { filter = localStorage.getItem('devnote.filter') || 'latest'; } catch (e) {}
  try { pinsOn = localStorage.getItem('devnote.pins') !== '0'; } catch (e) {}

  function pageName() {
    var p = decodeURIComponent(location.pathname).replace(/^\/+/, '');
    if (!p || /\/$/.test(p)) p += 'index.html';
    return p;
  }
  var PAGE = pageName();

  function device(w) { return w <= 640 ? 'Mobile' : (w <= 1024 ? 'Tablet' : 'PC'); }

  // ---------- 저장 / 불러오기 ----------
  function load(cb) {
    fetch(API, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.notes) state = d;
      if (!state.round) state.round = 1;
      if (!state.seq) state.seq = 0;
      cb && cb();
    }).catch(function () { cb && cb(); });
  }
  function save() {
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state, null, 2) })
      .catch(function () { flash('저장 실패 — 미리보기 서버 창이 켜져 있는지 확인하세요'); });
  }
  // 다른 탭에서 바뀐 내용을 덮어쓰지 않도록, 고치기 직전에 다시 읽는다
  function mutate(fn) { load(function () { fn(); save(); render(); }); }

  // ---------- 요소 → 선택자 ----------
  function cssEsc(s) { return (window.CSS && CSS.escape) ? CSS.escape(s) : s.replace(/[^\w-]/g, '\\$&'); }
  function selectorOf(el) {
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      if (el.id && document.querySelectorAll('#' + cssEsc(el.id)).length === 1) { parts.unshift('#' + cssEsc(el.id)); break; }
      var tag = el.tagName.toLowerCase(), n = 1, sib = el;
      while ((sib = sib.previousElementSibling)) if (sib.tagName === el.tagName) n++;
      var many = false; sib = el;
      while ((sib = sib.nextElementSibling)) if (sib.tagName === el.tagName) { many = true; break; }
      parts.unshift(tag + ((n > 1 || many) ? ':nth-of-type(' + n + ')' : ''));
      el = el.parentElement;
    }
    if (!parts.length || parts[0].charAt(0) !== '#') parts.unshift('body');
    return parts.join(' > ');
  }
  // 사람이 읽기 쉬운 위치 표시: section#products > div.card > h3
  function labelOf(el) {
    var out = [], cur = el, depth = 0;
    while (cur && cur.nodeType === 1 && cur !== document.body && depth < 4) {
      var s = cur.tagName.toLowerCase();
      if (cur.id) s += '#' + cur.id;
      else if (cur.classList && cur.classList.length) s += '.' + Array.prototype.slice.call(cur.classList, 0, 2).join('.');
      out.unshift(s);
      if (cur.id) break;
      cur = cur.parentElement; depth++;
    }
    return out.join(' > ');
  }
  function openTag(el) {
    var h = el.outerHTML || '';
    var i = h.indexOf('>');
    return (i > 0 ? h.slice(0, i + 1) : h).replace(/\s+/g, ' ').slice(0, 240);
  }
  function find(sel) { try { return document.querySelector(sel); } catch (e) { return null; } }

  // ---------- UI (Shadow DOM) ----------
  var host = document.createElement('div');
  host.id = '__devnote_host';
  host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML = [
    '<style>',
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:"Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;letter-spacing:0}',
    '.bar{position:fixed;right:12px;bottom:12px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end;max-width:calc(100vw - 24px);',
    ' background:#1d2433;color:#fff;border-radius:10px;padding:6px;box-shadow:0 6px 24px rgba(0,0,0,.35);font-size:12px;line-height:1}',
    '.bar b{padding:0 6px;font-weight:700;color:#ffd24a;white-space:nowrap}',
    'button{all:unset;cursor:pointer;padding:8px 10px;border-radius:7px;background:#2e3850;color:#fff;font-size:12px;line-height:1;white-space:nowrap;font-family:inherit}',
    'button:hover{background:#3d4a69}',
    'button.on{background:#ff5a3c}',
    'button.ghost{background:transparent;border:1px solid #4a5674}',
    '.hl{position:fixed;pointer-events:none;border:2px solid #ff5a3c;background:rgba(255,90,60,.12);border-radius:3px;display:none}',
    '.hl.sel{border-color:#1e90ff;background:rgba(30,144,255,.14)}',
    '.tip{position:fixed;pointer-events:none;background:#1d2433;color:#fff;font-size:11px;padding:4px 7px;border-radius:5px;display:none;max-width:70vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.pins{position:fixed;left:0;top:0;width:0;height:0}',
    '.pin{position:fixed;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50% 50% 50% 2px;background:#ff5a3c;color:#fff;font-size:11px;font-weight:700;',
    ' display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4);border:2px solid #fff}',
    '.pin.done{background:#7a8598}',
    '.pin.old{opacity:.55}',
    '.form{position:fixed;width:min(320px,calc(100vw - 24px));background:#fff;color:#1d2433;border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,.4);padding:12px;display:none;font-size:12px}',
    '.form .where{color:#5b667d;font-size:11px;margin-bottom:8px;word-break:break-all;line-height:1.5}',
    '.form textarea{width:100%;height:92px;border:1px solid #c9d0de;border-radius:7px;padding:8px;font-size:13px;line-height:1.5;resize:vertical;font-family:inherit;color:#1d2433;background:#fff}',
    '.form .row{display:flex;justify-content:flex-end;gap:6px;margin-top:8px}',
    '.form button{background:#e8ecf4;color:#1d2433}.form button.pri{background:#ff5a3c;color:#fff}',
    '.panel{position:fixed;right:12px;bottom:64px;width:min(400px,calc(100vw - 24px));max-height:min(70vh,640px);background:#fff;color:#1d2433;border-radius:12px;',
    ' box-shadow:0 10px 40px rgba(0,0,0,.4);display:none;flex-direction:column;font-size:12px;overflow:hidden}',
    '.panel.show{display:flex}',
    '.ph{padding:10px 12px;background:#f1f4fa;border-bottom:1px solid #dfe4ee;display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
    '.ph strong{font-size:13px;margin-right:auto}',
    '.ph button{background:#fff;color:#1d2433;border:1px solid #c9d0de;padding:6px 8px}',
    '.ph button.on{background:#1d2433;color:#fff;border-color:#1d2433}',
    '.list{overflow:auto;padding:6px}',
    '.empty{padding:28px 12px;text-align:center;color:#8792a8;line-height:1.7}',
    '.grp{font-size:11px;font-weight:700;color:#5b667d;padding:10px 8px 4px}',
    '.it{border:1px solid #e3e7f0;border-radius:9px;padding:9px 10px;margin:4px 0;cursor:pointer;line-height:1.5}',
    '.it:hover{border-color:#ff5a3c}',
    '.it.done{background:#f6f7fa;color:#8792a8}',
    '.it .top{display:flex;gap:6px;align-items:center;margin-bottom:4px;flex-wrap:wrap}',
    '.tag{font-size:10px;padding:3px 6px;border-radius:4px;background:#e8ecf4;color:#3b465c;font-weight:700;line-height:1}',
    '.tag.n{background:#ff5a3c;color:#fff}.tag.r{background:#ffd24a;color:#4a3a00}.tag.miss{background:#ffe1e1;color:#b00020}',
    '.it .memo{font-size:13px;color:inherit;white-space:pre-wrap;word-break:break-word}',
    '.it .loc{font-size:10.5px;color:#8792a8;margin-top:4px;word-break:break-all;font-family:Consolas,monospace}',
    '.it .act{display:flex;gap:4px;margin-top:6px}',
    '.it .act button{background:#eef1f7;color:#1d2433;padding:5px 8px;font-size:11px}',
    '.toast{position:fixed;left:50%;bottom:70px;transform:translateX(-50%);background:#1d2433;color:#fff;padding:9px 14px;border-radius:8px;font-size:12px;display:none;white-space:nowrap}',
    '</style>',
    '<div class="hl" id="hl"></div><div class="tip" id="tip"></div>',
    '<div class="pins" id="pins"></div>',
    '<div class="form" id="form"><div class="where" id="where"></div><textarea id="memo" placeholder="수정 내용을 적어 주세요 (Ctrl+Enter 저장)"></textarea>',
    ' <div class="row"><button id="fCancel">취소</button><button class="pri" id="fSave">저장</button></div></div>',
    '<div class="panel" id="panel"><div class="ph"><strong id="ptitle">주석</strong>',
    ' <button data-f="latest">최신 회차</button><button data-f="open">미완료</button><button data-f="all">전체</button></div>',
    ' <div class="list" id="list"></div></div>',
    '<div class="bar"><b id="round">R1</b><button id="bAdd">＋ 주석</button><button id="bList">목록 0</button>',
    ' <button id="bPins" class="ghost">핀</button><button id="bRound" class="ghost">새 회차</button></div>',
    '<div class="toast" id="toast"></div>'
  ].join('');
  function $(id) { return root.getElementById(id); }
  var hl = $('hl'), tip = $('tip'), pins = $('pins'), form = $('form'), panel = $('panel'), listEl = $('list');

  function mount() { (document.body || document.documentElement).appendChild(host); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  var toastT;
  function flash(msg) {
    var t = $('toast'); t.textContent = msg; t.style.display = 'block';
    clearTimeout(toastT); toastT = setTimeout(function () { t.style.display = 'none'; }, 2400);
  }

  // ---------- 필터 ----------
  function visible(n) {
    if (filter === 'latest') return n.round === state.round;
    if (filter === 'open') return n.status !== 'done';
    return true;
  }

  // ---------- 핀 ----------
  var pinEls = [];
  function buildPins() {
    pins.innerHTML = ''; pinEls = [];
    if (!pinsOn) return;
    state.notes.forEach(function (n) {
      if (n.page !== PAGE || !visible(n)) return;
      var el = find(n.selector);
      if (!el) return;
      var p = document.createElement('div');
      p.className = 'pin' + (n.status === 'done' ? ' done' : '') + (n.round !== state.round ? ' old' : '');
      p.textContent = n.id;
      p.title = '#' + n.id + ' (R' + n.round + ') ' + n.memo;
      p.addEventListener('click', function (e) { e.stopPropagation(); listOpen = true; render(); focusNote(n.id, true); });
      pins.appendChild(p);
      pinEls.push({ n: n, el: el, p: p });
    });
  }
  function placePins() {
    for (var i = 0; i < pinEls.length; i++) {
      var o = pinEls[i], r = o.el.getBoundingClientRect();
      var hidden = (r.width === 0 && r.height === 0);
      o.p.style.display = hidden ? 'none' : 'flex';
      o.p.style.left = (r.left + r.width * (o.n.ox || 0)) + 'px';
      o.p.style.top = (r.top + r.height * (o.n.oy || 0)) + 'px';
    }
    if (selEl) box(hl, selEl);
    requestAnimationFrame(placePins);
  }
  requestAnimationFrame(placePins);

  function box(b, el) {
    var r = el.getBoundingClientRect();
    b.style.display = 'block';
    b.style.left = r.left + 'px'; b.style.top = r.top + 'px';
    b.style.width = r.width + 'px'; b.style.height = r.height + 'px';
  }

  // ---------- 목록 ----------
  function render() {
    $('round').textContent = 'R' + state.round;
    var shown = state.notes.filter(visible);
    $('bList').textContent = '목록 ' + shown.length;
    $('bList').className = listOpen ? 'on' : '';
    $('bAdd').className = mode === 'pick' ? 'on' : '';
    $('bAdd').textContent = mode === 'pick' ? '요소를 클릭 (Esc 취소)' : '＋ 주석';
    $('bPins').className = pinsOn ? '' : 'ghost';
    $('bPins').textContent = pinsOn ? '핀 켜짐' : '핀 꺼짐';
    panel.className = 'panel' + (listOpen ? ' show' : '');
    Array.prototype.forEach.call(panel.querySelectorAll('[data-f]'), function (b) {
      b.className = b.getAttribute('data-f') === filter ? 'on' : '';
    });
    $('ptitle').textContent = '주석 · 현재 R' + state.round;

    listEl.innerHTML = '';
    if (!shown.length) {
      var e = document.createElement('div'); e.className = 'empty';
      e.textContent = filter === 'latest' ? '이번 회차(R' + state.round + ') 주석이 없습니다.\n「＋ 주석」을 누르고 화면의 요소를 클릭하세요.' : '표시할 주석이 없습니다.';
      e.style.whiteSpace = 'pre-line';
      listEl.appendChild(e);
    }
    // 현재 페이지 먼저, 그다음 페이지 이름순 · 번호 최신순
    var groups = {};
    shown.forEach(function (n) { (groups[n.page] = groups[n.page] || []).push(n); });
    Object.keys(groups).sort(function (a, b) { return (a === PAGE ? -1 : b === PAGE ? 1 : a.localeCompare(b)); }).forEach(function (pg) {
      var g = document.createElement('div'); g.className = 'grp';
      g.textContent = pg + (pg === PAGE ? '  (지금 페이지)' : '') + ' · ' + groups[pg].length + '건';
      listEl.appendChild(g);
      groups[pg].sort(function (a, b) { return b.id - a.id; }).forEach(function (n) { listEl.appendChild(item(n)); });
    });
    buildPins();
  }
  function tag(cls, txt) { var s = document.createElement('span'); s.className = 'tag ' + cls; s.textContent = txt; return s; }
  function item(n) {
    var d = document.createElement('div');
    d.className = 'it' + (n.status === 'done' ? ' done' : '');
    d.setAttribute('data-id', n.id);
    var top = document.createElement('div'); top.className = 'top';
    top.appendChild(tag('n', '#' + n.id));
    top.appendChild(tag('r', 'R' + n.round));
    top.appendChild(tag('', n.device + ' ' + n.vw + 'px'));
    if (n.status === 'done') top.appendChild(tag('', '완료'));
    if (n.page === PAGE && !find(n.selector)) top.appendChild(tag('miss', '요소 못 찾음'));
    d.appendChild(top);
    var m = document.createElement('div'); m.className = 'memo'; m.textContent = n.memo; d.appendChild(m);
    var l = document.createElement('div'); l.className = 'loc'; l.textContent = n.label + (n.text ? '  “' + n.text + '”' : ''); d.appendChild(l);
    var act = document.createElement('div'); act.className = 'act';
    function btn(txt, fn) { var b = document.createElement('button'); b.textContent = txt; b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); act.appendChild(b); }
    btn(n.status === 'done' ? '다시 열기' : '완료 처리', function () {
      mutate(function () { var t = byId(n.id); if (t) t.status = (t.status === 'done' ? 'open' : 'done'); });
    });
    btn('내용 고치기', function () { openForm(find(n.selector), n); });
    btn('삭제', function () {
      if (d.getAttribute('data-del') !== '1') { d.setAttribute('data-del', '1'); flash('한 번 더 누르면 #' + n.id + ' 주석을 삭제합니다'); return; }
      mutate(function () { state.notes = state.notes.filter(function (x) { return x.id !== n.id; }); });
    });
    d.appendChild(act);
    d.addEventListener('click', function () { focusNote(n.id); });
    return d;
  }
  function byId(id) { for (var i = 0; i < state.notes.length; i++) if (state.notes[i].id === id) return state.notes[i]; return null; }

  var selEl = null, selT;
  function focusNote(id, fromPin) {
    var n = byId(id); if (!n) return;
    if (n.page !== PAGE) {
      try { sessionStorage.setItem('devnote.focus', String(id)); } catch (e) {}
      location.href = '/' + n.page; return;
    }
    var el = find(n.selector);
    if (!el) { flash('#' + id + ' — 이 요소를 지금 페이지에서 찾지 못했습니다'); return; }
    if (!fromPin) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    selEl = el; hl.className = 'hl sel';
    clearTimeout(selT); selT = setTimeout(function () { selEl = null; hl.style.display = 'none'; hl.className = 'hl'; }, 2600);
    var it = listEl.querySelector('[data-id="' + id + '"]');
    if (it && fromPin) it.scrollIntoView({ block: 'nearest' });
  }

  // ---------- 요소 고르기 ----------
  function inUi(e) { return e.composedPath && e.composedPath().indexOf(host) !== -1; }
  var hoverEl = null;
  document.addEventListener('mousemove', function (e) {
    if (mode !== 'pick' || formOpen) return;
    if (inUi(e)) { hl.style.display = 'none'; tip.style.display = 'none'; return; }
    var el = e.target; if (!el || el.nodeType !== 1) return;
    hoverEl = el; hl.className = 'hl'; box(hl, el);
    tip.textContent = labelOf(el); tip.style.display = 'block';
    tip.style.left = Math.min(e.clientX + 12, window.innerWidth - 20) + 'px';
    tip.style.top = Math.max(4, e.clientY - 28) + 'px';
  }, true);
  function swallow(e) {
    if (mode !== 'pick' || inUi(e)) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
  }
  ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'submit'].forEach(function (t) { document.addEventListener(t, swallow, true); });
  document.addEventListener('click', function (e) {
    if (mode !== 'pick' || inUi(e) || formOpen) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    var el = e.target; if (!el || el.nodeType !== 1) return;
    var r = el.getBoundingClientRect();
    openForm(el, null, {
      ox: r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0,
      oy: r.height ? Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) : 0,
      x: e.clientX, y: e.clientY
    });
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (formOpen) closeForm(); else if (mode === 'pick') { mode = 'idle'; hl.style.display = 'none'; tip.style.display = 'none'; render(); } }
  }, true);

  // ---------- 입력 폼 ----------
  var pending = null;
  function openForm(el, existing, pos) {
    formOpen = true; tip.style.display = 'none';
    pending = { el: el, existing: existing, pos: pos };
    $('where').textContent = existing ? ('#' + existing.id + ' · ' + existing.label) : (PAGE + ' · ' + labelOf(el));
    $('memo').value = existing ? existing.memo : '';
    form.style.display = 'block';
    var x = pos ? pos.x : window.innerWidth / 2 - 160, y = pos ? pos.y + 14 : window.innerHeight / 2 - 90;
    form.style.left = Math.max(12, Math.min(x, window.innerWidth - form.offsetWidth - 12)) + 'px';
    form.style.top = Math.max(12, Math.min(y, window.innerHeight - form.offsetHeight - 12)) + 'px';
    if (el) { selEl = el; clearTimeout(selT); hl.className = 'hl sel'; }
    setTimeout(function () { $('memo').focus(); }, 0);
  }
  function closeForm() {
    formOpen = false; pending = null; form.style.display = 'none';
    selEl = null; hl.style.display = 'none'; hl.className = 'hl';
  }
  function submitForm() {
    var memo = $('memo').value.trim();
    if (!memo) { flash('수정 내용을 적어 주세요'); return; }
    var p = pending; if (!p) return;
    var draft = null;
    if (!p.existing) {
      draft = {
        page: PAGE, selector: selectorOf(p.el), label: labelOf(p.el), html: openTag(p.el),
        text: (p.el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        ox: +p.pos.ox.toFixed(3), oy: +p.pos.oy.toFixed(3),
        vw: window.innerWidth, device: device(window.innerWidth)
      };
    }
    mutate(function () {
      if (p.existing) { var t = byId(p.existing.id); if (t) { t.memo = memo; t.updated = new Date().toISOString(); } }
      else {
        state.seq += 1;
        draft.id = state.seq; draft.round = state.round; draft.memo = memo;
        draft.status = 'open'; draft.created = new Date().toISOString();
        state.notes.push(draft);
      }
    });
    closeForm(); mode = 'idle'; listOpen = true;
  }
  $('fSave').addEventListener('click', submitForm);
  $('fCancel').addEventListener('click', closeForm);
  $('memo').addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submitForm();
    if (e.key === 'Escape') closeForm();
  });

  // ---------- 버튼 ----------
  $('bAdd').addEventListener('click', function () {
    mode = (mode === 'pick') ? 'idle' : 'pick';
    if (mode === 'idle') { hl.style.display = 'none'; tip.style.display = 'none'; }
    render();
  });
  $('bList').addEventListener('click', function () { listOpen = !listOpen; load(render); });
  $('bPins').addEventListener('click', function () {
    pinsOn = !pinsOn; try { localStorage.setItem('devnote.pins', pinsOn ? '1' : '0'); } catch (e) {}
    render();
  });
  var roundArm = 0;
  $('bRound').addEventListener('click', function () {
    var now = Date.now();
    if (now - roundArm > 4000) { roundArm = now; flash('한 번 더 누르면 R' + (state.round + 1) + ' 회차를 시작합니다 (이전 주석은 보관됨)'); return; }
    roundArm = 0;
    mutate(function () { state.round += 1; });
    flash('새 회차를 시작했습니다');
  });
  Array.prototype.forEach.call(panel.querySelectorAll('[data-f]'), function (b) {
    b.addEventListener('click', function () {
      filter = b.getAttribute('data-f'); try { localStorage.setItem('devnote.filter', filter); } catch (e) {}
      render();
    });
  });

  // ---------- 파일이 바뀌면 자동 새로고침 ----------
  var stamp = null;
  function poll() {
    fetch('/__dev/stamp', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (s) {
      if (stamp === null) { stamp = s; return; }
      if (s !== stamp) {
        if (formOpen) return;                    // 입력 중에는 새로고침하지 않는다
        try { sessionStorage.setItem('devnote.scroll', String(window.scrollY)); } catch (e) {}
        location.reload();
      }
    }).catch(function () {});
  }
  setInterval(poll, 1500); poll();

  // ---------- 시작 ----------
  function start() {
    try {
      var y = sessionStorage.getItem('devnote.scroll');
      if (y !== null) { sessionStorage.removeItem('devnote.scroll'); window.scrollTo(0, parseInt(y, 10) || 0); }
    } catch (e) {}
    load(function () {
      render();
      try {
        var f = sessionStorage.getItem('devnote.focus');
        if (f) { sessionStorage.removeItem('devnote.focus'); listOpen = true; render(); setTimeout(function () { focusNote(parseInt(f, 10)); }, 300); }
      } catch (e) {}
    });
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
  // 미리보기 틀(_dev/index.html)에 지금 페이지를 알려 준다
  try { if (window.parent !== window) window.parent.postMessage({ devnotePage: PAGE }, '*'); } catch (e) {}
})();
