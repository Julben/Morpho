// Installateur Windows proposé sur le site public : git si besoin, copie du projet, raccourci.
// Le nom du dépôt est contrôlé avant d'être inséré dans le fichier.
export function installerText(repo, branch) {
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]*\/[A-Za-z0-9._-]+$/.test(repo) || !/^[A-Za-z0-9._/-]+$/.test(branch)) return null;
  return String.raw`@echo off
chcp 65001 >nul
title Morpho
set "REPO=https://github.com/${repo}.git"
for /f "usebackq delims=" %%D in (${'`'}powershell -NoProfile -Command "[Environment]::GetFolderPath('MyDocuments')"${'`'}) do set "DEST=%%D\Morpho"

set "GIT=git"
where git >nul 2>nul && goto clone
set "GIT=%ProgramFiles%\Git\cmd\git.exe"
if exist "%GIT%" goto clone
echo Installation de Git / Installing Git...
winget install --id Git.Git -e --source winget --accept-source-agreements --accept-package-agreements
if exist "%GIT%" goto clone
set "GIT=%LOCALAPPDATA%\Programs\Git\cmd\git.exe"
if exist "%GIT%" goto clone
echo.
echo Git n'a pas pu etre installe. Telechargez-le sur https://git-scm.com puis relancez ce fichier.
echo Git could not be installed. Get it from https://git-scm.com then run this file again.
pause
exit /b 1

:clone
if exist "%DEST%\lancer.bat" goto shortcut
echo Copie de Morpho / Copying Morpho...
"%GIT%" clone --branch "${branch}" "%REPO%" "%DEST%"
if errorlevel 1 (
  echo Echec : verifiez la connexion Internet. / Failed: check the Internet connection.
  pause
  exit /b 1
)

:shortcut
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Morpho.lnk'); $s.TargetPath=$env:DEST+'\lancer.bat'; $s.WorkingDirectory=$env:DEST; $s.Save()"
echo.
echo Morpho est installe. Utilisez le raccourci "Morpho" du Bureau.
echo Morpho is installed. Use the "Morpho" shortcut on your Desktop.
start "" "%DEST%\lancer.bat"
`.replace(/\r?\n/g, '\r\n');
}
