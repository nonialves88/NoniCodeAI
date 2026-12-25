; O comando `nonicode` vai para uma pasta que o Windows ja poe no PATH do usuario, sem mexer no PATH.
; %LOCALAPPDATA% fica por extenso no arquivo: com o caminho pronto, um nome de usuario com acento quebraria.
!macro customInstall
  CreateDirectory "$LOCALAPPDATA\Microsoft\WindowsApps"
  FileOpen $0 "$LOCALAPPDATA\Microsoft\WindowsApps\nonicode.cmd" w
  FileWrite $0 "@echo off$\r$\n"
  FileWrite $0 "where /q node || (echo O comando nonicode precisa do Node.js 22.13 ou mais novo. & exit /b 1)$\r$\n"
  FileWrite $0 "node $\"%LOCALAPPDATA%\Programs\${APP_FILENAME}\resources\app\dist\nonicode.js$\" %*$\r$\n"
  FileClose $0
!macroend

!macro customUnInstall
  Delete "$LOCALAPPDATA\Microsoft\WindowsApps\nonicode.cmd"
!macroend
