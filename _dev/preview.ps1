<#
  Lasung Energy - dev preview server (local only, never deployed)
  ---------------------------------------------------------------
  - Serves the site folder (parent of _dev) at http://localhost:8772/
  - Auto-reloads the browser when html / css / js / images change
  - Adds the annotation UI to HTML responses ONLY (source files are not touched)
  - Annotations are stored in _dev/annotations.json

  Run :  _dev\preview.cmd   (or)   powershell -ExecutionPolicy Bypass -File _dev\preview.ps1
  Stop:  close the window (or Ctrl+C)
#>
param(
	[int]$Port = 8772,
	[switch]$NoOpen
)
$ErrorActionPreference = 'Stop'

$DevDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = [System.IO.Path]::GetFullPath((Join-Path $DevDir '..')).TrimEnd('\', '/')
$NotesFile = Join-Path $DevDir 'annotations.json'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$Sep = [System.IO.Path]::DirectorySeparatorChar

$Types = @{
	'.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'
	'.css' = 'text/css; charset=utf-8'; '.js' = 'application/javascript; charset=utf-8'
	'.json' = 'application/json; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'
	'.md' = 'text/plain; charset=utf-8'; '.xml' = 'application/xml; charset=utf-8'
	'.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'
	'.svg' = 'image/svg+xml'; '.webp' = 'image/webp'; '.ico' = 'image/x-icon'
	'.mp4' = 'video/mp4'; '.webm' = 'video/webm'
	'.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'
	'.pdf' = 'application/pdf'; '.zip' = 'application/zip'
}

# ---------- start listener (try a few ports) ----------
$listener = $null
for ($p = $Port; $p -lt ($Port + 6); $p++) {
	try {
		$l = New-Object System.Net.HttpListener
		$l.Prefixes.Add("http://localhost:$p/")
		$l.Start()
		$listener = $l
		$Port = $p
		break
	} catch { }
}
if (-not $listener) { Write-Host "Could not open port $Port .. $($Port + 5)"; exit 1 }

Write-Host ''
Write-Host '  Lasung Energy - dev preview'
Write-Host '  ---------------------------------------------'
Write-Host "  Site      : http://localhost:$Port/"
Write-Host "  PC/Mobile : http://localhost:$Port/_dev/"
Write-Host "  Folder    : $Root"
Write-Host '  Close this window to stop.'
Write-Host ''
if (-not $NoOpen) { try { Start-Process "http://localhost:$Port/_dev/" } catch { } }

# ---------- helpers ----------
function Get-Stamp {
	$max = [long]0
	$list = @()
	$list += @(Get-ChildItem -LiteralPath $Root -Filter '*.html' -File -ErrorAction SilentlyContinue)
	foreach ($sub in @('assets', 'post', 'files')) {
		$d = Join-Path $Root $sub
		if (Test-Path -LiteralPath $d -PathType Container) {
			$list += @(Get-ChildItem -LiteralPath $d -File -Recurse -ErrorAction SilentlyContinue |
				Where-Object { $_.Extension -ne '.mp4' })
		}
	}
	foreach ($f in $list) {
		$t = $f.LastWriteTimeUtc.Ticks
		if ($t -gt $max) { $max = $t }
	}
	return "$max-$($list.Count)"
}

function Send-Bytes($res, [byte[]]$bytes, [string]$type, [int]$code = 200) {
	$res.StatusCode = $code
	if ($type) { $res.ContentType = $type }
	$res.ContentLength64 = $bytes.Length
	$res.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Send-Text($res, [string]$text, [string]$type, [int]$code = 200) {
	Send-Bytes $res ($Utf8NoBom.GetBytes($text)) $type $code
}

$Inject = '<script src="/_dev/annotate.js" data-devnote="1"></script>'
$EmptyNotes = '{"round":1,"seq":0,"notes":[]}'

# ---------- main loop ----------
$fails = 0
while ($listener.IsListening) {
	$ctx = $null
	# a dropped connection (page change while a video is loading ...) can make GetContext throw -
	# keep serving instead of ending the server; stop only if the listener itself is gone
	try { $ctx = $listener.GetContext(); $fails = 0 } catch {
		$fails++
		if (-not $listener.IsListening -or $fails -gt 200) { break }
		Start-Sleep -Milliseconds 50
		continue
	}
	$req = $ctx.Request
	$res = $ctx.Response
	try {
		$res.Headers.Add('Cache-Control', 'no-store, no-cache, must-revalidate')
		$urlPath = [Uri]::UnescapeDataString($req.Url.AbsolutePath)

		# ---- dev API ----
		if ($urlPath -eq '/__dev/stamp') {
			Send-Text $res (Get-Stamp) 'text/plain; charset=utf-8'
		}
		elseif ($urlPath -eq '/__dev/notes') {
			if ($req.HttpMethod -eq 'POST') {
				$reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
				$body = $reader.ReadToEnd()
				$reader.Close()
				if ($body -and $body.TrimStart().StartsWith('{')) {
					[System.IO.File]::WriteAllText($NotesFile, $body, $Utf8NoBom)
					Send-Text $res '{"ok":true}' 'application/json; charset=utf-8'
				} else {
					Send-Text $res '{"ok":false}' 'application/json; charset=utf-8' 400
				}
			} else {
				$json = $EmptyNotes
				if (Test-Path -LiteralPath $NotesFile -PathType Leaf) {
					$json = [System.IO.File]::ReadAllText($NotesFile, [System.Text.Encoding]::UTF8)
					if (-not $json.Trim()) { $json = $EmptyNotes }
				}
				Send-Text $res $json 'application/json; charset=utf-8'
			}
		}
		else {
			# ---- static files ----
			$rel = $urlPath.TrimStart('/')
			if ([string]::IsNullOrEmpty($rel)) { $rel = 'index.html' }
			$full = [System.IO.Path]::GetFullPath((Join-Path $Root $rel))
			if (Test-Path -LiteralPath $full -PathType Container) {
				if (-not $urlPath.EndsWith('/')) {
					$res.StatusCode = 302
					$res.Headers.Add('Location', $req.Url.AbsolutePath + '/')
					$full = $null
				} else {
					$full = Join-Path $full 'index.html'
				}
			}
			$inside = $false
			if ($full) {
				$inside = $full.StartsWith($Root + $Sep, [System.StringComparison]::OrdinalIgnoreCase)
				$relNorm = $full.Substring([Math]::Min($full.Length, $Root.Length + 1)).Replace('\', '/')
				if ($relNorm -eq '.git' -or $relNorm.StartsWith('.git/')) { $inside = $false }
			}
			if ($full -and $inside -and (Test-Path -LiteralPath $full -PathType Leaf)) {
				$ext = [System.IO.Path]::GetExtension($full).ToLower()
				$type = 'application/octet-stream'
				if ($Types.ContainsKey($ext)) { $type = $Types[$ext] }
				$isDevFile = $relNorm.StartsWith('_dev/')

				if (($ext -eq '.html' -or $ext -eq '.htm') -and -not $isDevFile) {
					# inject the annotation script into the RESPONSE only
					$html = [System.Text.Encoding]::UTF8.GetString([System.IO.File]::ReadAllBytes($full))
					$idx = $html.LastIndexOf('</body>', [System.StringComparison]::OrdinalIgnoreCase)
					if ($idx -ge 0) { $html = $html.Substring(0, $idx) + $Inject + "`n" + $html.Substring($idx) }
					else { $html = $html + $Inject }
					Send-Bytes $res ([System.Text.Encoding]::UTF8.GetBytes($html)) $type
				}
				else {
					$fs = [System.IO.File]::Open($full, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
					try {
						$len = $fs.Length
						$start = [long]0
						$end = $len - 1
						$partial = $false
						$rh = $req.Headers['Range']
						if ($rh -and $rh -match 'bytes=(\d*)-(\d*)' -and $len -gt 0) {
							$a = $Matches[1]; $b = $Matches[2]
							if ($a -ne '') {
								$start = [long]$a
								if ($b -ne '') { $end = [Math]::Min([long]$b, $len - 1) }
							} elseif ($b -ne '') {
								$start = [Math]::Max([long]0, $len - [long]$b)
							}
							if ($start -le $end -and $start -lt $len) { $partial = $true }
							else { $start = 0; $end = $len - 1 }
							# big media: answer in 2MB pieces so one video never blocks the server
							if ($partial -and ($ext -eq '.mp4' -or $ext -eq '.webm')) {
								$end = [Math]::Min($end, $start + 2097151)
							}
						}
						$res.ContentType = $type
						$res.Headers.Add('Accept-Ranges', 'bytes')
						if ($partial) {
							$res.StatusCode = 206
							$res.Headers.Add('Content-Range', "bytes $start-$end/$len")
						}
						$count = $end - $start + 1
						if ($len -eq 0) { $count = 0 }
						$res.ContentLength64 = $count
						if ($req.HttpMethod -ne 'HEAD' -and $count -gt 0) {
							[void]$fs.Seek($start, [System.IO.SeekOrigin]::Begin)
							$buf = New-Object byte[] 65536
							$left = $count
							while ($left -gt 0) {
								$n = $fs.Read($buf, 0, [int][Math]::Min([long]$buf.Length, $left))
								if ($n -le 0) { break }
								$res.OutputStream.Write($buf, 0, $n)
								$left -= $n
							}
						}
					} finally { $fs.Close() }
				}
			}
			elseif ($res.StatusCode -ne 302) {
				Send-Text $res "404 - not found: $urlPath" 'text/plain; charset=utf-8' 404
				Write-Host "  404  $urlPath"
			}
		}
	} catch {
		# the browser closed the connection (page reload, video seek ...) - ignore
	}
	try { $res.Close() } catch { try { $res.Abort() } catch { } }
}
