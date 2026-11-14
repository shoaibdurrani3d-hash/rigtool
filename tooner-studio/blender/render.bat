@echo off
rem Tooner -> Blender: renders every export folder next to this file (a folder with a scene.json) to an MP4.
rem Usage: double-click.  Or: render.bat [folder] [height]   (height default 640 = 360x640 for a 9:16 story)
setlocal enabledelayedexpansion
set "HERE=%~dp0"
set "BL="
for /d %%D in ("%ProgramFiles%\Blender Foundation\Blender*") do if exist "%%D\blender.exe" set "BL=%%D\blender.exe"
if not defined BL for /d %%D in ("%ProgramFiles(x86)%\Steam\steamapps\common\Blender") do if exist "%%D\blender.exe" set "BL=%%D\blender.exe"
if not defined BL for /f "delims=" %%B in ('where blender 2^>nul') do set "BL=%%B"
if not defined BL (
  echo Blender was not found. Install it from blender.org, or edit this file and set BL to your blender.exe
  pause
  exit /b 1
)
echo Using "%BL%"
set "H=%~2"
if "%H%"=="" set "H=640"
if not "%~1"=="" (
  call :one "%~f1"
) else (
  for /d %%F in ("%HERE%*") do if exist "%%F\scene.json" call :one "%%F"
)
echo.
echo All done.
pause
exit /b 0

:one
echo.
echo === %~nx1 ===
"%BL%" -b -P "%HERE%tooner_render.py" -- "%~1" --height %H% --save "%~1.blend" --out "%~1.mp4"
echo Video: %~1.mp4   Blender scene: %~1.blend
exit /b 0
