<?php
/* =============================================================
   라성에너지(주) 홈페이지 — 회원 API
   -------------------------------------------------------------
   · 웹호스팅(PHP 7.4 이상)에서 동작한다. 정적 호스팅(GitHub Pages)에서는 동작하지 않는다.
   · 홈페이지의 assets/auth.js 가 이 파일을 찾으면 자동으로 "서버 모드"로 바뀐다.
   · 계정은 data/members.php 에 저장한다. 비밀번호는 password_hash 로 암호화한다.
   · 카카오 · 네이버 로그인은 config.php 에 앱 키를 넣어야 켜진다. (설치안내.md 참고)

   action
     me · register · login · logout · find_id · reset_request · reset_confirm
     oauth_start · oauth_callback (oauth-callback.php 로 들어온다)
   ============================================================= */

date_default_timezone_set('Asia/Seoul');
if (function_exists('mb_internal_encoding')) { mb_internal_encoding('UTF-8'); }

define('M_DIR', __DIR__);
define('M_DATA', M_DIR . '/data');
define('M_GUARD', "<?php exit; ?>\n");
if (!is_dir(M_DATA)) { @mkdir(M_DATA, 0755, true); }

/* ---------------- 설정 ---------------- */
$CFG = array(
	'site_name' => '라성에너지(주)',
	'site_url'  => '',          // 비워 두면 접속 주소에서 알아낸다. 예) https://www.ecopole.kr
	'mail_from' => '',          // 비밀번호 재설정 메일의 보내는 주소. 비어 있으면 메일을 보내지 않는다.
	'kakao'     => array('rest_key' => '', 'client_secret' => ''),
	'naver'     => array('client_id' => '', 'client_secret' => ''),
);
if (is_file(M_DIR . '/config.php')) {
	$c = include M_DIR . '/config.php';
	if (is_array($c)) { $CFG = array_replace_recursive($CFG, $c); }
}

