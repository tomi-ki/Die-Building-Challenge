@echo off
cd /d "%~dp0"
rem Pakete abgleichen. Laedt nur, was fehlt, zum Beispiel nach einem Update des Repos.
call npm install --no-audit --no-fund
rem Browser fuer PDF und PriceHubble-Lauf liegen im Projektordner. Fehlen sie, werden sie einmal geladen.
if not exist .pw-browsers call npm run einrichten
echo.
echo Der Server startet. Dieses Fenster offen lassen.
echo Server beenden: Strg+C in diesem Fenster druecken oder das Fenster schliessen.
echo Wo das Log liegt, steht gleich unter der Adresse.
echo.
call npm start
