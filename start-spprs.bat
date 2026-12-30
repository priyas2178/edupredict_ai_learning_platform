@echo off
title Lumina SPPRS Launcher
echo Starting Lumina SPPRS (MongoDB + ML Service + Express API + React Client)...

start "SPPRS MongoDB (27017)" "C:\Users\MOHANAPRIYA\mongodb\bin\mongod.exe" --dbpath "C:\Users\MOHANAPRIYA\mongodb\data\db" --bind_ip 127.0.0.1 --port 27017 --logpath "C:\Users\MOHANAPRIYA\mongodb\log\mongod.log"
timeout /t 3 /nobreak >nul

start "SPPRS ML Service (8000)" cmd /k "cd /d \"%~dp0ml\" && python -m uvicorn api.main:app --host 127.0.0.1 --port 8000"
start "SPPRS Express API (5000)" cmd /k "cd /d \"%~dp0server\" && npm start"
start "SPPRS React Client (5173)" cmd /k "cd /d \"%~dp0client\" && npx vite --host 127.0.0.1 --port 5173"

timeout /t 5 /nobreak >nul
start http://127.0.0.1:5173
echo All services started! Open http://127.0.0.1:5173 in your browser.
