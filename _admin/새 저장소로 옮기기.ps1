<#
  라성에너지(주) 홈페이지 — 새 GitHub 저장소로 옮기기
  ---------------------------------------------------------------
  담당자가 바뀌어 GitHub 계정이 달라졌을 때 한 번만 실행하면 됩니다.

  하는 일
    1) 올릴 곳(원격 저장소) 주소를 새 것으로 바꿔 줍니다
    2) 프로젝트 안에 적혀 있는 옛 홈페이지 주소를 새 주소로 고쳐 줍니다
    3) 앞으로 무엇을 해야 하는지 알려 줍니다

  먼저 GitHub 에서 빈 저장소를 하나 만들어 두세요.
  (README 같은 파일을 만들지 말고 완전히 빈 상태로)
#>
param(
	[string]$RepoUrl = '',
	[string]$Root = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

if (-not $Root) { $Root = Split-Path -Parent $PSScriptRoot }
$Root = [System.IO.Path]::GetFullPath($Root).TrimEnd('\')

Write-Host ''
Write-Host '  ================================================================'
Write-Host '   새 GitHub 저장소로 옮기기' -ForegroundColor Cyan
Write-Host '  ================================================================'
Write-Host ''

# ---------- git 확인 ----------
$git = (Get-Command git -ErrorAction SilentlyContinue)
if (-not $git) {
	Write-Host '  [오류] Git 이 설치되어 있지 않습니다.' -ForegroundColor Red
	Write-Host '  https://git-scm.com 에서 설치한 뒤 다시 실행해 주세요.' -ForegroundColor Yellow
	Write-Host ''
	Read-Host '  엔터를 누르면 닫힙니다'
	exit 1
}

Push-Location $Root
try {
	$cur = (git remote get-url origin 2>$null)
	if ($cur) { Write-Host "   지금 연결된 곳 : $cur" -ForegroundColor DarkGray }
	Write-Host ''

	# ---------- 새 주소 받기 ----------
	if (-not $RepoUrl) {
		Write-Host '   GitHub 에서 만든 빈 저장소의 주소를 붙여넣어 주세요.' -ForegroundColor White
		Write-Host '   예)  https://github.com/내계정/rasung-energy.git' -ForegroundColor DarkGray
		Write-Host ''
		$RepoUrl = Read-Host '   새 저장소 주소'
	}
	$RepoUrl = $RepoUrl.Trim()
	if (-not $RepoUrl) { throw '주소가 비어 있습니다.' }
	if ($RepoUrl -notmatch '^https://github\.com/([^/]+)/([^/]+?)(\.git)?/?$') {
		throw "GitHub 주소 형식이 아닙니다 : $RepoUrl"
	}
	$owner = $Matches[1]
	$repo = $Matches[2]
	if ($RepoUrl -notmatch '\.git$') { $RepoUrl = $RepoUrl.TrimEnd('/') + '.git' }

	$newSite = "https://$owner.github.io/$repo/"

	Write-Host ''
	Write-Host "   계정       $owner" -ForegroundColor Gray
	Write-Host "   저장소     $repo" -ForegroundColor Gray
	Write-Host "   새 주소    $newSite" -ForegroundColor White
	Write-Host ''
	$yn = Read-Host '   이대로 진행할까요? (Y/N)'
	if ($yn -notmatch '^[Yy]') { Write-Host '   취소했습니다.' -ForegroundColor Yellow; exit 0 }

	# ---------- 1. 원격 주소 변경 ----------
	Write-Host ''
	Write-Host '  [1/3] 올릴 곳을 새 저장소로 바꾸는 중...' -ForegroundColor DarkGray
	if ($cur) { git remote set-url origin $RepoUrl 2>&1 | Out-Null }
	else { git remote add origin $RepoUrl 2>&1 | Out-Null }
	Write-Host ('        완료 : ' + (git remote get-url origin)) -ForegroundColor DarkGreen

	# ---------- 2. 프로젝트 안 옛 주소 고치기 ----------
	Write-Host '  [2/3] 프로젝트 안에 적힌 옛 주소를 고치는 중...' -ForegroundColor DarkGray
	$targets = @(
		'_admin\ui\index.html',
		'_hosting-admin\설치안내.md',
		'_hosting-admin\사용설명서.md',
		'_admin\사용설명서.md'
	)
	$oldSitePattern = 'https://[A-Za-z0-9-]+\.github\.io/[A-Za-z0-9._-]+/'
	$fixed = 0
	foreach ($rel in $targets) {
		$full = Join-Path $Root $rel
		if (-not (Test-Path -LiteralPath $full)) { continue }
		$text = [System.IO.File]::ReadAllText($full, [System.Text.Encoding]::UTF8)
		$new = [regex]::Replace($text, $oldSitePattern, $newSite)
		# 관리자 화면의 저장소 이름 안내도 함께
		$new = $new.Replace('GitHub 저장소(rasung-energy)', "GitHub 저장소($repo)")
		if ($new -ne $text) {
			# BOM 유무는 원본 그대로 유지한다
			$head = New-Object byte[] 3
			$fs = [System.IO.File]::OpenRead($full)
			try { $n = $fs.Read($head, 0, 3) } finally { $fs.Dispose() }
			$hasBom = ($n -eq 3 -and $head[0] -eq 0xEF -and $head[1] -eq 0xBB -and $head[2] -eq 0xBF)
			[System.IO.File]::WriteAllText($full, $new, (New-Object System.Text.UTF8Encoding($hasBom)))
			Write-Host ("        고침 : " + $rel) -ForegroundColor DarkGreen
			$fixed++
		}
	}
	if ($fixed -eq 0) { Write-Host '        고칠 곳이 없었습니다.' -ForegroundColor DarkGray }

	# ---------- 3. 안내 ----------
	Write-Host '  [3/3] 준비 끝' -ForegroundColor DarkGray
	Write-Host ''
	Write-Host '  ----------------------------------------------------------------'
	Write-Host '   이제 아래 순서로 하시면 됩니다' -ForegroundColor White
	Write-Host '  ----------------------------------------------------------------'
	Write-Host ''
	Write-Host '   1) 이 폴더에서 아래 명령으로 올리기' -ForegroundColor Gray
	Write-Host '        git add -A' -ForegroundColor White
	Write-Host '        git commit -m "담당자 변경 · 저장소 이전"' -ForegroundColor White
	Write-Host '        git push -u origin main' -ForegroundColor White
	Write-Host ''
	Write-Host '      → 처음 올릴 때 GitHub 로그인 창이 뜹니다. 새 계정으로 로그인하세요.' -ForegroundColor DarkGray
	Write-Host ''
	Write-Host '   2) GitHub 저장소 → Settings → Pages 에서' -ForegroundColor Gray
	Write-Host '      Branch 를  main / (root)  으로 저장' -ForegroundColor White
	Write-Host ''
	Write-Host '   3) 1~2분 뒤 아래 주소로 열립니다' -ForegroundColor Gray
	Write-Host "        홈페이지  $newSite" -ForegroundColor White
	Write-Host "        관리자    ${newSite}admin/" -ForegroundColor White
	Write-Host ''
	Write-Host '   4) 「관리자 사용 가이드.docx」 를 고객에게 주실 거라면' -ForegroundColor Gray
	Write-Host '      그 문서 3쪽의 주소도 새 주소로 바꿔 주세요.' -ForegroundColor White
	Write-Host '      (워드에서 Ctrl+H 찾아 바꾸기)' -ForegroundColor DarkGray
	Write-Host ''
	Write-Host '  ----------------------------------------------------------------'
	Write-Host ''

} catch {
	Write-Host ''
	Write-Host ('  [오류] ' + $_.Exception.Message) -ForegroundColor Red
	Write-Host ''
} finally {
	Pop-Location
}

Read-Host '  엔터를 누르면 닫힙니다'
