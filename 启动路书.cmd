@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
node -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)" 2>nul
if errorlevel 1 (
 echo 请先安装 Node.js 24 LTS 或更新版本，再重新双击本文件。
 pause
 exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
 call npm ci --include=dev --no-audit --no-fund
 if errorlevel 1 goto fail
)
call npm run build
if errorlevel 1 goto fail
if /I "%~1"=="--no-open" (
 node scripts/launch.mjs --no-open
) else (
 node scripts/launch.mjs
)
if errorlevel 1 goto fail
exit /b 0
:fail
echo 启动未完成，请查看上方错误信息。
pause
exit /b 1
