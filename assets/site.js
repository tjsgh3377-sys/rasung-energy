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
   2026-12-04 — 스크롤 모션 · 내부 페이지 카테고리 탭 · 회사소개 탭/연혁 · 기업소개 물결 배경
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

  // ---------------------------------------------------------------- 내부 페이지 : 회사소개 탭과 같은 카테고리 탭 (헤더 2차 메뉴에서 만든다)
  function initCatNav() {
    var hero = document.querySelector('.subpage-hero');
    var hdr = document.getElementById('header');
    if (!hero || !hdr) return;

    var eb = hero.querySelector('.eyebrow'), h1 = hero.querySelector('h1');
    if (eb && h1 && eb.textContent.trim() === h1.textContent.trim()) hero.classList.add('same-tit');

    if (document.querySelector('.about-nav')) return;   // 회사소개는 자체 탭을 쓴다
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

    if (!groups[g].subs.length) return;

    var nav = document.createElement('div');
    nav.className = 'about-nav cat-nav';
    var wrap = document.createElement('div');
    wrap.className = 'wrap';
    groups[g].subs.forEach(function (sb, i) {
      var a = document.createElement('a');
      a.href = sb.href;
      a.textContent = sb.label;
      if (i === s) { a.className = 'active'; a.setAttribute('aria-current', 'page'); }
      wrap.appendChild(a);
    });
    nav.appendChild(wrap);
    hero.parentNode.insertBefore(nav, hero.nextSibling);

    // 같은 페이지 안 이동(#eq1 등)은 누른 탭에 표시를 옮긴다
    wrap.addEventListener('click', function (e) {
      var a = e.target.closest('a');
      if (!a || fileOf(a.getAttribute('href')) !== here || !hashOf(a.getAttribute('href'))) return;
      arr(wrap.children).forEach(function (x) {
        x.classList.toggle('active', x === a);
        if (x === a) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
      });
    });
    // 좁은 화면 : 현재 탭이 보이도록 가로 위치를 맞춘다
    var cur = wrap.querySelector('.active');
    if (cur && wrap.scrollWidth > wrap.clientWidth) wrap.scrollLeft = cur.offsetLeft - (wrap.clientWidth - cur.offsetWidth) / 2;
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
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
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

  // ---------------------------------------------------------------- 기술 파도 : 원근감 있는 격자 면이 하단에서 천천히 일렁인다
  //   canvas.band-waves 마다 하나씩. 가까운 줄은 굵고 흐리게, 초점 거리의 줄은 가늘고 밝게, 먼 줄은 어둠 속으로 사라진다.
  function initBandWaves() {
    arr(document.querySelectorAll('canvas.band-waves')).forEach(function (cv) {
      if (!cv.getContext) return;
      var ctx = cv.getContext('2d');
      var host = cv.closest('.band, .gr-visual') || cv.parentNode;
      var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches;
      var RATE = calm ? .8 : 1.3;                                               // 일렁이는 빠르기
      var horizon = parseFloat(cv.getAttribute('data-horizon')) || .5;      // 수평선 높이(0~1)
      var W = 0, H = 0, raf = null, vis = false, last = 0, tt = 0;
      var D = .21, ROWS = 40, ZN = 1.05, CAM = 1.02, ZFOC = 2.7, FLOW = .055;   // 격자 한 칸 · 줄 수 · 맨 앞 거리 · 눈높이 · 초점 거리 · 앞으로 흘러오는 속도

      function size() {
        var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        W = cv.clientWidth; H = cv.clientHeight;
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      function hgt(x, z, t) {
        return .40 * Math.sin(x * .58 + t * .42) * Math.cos(z * .46 - t * .30)
             + .22 * Math.sin(x * .25 - z * .33 + t * .24)
             + .06 * Math.sin(x * 1.4 + z * .8 - t * .5);
      }
      function draw(ts) {
        raf = null;
        if (last) tt += Math.min(.05, (ts - last) / 1000) * RATE;
        last = ts;
        if (!W || !H) return;
        var hy = H * horizon, f = (H - hy) * 1.08, cx = W / 2;
        var flow = tt * FLOW, off = flow % D, ZFAR = ZN + (ROWS - 1) * D;
        ctx.clearRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineJoin = 'round';

        // 초점 거리에 깔리는 옅은 빛
        var g = ctx.createLinearGradient(0, hy - (H - hy) * .22, 0, H);
        g.addColorStop(0, 'rgba(0,135,188,0)');
        g.addColorStop(.3, 'rgba(0,135,188,.2)');
        g.addColorStop(.6, 'rgba(0,135,188,.08)');
        g.addColorStop(1, 'rgba(0,135,188,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, hy - (H - hy) * .22, W, (H - hy) * 1.22);

        var prev = null, prevHalf = 0;
        for (var j = ROWS; j >= 0; j--) {
          var z = ZN + j * D - off;
          if (z < ZN * .8) continue;
          var s = f / z;
          var half = Math.min(110, Math.ceil((W / 2 + 140) / (D * s)));
          var pts = new Array((half * 2 + 1) * 3), n = 0;
          for (var i = -half; i <= half; i++) {
            var x = i * D, y = hgt(x, z + flow, tt);
            pts[n++] = cx + x * s; pts[n++] = hy + (CAM - y) * s; pts[n++] = y;
          }
          // 깊이에 따른 밝기 · 굵기 : 초점 거리에서 가장 또렷, 앞은 굵고 흐리게, 뒤는 어둠 속으로
          var near = z < ZFOC ? Math.max(0, (z - ZN * .8) / (ZFOC - ZN * .8)) : 1;
          var far = z > ZFOC ? Math.max(0, 1 - (z - ZFOC) / (ZFAR - ZFOC)) : 1;
          var focus = Math.exp(-Math.pow((z - ZFOC) / 1.25, 2));
          var alpha = z < ZFOC ? .16 + .5 * near * near : .05 + .62 * Math.pow(far, 1.7);
          var edge = Math.min(1, (ZN + ROWS * D - z) / (D * 3));                // 맨 뒷줄이 툭 나타나지 않게
          alpha *= edge;
          ctx.lineWidth = z < ZFOC ? 1 + (1 - near) * 3.4 : 1;
          ctx.strokeStyle = 'rgba(' + (focus > .35 ? '76,196,245' : '0,135,188') + ',' + Math.min(.85, alpha).toFixed(3) + ')';
          ctx.beginPath();
          for (var p = 0; p < n; p += 3) { if (p) ctx.lineTo(pts[p], pts[p + 1]); else ctx.moveTo(pts[p], pts[p + 1]); }
          if (prev) {                                                           // 앞뒤 줄을 잇는 세로선
            var m = Math.min(half, prevHalf);
            for (i = -m; i <= m; i++) {
              var a = (i + prevHalf) * 3, b = (i + half) * 3;
              ctx.moveTo(prev[a], prev[a + 1]); ctx.lineTo(pts[b], pts[b + 1]);
            }
          }
          ctx.stroke();
          // 교차점의 빛 알갱이 — 물마루(높은 곳)일수록 밝다
          if (alpha > .12) {
            var r = z < ZFOC ? 1 + (1 - near) * 2.8 : .6 + focus * .9;
            for (p = 0; p < n; p += 3) {
              var up = pts[p + 2] * 1.7 + .3;
              if (up < .2) continue;
              ctx.fillStyle = 'rgba(226,243,251,' + Math.min(.95, alpha * up * 1.6).toFixed(3) + ')';
              ctx.beginPath(); ctx.arc(pts[p], pts[p + 1], r, 0, 6.2832); ctx.fill();
            }
          }
          prev = pts; prevHalf = half;
        }
        ctx.globalCompositeOperation = 'source-over';
        if (vis) raf = requestAnimationFrame(draw);
      }
      function ask() { if (raf == null) raf = requestAnimationFrame(draw); }
      size();
      window.addEventListener('resize', function () { size(); ask(); });
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) {
          vis = es[0].isIntersecting; last = 0;
          if (vis) { if (!W || !H) size(); ask(); }
        }, { rootMargin: '80px 0px' }).observe(host);
      } else { vis = true; }
      ask();
    });
  }

  // ---------------------------------------------------------------- 내부 페이지 이미지 규격
  //   모든 본문 이미지는 같은 폭(CSS --img-w)으로 맞춘다. 원본이 그 폭의 2/3 보다 작으면 억지로 늘리지 않고,
  //   같은 폭의 틀 안에 원본 크기로 가운데 놓는다(.img-s, --nw = 원본 폭).
  function initBodyImages() {
    arr(document.querySelectorAll('.sub-body > img')).forEach(function (im) {
      function fit() {
        if (!im.naturalWidth) return;
        im.style.setProperty('--nw', im.naturalWidth + 'px');   // 원본 폭 — 박스를 채우되 원본의 1.6배까지만 키운다(styles.css)
      }
      if (im.complete) fit(); else im.addEventListener('load', fit);
    });
    // 박스 공통 등장 모션 : initReveal 이 [data-rv] 를 찾기 전에 표시해 둔다
    arr(document.querySelectorAll('.sub-body > .subblock, .sub-body > img, .sub-body > .sub-video')).forEach(function (el) {
      el.setAttribute('data-rv', '');
    });
  }

  ready(function () {
    initBodyImages();
    initReveal();
    initBandWaves();
    initCatNav();
    initTimeline();
    initAboutTabs();
  });
})();

