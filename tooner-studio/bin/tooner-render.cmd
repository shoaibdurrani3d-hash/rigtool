@echo off
rem Tooner Render: render a project or build a scene from a script, without opening the editor.
rem   tooner-render --render scene.tooner --out video.mp4 [--scale 0.5] [--from 2 --to 8] [--format mp4^|webm^|prores^|gif^|png]
rem   tooner-render --script story.txt [--audio voice.wav] [--background bg.png] [--timings words.json] --out video.mp4 [--save scene.tooner]
rem   tooner-render --render scene.tooner --still 3.5 --out frame.png
if "%~1"=="" (
  type "%~dp0tooner-render-help.txt"
  exit /b 1
)
start "" /wait "%~dp0Tooner Studio.exe" %*
set CODE=%ERRORLEVEL%
type "%TEMP%\tooner-render.log"
exit /b %CODE%
