@echo off
REM Preview the site locally. Double-click this file.
REM The page reads .data/videos.csv, and a browser only allows that
REM over http — opening index.html straight from disk shows an error card.

cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo Python was not found. Install it from python.org, or use the
    echo VS Code "Live Server" extension instead.
    pause
    exit /b 1
)

start "" http://localhost:8000/
python -m http.server 8000
