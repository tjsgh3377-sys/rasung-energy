<?php
/* 회원 API 설정 — 이 파일을 config.php 로 복사해서 값을 채워 넣으세요.
   config.php 는 GitHub 에 올라가지 않습니다(.gitignore). 호스팅에만 올립니다. */
return array(
	'site_name' => '라성에너지(주)',

	// 홈페이지 주소 (끝에 / 없이). 비워 두면 접속한 주소를 그대로 씁니다.
	'site_url'  => '',                       // 예) 'https://www.ecopole.kr'

	// 비밀번호 재설정 메일의 "보내는 사람". 비워 두면 메일을 보내지 않고 전화 문의를 안내합니다.
	'mail_from' => '',                       // 예) 'no-reply@ecopole.kr'

	// 카카오 로그인 — developers.kakao.com 에서 발급
	'kakao' => array(
		'rest_key'      => '',               // REST API 키
		'client_secret' => '',               // (선택) 보안 > Client Secret 을 켰을 때만
	),

	// 네이버 로그인 — developers.naver.com 에서 발급
	'naver' => array(
		'client_id'     => '',
		'client_secret' => '',
	),
);
