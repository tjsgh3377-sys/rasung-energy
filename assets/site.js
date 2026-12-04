/* 라성에너지(주) 리디자인 시안 — 공용 인터랙션
   - 서버가 필요한 버튼(로그인/회원가입/약관/브로셔/게시글 상세 등)은 "준비 중" 토스트
   - 클라이언트로 가능한 기능(게시판 검색 필터, 문의 폼 접수)은 실제 동작 */
(function () {
  'use strict';

  // ---- 토스트 ----
  var toastTimer;
  function toast(msg) {
    var el = document.getElementById('siteToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'siteToast';
      el.className = 'site-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    // 리플로우 후 표시(연속 호출 시 애니메이션 재생)
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  window.__toast = toast;

  document.addEventListener('DOMContentLoaded', function () {

    // ---- 비활성(#) 링크: 클릭 시 안내 ----
    document.addEventListener('click', function (e) {
      var a = e.target.closest('a');
      if (!a) return;
      if (a.getAttribute('href') !== '#') return;   // 실제 링크/앵커(#xxx)는 통과
      e.preventDefault();
      if (a.closest('.board-pager')) return;         // 현재 페이지 번호 — 무동작
      if (a.closest('.subject')) { toast('게시글 상세 페이지는 준비 중입니다.'); return; }
      if (a.classList.contains('tb-search')) { toast('통합 검색은 준비 중입니다.'); return; }
      toast('준비 중입니다.');
    });

    // ---- 게시판 검색: 실시간 필터 ----
    document.querySelectorAll('.board-search').forEach(function (form) {
      var input = form.querySelector('input');
      var table = document.querySelector('.board-list');
      var totalB = document.querySelector('.board-head .total b');
      var totalAll = totalB ? totalB.textContent : null;
      if (!input || !table) return;
      function apply() {
        var q = input.value.trim().toLowerCase();
        var shown = 0;
        table.querySelectorAll('tbody tr').forEach(function (tr) {
          var subj = tr.querySelector('.subject');
          var t = (subj ? subj.textContent : tr.textContent).toLowerCase();
          var hit = !q || t.indexOf(q) !== -1;
          tr.style.display = hit ? '' : 'none';
          if (hit) shown++;
        });
        if (totalB) totalB.textContent = q ? shown : totalAll;
      }
      input.addEventListener('input', apply);
      form.addEventListener('submit', function (e) { e.preventDefault(); apply(); });
    });

    // ---- 문의/AS 폼: 접수 ----
    // data-endpoint 가 비어 있으면 예전처럼 시안 안내만 띄운다.
    // 주소가 들어 있으면 그리로 보낸다. 접수 서버가 없는 곳(정적 호스팅)에서는
    // 요청이 실패하므로, 그때는 다시 시안 안내로 돌아간다.
    function liveEndpoint(form) {
      var ep = form.getAttribute('data-endpoint') || '';
      if (!ep) return '';
      // /api/ 로 시작하는 주소는 담당자 PC에서 띄운 관리자 전용이다.
      if (ep.charAt(0) === '/' &&
          location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return '';
      return ep;
    }

    document.querySelectorAll('.qform').forEach(function (form) {
      var ep = liveEndpoint(form);
      var note = form.querySelector('.form-note');
      if (ep && note) note.hidden = true;   // 실제로 접수되는 상태면 시안 안내는 감춘다

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var agree = form.querySelector('.agree input[type=checkbox]');
        if (agree && !agree.checked) { toast('개인정보 수집 및 이용에 동의해 주세요.'); return; }

        function clear() {
          form.querySelectorAll('input, textarea').forEach(function (f) {
            if (f.type === 'checkbox') f.checked = false; else f.value = '';
          });
        }
        function demoOk() {                       // 접수 서버가 없는 경우
          if (note) note.hidden = false;
          toast('문의가 정상 접수되었습니다. (리디자인 시안)');
          clear();
        }

        if (!ep) { demoOk(); return; }

        var data = { kind: form.getAttribute('data-kind') || '문의', page: location.pathname.split('/').pop() };
        form.querySelectorAll('[name]').forEach(function (f) { data[f.name] = f.value.trim(); });

        var btn = form.querySelector('button[type=submit]');
        if (btn) { btn.disabled = true; }
        fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        }).then(function (r) {
          if (r.status === 404 || r.status === 403) { var e404 = new Error('no-endpoint'); e404.noEndpoint = true; throw e404; }
          return r.json();
        }).then(function (j) {
          if (!j.ok) throw new Error(j.error || '접수 실패');
          toast('문의가 접수되었습니다. 빠른 시일 내에 연락드리겠습니다.');
          clear();
        }).catch(function (err) {
          // 접수 서버가 없는 자리(검토용 정적 주소 등)에서는 예전처럼 시안 안내
          if (err && (err.noEndpoint || err instanceof TypeError)) { demoOk(); return; }
          toast('접수 중 문제가 생겼습니다. 전화(054-853-5696)로 문의해 주세요.');
        }).then(function () {
          if (btn) { btn.disabled = false; }
        });
      });
    });

  });
})();

