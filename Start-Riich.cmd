@echo off
setlocal
pushd "%~dp0" || exit /b 1
title Riich - Miai
echo Keep this window open while playing.  http://127.0.0.1:5180/
if exist "runtime\python.exe" (
  "runtime\python.exe" -X utf8 -B serve.py %*
  goto done
)
py -3 -V >nul 2>&1
if not errorlevel 1 (
  py -3 -X utf8 -B serve.py %*
  goto done
)
python -V >nul 2>&1
if not errorlevel 1 (
  python -X utf8 -B serve.py %*
  goto done
)
echo Python 3 is missing. Download the Windows portable ZIP and extract it first.
echo https://github.com/PhotonWork/riich/releases/latest
pause
popd
exit /b 1
:done
set "code=%errorlevel%"
if not "%code%"=="0" pause
popd
exit /b %code%
