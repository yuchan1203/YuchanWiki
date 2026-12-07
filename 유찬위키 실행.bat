@echo off
chcp 65001 >nul
title 유찬위키
cd /d "%~dp0"
if not exist node_modules\@highlightjs (
  echo 처음 실행이라 필요한 파일을 설치합니다...
  call npm install --silent
)
node app\server.js --open
pause