/* ===========================================================
   2026-12 리뉴얼 — 헤더 · 검색 · 모바일 메뉴 · 히어로 문구 · 시공사례 슬라이더
   (위쪽 기존 코드는 그대로 두고 아래에 덧붙였다)
   =========================================================== */
(function () {
  'use strict';

  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SWING = 'cubic-bezier(.37,0,.63,1)';   // 여닫이 0.4s 감속 곡선

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }
  // 높이를 from → to 로 여닫는다 (overflow:hidden 인 상자)
  function slideHeight(box, to, ms) {
    var from = box.getBoundingClientRect().height;
    if (box.__anim) { box.__anim.cancel(); box.__anim = null; }
    box.style.height = to + 'px';
    if (!REDUCED && box.animate && Math.abs(from - to) > 0.5) {
      box.__anim = box.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: ms || 400, easing: SWING });
    }
  }

  // ---------------------------------------------------------------- 헤더
  function initHeader(hdr) {
    var gsnb = hdr.querySelector('.hdr-gsnb');
    var gin = hdr.querySelector('.hdr-gsnb-in');
    var tops = [].slice.call(hdr.querySelectorAll('.gnb-top'));
    var navs = [].slice.call(hdr.querySelectorAll('.hdr-gsnb nav'));
    var search = hdr.querySelector('.hdr-search');
    var sbtn = hdr.querySelector('.hdr-search-btn');
    var input = search && search.querySelector('input');
    var res = search && search.querySelector('.hdr-search-res');
    var hover = false, open = false, shown = -1;

    function sync() { hdr.classList.toggle('active', hover || open || window.pageYOffset > 0 || !!(search && search.classList.contains('open'))); }

    function show(i) {
      var has = false;
      navs.forEach(function (n) {
        var on = n.getAttribute('data-sub') === String(i);
        n.classList.toggle('on', on);
        if (on) has = true;
      });
      tops.forEach(function (t, k) { t.classList.toggle('on', has && k === i); });
      shown = has ? i : -1;
      hover = true;
      if (has !== open) { open = has; slideHeight(gsnb, has ? gin.offsetHeight : 0); }
      else if (has) { gsnb.style.height = gin.offsetHeight + 'px'; }
      sync();
    }
    function hide() {
      hover = false;
      shown = -1;
      tops.forEach(function (t) { t.classList.remove('on'); });
      if (open) { open = false; slideHeight(gsnb, 0); }
      sync();
    }

    tops.forEach(function (t, i) {
      t.addEventListener('mouseenter', function () { show(i); });
      t.addEventListener('focus', function () { show(i); });
      // 터치 기기 : 하위 메뉴가 있으면 첫 탭은 펼치기만 한다
      t.addEventListener('click', function (e) {
        if (!window.matchMedia || !matchMedia('(hover: none)').matches) return;
        var has = navs.some(function (n) { return n.getAttribute('data-sub') === String(i); });
        if (has && shown !== i) { e.preventDefault(); show(i); }
      });
    });
    hdr.addEventListener('mouseleave', hide);
    hdr.addEventListener('focusout', function (e) {
      if (!e.relatedTarget || !hdr.contains(e.relatedTarget)) { if (!hdr.matches(':hover')) hide(); }
    });
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', function () { if (open) gsnb.style.height = gin.offsetHeight + 'px'; });
    sync();

    // ---- 검색 패널 ----
    if (!search || !sbtn) return;
    var index = [];
    (function build() {
      var seen = {};
      [].slice.call(hdr.querySelectorAll('.gnb-top, .hdr-gsnb nav a')).forEach(function (a) {
        var label = a.textContent.trim(), href = a.getAttribute('href');
        var group = a.classList.contains('gnb-top') ? '' : (a.parentNode.getAttribute('aria-label') || '');
        var key = label + '|' + href;
        if (seen[key]) return;
        seen[key] = 1;
        index.push({ label: label, href: href, group: group, key: (group + label).replace(/\s+/g, '').toLowerCase() });
      });
    })();
    function find() {
      var q = input.value.replace(/\s+/g, '').toLowerCase();
      res.textContent = '';
      if (!q) return false;
      var hit = index.filter(function (it) { return it.key.indexOf(q) !== -1; });
      if (!hit.length) { res.textContent = '일치하는 메뉴가 없습니다. 전화(054-853-5696)로 문의해 주세요.'; return true; }
      hit.slice(0, 12).forEach(function (it) {
        var a = document.createElement('a');
        a.href = it.href;
        a.textContent = (it.group ? it.group + ' › ' : '') + it.label;
        res.appendChild(a);
      });
      return true;
    }
    function setSearch(on) {
      search.classList.toggle('open', on);
      hdr.classList.toggle('search-open', on);
      sync();
      sbtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on) { input.focus(); } else { input.value = ''; res.textContent = ''; }
    }
    sbtn.addEventListener('click', function () { setSearch(!search.classList.contains('open')); });
    search.querySelector('.hdr-search-close').addEventListener('click', function () { setSearch(false); sbtn.focus(); });
    input.addEventListener('input', find);
    search.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!find()) { res.textContent = '검색어를 입력해 주세요.'; return; }
      var first = res.querySelector('a');
      if (first && res.querySelectorAll('a').length === 1) { location.href = first.href; }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && search.classList.contains('open')) { setSearch(false); sbtn.focus(); }
    });
    res.addEventListener('click', function (e) { if (e.target.closest('a')) setSearch(false); });
    search.addEventListener('click', function (e) { if (e.target === search) setSearch(false); });   // 어두운 바탕을 누르면 닫힘
  }

  // ---------------------------------------------------------------- 모바일 전체 메뉴 (2단 아코디언)
  function initDrawer() {
    var d = document.getElementById('drawer');
    if (!d || !d.querySelector('.drawer-menu')) return;
    [].slice.call(d.querySelectorAll('.has-sub > .d1')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var li = btn.parentNode, box = li.querySelector('.d2'), inn = li.querySelector('.d2-in');
        var on = !li.classList.contains('open');
        li.classList.toggle('open', on);
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        slideHeight(box, on ? inn.offsetHeight : 0);
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !d.classList.contains('open')) return;
      d.classList.remove('open');
      var s = document.getElementById('scrim');
      if (s) s.classList.remove('open');
    });
  }

  // ---------------------------------------------------------------- 히어로 문구 : 글자 단위 순차 페이드
  function initHeroChars() {
    var slides = [].slice.call(document.querySelectorAll('.hslide'));
    if (!slides.length || REDUCED) return;
    slides.forEach(function (sl) {
      var h = sl.querySelector('h1');
      if (!h) return;
      var n = 0;
      h.setAttribute('aria-label', h.textContent.replace(/\s+/g, ' ').trim());
      (function walk(node) {
        [].slice.call(node.childNodes).forEach(function (c) {
          if (c.nodeType === 3) {
            var frag = document.createDocumentFragment();
            c.nodeValue.split('').forEach(function (chr) {
              if (/\s/.test(chr)) { frag.appendChild(document.createTextNode(chr)); return; }
              var s = document.createElement('span');
              s.className = 'ch';
              s.setAttribute('aria-hidden', 'true');
              s.textContent = chr;
              s.__i = n++;
              frag.appendChild(s);
            });
            node.replaceChild(frag, c);
          } else if (c.nodeType === 1) { walk(c); }
        });
      })(h);
      var step = Math.min(0.1, 1.6 / Math.max(1, n));            // 글자 간격 0.1s (긴 문구는 전체 1.6s 안에 들어오게)
      [].slice.call(h.querySelectorAll('.ch')).forEach(function (s) { s.style.setProperty('--d', (s.__i * step).toFixed(3) + 's'); });
      sl.style.setProperty('--ld', Math.max(0.2, (n - 1) * step + 1.5 - 1.2).toFixed(2) + 's');   // 보조 문구는 끝나기 1.2s 전부터
      h.classList.add('chars');
      if (sl.classList.contains('is-active')) {                  // 첫 화면도 재생되도록 한 번 껐다 켠다
        sl.classList.remove('is-active');
        void sl.offsetWidth;
        sl.classList.add('is-active');
      }
    });
  }

  // ---------------------------------------------------------------- 시공사례 : 카드 슬라이더 + 하단 탭 내비
  function initCases() {
    var $ = window.jQuery;
    if (!$ || !$.fn || !$.fn.slick) return;
    var $list = $('#caseList'), $nav = $('#caseNav');
    var $items = $list.children('.item');
    if (!$items.length) return;
    $items.each(function () {
      $('<div class="item"></div>').text($(this).find('.item__txt p').text()).appendTo($nav);
    });
    var common = {
      slidesToScroll: 1, infinite: true, speed: 300, cssEase: 'linear',
      autoplay: !REDUCED, autoplaySpeed: 4000, pauseOnHover: false, arrows: false, dots: false
    };
    $list.slick($.extend({}, common, { slidesToShow: 3, variableWidth: true, asNavFor: '#caseNav' }));
    $nav.slick($.extend({}, common, { slidesToShow: $items.length, asNavFor: '#caseList', focusOnSelect: true }));
    $('.cs-prev').on('click', function () { $list.slick('slickPrev'); });
    $('.cs-next').on('click', function () { $list.slick('slickNext'); });
  }

  ready(function () {
    var hdr = document.getElementById('header');
    if (hdr && hdr.querySelector('.hdr-inner')) initHeader(hdr);
    initDrawer();
    initHeroChars();
    initCases();
  });
})();

