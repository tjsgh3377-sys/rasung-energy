<#
  Lasung Energy - GitHub auto sync (local only, never deployed)
  ---------------------------------------------------------------
  - Watches the project folder (parent of _dev) with `git status`
  - When files change and then stay quiet for $Quiet seconds:
        git add -A  ->  git commit  ->  git push
  - When nothing is changing, pulls new commits from GitHub every $PullEvery seconds
  - Writes its state to _dev/sync-status.json (shown in the preview header)
    and a log to _dev/autosync.log  (both ignored by git)

  Run :  _dev\작업 시작.cmd   (starts preview + this)
         powershell -ExecutionPolicy Bypass -File _dev\autosync.ps1
  Stop:  close the window (or Ctrl+C)
#>
param(
	[int]$Quiet = 15,
	[int]$PullEvery = 120,
	[int]$MaxFileMB = 95
)
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$OutputEncoding = [System.Text.Encoding]::UTF8

$DevDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = [System.IO.Path]::GetFullPath((Join-Path $DevDir '..')).TrimEnd('\', '/')
$StatusFile = Join-Path $DevDir 'sync-status.json'
$LogFile = Join-Path $DevDir 'autosync.log'
$MsgFile = Join-Path $DevDir '.commitmsg.txt'
$HoldFile = Join-Path $DevDir 'sync-hold.txt'      # first line 'hold' = do not commit / push (waiting for approval)
$NextMsgFile = Join-Path $DevDir 'next-commit.txt'  # optional message for the next commit (used once)
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$env:GIT_TERMINAL_PROMPT = '0'

# ---------- one copy only ----------
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\LasungEnergyAutosync', [ref]$created)
if (-not $created) {
	Write-Host '  Auto sync is already running in another window.'
	Start-Sleep -Seconds 4
	exit 0
}

# ---------- find git (PATH -> GitHub Desktop -> Git for Windows) ----------
function Find-Git {
	$c = Get-Command git -ErrorAction SilentlyContinue
	if ($c) { return $c.Source }
	$base = Join-Path $env:LOCALAPPDATA 'GitHubDesktop'
	$apps = @(Get-ChildItem -LiteralPath $base -Directory -Filter 'app-*' -ErrorAction SilentlyContinue |
		Sort-Object { try { [version]($_.Name.Substring(4)) } catch { [version]'0.0' } } -Descending)
	foreach ($d in $apps) {
		$g = Join-Path $d.FullName 'resources\app\git\cmd\git.exe'
		if (Test-Path -LiteralPath $g) { return $g }
	}
	foreach ($g in @("$env:ProgramFiles\Git\cmd\git.exe", "${env:ProgramFiles(x86)}\Git\cmd\git.exe")) {
		if ($g -and (Test-Path -LiteralPath $g)) { return $g }
	}
	return $null
}
$Git = Find-Git

# ---------- helpers ----------
$script:GitCode = 0
function G {
	$out = & $Git -C $Root -c core.quotepath=false @args 2>&1 | ForEach-Object { "$_" }
	$script:GitCode = $LASTEXITCODE
	return @($out)
}

function Log([string]$msg, [string]$color = 'Gray') {
	$line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $msg
	Write-Host "  $line" -ForegroundColor $color
	try { [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", $Utf8NoBom) } catch { }
}

$script:Info = [ordered]@{
	state = 'starting'; message = ''; time = ''; lastPush = ''; lastCommit = ''
	remote = ''; branch = ''; pending = 0; beat = ''
}
$script:LastBeat = [datetime]::MinValue
function Write-StatusFile {
	$script:Info.beat = (Get-Date).ToString('s')
	$script:LastBeat = Get-Date
	try {
		$json = New-Object PSObject -Property $script:Info | ConvertTo-Json -Compress
		[System.IO.File]::WriteAllText($StatusFile, $json, $Utf8NoBom)
	} catch { }
}
function Set-Status([string]$state, [string]$message) {
	$script:Info.state = $state
	$script:Info.message = $message
	$script:Info.time = (Get-Date).ToString('s')
	Write-StatusFile
}

if (-not $Git) {
	Set-Status 'error' 'Git 프로그램을 찾지 못했습니다. GitHub Desktop 또는 Git 을 설치해 주세요.'
	Log 'Git not found. Install GitHub Desktop or Git for Windows.' 'Red'
	Read-Host '  Press Enter to close'
	exit 1
}

$Branch = (G rev-parse --abbrev-ref HEAD | Select-Object -First 1)
$Remote = (G remote get-url origin | Select-Object -First 1)
if ($script:GitCode -ne 0 -or -not $Remote) {
	Set-Status 'error' 'origin 원격 저장소가 연결되어 있지 않습니다.'
	Log 'No "origin" remote. Nothing to sync to.' 'Red'
	Read-Host '  Press Enter to close'
	exit 1
}
$script:Info.remote = $Remote
$script:Info.branch = $Branch

Write-Host ''
Write-Host '  Lasung Energy - GitHub auto sync'
Write-Host '  ---------------------------------------------'
Write-Host "  Folder : $Root"
Write-Host "  Remote : $Remote ($Branch)"
Write-Host "  Rule   : changes quiet for $Quiet s -> commit + push"
Write-Host '  Close this window to stop.'
Write-Host ''

function Test-Busy {
	# a merge / rebase left half-way: do not touch anything
	foreach ($n in @('rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'index.lock')) {
		if (Test-Path -LiteralPath (Join-Path $Root ".git\$n")) { return $n }
	}
	return $null
}

function Push-Now {
	Set-Status 'syncing' 'GitHub 에 올리는 중...'
	$o = G push -q origin "HEAD:$Branch"
	if ($script:GitCode -ne 0) {
		Log ('push rejected, pulling first: ' + ($o -join ' ')) 'Yellow'
		$o = G pull -q --rebase --autostash origin $Branch
		if ($script:GitCode -ne 0) {
			G rebase --abort | Out-Null
			$script:Paused = $true
			Set-Status 'error' 'GitHub 쪽 변경과 겹쳐 자동으로 합치지 못했습니다. GitHub Desktop 에서 확인한 뒤 이 창을 다시 켜 주세요.'
			Log ('pull --rebase failed, auto sync paused: ' + ($o -join ' ')) 'Red'
			return
		}
		$o = G push -q origin "HEAD:$Branch"
		if ($script:GitCode -ne 0) {
			Set-Status 'error' ('푸시 실패 — 다음 변경 때 다시 시도합니다. ' + (($o | Select-Object -Last 1) -join ''))
			Log ('push failed: ' + ($o -join ' ')) 'Red'
			return
		}
	}
	$short = (G rev-parse --short HEAD | Select-Object -First 1)
	$script:Info.lastPush = (Get-Date).ToString('s')
	$script:Info.lastCommit = $short
	$script:Info.pending = 0
	Set-Status 'ok' ("푸시 완료 · $short")
	Log "pushed $short -> origin/$Branch" 'Green'
}

function Sync-Now {
	Set-Status 'syncing' '변경 사항을 커밋하는 중...'
	G add -A | Out-Null

	# GitHub refuses files over 100 MB: keep them out of the commit
	$staged = @(G diff --cached --name-only --diff-filter=AM)
	foreach ($f in $staged) {
		$p = Join-Path $Root $f
		if ((Test-Path -LiteralPath $p -PathType Leaf) -and ((Get-Item -LiteralPath $p).Length -gt ($MaxFileMB * 1MB))) {
			G reset -q -- $f | Out-Null
			Log "skipped (over $MaxFileMB MB): $f" 'Yellow'
		}
	}

	$names = @(G diff --cached --name-only)
	if ($names.Count -eq 0) { Set-Status 'ok' '올릴 변경 없음'; return }

	$head = ($names | Select-Object -First 3) -join ', '
	if ($names.Count -gt 3) { $head += " 외 $($names.Count - 3)개" }
	$msg = "자동 동기화: $head`n`n" + (($names | ForEach-Object { "- $_" }) -join "`n") +
		"`n`n(_dev/autosync.ps1 · " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ")`n"
	if (Test-Path -LiteralPath $NextMsgFile -PathType Leaf) {
		$custom = [System.IO.File]::ReadAllText($NextMsgFile, [System.Text.Encoding]::UTF8).Trim([char]0xFEFF, ' ', "`t", "`r", "`n")
		if ($custom) { $msg = $custom + "`n" }
		Remove-Item -LiteralPath $NextMsgFile -ErrorAction SilentlyContinue
	}
	[System.IO.File]::WriteAllText($MsgFile, $msg, $Utf8NoBom)
	$o = G commit -q -F $MsgFile
	Remove-Item -LiteralPath $MsgFile -ErrorAction SilentlyContinue
	if ($script:GitCode -ne 0) {
		Set-Status 'error' ('커밋 실패: ' + (($o | Select-Object -Last 1) -join ''))
		Log ('commit failed: ' + ($o -join ' ')) 'Red'
		return
	}
	Log "committed $($names.Count) file(s): $head" 'Cyan'
	Push-Now
}

function Pull-Remote {
	$o = G fetch -q origin $Branch
	if ($script:GitCode -ne 0) { Log ('fetch failed: ' + ($o -join ' ')) 'Yellow'; return }
	$behind = [int](G rev-list --count "HEAD..origin/$Branch" | Select-Object -First 1)
	$ahead = [int](G rev-list --count "origin/$Branch..HEAD" | Select-Object -First 1)
	if ($behind -gt 0) {
		$o = G pull -q --rebase --autostash origin $Branch
		if ($script:GitCode -ne 0) {
			G rebase --abort | Out-Null
			$script:Paused = $true
			Set-Status 'error' 'GitHub 의 새 변경을 받지 못했습니다. GitHub Desktop 에서 확인해 주세요.'
			Log ('pull failed, auto sync paused: ' + ($o -join ' ')) 'Red'
			return
		}
		Log "pulled $behind commit(s) from GitHub" 'Green'
		Set-Status 'ok' "GitHub 에서 $behind 건 받아옴"
	}
	if ($ahead -gt 0) { Push-Now }
}

# ---------- main loop ----------
$script:Paused = $false
$lastSig = ''
$stableSince = Get-Date
$lastPull = [datetime]::MinValue
Set-Status 'ok' '자동 동기화 켜짐'
Log "auto sync started ($Remote, $Branch)" 'Green'

while ($true) {
	try {
		if ($script:Paused) { Write-StatusFile; Start-Sleep -Seconds 5; continue }
		# approval gate: while _dev/sync-hold.txt says 'hold', nothing is committed or pushed
		$hold = $false
		if (Test-Path -LiteralPath $HoldFile -PathType Leaf) {
			$h = [System.IO.File]::ReadAllText($HoldFile, [System.Text.Encoding]::UTF8)
			if ($h.TrimStart([char]0xFEFF, ' ', "`t", "`r", "`n").ToLower().StartsWith('hold')) { $hold = $true }
		}
		if ($hold) {
			if ($script:Info.state -ne 'paused') { Log 'on hold (_dev/sync-hold.txt) - waiting for approval' 'Yellow' }
			$n = @(G status --porcelain --untracked-files=all).Count
			$script:Info.pending = $n
			Set-Status 'paused' "승인 대기 — 자동 푸시 보류 중 (변경 $n 건, 올라가지 않음)"
			$lastSig = ''
			Start-Sleep -Seconds 5; continue
		}
		$busy = Test-Busy
		if ($busy) {
			Set-Status 'paused' "Git 작업이 진행 중이라 잠시 기다립니다 ($busy)"
			Start-Sleep -Seconds 5; continue
		}

		$st = @(G status --porcelain --untracked-files=all)
		$sig = $st -join "`n"
		$now = Get-Date
		if ($sig) {
			if ($sig -ne $lastSig) {
				$lastSig = $sig
				$stableSince = $now
				$script:Info.pending = $st.Count
				Set-Status 'pending' "변경 $($st.Count)건 감지 — 저장이 $Quiet 초 멈추면 올립니다"
			}
			elseif (($now - $stableSince).TotalSeconds -ge $Quiet) {
				Sync-Now
				$lastSig = ''
				$lastPull = Get-Date
			}
		}
		else {
			$lastSig = ''
			if (($now - $lastPull).TotalSeconds -ge $PullEvery) {
				Pull-Remote
				$lastPull = Get-Date
			}
		}
	} catch {
		Log ('error: ' + $_.Exception.Message) 'Red'
	}
	# heartbeat: lets the preview header tell "running" from "window closed"
	if (((Get-Date) - $script:LastBeat).TotalSeconds -ge 15) { Write-StatusFile }
	Start-Sleep -Seconds 3
}
