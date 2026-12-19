@echo off
chcp 65001 >nul
echo Godot'u KAPATTIGINDAN emin ol, sonra bir tusa bas.
pause >nul

if exist "addons\terrabrush" (
  rmdir /s /q "addons\terrabrush"
  echo TerraBrush eklentisi silindi.
)
for /r %%f in (~lib*.dll *.TMP) do (
  del /f /q "%%f" 2>nul
)
echo Gecici ~lib dosyalari silindi.

if exist ".godot" (
  rmdir /s /q ".godot"
  echo .godot onbellegi silindi.
)

echo.
echo Bitti. Simdi Godot'ta projeyi yeniden ac.
pause
