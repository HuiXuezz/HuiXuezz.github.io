@echo off
cd /d "%~dp0"
node build.mjs
if errorlevel 1 (
  echo.
  echo 构建失败，请看上面的报错。
  pause
) else (
  echo.
  echo 完成。打开 site\index.html 查看。
  pause
)
