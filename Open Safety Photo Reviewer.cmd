@echo off
rem Starts the local server and opens the app. Close the minimised window to stop it.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js not found. Install it from https://nodejs.org & pause & exit /b 1)
start "Safety Photo Reviewer - server" /min node tools\serve.mjs 8805
timeout /t 2 /nobreak >nul
start "" http://localhost:8805/
