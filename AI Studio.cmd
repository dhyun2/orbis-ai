@echo off
cd /d "%~dp0"
if exist "release\AI Studio-win32-x64\AI Studio.exe" (
 start "" "release\AI Studio-win32-x64\AI Studio.exe"
 exit /b
)
if not exist node_modules\electron call npm ci
call npm start