/* ===========================================================
   2026-12-30 — 제품 선택 카드(사회재난시스템) · 온라인 문의 접수 중지
   (위쪽 기존 코드는 그대로 두고 아래에 덧붙였다)
   =========================================================== */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  // ---------------------------------------------------------------- 제품 선택 : 고른 항목의 내용만 보여 준다 (#sd1 ~ #sd5)
  function initPicker() {
    var body = document.querySelector('.sub-body[data-pk-group]');
    if (!body) return;
    var bar = body.querySelector('.pk');
    var cards = [].slice.call(body.querySelectorAll('.pk-card[data-pk]'));
    if (!bar || !cards.length) return;
    var ids = cards.map(function (c) { return c.getAttribute('data-pk'); });

    function show(id, scroll) {
      if (ids.indexOf(id) < 0) id = ids[0];
      body.setAttribute('data-pk', id);
      cards.forEach(function (c) {
        var on = c.getAttribute('data-pk') === id;
        c.classList.toggle('on', on);
        c.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = c.offsetLeft - (bar.clientWidth - c.offsetWidth) / 2;
      });
      if (scroll) {
        var top = bar.getBoundingClientRect().top + window.pageYOffset - 150;
        window.scrollTo(0, Math.max(0, top));
      }
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }
    cards.forEach(function (c) {
      c.addEventListener('click', function (e) {
        e.preventDefault();
        var id = c.getAttribute('data-pk');
        if (history.replaceState) history.replaceState(null, '', '#' + id);
        show(id, false);
      });
    });
    window.addEventListener('hashchange', function () {
      var id = location.hash.slice(1);
      if (ids.indexOf(id) >= 0) show(id, true);
    });
    var first = location.hash.slice(1);
    var has = ids.indexOf(first) >= 0;
    show(has ? first : ids[0], false);
    if (has) setTimeout(function () { show(first, true); }, 80);     // 다른 페이지에서 #sd2 등으로 들어온 경우 선택 카드 위치로
  }

  // ---------------------------------------------------------------- 온라인 문의 : 메뉴 · 화면은 두고 작성과 전송만 막는다
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.matches || !f.matches('.qform[data-closed]')) return;
    e.preventDefault();
    e.stopPropagation();
    if (window.__toast) window.__toast('온라인 문의 접수가 중지되었습니다. 전화(054-853-5696)로 문의해 주세요.');
  }, true);

  ready(initPicker);
})();

