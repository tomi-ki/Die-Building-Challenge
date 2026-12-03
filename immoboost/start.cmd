@echo off
cd /d "%~dp0"
rem Pakete abgleichen. Laedt nur, was fehlt, zum Beispiel nach einem Update des Repos.
call npm install --no-audit --no-fund
rem Browser fuer PDF und PriceHubble-Lauf liegen im Projektordner. Fehlen sie, werden sie einmal geladen.
if not exist .pw-browsers call npm run einrichten
call npm start