/* ---------------- 공통 ---------------- */
function m_out($obj, $code = 200) {
	http_response_code($code);
	header('Content-Type: application/json; charset=utf-8');
	header('Cache-Control: no-store');
	echo json_encode($obj, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
	exit;
}
function m_fail($msg, $code = 400) { m_out(array('ok' => false, 'error' => $msg), $code); }

function m_body() {
	$raw = file_get_contents('php://input');
	$j = json_decode($raw, true);
	return is_array($j) ? $j : array();
}
function m_str($arr, $key, $max = 200) {
	$v = isset($arr[$key]) && is_string($arr[$key]) ? trim($arr[$key]) : '';
	return function_exists('mb_substr') ? mb_substr($v, 0, $max) : substr($v, 0, $max);
}

function m_session() {
	if (session_status() === PHP_SESSION_ACTIVE) { return; }
	session_name('lasungmember');
	$secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
	if (PHP_VERSION_ID >= 70300) {
		session_set_cookie_params(array('lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => $secure));
	} else {
		session_set_cookie_params(0, '/', '', $secure, true);
	}
	session_start();
}

/* 다른 사이트에서 몰래 보내는 요청(CSRF)을 막는다 : 우리 화면의 fetch 만 받는다 */
function m_guard_post() {
	if ($_SERVER['REQUEST_METHOD'] !== 'POST') { m_fail('잘못된 요청입니다.', 405); }
	$xrw = isset($_SERVER['HTTP_X_REQUESTED_WITH']) ? $_SERVER['HTTP_X_REQUESTED_WITH'] : '';
	if ($xrw !== 'fetch') { m_fail('잘못된 요청입니다.', 403); }
	if (!empty($_SERVER['HTTP_ORIGIN'])) {
		$o = parse_url($_SERVER['HTTP_ORIGIN']);
		$host = isset($o['host']) ? $o['host'] . (isset($o['port']) ? ':' . $o['port'] : '') : '';
		if (strcasecmp($host, $_SERVER['HTTP_HOST']) !== 0) { m_fail('잘못된 요청입니다.', 403); }
	}
}

/* ---------------- 자료 파일 ----------------
   주소로 직접 열어도 내용이 보이지 않도록 .php 로 두고 맨 앞에 종료 코드를 넣는다. (.htaccess 와 이중 보호) */
function m_file($name) { return M_DATA . '/' . $name . '.php'; }
function m_read($name) {
	$p = m_file($name);
	if (!is_file($p)) { return array(); }
	$raw = file_get_contents($p);
	if (strpos($raw, '<?php') === 0) {
		$nl = strpos($raw, "\n");
		$raw = ($nl === false) ? '' : substr($raw, $nl + 1);
	}
	$j = json_decode($raw, true);
	return is_array($j) ? $j : array();
}
function m_write($name, $arr) {
	$body = M_GUARD . json_encode($arr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
	if (file_put_contents(m_file($name), $body, LOCK_EX) === false) {
		m_fail('데이터를 저장하지 못했습니다. data 폴더의 쓰기 권한을 확인해 주세요.', 500);
	}
	@chmod(m_file($name), 0644);
}
/* 동시에 두 사람이 가입해도 서로 덮어쓰지 않도록 잠그고 고친다 */
function m_update($name, $fn) {
	$lock = fopen(M_DATA . '/.' . $name . '.lock', 'c');
	if ($lock) { flock($lock, LOCK_EX); }
	$arr = m_read($name);
	$res = $fn($arr);
	m_write($name, $arr);
	if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
	return $res;
}

/* ---------------- 회원 ---------------- */
function m_public($u) {
	return array('id' => $u['id'], 'name' => $u['name'], 'email' => isset($u['email']) ? $u['email'] : '', 'provider' => $u['provider']);
}
function m_find($list, $key, $val) {
	foreach ($list as $u) {
		if (isset($u[$key]) && strcasecmp((string)$u[$key], (string)$val) === 0) { return $u; }
	}
	return null;
}
function m_current() {
	m_session();
	if (empty($_SESSION['uid'])) { return null; }
	return m_find(m_read('members'), 'uid', $_SESSION['uid']);
}
function m_signin($u) {
	m_session();
	session_regenerate_id(true);
	$_SESSION['uid'] = $u['uid'];
}
function m_mask($id) {
	$n = strlen($id);
	if ($n <= 3) { return substr($id, 0, 1) . '**'; }
	return substr($id, 0, 2) . str_repeat('*', $n - 3) . substr($id, -1);
}

function m_check_id($v)    { return preg_match('/^[a-z0-9_]{4,20}$/', $v) ? '' : '아이디는 영문 소문자·숫자 4~20자로 입력해 주세요.'; }
function m_check_pw($v)    { return (strlen($v) >= 8 && strlen($v) <= 100 && preg_match('/[A-Za-z]/', $v) && preg_match('/\d/', $v)) ? '' : '비밀번호는 영문과 숫자를 포함해 8자 이상으로 입력해 주세요.'; }
function m_check_email($v) { return filter_var($v, FILTER_VALIDATE_EMAIL) ? '' : '이메일 주소를 정확히 입력해 주세요.'; }

/* ---------------- 잠금 : 5번 틀리면 5분 ---------------- */
function m_ip() { return isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : ''; }
function m_lock_key($what) { return sha1($what . '|' . m_ip()); }
function m_locked($key) {
	$all = m_read('lockout');
	return isset($all[$key]) && $all[$key]['until'] > time();
}
function m_lock_hit($key, $max = 5, $sec = 300) {
	m_update('lockout', function (&$all) use ($key, $max, $sec) {
		$now = time();
		foreach ($all as $k => $v) { if ($v['until'] < $now - 3600 && $v['seen'] < $now - 3600) { unset($all[$k]); } }
		$e = isset($all[$key]) ? $all[$key] : array('n' => 0, 'until' => 0, 'seen' => 0);
		if ($e['seen'] < $now - $sec) { $e['n'] = 0; }
		$e['n']++; $e['seen'] = $now;
		if ($e['n'] >= $max) { $e['until'] = $now + $sec; $e['n'] = 0; }
		$all[$key] = $e;
	});
}
function m_lock_clear($key) {
	m_update('lockout', function (&$all) use ($key) { unset($all[$key]); });
}

/* ---------------- 주소 ---------------- */
function m_site_url() {
	global $CFG;
	if (!empty($CFG['site_url'])) { return rtrim($CFG['site_url'], '/'); }
	$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
	$dir = rtrim(str_replace('\\', '/', dirname(dirname($_SERVER['SCRIPT_NAME']))), '/');
	return ($https ? 'https' : 'http') . '://' . $_SERVER['HTTP_HOST'] . $dir;
}
/* 이 폴더(member)의 주소 — 카카오 · 네이버에 등록할 Redirect URI 는 이 주소 + /oauth-callback.php */
function m_base_url() {
	global $CFG;
	if (!empty($CFG['site_url'])) { return rtrim($CFG['site_url'], '/') . '/' . basename(M_DIR); }
	$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
	return ($https ? 'https' : 'http') . '://' . $_SERVER['HTTP_HOST'] . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/');
}
function m_redirect($url) { header('Location: ' . $url); exit; }

/* ---------------- 외부 요청 (카카오 · 네이버) ---------------- */
function m_http($url, $post = null, $headers = array()) {
	if (function_exists('curl_init')) {
		$ch = curl_init($url);
		curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
		curl_setopt($ch, CURLOPT_TIMEOUT, 10);
		if ($post !== null) { curl_setopt($ch, CURLOPT_POST, true); curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($post)); }
		if ($headers) { curl_setopt($ch, CURLOPT_HTTPHEADER, $headers); }
		$res = curl_exec($ch);
		curl_close($ch);
	} else {
		$opt = array('http' => array('method' => $post !== null ? 'POST' : 'GET', 'timeout' => 10, 'ignore_errors' => true,
			'header' => implode("\r\n", array_merge($headers, $post !== null ? array('Content-Type: application/x-www-form-urlencoded') : array()))));
		if ($post !== null) { $opt['http']['content'] = http_build_query($post); }
		$res = @file_get_contents($url, false, stream_context_create($opt));
	}
	$j = json_decode((string)$res, true);
	return is_array($j) ? $j : array();
}
function m_provider_on($p) {
	global $CFG;
	if ($p === 'kakao') { return !empty($CFG['kakao']['rest_key']); }
	if ($p === 'naver') { return !empty($CFG['naver']['client_id']) && !empty($CFG['naver']['client_secret']); }
	return false;
}

/* =============================================================
   처리
   ============================================================= */
$action = defined('M_ACTION') ? M_ACTION : (isset($_GET['action']) ? (string)$_GET['action'] : '');

switch ($action) {

	case 'me':
		$u = m_current();
		m_out(array(
			'ok' => true, 'member_api' => 1,
			'user' => $u ? m_public($u) : null,
			'providers' => array('kakao' => m_provider_on('kakao'), 'naver' => m_provider_on('naver')),
			'mail' => !empty($CFG['mail_from']),
		));

	case 'register':
		m_guard_post();
		$b = m_body();
		$id = strtolower(m_str($b, 'id', 20)); $name = m_str($b, 'name', 40); $email = m_str($b, 'email', 120);
		$tel = m_str($b, 'tel', 30); $pw = isset($b['pw']) && is_string($b['pw']) ? $b['pw'] : '';
		if (function_exists('mb_strlen') ? mb_strlen($name) < 2 : strlen($name) < 2) { m_fail('이름을 입력해 주세요.'); }
		if (($e = m_check_id($id)) || ($e = m_check_pw($pw)) || ($e = m_check_email($email))) { m_fail($e); }
		if (empty($b['agree'])) { m_fail('이용약관 및 개인정보 수집·이용에 동의해 주세요.'); }
		if (m_locked(m_lock_key('register'))) { m_fail('잠시 후 다시 시도해 주세요.', 429); }
		$err = '';
		$user = m_update('members', function (&$list) use ($id, $name, $email, $tel, $pw, &$err) {
			if (m_find($list, 'id', $id)) { $err = '이미 사용 중인 아이디입니다.'; return null; }
			foreach ($list as $x) {
				if ($x['provider'] === 'local' && strcasecmp($x['email'], $email) === 0) { $err = '이미 가입된 이메일입니다.'; return null; }
			}
			$u = array('uid' => bin2hex(random_bytes(12)), 'id' => $id, 'name' => $name, 'email' => $email, 'tel' => $tel,
				'pass' => password_hash($pw, PASSWORD_DEFAULT), 'provider' => 'local', 'pid' => '', 'at' => date('Y-m-d H:i:s'));
			$list[] = $u;
			return $u;
		});
		if (!$user) { m_fail($err); }
		m_lock_hit(m_lock_key('register'), 10, 600);     // 같은 곳에서 10분에 10건까지만
		m_signin($user);
		m_out(array('ok' => true, 'user' => m_public($user)));

	case 'login':
		m_guard_post();
		$b = m_body();
		$id = strtolower(m_str($b, 'id', 20)); $pw = isset($b['pw']) && is_string($b['pw']) ? $b['pw'] : '';
		$key = m_lock_key('login|' . $id);
		if (m_locked($key)) { m_fail('비밀번호를 여러 번 틀려 5분 동안 잠겼습니다. 잠시 후 다시 시도해 주세요.', 429); }
		$u = m_find(m_read('members'), 'id', $id);
		if (!$u || $u['provider'] !== 'local' || !password_verify($pw, (string)$u['pass'])) {
			m_lock_hit($key);
			m_fail('아이디 또는 비밀번호가 올바르지 않습니다.', 401);
		}
		m_lock_clear($key);
		if (password_needs_rehash($u['pass'], PASSWORD_DEFAULT)) {
			$uid = $u['uid'];
			m_update('members', function (&$list) use ($uid, $pw) {
				foreach ($list as &$x) { if ($x['uid'] === $uid) { $x['pass'] = password_hash($pw, PASSWORD_DEFAULT); } }
			});
		}
		m_signin($u);
		m_out(array('ok' => true, 'user' => m_public($u)));

	case 'logout':
		m_guard_post();
		m_session();
		$_SESSION = array();
		if (ini_get('session.use_cookies')) {
			$p = session_get_cookie_params();
			setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
		}
		session_destroy();
		m_out(array('ok' => true));

	case 'find_id':
		m_guard_post();
		$b = m_body();
		$name = m_str($b, 'name', 40); $email = m_str($b, 'email', 120);
		$key = m_lock_key('find');
		if (m_locked($key)) { m_fail('잠시 후 다시 시도해 주세요.', 429); }
		$ids = array();
		foreach (m_read('members') as $u) {
			if ($u['provider'] === 'local' && $u['name'] === $name && strcasecmp($u['email'], $email) === 0) { $ids[] = m_mask($u['id']); }
		}
		if (!$ids) { m_lock_hit($key, 10, 300); m_fail('일치하는 회원 정보를 찾지 못했습니다.', 404); }
		m_out(array('ok' => true, 'ids' => $ids));

	case 'reset_request':
		m_guard_post();
		$b = m_body();
		$id = strtolower(m_str($b, 'id', 20)); $email = m_str($b, 'email', 120);
		$key = m_lock_key('reset');
		if (m_locked($key)) { m_fail('잠시 후 다시 시도해 주세요.', 429); }
		m_lock_hit($key, 5, 600);
		if (empty($CFG['mail_from'])) { m_out(array('ok' => true, 'mail' => false)); }
		$u = m_find(m_read('members'), 'id', $id);
		/* 계정이 있든 없든 같은 답을 준다 (가입 여부를 알아내지 못하게) */
		if ($u && $u['provider'] === 'local' && strcasecmp($u['email'], $email) === 0) {
			$token = bin2hex(random_bytes(24));
			$uid = $u['uid'];
			m_update('resets', function (&$all) use ($token, $uid) {
				$now = time();
				foreach ($all as $k => $v) { if ($v['exp'] < $now || $v['uid'] === $uid) { unset($all[$k]); } }
				$all[hash('sha256', $token)] = array('uid' => $uid, 'exp' => $now + 1800);
			});
			$link = m_site_url() . '/find-account.html?reset=' . $token;
			$subject = '=?UTF-8?B?' . base64_encode('[' . $CFG['site_name'] . '] 비밀번호 재설정 안내') . '?=';
			$msg = $u['name'] . " 님, 안녕하세요.\r\n\r\n아래 주소로 접속해 새 비밀번호를 설정해 주세요. (30분 동안만 유효합니다)\r\n\r\n" . $link .
				"\r\n\r\n본인이 요청하지 않았다면 이 메일을 무시하셔도 됩니다.\r\n\r\n" . $CFG['site_name'];
			$headers = 'From: ' . $CFG['mail_from'] . "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit";
			@mail($u['email'], $subject, $msg, $headers);
		}
		m_out(array('ok' => true, 'mail' => true));

	case 'reset_confirm':
		m_guard_post();
		$b = m_body();
		$token = m_str($b, 'token', 100); $pw = isset($b['pw']) && is_string($b['pw']) ? $b['pw'] : '';
		if ($e = m_check_pw($pw)) { m_fail($e); }
		$h = hash('sha256', $token);
		$uid = m_update('resets', function (&$all) use ($h) {
			if (!isset($all[$h]) || $all[$h]['exp'] < time()) { return null; }
			$uid = $all[$h]['uid'];
			unset($all[$h]);
			return $uid;
		});
		if (!$uid) { m_fail('재설정 주소가 만료되었거나 올바르지 않습니다. 비밀번호 찾기를 다시 진행해 주세요.'); }
		m_update('members', function (&$list) use ($uid, $pw) {
			foreach ($list as &$x) { if ($x['uid'] === $uid) { $x['pass'] = password_hash($pw, PASSWORD_DEFAULT); } }
		});
		m_out(array('ok' => true));

	/* ---------- 카카오 · 네이버 ---------- */
	case 'oauth_start':
		$p = isset($_GET['provider']) ? (string)$_GET['provider'] : '';
		if (!m_provider_on($p)) { m_redirect(m_site_url() . '/login.html?error=' . rawurlencode('간편 로그인이 아직 설정되지 않았습니다.')); }
		m_session();
		$state = bin2hex(random_bytes(16));
		$_SESSION['oauth_state'] = $state;
		$_SESSION['oauth_provider'] = $p;
		$cb = m_base_url() . '/oauth-callback.php';
		if ($p === 'kakao') {
			m_redirect('https://kauth.kakao.com/oauth/authorize?' . http_build_query(array(
				'response_type' => 'code', 'client_id' => $CFG['kakao']['rest_key'], 'redirect_uri' => $cb, 'state' => $state)));
		}
		m_redirect('https://nid.naver.com/oauth2.0/authorize?' . http_build_query(array(
			'response_type' => 'code', 'client_id' => $CFG['naver']['client_id'], 'redirect_uri' => $cb, 'state' => $state)));

	case 'oauth_callback':
		m_session();
		$login = m_site_url() . '/login.html?error=';
		$p = isset($_SESSION['oauth_provider']) ? $_SESSION['oauth_provider'] : '';
		$state = isset($_GET['state']) ? (string)$_GET['state'] : '';
		$code = isset($_GET['code']) ? (string)$_GET['code'] : '';
		$ok = $p && $code && !empty($_SESSION['oauth_state']) && hash_equals($_SESSION['oauth_state'], $state);
		unset($_SESSION['oauth_state'], $_SESSION['oauth_provider']);
		if (!$ok || !m_provider_on($p)) { m_redirect($login . rawurlencode('간편 로그인을 완료하지 못했습니다. 다시 시도해 주세요.')); }
		$cb = m_base_url() . '/oauth-callback.php';
		$pid = ''; $name = ''; $email = '';
		if ($p === 'kakao') {
			$post = array('grant_type' => 'authorization_code', 'client_id' => $CFG['kakao']['rest_key'], 'redirect_uri' => $cb, 'code' => $code);
			if (!empty($CFG['kakao']['client_secret'])) { $post['client_secret'] = $CFG['kakao']['client_secret']; }
			$t = m_http('https://kauth.kakao.com/oauth/token', $post);
			if (!empty($t['access_token'])) {
				$me = m_http('https://kapi.kakao.com/v2/user/me', null, array('Authorization: Bearer ' . $t['access_token']));
				$pid = isset($me['id']) ? (string)$me['id'] : '';
				$acc = isset($me['kakao_account']) && is_array($me['kakao_account']) ? $me['kakao_account'] : array();
				$name = isset($acc['profile']['nickname']) ? (string)$acc['profile']['nickname'] : '';
				$email = isset($acc['email']) ? (string)$acc['email'] : '';
			}
		} else {
			$t = m_http('https://nid.naver.com/oauth2.0/token?' . http_build_query(array('grant_type' => 'authorization_code',
				'client_id' => $CFG['naver']['client_id'], 'client_secret' => $CFG['naver']['client_secret'], 'code' => $code, 'state' => $state)));
			if (!empty($t['access_token'])) {
				$me = m_http('https://openapi.naver.com/v1/nid/me', null, array('Authorization: Bearer ' . $t['access_token']));
				$r = isset($me['response']) && is_array($me['response']) ? $me['response'] : array();
				$pid = isset($r['id']) ? (string)$r['id'] : '';
				$name = isset($r['name']) ? (string)$r['name'] : (isset($r['nickname']) ? (string)$r['nickname'] : '');
				$email = isset($r['email']) ? (string)$r['email'] : '';
			}
		}
		if ($pid === '') { m_redirect($login . rawurlencode('간편 로그인 정보를 받아오지 못했습니다. 다시 시도해 주세요.')); }
		if ($name === '') { $name = ($p === 'kakao' ? '카카오' : '네이버') . ' 회원'; }
		$user = m_update('members', function (&$list) use ($p, $pid, $name, $email) {
			foreach ($list as $x) { if ($x['provider'] === $p && $x['pid'] === $pid) { return $x; } }
			$u = array('uid' => bin2hex(random_bytes(12)), 'id' => $p . '_' . substr(sha1($pid), 0, 10), 'name' => $name, 'email' => $email, 'tel' => '',
				'pass' => '', 'provider' => $p, 'pid' => $pid, 'at' => date('Y-m-d H:i:s'));
			$list[] = $u;
			return $u;
		});
		m_signin($user);
		m_redirect(m_site_url() . '/index.html');

	default:
		m_fail('알 수 없는 요청입니다.', 404);
}
