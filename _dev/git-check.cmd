@echo off
chcp 65001 > nul
title Lasung Energy - Git check
cd /d "%~dp0.."
set GIT_TERMINAL_PROMPT=0
set OUT=%~dp0git-check.txt
set GIT=
where git > nul 2> nul
if not errorlevel 1 set GIT=git
if not defined GIT (
  for /d %%d in ("%LOCALAPPDATA%\GitHubDesktop\app-*") do (
    if exist "%%d\resources\app\git\cmd\git.exe" set GIT="%%d\resources\app\git\cmd\git.exe"
  )
)
if not defined GIT (
  echo Git is not installed. Install from https://git-scm.com/download/win and run again.
  echo Git is not installed. > "%OUT%"
  pause
  exit /b 1
)
call :run > "%OUT%" 2>&1
type "%OUT%"
echo.
echo Saved to _dev\git-check.txt
timeout /t 8
exit /b 0

:run
echo git program: %GIT%
%GIT% --version
echo.
echo === 1. remote: set to the transferred repository ===
%GIT% remote set-url origin https://github.com/tjsgh3377-sys/rasung-energy.git
%GIT% remote -v
echo.
echo === 2. branch / upstream ===
%GIT% branch -vv
echo.
echo === 3. fetch ===
%GIT% fetch origin
echo fetch exit code: %errorlevel%
echo.
echo === 4. local vs remote: left = local only, right = remote only ===
%GIT% rev-list --left-right --count main...origin/main
%GIT% status -sb
echo.
echo === 5. push test: dry-run, nothing is uploaded ===
%GIT% push --dry-run origin main
echo push dry-run exit code: %errorlevel%
echo.
echo === 6. git user ===
%GIT% config user.name
%GIT% config user.email
exit /b 0
