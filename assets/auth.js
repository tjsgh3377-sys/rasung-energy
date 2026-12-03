/* 라성에너지(주) — 회원 (로그인 · 회원가입 · 아이디/비밀번호 찾기 · 로그아웃 · 간편 로그인)
   ---------------------------------------------------------------------------------
   두 가지 방식으로 동작한다.

   1) 서버 모드  : 호스팅에 회원 서버(_hosting-member → member/)가 올라가 있으면 자동으로 그쪽을 쓴다.
                   계정·비밀번호는 서버에만 저장되고, 카카오/네이버 로그인도 서버가 처리한다.
   2) 미리보기 모드 : 회원 서버가 없는 곳(GitHub Pages · 로컬 미리보기)에서는 화면 흐름 확인용으로만 동작한다.
                   계정은 "이 브라우저"에만 저장되며(비밀번호는 PBKDF2 해시), 실제 회원 정보가 아니다.

   어느 쪽인지는 화면에 항상 표시한다. */
(function () {
  'use strict';

  var ROOT = ((document.currentScript && document.currentScript.src) || '').replace(/assets\/auth\.js.*$/, '');
  var API_CANDIDATES = ['member/api.php', '_hosting-member/api.php'];
  var K_MODE = 'ls.auth.mode', K_USER = 'ls.auth.user', K_DEMO_USERS = 'ls.demo.users', K_DEMO_SESSION = 'ls.demo.session';

  function sget(store, k) { try { return JSON.parse(store.getItem(k)); } catch (e) { return null; } }
  function sset(store, k, v) { try { if (v === null) store.removeItem(k); else store.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function toast(msg) { if (window.__toast) window.__toast(msg); }
  function fail(msg) { var e = new Error(msg); e.user = true; return e; }

  // ---------------------------------------------------------------- 입력 검사 (서버와 같은 규칙)
  var RULE = {
    id: function (v) { return /^[a-z0-9_]{4,20}$/.test(v) ? '' : '아이디는 영문 소문자·숫자 4~20자로 입력해 주세요.'; },
    pw: function (v) { return (v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v)) ? '' : '비밀번호는 영문과 숫자를 포함해 8자 이상으로 입력해 주세요.'; },
    email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : '이메일 주소를 정확히 입력해 주세요.'; },
    name: function (v) { return v.length >= 2 ? '' : '이름을 입력해 주세요.'; }
  };
  function maskId(id) { return id.length <= 3 ? id.charAt(0) + '**' : id.slice(0, 2) + id.slice(2, -1).replace(/./g, '*') + id.slice(-1); }

  // ---------------------------------------------------------------- 서버 통신
  var apiUrl = null;
  function call(action, data) {
    var opt = { credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } };
    if (data) {
      opt.method = 'POST';
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(data);
    }
    return fetch(apiUrl + '?action=' + action, opt).then(function (r) {
      return r.json().catch(function () { throw fail('서버 응답을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.'); });
    }).then(function (j) {
      if (!j || !j.ok) throw fail((j && j.error) || '요청을 처리하지 못했습니다.');
      return j;
    });
  }
  function probe(i) {
    if (i >= API_CANDIDATES.length) return Promise.resolve(null);
    var url = ROOT + API_CANDIDATES[i];
    return fetch(url + '?action=me', { credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } })
      .then(function (r) {
        if (!r.ok || (r.headers.get('content-type') || '').indexOf('json') === -1) throw 0;
        return r.json();
      })
      .then(function (j) { if (!j || !j.ok || !j.member_api) throw 0; return { url: url, me: j }; })
      .catch(function () { return probe(i + 1); });
  }

  // ---------------------------------------------------------------- 미리보기 모드 (브라우저 저장)
  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function hashPw(pw, saltB64) {
    if (!window.crypto || !crypto.subtle) return Promise.reject(fail('이 브라우저에서는 미리보기 회원 기능을 쓸 수 없습니다. (https 또는 localhost 에서 열어 주세요)'));
    var salt = saltB64 ? Uint8Array.from(atob(saltB64), function (c) { return c.charCodeAt(0); }) : crypto.getRandomValues(new Uint8Array(16));
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) { return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: 120000 }, key, 256); })
      .then(function (bits) { return { salt: b64(salt), hash: b64(bits) }; });
  }
  var demo = {
    users: function () { return sget(localStorage, K_DEMO_USERS) || []; },
    save: function (list) { sset(localStorage, K_DEMO_USERS, list); },
    pub: function (u) { return { id: u.id, name: u.name, email: u.email, provider: 'local' }; },
    me: function () {
      var id = sget(localStorage, K_DEMO_SESSION);
      var u = id && demo.users().filter(function (x) { return x.id === id; })[0];
      return u ? demo.pub(u) : null;
    },
    register: function (d) {
      var list = demo.users();
      if (list.some(function (u) { return u.id === d.id; })) return Promise.reject(fail('이미 사용 중인 아이디입니다.'));
      if (list.some(function (u) { return u.email.toLowerCase() === d.email.toLowerCase(); })) return Promise.reject(fail('이미 가입된 이메일입니다.'));
      return hashPw(d.pw).then(function (h) {
        var u = { id: d.id, name: d.name, email: d.email, tel: d.tel || '', salt: h.salt, hash: h.hash, at: new Date().toISOString() };
        list.push(u); demo.save(list);
        sset(localStorage, K_DEMO_SESSION, u.id);
        return demo.pub(u);
      });
    },
    login: function (id, pw) {
      var u = demo.users().filter(function (x) { return x.id === id; })[0];
      var bad = fail('아이디 또는 비밀번호가 올바르지 않습니다.');
      if (!u) return Promise.reject(bad);
      return hashPw(pw, u.salt).then(function (h) {
        if (h.hash !== u.hash) throw bad;
        sset(localStorage, K_DEMO_SESSION, u.id);
        return demo.pub(u);
      });
    },
    logout: function () { sset(localStorage, K_DEMO_SESSION, null); return Promise.resolve(); },
    findId: function (name, email) {
      var hit = demo.users().filter(function (u) { return u.name === name && u.email.toLowerCase() === email.toLowerCase(); });
      if (!hit.length) return Promise.reject(fail('일치하는 회원 정보를 찾지 못했습니다.'));
      return Promise.resolve(hit.map(function (u) { return maskId(u.id); }));
    },
    resetCheck: function (id, email) {
      var u = demo.users().filter(function (x) { return x.id === id && x.email.toLowerCase() === email.toLowerCase(); })[0];
      return u ? Promise.resolve(true) : Promise.reject(fail('일치하는 회원 정보를 찾지 못했습니다.'));
    },
    resetSet: function (id, pw) {
      var list = demo.users(), u = list.filter(function (x) { return x.id === id; })[0];
      if (!u) return Promise.reject(fail('일치하는 회원 정보를 찾지 못했습니다.'));
      return hashPw(pw).then(function (h) { u.salt = h.salt; u.hash = h.hash; demo.save(list); });
    }
  };

  // ---------------------------------------------------------------- 공개 API
  var state = { mode: 'demo', user: null, providers: { kakao: false, naver: false }, mail: false };
  function remember(u) { state.user = u || null; sset(sessionStorage, K_USER, state.user); }

  var Auth = {
    state: state,
    root: ROOT,
    ready: null,
    login: function (id, pw) {
      var p = state.mode === 'server' ? call('login', { id: id, pw: pw }).then(function (j) { return j.user; }) : demo.login(id, pw);
      return p.then(function (u) { remember(u); return u; });
    },
    register: function (d) {
      var p = state.mode === 'server' ? call('register', d).then(function (j) { return j.user; }) : demo.register(d);
      return p.then(function (u) { remember(u); return u; });
    },
    logout: function () {
      var p = state.mode === 'server' ? call('logout', {}) : demo.logout();
      return p.then(function () { remember(null); });
    },
    findId: function (name, email) {
      return state.mode === 'server' ? call('find_id', { name: name, email: email }).then(function (j) { return j.ids; }) : demo.findId(name, email);
    },
    // 서버 : 재설정 메일 발송 → { sent:true }  /  미리보기 : 본인 확인만 → { direct:true }
    resetRequest: function (id, email) {
      if (state.mode === 'server') return call('reset_request', { id: id, email: email }).then(function (j) { return { sent: true, mail: j.mail !== false }; });
      return demo.resetCheck(id, email).then(function () { return { direct: true }; });
    },
    resetConfirm: function (tokenOrId, pw) {
      return state.mode === 'server' ? call('reset_confirm', { token: tokenOrId, pw: pw }) : demo.resetSet(tokenOrId, pw);
    },
    social: function (provider) {
      var label = provider === 'kakao' ? '카카오' : '네이버';
      if (state.mode !== 'server') throw fail(label + ' 로그인은 회원 서버와 ' + label + ' 개발자 앱 키가 연결된 뒤에 사용할 수 있습니다. (미리보기에서는 동작하지 않습니다)');
      if (!state.providers[provider]) throw fail(label + ' 로그인이 아직 설정되지 않았습니다. 관리자에게 문의해 주세요.');
      location.href = apiUrl + '?action=oauth_start&provider=' + provider;
    }
  };
  window.LSAuth = Auth;

  // 이전 화면에서 확인한 값으로 먼저 그려 두고(깜빡임 방지), 실제 상태를 다시 확인한다
  var cachedMode = sget(sessionStorage, K_MODE);
  state.user = sget(sessionStorage, K_USER);

  Auth.ready = (cachedMode && cachedMode.mode === 'demo' ? Promise.resolve(null) : probe(0)).then(function (found) {
    if (found) {
      apiUrl = found.url;
      state.mode = 'server';
      state.providers = found.me.providers || state.providers;
      state.mail = !!found.me.mail;
      remember(found.me.user || null);
    } else {
      state.mode = 'demo';
      remember(demo.me());
    }
    sset(sessionStorage, K_MODE, { mode: state.mode });
    return state;
  });

  // ---------------------------------------------------------------- 헤더 : 로그인 아이콘 ↔ 로그아웃
  function paintHeader() {
    var a = document.querySelector('.hdr-login');
    if (!a) return;
    var li = a.parentNode, drop = li.querySelector('.hdr-drop');
    if (!state.user) {
      a.classList.remove('is-in');
      a.setAttribute('aria-label', '로그인');
      a.removeAttribute('aria-expanded');
      if (drop) drop.remove();
      return;
    }
    a.classList.add('is-in');
    a.setAttribute('aria-label', '내 계정');
    if (!drop) {
      drop = document.createElement('div');
      drop.className = 'hdr-drop';
      drop.innerHTML = '<span class="who"></span><a href="#" data-auth-logout role="button">로그아웃</a>';
      li.appendChild(drop);
    }
    drop.querySelector('.who').textContent = (state.user.name || state.user.id) + ' 님';
  }
  function doLogout() {
    return Auth.logout().then(function () {
      paintHeader();
      toast('로그아웃되었습니다.');
      if (document.querySelector('[data-auth-page]')) setTimeout(function () { location.reload(); }, 600);
    }).catch(function (e) { toast(e.message); });
  }
  document.addEventListener('click', function (e) {
    var out = e.target.closest('[data-auth-logout]');
    if (out) { e.preventDefault(); e.stopPropagation(); doLogout(); return; }
    var a = e.target.closest('.hdr-login');
    var drop = document.querySelector('.hdr-drop');
    if (a && state.user && drop) {            // 로그인 상태 : 아이콘은 계정 메뉴를 여닫는다
      e.preventDefault();
      var on = !drop.classList.contains('open');
      drop.classList.toggle('open', on);
      a.setAttribute('aria-expanded', on ? 'true' : 'false');
      return;
    }
    if (drop && !e.target.closest('.hdr-drop')) drop.classList.remove('open');
  }, true);

  // ---------------------------------------------------------------- 회원 페이지
  function initPage(page) {
    var kind = page.getAttribute('data-auth-page');
    var modeBox = page.querySelector('[data-auth-mode]');
    var INDEX = ROOT + 'index.html';

    function msg(form, text, ok) {
      var el = form.querySelector('[data-auth-msg]');
      if (!el) return;
      el.className = 'auth-msg' + (text ? (ok ? ' ok' : ' err') : '');
      el.textContent = text || '';
    }
    function vals(form) {
      var o = {};
      [].slice.call(form.querySelectorAll('[name]')).forEach(function (f) { o[f.name] = f.type === 'checkbox' ? f.checked : f.value.trim(); });
      return o;
    }
    function busy(form, on) { var b = form.querySelector('button[type=submit]'); if (b) b.disabled = on; }
    function submit(name, handler) {
      var form = page.querySelector('[data-auth-form="' + name + '"]');
      if (!form) return null;
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        msg(form, '');
        var p;
        try { p = handler(vals(form), form); } catch (err) { msg(form, err.message); return; }
        if (!p) return;
        busy(form, true);
        p.catch(function (err) { msg(form, err && err.user ? err.message : '처리 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.'); })
          .then(function () { busy(form, false); });
      });
      return form;
    }

    Auth.ready.then(function () {
      if (modeBox && state.mode === 'demo') {
        modeBox.textContent = '미리보기 모드 — 회원 서버가 연결되지 않은 주소입니다. 여기서 만든 계정은 이 브라우저에만 임시로 저장되며 실제 회원 정보가 아닙니다. 카카오·네이버 로그인은 서버 연결 후 동작합니다.';
        modeBox.classList.add('show');
      }
      if (kind === 'login') {
        var me = page.querySelector('[data-auth-me]');
        if (state.user && me) {
          me.hidden = false;
          me.querySelector('[data-auth-name]').textContent = state.user.name || state.user.id;
          page.querySelector('[data-auth-form="login"]').hidden = true;
          [].slice.call(page.querySelectorAll('[data-auth-guest]')).forEach(function (el) { el.hidden = true; });
        }
        var err = /[?&]error=([^&#]+)/.exec(location.search);
        if (err) msg(page.querySelector('[data-auth-form="login"]'), decodeURIComponent(err[1].replace(/\+/g, ' ')));
      }
    });

    // 간편 로그인 버튼
    [].slice.call(page.querySelectorAll('[data-auth-social]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        Auth.ready.then(function () {
          try { Auth.social(btn.getAttribute('data-auth-social')); }
          catch (e) { toast(e.message); var f = page.querySelector('.auth-form:not([hidden])'); if (f) msg(f, e.message); }
        });
      });
    });

    submit('login', function (v) {
      if (!v.id || !v.pw) throw fail('아이디와 비밀번호를 입력해 주세요.');
      return Auth.login(v.id, v.pw).then(function () { location.href = INDEX; });
    });

    submit('join', function (v) {
      var e = RULE.name(v.name) || RULE.id(v.id) || RULE.pw(v.pw) || (v.pw !== v.pw2 ? '비밀번호가 서로 다릅니다.' : '') || RULE.email(v.email) ||
        (!v.agree ? '이용약관 및 개인정보 수집·이용에 동의해 주세요.' : '');
      if (e) throw fail(e);
      return Auth.register({ name: v.name, id: v.id, pw: v.pw, email: v.email, tel: v.tel, agree: true })
        .then(function () { toast('회원가입이 완료되었습니다.'); setTimeout(function () { location.href = INDEX; }, 700); });
    });

    if (kind === 'find') {
      var tabs = [].slice.call(page.querySelectorAll('[data-auth-tab]'));
      var fId = page.querySelector('[data-auth-form="find-id"]');
      var fPw = page.querySelector('[data-auth-form="find-pw"]');
      var fRe = page.querySelector('[data-auth-form="reset"]');
      var resetKey = null;
      var pick = function (which) {
        tabs.forEach(function (t) { t.classList.toggle('on', t.getAttribute('data-auth-tab') === which); });
        fId.hidden = which !== 'id';
        fPw.hidden = which !== 'pw';
        fRe.hidden = true;
      };
      tabs.forEach(function (t) { t.addEventListener('click', function () { pick(t.getAttribute('data-auth-tab')); }); });
      var showReset = function (key) { resetKey = key; fId.hidden = true; fPw.hidden = true; fRe.hidden = false; tabs.forEach(function (t) { t.classList.toggle('on', t.getAttribute('data-auth-tab') === 'pw'); }); };
      var token = /[?&]reset=([A-Za-z0-9]+)/.exec(location.search);
      if (token) showReset(token[1]);
      else if (location.hash === '#pw') pick('pw');

      submit('find-id', function (v, form) {
        var e = RULE.name(v.name) || RULE.email(v.email);
        if (e) throw fail(e);
        return Auth.findId(v.name, v.email).then(function (ids) { msg(form, '가입하신 아이디는 ' + ids.join(', ') + ' 입니다.', true); });
      });
      submit('find-pw', function (v, form) {
        var e = (v.id ? '' : '아이디를 입력해 주세요.') || RULE.email(v.email);
        if (e) throw fail(e);
        return Auth.resetRequest(v.id, v.email).then(function (r) {
          if (r.direct) { showReset(v.id); msg(fRe, '본인 확인이 되었습니다. 새 비밀번호를 입력해 주세요. (미리보기 모드 — 메일 발송 없이 바로 재설정합니다)', true); return; }
          msg(form, r.mail ? '입력하신 정보와 일치하는 계정이 있으면 이메일로 비밀번호 재설정 안내를 보내드립니다. 메일함을 확인해 주세요.'
            : '메일 발송이 설정되지 않아 안내를 보낼 수 없습니다. 전화(054-853-5696)로 문의해 주세요.', r.mail);
        });
      });
      submit('reset', function (v, form) {
        var e = RULE.pw(v.pw) || (v.pw !== v.pw2 ? '비밀번호가 서로 다릅니다.' : '');
        if (e) throw fail(e);
        if (!resetKey) throw fail('재설정 정보가 없습니다. 비밀번호 찾기를 다시 진행해 주세요.');
        return Auth.resetConfirm(resetKey, v.pw).then(function () {
          msg(form, '비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.', true);
          setTimeout(function () { location.href = ROOT + 'login.html'; }, 1200);
        });
      });
    }
  }

  function boot() {
    paintHeader();                                   // 캐시된 상태로 즉시
    Auth.ready.then(paintHeader);                    // 확인된 상태로 다시
    var page = document.querySelector('[data-auth-page]');
    if (page) initPage(page);
  }
  if (document.readyState !== 'loading') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