/* ===========================================================
   2026-12-04 — 스크롤 모션 · 내부 페이지 카테고리 내비 · 회사소개 탭/연혁
   =========================================================== */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }
  function arr(list) { return [].slice.call(list); }

  // ---------------------------------------------------------------- [data-rv] : 화면에 들어오면 .in
  function initReveal() {
    var els = arr(document.querySelectorAll('[data-rv], .band-tit'));
    if (!els.length) return;
    // 기업소개 타이틀은 <br> 기준으로 줄을 나눠 한 줄씩 올린다
    arr(document.querySelectorAll('.band-tit')).forEach(function (h) {
      var lines = h.innerHTML.split(/<br\s*\/?>/i);
      h.innerHTML = lines.map(function (t) { return '<span class="ln"><span>' + t.trim() + '</span></span>'; }).join('');
    });
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    document.documentElement.classList.add('js-rv');
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        io.unobserve(e.target);
      });
    }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (el) { io.observe(el); });
  }

  // ---------------------------------------------------------------- 내부 페이지 : 홈 · 1차 · 2차 메뉴 (헤더 메뉴에서 만든다)
  function initLnb() {
    var hero = document.querySelector('.subpage-hero');
    var hdr = document.getElementById('header');
    if (!hero || !hdr) return;

    var eb = hero.querySelector('.eyebrow'), h1 = hero.querySelector('h1');
    if (eb && h1 && eb.textContent.trim() === h1.textContent.trim()) hero.classList.add('same-tit');

    if (document.querySelector('.about-nav') || document.querySelector('.lnb')) return;   // 회사소개는 탭을 쓴다
    var tops = arr(hdr.querySelectorAll('.gnb-top'));
    if (!tops.length) return;

    function fileOf(href) { var a = document.createElement('a'); a.href = href; return a.pathname.replace(/^.*\//, '') || 'index.html'; }
    function hashOf(href) { var i = href.indexOf('#'); return i < 0 ? '' : href.slice(i); }
    var here = location.pathname.replace(/^.*\//, '') || 'index.html';
    var crumb = (hero.querySelector('.crumb') || {}).textContent || '';
    var parts = crumb.split('·').map(function (t) { return t.trim(); });

    var groups = tops.map(function (t) {
      var nav = hdr.querySelector('.hdr-gsnb nav[data-sub="' + t.getAttribute('data-sub') + '"]');
      return {
        label: t.textContent.trim(), href: t.getAttribute('href'),
        subs: nav ? arr(nav.querySelectorAll('a')).map(function (a) { return { label: a.textContent.trim(), href: a.getAttribute('href') }; }) : []
      };
    });

    // 지금 페이지가 어느 메뉴인지 : ① 주소+해시 ② 주소 ③ 1차 메뉴 주소 ④ 상단 경로 글자
    var g = -1, s = -1;
    function find(test) {
      if (g >= 0) return;
      groups.some(function (gr, gi) {
        return gr.subs.some(function (sb, si) { if (test(sb)) { g = gi; s = si; return true; } return false; });
      });
    }
    find(function (sb) { return fileOf(sb.href) === here && hashOf(sb.href) && hashOf(sb.href) === location.hash; });
    find(function (sb) { return fileOf(sb.href) === here && here !== 'index.html'; });
    if (g < 0) groups.some(function (gr, gi) { if (fileOf(gr.href) === here && here !== 'index.html') { g = gi; return true; } return false; });
    if (g < 0) {
      groups.some(function (gr, gi) { if (parts.indexOf(gr.label) > 0) { g = gi; return true; } return false; });
      if (g >= 0) groups[g].subs.some(function (sb, si) { if (parts.indexOf(sb.label) > 0) { s = si; return true; } return false; });
    }
    if (g < 0) return;

    function menu(cls, label, items, cur) {
      var box = document.createElement('div');
      box.className = 'lnb-menu ' + cls;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lnb-cur';
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = label;
      var drop = document.createElement('div');
      drop.className = 'lnb-drop';
      items.forEach(function (it, i) {
        var a = document.createElement('a');
        a.href = it.href;
        a.textContent = it.label;
        if (i === cur) a.className = 'on';
        drop.appendChild(a);
      });
      box.appendChild(btn);
      box.appendChild(drop);
      return box;
    }

    var nav = document.createElement('nav');
    nav.className = 'lnb';
    nav.setAttribute('aria-label', '카테고리 내비게이션');
    var wrap = document.createElement('div');
    wrap.className = 'wrap';
    var home = document.createElement('a');
    home.className = 'lnb-home';
    var brand = hdr.querySelector('.brand');
    home.href = brand ? brand.getAttribute('href') : 'index.html';
    home.setAttribute('aria-label', '홈');
    home.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11h13V9"/></svg>';
    wrap.appendChild(home);
    wrap.appendChild(menu('d1', groups[g].label, groups, g));
    if (groups[g].subs.length) wrap.appendChild(menu('d2', s >= 0 ? groups[g].subs[s].label : (h1 ? h1.textContent.trim() : groups[g].label), groups[g].subs, s));
    nav.appendChild(wrap);
    hero.parentNode.insertBefore(nav, hero.nextSibling);

    function closeAll(except) {
      arr(nav.querySelectorAll('.lnb-menu.open')).forEach(function (m) {
        if (m === except) return;
        m.classList.remove('open');
        m.querySelector('.lnb-cur').setAttribute('aria-expanded', 'false');
      });
    }
    nav.addEventListener('click', function (e) {
      var btn = e.target.closest('.lnb-cur');
      if (!btn) { if (e.target.closest('.lnb-drop a')) closeAll(); return; }
      var m = btn.parentNode, on = !m.classList.contains('open');
      closeAll(m);
      m.classList.toggle('open', on);
      btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    document.addEventListener('click', function (e) { if (!nav.contains(e.target)) closeAll(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });
  }

  // ---------------------------------------------------------------- 회사소개 : 탭 전환 (주소의 #about1~6 과 연결)
  var onPanelShown = null;
  function initAboutTabs() {
    var nav = document.querySelector('.about-nav');
    if (!nav) return;
    var links = arr(nav.querySelectorAll('a[href^="#"]'));
    var panels = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    if (!links.length || panels.some(function (p) { return !p || !p.classList.contains('ab-panel'); })) return;
    var body = panels[0].parentNode;
    body.classList.add('js-tabs');

    function show(id, scroll) {
      var idx = 0;
      panels.forEach(function (p, i) { if (p.id === id) idx = i; });
      panels.forEach(function (p, i) { p.classList.toggle('on', i === idx); });
      links.forEach(function (a, i) {
        a.classList.toggle('active', i === idx);
        if (i === idx) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
      var cur = links[idx];
      if (cur.scrollIntoView && nav.querySelector('.wrap').scrollWidth > nav.clientWidth) {
        nav.querySelector('.wrap').scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;
      }
      if (scroll) {
        // 탭 막대의 원래 자리(상단 배너 바로 아래)에서 고정 위치만큼 뺀 곳 — 막대가 붙어 있는 동안에도 같은 값
        var before = nav.previousElementSibling;
        var top = (before ? before.getBoundingClientRect().bottom : nav.getBoundingClientRect().top) + window.pageYOffset - (parseFloat(getComputedStyle(nav).top) || 0);
        if (scroll === 'always' || window.pageYOffset > top) window.scrollTo(0, top);
      }
      if (onPanelShown) onPanelShown();
    }
    links.forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var id = a.getAttribute('href').slice(1);
        if (history.replaceState) history.replaceState(null, '', '#' + id);
        show(id, 'if-below');
      });
    });
    window.addEventListener('hashchange', function () {
      var id = location.hash.slice(1);
      if (document.getElementById(id) && panels.indexOf(document.getElementById(id)) >= 0) show(id, 'always');
    });
    var first = location.hash.slice(1);
    var has = first && panels.some(function (p) { return p.id === first; });
    show(has ? first : panels[0].id, false);
    if (has) setTimeout(function () { show(first, 'always'); }, 60);     // 다른 페이지에서 #about3 등으로 들어온 경우 탭 위치로
  }

  // ---------------------------------------------------------------- 연혁 : 세로선이 스크롤만큼 채워지고, 지나간 연도에 불이 켜진다
  function initTimeline() {
    var groups = arr(document.querySelectorAll('.tl-items'));
    if (!groups.length) return;
    var years = arr(document.querySelectorAll('.tl-items .tl-year'));
    var raf = null;
    function paint() {
      raf = null;
      var line = window.innerHeight * 0.62;
      groups.forEach(function (gp) {
        if (!gp.offsetParent) return;
        var r = gp.getBoundingClientRect();
        var p = r.height ? Math.max(0, Math.min(1, (line - r.top) / r.height)) : 0;
        gp.style.setProperty('--p', (p * 100).toFixed(2) + '%');
      });
      years.forEach(function (y) {
        if (!y.offsetParent) return;
        y.classList.toggle('on', y.getBoundingClientRect().top + 14 < line);
      });
    }
    function ask() { if (raf == null) raf = requestAnimationFrame(paint); }
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    onPanelShown = ask;
    ask();
  }

  ready(function () {
    initReveal();
    initLnb();
    initTimeline();
    initAboutTabs();
  });
})();
