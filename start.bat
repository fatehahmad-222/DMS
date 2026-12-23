@echo off
cd /d "%~dp0"
echo Starting DMS...
echo.

rem Set PATH to include portable Node.js
set "NODE_DIR=%~dp0node"
if exist "%NODE_DIR%\node.exe" (
    set "PATH=%NODE_DIR%;%PATH%"
) else (
    echo ERROR: Portable Node.js not found in node\ folder.
    echo Please copy the portable node\ folder from F:\Truvia-Portable\ to this directory.
    pause
    exit /b 1
)

rem Load environment
if exist .env (
    echo Using existing .env
) else if exist .env.example (
    echo .env not found - copying example...
    copy .env.example .env
    echo Created .env from example - please edit and restart.
    pause
    exit /b 1
) else (
    echo ERROR: No .env or .env.example found.
    pause
    exit /b 1
)

rem Start embedded Postgres
echo Starting embedded Postgres on port 54329...
start "DMS DB" /b "%NODE_DIR%\node.exe" packages\db\node_modules\.bin\tsx.cmd src\cli.ts dev
timeout /t 15 /nobreak >nul

rem Start web app
echo Starting DMS web app on http://localhost:3000...
cd apps\web
"%NODE_DIR%\node.exe" node_modules\.bin\next.cmd start -p 3000
cd ..\..
pause