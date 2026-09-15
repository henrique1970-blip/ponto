@echo off
rem Ponto - Calculos: sobe um servidor local nesta pasta e abre a pagina.
rem Necessario porque o Google recusa leitura de pagina aberta direto do disco.
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python nao encontrado. Instale em https://www.python.org/downloads/ marcando "Add to PATH".
  pause
  exit /b 1
)
start "Ponto - servidor local (feche esta janela para encerrar)" /min python -m http.server 8123 --bind 127.0.0.1
timeout /t 1 /nobreak >nul
start "" http://localhost:8123/index.html