/* ===========================================================
   2026-12-30 — 기술·홍보 : 흐르는 사진 배너
   줄 안의 사진을 한 벌 더 복제해서 끊김 없이 흘러가게 한다.
   (스크립트가 없으면 그냥 좌우로 넘겨 보는 줄로 남는다)
   =========================================================== */
(function () {
  'use strict';

  var SPEED = 46;                    // px/초 — 천천히 흘러간다

  function setup(mq) {
    var track = mq.querySelector('.mq-track');
    if (!track || track.getAttribute('data-ready')) return;
    var items = [].slice.call(track.children);
    if (items.length < 2) return;    // 한 장뿐이면 흘릴 것이 없다

    items.forEach(function (el) {
      var c = el.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      c.setAttribute('tabindex', '-1');
      track.appendChild(c);
    });
    track.setAttribute('data-ready', '1');

    ['l', 'r'].forEach(function (side) {
      var f = document.createElement('span');
      f.className = 'mq-fade ' + side;
      mq.appendChild(f);
    });

    function tune() {
      var half = track.scrollWidth / 2;
      if (half < 50) return;
      mq.style.setProperty('--mq-dur', Math.round(half / SPEED) + 's');
      mq.classList.add('is-on');
    }
    tune();
    window.addEventListener('load', tune);
    var t;
    window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(tune, 200); });
    [].slice.call(track.querySelectorAll('img')).forEach(function (img) {
      if (!img.complete) img.addEventListener('load', function () { clearTimeout(t); t = setTimeout(tune, 60); });
    });
  }

  function init() {
    [].slice.call(document.querySelectorAll('[data-mq]')).forEach(setup);
  }
  if (document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();

/* ===========================================================
   2026-12-30 — 회사소개 · 사업분야 : 원형 노드가 하나씩 켜지는 모션을 보이게
   탭 패널은 숨어 있다가 나타나므로, 숨은 동안 '켜짐'이 끝나 버려 모션이 보이지 않았다.
   패널이 보이는 순간 껐다가 다시 켜서 순서대로 점등되는 것을 보여 준다.
   =========================================================== */
(function () {
  'use strict';

  function replay(panel) {
    var ul = panel.querySelector('.biz-points');
    if (!ul) return;
    var items = [].slice.call(ul.querySelectorAll('li[data-rv]'));
    if (!items.length) return;

    ul.classList.add('rv-reset');                             // 되돌아가는 모습은 보이지 않게 잠깐 멈춘다
    items.forEach(function (li) { li.classList.remove('in'); });
    void ul.offsetWidth;                                      // 꺼진 상태를 한 번 그린다
    ul.classList.remove('rv-reset');
    void ul.offsetWidth;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        items.forEach(function (li) { li.classList.add('in'); });   // 여기서부터 순서대로 켜진다
      });
    });
  }

  function init() {
    var panels = [].slice.call(document.querySelectorAll('.ab-panel')).filter(function (p) {
      return p.querySelector('.biz-points li[data-rv]');
    });
    if (!panels.length) return;

    panels.forEach(function (p) {
      var was = p.classList.contains('on');
      new MutationObserver(function () {
        var now = p.classList.contains('on');
        if (now && !was) replay(p);
        was = now;
      }).observe(p, { attributes: true, attributeFilter: ['class'] });
      if (was) setTimeout(function () { replay(p); }, 300);   // 처음부터 열려 있는 탭
    });
  }
  if (document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();
